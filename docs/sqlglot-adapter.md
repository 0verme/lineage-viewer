# SQLGlot Adapter

The independent Python package in [packages/adapter-sqlglot](../packages/adapter-sqlglot/)
turns SQL into a `LineageGraphData` dictionary with schema version `1.0`. The viewer does not
load SQLGlot or connect to a database.

## Try the running balance example

The [example graph](../examples/sqlglot-adapter/advanced.json) is checked in. Run `npm run dev`
and open `/site/demo.html?id=sql-running-balance&lang=en` or
`/site/playground.html?demo=sql-running-balance&lang=en`. Both open on
`customer_balance.running_net`. To regenerate the graph from the [query](../examples/sqlglot-adapter/advanced.sql), run the following commands.

```sh
python -m pip install -e packages/adapter-sqlglot
lineage-viewer-sqlglot examples/sqlglot-adapter/advanced.sql \
  --target customer_balance --include-dependencies \
  --output examples/sqlglot-adapter/advanced.json
```

In **Field role**, select **Value**. The second `UNION ALL` branch shows `paid.net = -amount`
before the running sum. **Filter** shows `WHERE status = 'paid'` and `WHERE approved = TRUE`.
**Partition** shows customer IDs and **Order** shows the two timestamps. Click a line to read
its **SQL evidence**, or locate the line from the selected field's evidence card. The standalone
adapter example is also available at `/examples/sqlglot-adapter/?example=advanced`.

The CLI also accepts `--dialect`, reads standard input when the path is omitted or `-`, and
writes JSON to standard output when `--output` is omitted. On conversion errors it writes a
diagnostic to stderr, exits with status 2 and leaves the output file untouched.

## Choose which dependencies to draw

```python
from lineage_viewer_adapter_sqlglot import sql_to_lineage

sql = "SELECT SUM(amount) AS revenue FROM orders WHERE status = 'paid'"
graph = sql_to_lineage(sql, target_table="metrics")
details = graph["nodes"][-1]["fields"][0]["metadata"]["sqlglot"]["dependencies"]
assert details[0]["sourceField"] == "status"
assert len(graph["edges"]) == 1

expanded = sql_to_lineage(sql, target_table="metrics", include_dependencies=True)
assert len(expanded["edges"]) == 2
```

By default, only projected values create edges. In this example `orders.amount` supplies
`metrics.revenue`. The output field records how `orders.status` filters rows. Setting
`include_dependencies=True` also registers indirect source fields and draws each indirect
relationship with `type: "dependency"`, `transformType: "unknown"` and a role label.
The viewer traverses every supplied field edge. Keep the default for value-only highlighting.

| Role        | SQL source                                                                               | Affected outputs                                                          |
| ----------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `value`     | Projection, calculation or aggregate input                                               | The corresponding output                                                  |
| `filter`    | `WHERE`, `HAVING`, `QUALIFY`                                                             | All outputs of that SELECT                                                |
| `filter`    | Aggregate `FILTER (WHERE …)`                                                             | Only the expression containing that aggregate                             |
| `join`      | `JOIN … ON`, two-input `USING`                                                           | All outputs of the join, including possible match or multiplicity effects |
| `partition` | Window `PARTITION BY`                                                                    | The window expression                                                     |
| `order`     | Window `ORDER BY`                                                                        | The window expression                                                     |
| `rows`      | Row-based functions such as `ROW_NUMBER()`, `COUNT(*) OVER (…)` or `HAVING COUNT(*) > 1` | Metadata only, with no invented source field or field edge                |

### Filtering in the workbench

The demo and JSON Playground start with the supplied edges. For the default graph above,
select **Filter** to draw `orders.status → metrics.revenue` from the field metadata.
Select **All** to include both connections, or **Value** to return to the amount alone.
Only roles present in the graph or its field dependencies appear. A row dependency has no
source field, so it can appear as evidence without adding a field edge.

Role counts refer to field edges across the loaded graph. Select a field and use **Trace sources**
or **Trace impact** to narrow the view. The path summary compares distinct reachable fields in
the current view with those available across all roles and depths. Two branches from the same
source field can therefore have two evidence cards but count as one upstream field.

Filtering changes the displayed graph and its image exports. The input JSON, adapter defaults
and embedded viewer API stay unchanged. The workbench reads the supplied evidence in the browser
without parsing SQL or adding runtime dependencies to the core.

### Reading evidence

- `targetField.metadata.sqlglot.dependencies` contains indirect inputs, when present. Entries
  carry `source`, `sourceField` when applicable, `role`, `expression` and the relevant `clause`.
  Predicates can contain literal values from the original query.
- In the expanded graph, `edge.metadata.sqlglot.role` identifies each relationship. Ordinary
  value edges keep their original transform labels. Use `edge.metadata?.sqlglot?.role ?? "value"`
  with graphs from both modes. An indirect edge's `metadata.styleToken` exposes CSS parts
  such as `::part(edge-filter)`.
- `via` records CTE steps from physical source to output. Each step keeps the CTE name,
  projected field, expression and role. A scope-wide predicate has an empty step field.
  `branch` records the path through the UNION tree, with 1 for left and 2 for right.
  Repeated endpoints in separate branches retain separate edge IDs. IDs are local to a
  generated result and may change when projections or expressions are reordered.

## Supported scope and diagnostics

- Submit one read-only query. Nonrecursive CTEs may reference earlier CTEs, use explicit
  column lists, and be reused. Only referenced physical sources appear in the final graph.
  Known CTE output columns support `*` expansion. A single-source `SELECT *` CTE can pass
  fields through when the outer query explicitly names them.
- `UNION` and `UNION ALL` align columns by position and use names from the first branch.
  All branches contribute potential sources. The adapter does not evaluate constants,
  predicates or duplicate elimination.
- Inline and named windows support partitioning, ordering and ordinary `ROWS` and `RANGE`
  frames. Qualify ambiguous join columns. `HAVING` and `QUALIFY` can refer to output aliases.
  Statement-level `ORDER BY` and `GROUP BY` keys do not create dependencies on their own.
- The Python API raises `SqlGlotAdapterError` for unsupported inputs. Examples include
  recursive or forward CTE references, subqueries in projections, predicates or FROM,
  writes, `UNION BY NAME`, `INTERSECT`, `EXCEPT`, mismatched branch widths, unknown CTE fields,
  ambiguous references, duplicate final output names, and wildcard expansion requiring
  a physical schema. Use explicit columns and unique `AS` names.
- Plain `COUNT(*)` and `COUNT(1)` projections retain their row-count diagnostic.
  `COUNT(DISTINCT customer_id)`, filtered counts and window counts are supported.
  Aggregate-internal ordering, `WITHIN GROUP`, dynamic frame bounds and natural joins
  are outside the supported scope.
