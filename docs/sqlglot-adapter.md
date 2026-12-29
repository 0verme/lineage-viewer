# SQLGlot Adapter

`packages/adapter-sqlglot/` is an independent Python package that converts SQL into
`lineage-viewer` JSON. SQLGlot is not bundled into the Web Component or its browser runtime.

## Install for development

```sh
python -m pip install -e packages/adapter-sqlglot
```

## Convert SQL

```python
from lineage_viewer_adapter_sqlglot import sql_to_lineage

graph = sql_to_lineage(
    """
    SELECT
      user_id,
      SUM(amount) AS total_amount
    FROM orders
    GROUP BY user_id
    """,
    target_table="order_summary",
)
```

The returned plain dictionary follows `LineageGraphData` schema version `1.0`. Source and target
fields become field rows, while each projected source column becomes a column edge. Aliases,
scalar expressions, and aggregates map to `rename`, `transform`, and `aggregate`; unchanged
columns use `passthrough`.

## CLI

```sh
lineage-viewer-sqlglot \
  examples/sqlglot-adapter/query.sql \
  --target order_summary \
  --output examples/sqlglot-adapter/graph.json
```

Use `--dialect` for a SQLGlot source dialect. Omit the input path or pass `-` to read SQL from
standard input. Omit `--output` to write JSON to standard output.

## Scope and diagnostics

The adapter accepts one top-level `SELECT` over named tables. It traces columns referenced
in the output expressions, including scalar calculations and aggregates such as `SUM(amount)`
and `COUNT(DISTINCT customer_id)`. Columns used only in `WHERE`, `JOIN ... ON`, `GROUP BY`,
`HAVING` or statement-level `ORDER BY` have no value edges. For instance, the graph for
`SELECT SUM(amount) AS revenue FROM orders WHERE status = 'paid'` links `amount` to `revenue`.
It does not describe the effect of `status` on row selection.

For unsupported inputs, the Python API raises `SqlGlotAdapterError`. The CLI writes the diagnostic
to stderr, exits with status 2 and leaves any existing output file untouched. No partial graph is
returned.

- Submit one query at a time. For writes such as `INSERT INTO ... SELECT` or `CREATE TABLE ... AS`,
  pass the read-only query and set `target_table` or `--target` separately.
- Set operations (`UNION`, `INTERSECT`, `EXCEPT`), CTEs and subqueries require resolving multiple
  branches or scopes. They are rejected, as are derived sources such as table functions and pivots.
- Qualify columns when joining tables. Give each output a unique name, for example
  `SELECT o.id AS order_id, c.id AS customer_id FROM orders o JOIN customers c ON o.customer_id = c.id`.
- Wildcard projections require a source schema. `COUNT(*)` and `COUNT(1)` count rows without
  naming a source column and receive a separate row-count diagnostic.
- Window functions, filtered aggregates and ordering inside an aggregate are rejected because
  the adapter cannot distinguish their partition, filter and order keys from input values.

Run the [browser example](../examples/sqlglot-adapter/) through `npm run dev`. The example renders
the committed Adapter output with the real Web Component.
