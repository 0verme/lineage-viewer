from __future__ import annotations

from collections import OrderedDict
from typing import Any

from sqlglot import exp, parse
from sqlglot.errors import SqlglotError


class SqlGlotAdapterError(ValueError):
    """Raised when SQL cannot be converted without guessing its lineage."""


def sql_to_lineage(
    sql: str,
    *,
    target_table: str = "query_result",
    dialect: str | None = None,
) -> dict[str, Any]:
    """Convert the projected column dependencies of one single-scope SELECT."""
    if not sql.strip():
        raise SqlGlotAdapterError("SQL must not be empty.")
    target_id = target_table.strip()
    if not target_id:
        raise SqlGlotAdapterError("target_table must not be empty.")
    select = _parse_select(sql, dialect)
    tables = _source_tables(select)
    aliases: dict[str, set[str]] = {}
    source_fields: OrderedDict[str, OrderedDict[str, None]] = OrderedDict()
    for table in tables:
        table_id = _table_id(table)
        source_fields.setdefault(table_id, OrderedDict())
        names = [table.alias_or_name, table.name, table_id]
        if table.db and table.catalog:
            names.append(f"{table.db}.{table.name}")
        for name in names:
            aliases.setdefault(name.casefold(), set()).add(table_id)
    if target_id in source_fields:
        raise SqlGlotAdapterError(
            f"target_table {target_id!r} conflicts with a source table ID."
        )

    output_fields: list[dict[str, str]] = []
    output_ids: set[str] = set()
    edges: list[dict[str, str]] = []
    for index, projection in enumerate(select.expressions, start=1):
        _validate_projection(projection)
        expression = (
            projection.this if isinstance(projection, exp.Alias) else projection
        )
        output_id = _output_name(projection, expression, index).strip()
        if not output_id or output_id in output_ids:
            raise SqlGlotAdapterError(
                f"Empty or duplicate output field {output_id!r} at projection {index}. "
                "Give each output a unique AS alias."
            )
        output_ids.add(output_id)
        output_fields.append({"id": output_id})
        columns = list(expression.find_all(exp.Column))
        if isinstance(expression, exp.Column) and not columns:
            columns = [expression]
        transform_type = _transform_type(projection, expression, output_id)
        expression_sql = expression.sql(dialect=dialect)
        for column in columns:
            source_id = _resolve_source(column, aliases, tables)
            source_fields[source_id].setdefault(column.name, None)
            edges.append(
                {
                    "source": source_id,
                    "target": target_id,
                    "sourceField": column.name,
                    "targetField": output_id,
                    "label": transform_type,
                    "transformType": transform_type,
                    "expression": expression_sql,
                }
            )

    nodes = [
        {
            "id": table_id,
            "label": table_id,
            "type": "table",
            "fields": [{"id": field_id} for field_id in fields],
        }
        for table_id, fields in source_fields.items()
    ]
    nodes.append(
        {
            "id": target_id,
            "label": target_id,
            "type": "view",
            "fields": output_fields,
        }
    )
    return {"schemaVersion": "1.0", "nodes": nodes, "edges": edges}


def _parse_select(sql: str, dialect: str | None) -> exp.Select:
    # A trailing comment after ";" can produce a Semicolon node.
    try:
        statements = [
            statement
            for statement in parse(sql, read=dialect)
            if statement is not None and not isinstance(statement, exp.Semicolon)
        ]
    except (SqlglotError, ValueError) as error:
        raise SqlGlotAdapterError(
            f"SQLGlot could not parse the SQL: {error}"
        ) from error
    if len(statements) != 1:
        raise SqlGlotAdapterError(
            f"Expected exactly one SELECT statement, received {len(statements)}."
        )
    select = statements[0]
    if isinstance(select, exp.SetOperation):
        raise SqlGlotAdapterError(
            f"{select.key.upper()} is unsupported. Cannot combine lineage across branches."
        )
    if not isinstance(select, exp.Select):
        raise SqlGlotAdapterError(
            "Only statements containing SELECT as the top-level operation are supported. "
            f"Received {select.key.upper()}."
        )
    if select.args.get("into"):
        raise SqlGlotAdapterError(
            "SELECT INTO is unsupported. Pass the read-only SELECT and target_table separately."
        )
    if select.find(exp.CTE):
        raise SqlGlotAdapterError("WITH / CTE output resolution is unsupported.")
    if select.find(exp.Subquery) or any(
        node is not select for node in select.find_all(exp.Select)
    ):
        raise SqlGlotAdapterError("Nested SELECTs and subqueries are unsupported.")
    if not select.expressions:
        raise SqlGlotAdapterError("SELECT must have at least one projection.")
    return select


def _source_tables(select: exp.Select) -> list[exp.Table]:
    # Read the direct relations only. Walking every descendant table flattens scopes.
    from_clause = select.args.get("from_")
    if not from_clause:
        raise SqlGlotAdapterError("SELECT must read from at least one table.")
    sources = [from_clause.this, *(join.this for join in select.args.get("joins", []))]
    if select.args.get("laterals") or any(
        not isinstance(source, exp.Table)
        or not isinstance(source.this, exp.Identifier)
        or source.alias_column_names
        or source.args.get("pivots")
        for source in sources
    ):
        raise SqlGlotAdapterError(
            "FROM and JOIN require named tables without positional column aliases or pivots."
        )
    return sources


def _validate_projection(projection: exp.Expression) -> None:
    if projection.find(exp.Window):
        raise SqlGlotAdapterError(
            "Window functions are unsupported. Cannot distinguish partition and order keys from values."
        )
    if projection.find(exp.Filter, exp.WithinGroup, exp.Order):
        raise SqlGlotAdapterError(
            "Aggregate FILTER and ordering dependencies are unsupported."
        )
    for count in projection.find_all(exp.Count):
        if isinstance(count.this, exp.Star) or not count.find(exp.Column):
            raise SqlGlotAdapterError(
                f"{count.sql()} counts rows without a source column. "
                "Row-count lineage is unsupported."
            )
    if projection.find(exp.Star):
        raise SqlGlotAdapterError(
            "Wildcard projections require schema expansion and are not supported."
        )


def _table_id(table: exp.Table) -> str:
    parts = [part for part in (table.catalog, table.db, table.name) if part]
    return ".".join(parts)


def _output_name(
    projection: exp.Expression, expression: exp.Expression, index: int
) -> str:
    alias = projection.alias
    if alias:
        return alias
    if isinstance(expression, exp.Column):
        return expression.name
    output_name = projection.output_name
    return output_name or f"expression_{index}"


def _resolve_source(
    column: exp.Column,
    aliases: dict[str, set[str]],
    tables: list[exp.Table],
) -> str:
    qualifier = ".".join(part.name for part in column.parts[:-1])
    if qualifier:
        matches = aliases.get(qualifier.casefold())
        if not matches:
            raise SqlGlotAdapterError(
                f"Column {column.sql()} references unknown table or alias {qualifier!r}."
            )
        if len(matches) != 1:
            raise SqlGlotAdapterError(
                f"Table reference {qualifier!r} is ambiguous. Use unique table aliases."
            )
        return next(iter(matches))
    if len(tables) == 1:
        return _table_id(tables[0])
    raise SqlGlotAdapterError(
        f"Column {column.sql()} is ambiguous across multiple tables; qualify it with a table alias."
    )


def _transform_type(
    projection: exp.Expression,
    expression: exp.Expression,
    output_id: str,
) -> str:
    if expression.find(exp.AggFunc) is not None or isinstance(expression, exp.AggFunc):
        return "aggregate"
    if isinstance(expression, exp.Column):
        return "rename" if output_id != expression.name else "passthrough"
    return "transform"
