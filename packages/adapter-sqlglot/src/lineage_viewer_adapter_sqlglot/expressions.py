"""Classify projection references within one SELECT scope."""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass

from sqlglot import exp


@dataclass(frozen=True)
class Reference:
    column: exp.Column
    role: str = "value"
    clause: str = ""
    context: exp.Expression | None = None


def iter_references(
    expression: exp.Expression, select: exp.Select
) -> Iterator[Reference]:
    """Yield each occurrence, preserving separate roles of the same column."""
    definitions: dict[str, exp.Window] = {}
    for definition in select.args.get("windows") or []:
        name = definition.name.casefold()
        if name in definitions:
            raise ValueError(f"Duplicate window definition {definition.name!r}.")
        definitions[name] = definition

    def visit(
        node: exp.Expression,
        role: str = "value",
        clause: str = "",
        context: exp.Expression | None = None,
    ) -> Iterator[Reference]:
        if isinstance(node, exp.Column):
            if not node.is_star:
                yield Reference(node, role, clause, context)
        elif isinstance(node, exp.Query):
            raise ValueError("Subqueries require a separate SELECT scope.")
        elif isinstance(node, exp.Window):
            if role != "value" or node.this.find(exp.Window):
                raise ValueError("Nested window functions are unsupported.")
            partition, order = _window_keys(node, definitions)
            yield from visit(node.this)
            for key in partition:
                yield from visit(key, "partition", "PARTITION BY", key)
            for key in order:
                yield from visit(key, "order", "ORDER BY", key)
        elif isinstance(node, exp.Filter):
            if not isinstance(node.expression, exp.Where):
                raise ValueError("Aggregate FILTER requires a WHERE predicate.")
            yield from visit(node.this, role, clause, context)
            predicate = node.expression.this
            yield from visit(predicate, "filter", "FILTER", predicate)
        elif isinstance(node, (exp.WithinGroup, exp.Order)):
            raise ValueError("Ordering within an aggregate is unsupported.")
        else:
            for child in node.iter_expressions():
                yield from visit(child, role, clause, context)

    yield from visit(expression)


def _window_keys(
    window: exp.Window, definitions: dict[str, exp.Window]
) -> tuple[list[exp.Expression], list[exp.Expression]]:
    # SQLGlot stores the inherited window name in alias for both OVER and WINDOW.
    chain = [window]
    seen: set[str] = set()
    while chain[-1].alias:
        alias = chain[-1].alias
        name = alias.casefold()
        if name in seen:
            raise ValueError(f"Cyclic window inheritance at {alias!r}.")
        if name not in definitions:
            raise ValueError(f"Unknown named window {alias!r}.")
        seen.add(name)
        chain.append(definitions[name])

    partition: list[exp.Expression] = []
    order: list[exp.Expression] = []
    framed = False
    for part in reversed(chain):
        keys = part.args.get("partition_by")
        ordering = part.args.get("order")
        frame = part.args.get("spec")
        if framed and (keys or ordering or frame):
            raise ValueError("Cannot extend a named window with a frame.")
        if keys:
            if partition or order:
                raise ValueError("Conflicting PARTITION BY in a named window.")
            partition = keys
        if ordering:
            if order:
                raise ValueError("Conflicting ORDER BY in a named window.")
            order = ordering.expressions
        if frame:
            if frame.args.get("kind") not in ("ROWS", "RANGE") or frame.args.get(
                "exclude"
            ):
                raise ValueError(
                    "Only ROWS and RANGE frames without EXCLUDE are supported."
                )
            if frame.find(exp.Column, exp.Query):
                raise ValueError(
                    "Window frame bounds cannot depend on columns or subqueries."
                )
            framed = True
    return partition, order
