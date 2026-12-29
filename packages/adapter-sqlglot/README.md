# lineage-viewer SQLGlot adapter

Convert SQL to `lineage-viewer` schema 1.0 in Python. The adapter follows physical fields
through nonrecursive CTEs, positional `UNION` and `UNION ALL`, joins, aggregates and windows.
It runs independently of the browser component.

## Install from the repository root

```sh
python -m pip install -e packages/adapter-sqlglot
```

## Python API

```python
from lineage_viewer_adapter_sqlglot import sql_to_lineage

sql = """
WITH paid AS (
    SELECT user_id, amount, paid_at FROM orders WHERE status = 'paid'
)
SELECT SUM(amount) OVER (PARTITION BY user_id ORDER BY paid_at) AS balance
FROM paid
"""
graph = sql_to_lineage(sql, target_table="balances", include_dependencies=True)
```

Omit `include_dependencies` for a value-only graph. Target fields record indirect inputs
in `metadata.sqlglot.dependencies`. Enable it to draw field edges labeled `filter`, `join`,
`partition` and `order` as well. Clickable dependencies use the existing `dependency` edge type.
Role, CTE expressions and UNION branch positions are available in `edge.metadata.sqlglot`.

## CLI

```sh
lineage-viewer-sqlglot query.sql --target balances --include-dependencies --output graph.json
```

Use `--dialect` for a SQLGlot input dialect. The CLI reads stdin and writes stdout by default.
Unsupported or ambiguous SQL raises `SqlGlotAdapterError` in Python. The CLI exits with status 2
and preserves an existing output file. Use explicit columns for physical tables. Recursive CTEs,
correlated subqueries, name-based unions and writes are unsupported.

See the [adapter guide](https://github.com/0verme/lineage-viewer/blob/main/docs/sqlglot-adapter.md)
for the dependency roles, scope limits and interactive running balance example.
