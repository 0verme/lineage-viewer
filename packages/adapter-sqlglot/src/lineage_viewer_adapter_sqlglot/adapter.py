from __future__ import annotations

from typing import Any

from sqlglot import exp, parse
from sqlglot.errors import SqlglotError

from .scopes import Origin, Relation, resolve_query


class SqlGlotAdapterError(ValueError):
    """Raised when SQL cannot be converted without guessing its lineage."""


def sql_to_lineage(
    sql: str,
    *,
    target_table: str = "query_result",
    dialect: str | None = None,
    include_dependencies: bool = False,
) -> dict[str, Any]:
    """Trace projected values and optionally draw indirect dependencies as edges."""
    if not sql.strip():
        raise SqlGlotAdapterError("SQL must not be empty.")
    target_id = target_table.strip()
    if not target_id:
        raise SqlGlotAdapterError("target_table must not be empty.")
    try:
        # A trailing comment after ";" can produce a Semicolon node.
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
    try:
        result = resolve_query(statements[0], dialect)
    except (SqlglotError, ValueError) as error:
        raise SqlGlotAdapterError(str(error)) from error
    if result.wildcard:
        raise SqlGlotAdapterError("Wildcard projections require a source schema.")
    if not result.tables:
        raise SqlGlotAdapterError("SELECT must read from at least one table.")
    if target_id in result.tables:
        raise SqlGlotAdapterError(
            f"target_table {target_id!r} conflicts with a source table ID."
        )
    return _graph(result, target_id, include_dependencies)


def _evidence(origin: Origin) -> dict[str, Any]:
    info: dict[str, Any] = {"role": origin.role}
    if origin.clause:
        info["clause"] = origin.clause
    if origin.branch:
        info["branch"] = list(origin.branch)
    if origin.via:
        info["via"] = [
            {"cte": cte, "field": field, "expression": expression, "role": role}
            for cte, field, expression, role in origin.via
        ]
    return info


def _graph(result: Relation, target: str, include_dependencies: bool) -> dict[str, Any]:
    fields: dict[str, dict[str, None]] = {table: {} for table in result.tables}
    outputs: list[dict[str, Any]] = []
    edges: list[dict[str, Any]] = []
    for position, (name, inputs) in enumerate(result.columns.items(), 1):
        output: dict[str, Any] = {"id": name}
        outputs.append(output)
        dependencies = []
        for index, origin in enumerate(dict.fromkeys(inputs + result.predicates), 1):
            direct = origin.role == "value"
            evidence = _evidence(origin)
            if not direct:
                dependencies.append(
                    {
                        **evidence,
                        "source": origin.table,
                        **({"sourceField": origin.field} if origin.field else {}),
                        "expression": origin.expression,
                    }
                )
                if not include_dependencies or not origin.field:
                    continue
            fields[origin.table][origin.field] = None
            transform = origin.transform
            if transform == "passthrough" and origin.field != name:
                transform = "rename"
            edge: dict[str, Any] = {
                "source": origin.table,
                "target": target,
                "sourceField": origin.field,
                "targetField": name,
                "label": transform if direct else origin.role,
                "transformType": transform if direct else "unknown",
                "expression": origin.expression,
            }
            # Normalization otherwise merges distinct branches sharing endpoints.
            if not direct or origin.branch or origin.via or include_dependencies:
                edge["id"] = f"sql:{target}:{position}:{index}"
                edge["metadata"] = {"sqlglot": evidence}
            if not direct:
                edge["type"] = "dependency"
                edge["metadata"]["styleToken"] = origin.role
            edges.append(edge)
        if dependencies:
            output["metadata"] = {"sqlglot": {"dependencies": dependencies}}
    nodes = [
        {
            "id": table,
            "label": table,
            "type": "table",
            "fields": [{"id": field} for field in columns],
        }
        for table, columns in fields.items()
    ]
    nodes.append({"id": target, "label": target, "type": "view", "fields": outputs})
    return {"schemaVersion": "1.0", "nodes": nodes, "edges": edges}
