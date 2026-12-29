"""Resolve a SELECT or positional UNION to physical inputs without a catalog."""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass, replace

from sqlglot import exp

from .expressions import iter_references


@dataclass(frozen=True)
class Origin:
    table: str
    field: str
    role: str = "value"
    clause: str = ""
    expression: str = ""
    transform: str = "passthrough"
    # From the physical input to the outer query. Keep the SQL at each CTE boundary.
    via: tuple[tuple[str, str, str, str], ...] = ()
    branch: tuple[int, ...] = ()


Origins = tuple[Origin, ...]


@dataclass
class Relation:
    tables: tuple[str, ...]
    columns: dict[str, Origins]
    # WHERE, JOIN, HAVING and QUALIFY affect every output, including constants.
    predicates: Origins = ()
    # A single SELECT * in a CTE can pass through a later explicit field name.
    # It cannot supply an ordered column list for UNION or a final SELECT *.
    wildcard: Origin | None = None


def _as_cte(cte: exp.CTE, result: Relation) -> Relation:
    names = cte.alias_column_names or list(result.columns)
    if result.wildcard and names:
        raise ValueError("Wildcard CTE columns cannot be renamed without a schema.")
    if len(names) != len(result.columns) or len(set(names)) != len(names):
        raise ValueError(f"CTE {cte.alias!r} requires one unique name per output.")

    def mark(refs: Origins, name: str) -> Origins:
        return tuple(
            replace(ref, via=(*ref.via, (cte.alias, name, ref.expression, ref.role)))
            for ref in refs
        )

    return Relation(
        result.tables,
        {name: mark(refs, name) for name, refs in zip(names, result.columns.values())},
        mark(result.predicates, ""),
        mark((result.wildcard,), "*")[0] if result.wildcard else None,
    )


def _union(left: Relation, right: Relation) -> Relation:
    if left.wildcard or right.wildcard:
        raise ValueError("Wildcard UNION inputs require a source schema.")
    if len(left.columns) != len(right.columns):
        raise ValueError(
            f"UNION requires the same number of columns in both branches "
            f"({len(left.columns)} and {len(right.columns)})."
        )

    def combine(first: Origins, second: Origins) -> Origins:
        return tuple(
            replace(ref, branch=(number, *ref.branch))
            for number, refs in enumerate((first, second), 1)
            for ref in refs
        )

    return Relation(
        tuple(dict.fromkeys(left.tables + right.tables)),
        {
            name: combine(refs, other)
            for (name, refs), other in zip(left.columns.items(), right.columns.values())
        },
        combine(left.predicates, right.predicates),
    )


def resolve_query(
    query: exp.Expression,
    dialect: str | None,
    inherited: dict[str, Relation | None] | None = None,
    *,
    positional: bool = False,
) -> Relation:
    while isinstance(query, exp.Subquery):
        query = query.this
    ctes = dict(inherited or {})
    clause = query.args.get("with_")
    if clause:
        if clause.args.get("recursive"):
            raise ValueError("Recursive CTEs are unsupported.")
        # Reserve names first. A cycle or forward reference is never a physical table.
        names = [cte.alias.casefold() for cte in clause.expressions]
        if len(set(names)) != len(names):
            raise ValueError("Duplicate CTE names in WITH.")
        ctes.update(dict.fromkeys(names))
        for name, cte in zip(names, clause.expressions):
            result = resolve_query(
                cte.this, dialect, ctes, positional=bool(cte.alias_column_names)
            )
            ctes[name] = _as_cte(cte, result)
    if isinstance(query, exp.Union):
        if query.args.get("by_name") or query.args.get("on"):
            raise ValueError("UNION BY NAME is unsupported. Align columns by position.")
        return _union(
            resolve_query(query.this, dialect, ctes, positional=positional),
            resolve_query(query.expression, dialect, ctes, positional=True),
        )
    if isinstance(query, exp.SetOperation):
        raise ValueError(f"{query.key.upper()} is unsupported.")
    if not isinstance(query, exp.Select):
        raise ValueError(
            "Only statements containing SELECT as the top-level operation are supported. "
            f"Received {query.key.upper()}."
        )
    if query.args.get("into"):
        raise ValueError("SELECT INTO is unsupported. Pass target_table separately.")
    if not query.expressions:
        raise ValueError("SELECT must have at least one projection.")
    # A SELECT's WITH belongs to its enclosing scope. Only look for nested queries
    # in the remaining clauses, never flatten a correlated subquery into this scope.
    for child in query.iter_expressions():
        if child is not clause and child.find(exp.Query):
            raise ValueError("Nested SELECTs and subqueries are unsupported.")
    return _Select(query, dialect, ctes).resolve(positional)


class _Select:
    def __init__(
        self, select: exp.Select, dialect: str | None, ctes: dict[str, Relation | None]
    ) -> None:
        self.select = select
        self.dialect = dialect
        self.outputs: list[tuple[str, Origins]] = []
        self.wildcard: Origin | None = None
        self.inputs: list[str | Relation] = []
        self.names: dict[str, list[int]] = {}
        self.joins = select.args.get("joins") or []
        source = select.args.get("from_")
        tables = [source.this, *(join.this for join in self.joins)] if source else []
        for table in tables:
            if (
                select.args.get("laterals")
                or not isinstance(table, exp.Table)
                or not isinstance(table.this, exp.Identifier)
                or table.alias_column_names
                or table.args.get("pivots")
            ):
                raise ValueError(
                    "FROM and JOIN require named tables or CTEs without positional column aliases or pivots."
                )
            table_id = ".".join(part.name for part in table.parts)
            name = table.name.casefold()
            if not table.db and name in ctes:
                relation = ctes[name]
                if relation is None:
                    raise ValueError(
                        f"Recursive or forward CTE reference {table.name!r}."
                    )
                self.inputs.append(relation)
            else:
                self.inputs.append(table_id)
            keys = [table.alias] if table.alias else [table.name, table_id]
            if not table.alias and table.db and table.catalog:
                keys.append(f"{table.db}.{table.name}")
            for key in {key.casefold() for key in keys}:
                self.names.setdefault(key, []).append(len(self.inputs) - 1)

        self.tables = tuple(
            dict.fromkeys(
                name
                for source in self.inputs
                for name in ((source,) if isinstance(source, str) else source.tables)
            )
        )

    def _source(self, qualifier: str, field: str) -> str | Relation:
        if qualifier:
            matches = self.names.get(qualifier.casefold(), [])
            if not matches:
                raise ValueError(f"Unknown table or alias {qualifier!r}.")
        else:
            matches = [
                i
                for i, source in enumerate(self.inputs)
                if isinstance(source, str)
                or field == "*"
                or source.wildcard
                or _lookup(source.columns, field) is not None
            ]
            if not matches:
                raise ValueError(f"Unknown CTE column {field!r}.")
        if len(matches) != 1:
            raise ValueError(
                f"Column {qualifier or field!r} is ambiguous. Qualify it with a unique table alias."
            )
        return self.inputs[matches[0]]

    def _origins(self, column: exp.Column, *, aliases: bool = False) -> Origins:
        qualifier = ".".join(part.name for part in column.parts[:-1])
        if aliases and not qualifier:
            matches = [
                refs
                for key, refs in self.outputs
                if key.casefold() == column.name.casefold()
            ]
            if len(matches) > 1:
                raise ValueError(f"Output alias {column.name!r} is ambiguous.")
            if matches:
                return matches[0]
        if not qualifier and len(self.joins) == 1:
            join = self.joins[0]
            if any(
                key.name.casefold() == column.name.casefold()
                for key in join.args.get("using") or []
            ):
                # USING exposes one merged key. Outer joins preserve the value of
                # their non-nullable side, FULL JOIN may take either side.
                side = join.args.get("side")
                inputs = (
                    self.inputs
                    if side == "FULL"
                    else [self.inputs[int(side == "RIGHT")]]
                )
                return tuple(
                    ref for source in inputs for ref in _read(source, column.name)
                )
        return _read(self._source(qualifier, column.name), column.name)

    def resolve(self, positional: bool) -> Relation:
        for expression in self.select.expressions:
            if expression.is_star:
                self._expand(expression)
                continue
            item = expression.unalias()
            name = (
                expression.output_name or f"expression_{len(self.outputs) + 1}"
            ).strip()
            self.outputs.append((name, tuple(dict.fromkeys(self._project(item, name)))))
        # Only the leftmost UNION branch supplies names. A right branch (or
        # CTE with explicit column names) may repeat a column in two positions.
        columns = {}
        for index, (name, refs) in enumerate(self.outputs, 1):
            key = str(index) if positional else name
            if not key or key in columns:
                raise ValueError(
                    f"Empty or duplicate output field {key!r} at projection {index}. "
                    "Give each output a unique AS alias."
                )
            columns[key] = refs
        return Relation(
            self.tables,
            columns,
            tuple(dict.fromkeys(self._predicates())),
            self.wildcard,
        )

    def _expand(self, expression: exp.Expression) -> None:
        star = expression.find(exp.Star)
        if not star or any(star.args.values()) or isinstance(expression, exp.Alias):
            raise ValueError("Wildcard modifiers are unsupported.")
        sources = self.inputs
        if isinstance(expression, exp.Column):
            sources = [self._source(expression.table, "*")]
        if not sources:
            raise ValueError("Wildcard projections require a source schema.")
        for source in sources:
            if isinstance(source, str) or source.wildcard:
                if len(sources) != 1 or len(self.select.expressions) != 1:
                    raise ValueError("Wildcard projections require a source schema.")
                self.wildcard = (
                    Origin(source, "*", expression="*")
                    if isinstance(source, str)
                    else source.wildcard
                )
                return
            self.outputs.extend(source.columns.items())

    def _project(self, item: exp.Expression, name: str) -> Iterator[Origin]:
        sql = item.sql(dialect=self.dialect)
        for count in item.find_all(exp.Count):
            if isinstance(count.this, exp.Star) or not count.find(exp.Column):
                if not count.find_ancestor(exp.Filter, exp.Window):
                    raise ValueError(
                        f"{count.sql()} counts rows without a source column. Row-count lineage is unsupported."
                    )
        for star in item.find_all(exp.Star):
            if not isinstance(star.parent, exp.Count):
                raise ValueError(
                    "Wildcard projections require schema expansion and are not supported."
                )
        # SQLGlot also models navigation functions such as LAG as AggFunc.
        aggregate = any(
            not isinstance(
                func, (exp.Lag, exp.Lead, exp.FirstValue, exp.LastValue, exp.NthValue)
            )
            for func in item.find_all(exp.AggFunc)
        )
        for ref in iter_references(item, self.select):
            for origin in self._origins(ref.column):
                if ref.role != "value":
                    yield replace(
                        origin,
                        role=ref.role if origin.field else "rows",
                        clause=ref.clause,
                        expression=ref.context.sql(dialect=self.dialect),
                    )
                elif origin.role != "value":
                    yield origin
                else:
                    if aggregate:
                        transform = "aggregate"
                    elif not isinstance(item, exp.Column):
                        transform = "transform"
                    elif origin.transform != "passthrough":
                        transform = origin.transform
                    else:
                        transform = "rename" if name != origin.field else "passthrough"
                    yield replace(origin, expression=sql, transform=transform)
        yield from self._rows(item, sql)

    def _rows(
        self, item: exp.Expression, sql: str, clause: str = ""
    ) -> Iterator[Origin]:
        # Detect row-based functions even inside a larger expression with value inputs.
        for node in item.find_all(exp.Window, exp.Count):
            function = node.this if isinstance(node, exp.Window) else node
            if isinstance(function, exp.Filter):
                function = function.this
            if not function.find(exp.Column):
                for table in self.tables:
                    yield Origin(table, "", "rows", clause, sql)
                return

    def _predicates(self) -> Iterator[Origin]:
        for source in self.inputs:
            if isinstance(source, Relation):
                yield from source.predicates
        for join in self.joins:
            if join.args.get("method") == "NATURAL":
                raise ValueError("NATURAL JOIN requires a source schema.")
            if join.args.get("on"):
                yield from self._condition(join.args["on"], "JOIN ON", "join")
            for key in join.args.get("using") or []:
                if len(self.inputs) != 2:
                    raise ValueError(
                        "JOIN USING across more than two inputs requires explicit ON predicates."
                    )
                for source in self.inputs:
                    for origin in _read(source, key.name):
                        yield replace(
                            origin,
                            role="join",
                            clause="JOIN USING",
                            expression=key.sql(dialect=self.dialect),
                        )
        for name in ("where", "having", "qualify"):
            condition = self.select.args.get(name)
            if condition:
                yield from self._condition(condition.this, name.upper(), "filter")

    def _condition(
        self, condition: exp.Expression, clause: str, role: str
    ) -> Iterator[Origin]:
        sql = condition.sql(dialect=self.dialect)
        for ref in iter_references(condition, self.select):
            for origin in self._origins(
                ref.column, aliases=clause in ("HAVING", "QUALIFY")
            ):
                yield replace(
                    origin,
                    role=role if origin.field else "rows",
                    clause=clause,
                    expression=sql,
                )
        yield from self._rows(condition, sql, clause)


def _lookup(columns: dict[str, Origins], name: str) -> Origins | None:
    if name in columns:
        return columns[name]
    matches = [
        refs for key, refs in columns.items() if key.casefold() == name.casefold()
    ]
    if len(matches) > 1:
        raise ValueError(f"Column {name!r} is ambiguous.")
    return matches[0] if matches else None


def _read(source: str | Relation, name: str) -> Origins:
    if isinstance(source, str):
        return (Origin(source, name),)
    if source.wildcard:
        via = tuple((cte, name, sql, role) for cte, _, sql, role in source.wildcard.via)
        return (replace(source.wildcard, field=name, via=via),)
    refs = _lookup(source.columns, name)
    if refs is None:
        raise ValueError(f"Unknown CTE column {name!r}.")
    return refs
