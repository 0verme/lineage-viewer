# lineage-viewer SQLGlot adapter

This independent Python adapter converts one SQL `SELECT` statement into JSON accepted by
`lineage-viewer`. SQL parsing stays outside the viewer's browser runtime.

## Install

```sh
python -m pip install -e packages/adapter-sqlglot
```

## Python API

```python
from lineage_viewer_adapter_sqlglot import sql_to_lineage

graph = sql_to_lineage(
    """
    SELECT user_id, SUM(amount) AS total_amount
    FROM orders
    GROUP BY user_id
    """,
    target_table="order_summary",
)
```

## CLI

```sh
lineage-viewer-sqlglot query.sql --target order_summary --output graph.json
```

Use one top-level `SELECT` with named tables, qualified join columns and unique output names.
The graph tracks value sources in projections, including scalar transformations and aggregates
such as `SUM(amount)`. Columns used only for filtering, joining or grouping have no value edges.

Unsupported inputs raise `SqlGlotAdapterError`. These include set operations, CTEs, subqueries,
write statements, ambiguous references, duplicate output names, wildcard projections, window
functions and row counts such as `COUNT(*)` with no source field. The CLI reports the reason
on stderr, exits with status 2 and leaves any existing output file untouched.
