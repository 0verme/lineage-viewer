from __future__ import annotations

import json
import unittest
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from unittest.mock import patch

from lineage_viewer_adapter_sqlglot import SqlGlotAdapterError, sql_to_lineage
from lineage_viewer_adapter_sqlglot.cli import main


def full(query: str):
    return sql_to_lineage(query, include_dependencies=True)


def roles(graph: dict, output: str):
    return {
        (e["source"], e["sourceField"], e["metadata"]["sqlglot"]["role"])
        for e in graph["edges"]
        if e["targetField"] == output
    }


class SqlLineageTests(unittest.TestCase):
    def test_cte_can_pass_through_an_explicit_field_without_expanding_a_table(self):
        graph = full("""
            WITH paid AS (SELECT * FROM orders WHERE status = 'paid'),
                 recent AS (SELECT paid.* FROM paid WHERE year = 2026)
            SELECT SUM(amount) AS gmv FROM recent
        """)
        self.assertEqual(
            roles(graph, "gmv"),
            {
                ("orders", "amount", "value"),
                ("orders", "status", "filter"),
                ("orders", "year", "filter"),
            },
        )
        with self.assertRaisesRegex(SqlGlotAdapterError, "Wildcard"):
            full("WITH paid AS (SELECT * FROM orders) SELECT * FROM paid")

    def test_repeated_columns_in_positional_inputs_and_literal_branches(self):
        graph = full("""
            WITH c(a,b) AS (SELECT x,x FROM t)
            SELECT a,b FROM c UNION ALL SELECT y,y FROM u UNION ALL SELECT NULL,NULL
        """)
        for output in ("a", "b"):
            self.assertEqual(
                roles(graph, output), {("t", "x", "value"), ("u", "y", "value")}
            )
        self.assertTrue(all(e["label"] == "rename" for e in graph["edges"]))

    def test_row_evidence_survives_other_value_inputs_and_filters(self):
        for sql, clause in [
            ("SELECT amount/COUNT(*) OVER () AS x FROM orders", None),
            ("SELECT SUM(amount) AS x FROM orders HAVING COUNT(*) > 2", "HAVING"),
            (
                """WITH r AS (SELECT amount, ROW_NUMBER() OVER() AS rn FROM orders)
               SELECT amount AS x FROM r WHERE rn = 1""",
                "WHERE",
            ),
        ]:
            with self.subTest(sql=sql):
                graph = full(sql)
                self.assertEqual(roles(graph, "x"), {("orders", "amount", "value")})
                deps = graph["nodes"][-1]["fields"][0]["metadata"]["sqlglot"][
                    "dependencies"
                ]
                self.assertEqual(
                    [(d["role"], d.get("clause")) for d in deps], [("rows", clause)]
                )

    def test_join_keys_are_not_value_inputs_of_unrelated_fields(self):
        for predicate in ["ON a.id = b.id", "USING (id)"]:
            with self.subTest(predicate=predicate):
                graph = full(
                    f"SELECT a.amount FROM sales a LEFT JOIN users b {predicate}"
                )
                self.assertEqual(
                    roles(graph, "amount"),
                    {
                        ("sales", "amount", "value"),
                        ("sales", "id", "join"),
                        ("users", "id", "join"),
                    },
                )

    def test_navigation_and_named_windows_preserve_dialect_and_output_names(self):
        graph = sql_to_lineage(
            'SELECT LAG(o."Price") OVER w FROM "Sales" o WINDOW w AS (ORDER BY o.ts)',
            include_dependencies=True,
            dialect="postgres",
        )
        self.assertEqual(
            roles(graph, "expression_1"),
            {("Sales", "Price", "value"), ("Sales", "ts", "order")},
        )
        self.assertEqual(graph["edges"][0]["transformType"], "transform")
        self.assertIn('o."Price"', graph["edges"][0]["expression"])

    def test_cte_rename_list_reuse_and_qualified_physical_table(self):
        graph = full("""
            WITH unused AS (SELECT x FROM orphan),
            items(k, gross) AS (SELECT id, qty * price FROM raw.items WHERE active = 1),
            totals AS (SELECT k, SUM(gross) AS gmv FROM items GROUP BY k)
            SELECT a.gmv AS revenue, b.k AS id
            FROM totals AS a JOIN items AS b ON a.k = b.k
        """)
        self.assertEqual(
            [n["id"] for n in graph["nodes"]], ["raw.items", "query_result"]
        )
        controls = {("raw.items", "active", "filter"), ("raw.items", "id", "join")}
        self.assertEqual(
            roles(graph, "revenue"),
            controls | {("raw.items", "qty", "value"), ("raw.items", "price", "value")},
        )
        self.assertEqual(roles(graph, "id"), controls | {("raw.items", "id", "value")})
        first = graph["edges"][0]
        self.assertEqual(first["transformType"], "aggregate")
        self.assertEqual(
            [step["expression"] for step in first["metadata"]["sqlglot"]["via"]],
            ["qty * price", "SUM(gross)"],
        )

    def test_cte_star_expands_only_known_fields_and_resolves_nested_scope(self):
        graph = full("""
            WITH t AS (SELECT a FROM original),
            u AS (WITH t AS (SELECT b AS x FROM other) SELECT t.* FROM t)
            SELECT u.*, t.a FROM u CROSS JOIN t
        """)
        self.assertEqual(roles(graph, "a"), {("original", "a", "value")})
        self.assertEqual(roles(graph, "x"), {("other", "b", "value")})

    def test_union_uses_positions_and_preserves_branch_filters(self):
        graph = full("""
            SELECT account AS id, amount AS net FROM sales WHERE paid = 1
            UNION ALL
            SELECT user_id AS net, -refund AS id FROM refunds WHERE approved = 1
            UNION SELECT customer_id, delta FROM corrections
        """)
        controls = {("sales", "paid", "filter"), ("refunds", "approved", "filter")}
        self.assertEqual(
            roles(graph, "id"),
            controls
            | {
                ("sales", "account", "value"),
                ("refunds", "user_id", "value"),
                ("corrections", "customer_id", "value"),
            },
        )
        self.assertEqual(
            roles(graph, "net"),
            controls
            | {
                ("sales", "amount", "value"),
                ("refunds", "refund", "value"),
                ("corrections", "delta", "value"),
            },
        )
        for e in graph["edges"]:
            self.assertEqual(
                e["metadata"]["sqlglot"]["branch"],
                {"sales": [1, 1], "refunds": [1, 2], "corrections": [2]}[e["source"]],
            )

    def test_union_preserves_repeated_endpoints_but_deduplicates_identical_references(
        self,
    ):
        sql = "SELECT x+x AS y FROM t UNION ALL SELECT x+1 FROM t"
        graph = sql_to_lineage(sql)
        self.assertEqual([e["expression"] for e in graph["edges"]], ["x + x", "x + 1"])
        self.assertEqual(len({e["id"] for e in graph["edges"]}), 2)
        self.assertEqual(sql_to_lineage(sql), graph)

    def test_legacy_value_graph_keeps_predicate_evidence_without_extra_edges(self):
        query = "SELECT SUM(amount) AS gmv FROM orders WHERE status='paid'"
        graph = sql_to_lineage(query)
        self.assertEqual([e["sourceField"] for e in graph["edges"]], ["amount"])
        self.assertEqual(
            graph["nodes"][-1]["fields"][0]["metadata"]["sqlglot"]["dependencies"],
            [
                {
                    "source": "orders",
                    "sourceField": "status",
                    "role": "filter",
                    "clause": "WHERE",
                    "expression": "status = 'paid'",
                }
            ],
        )
        expanded = full(query)
        self.assertEqual(
            roles(expanded, "gmv"),
            {("orders", "amount", "value"), ("orders", "status", "filter")},
        )
        self.assertEqual(expanded["edges"][1]["type"], "dependency")
        self.assertEqual(expanded["edges"][1]["transformType"], "unknown")
        self.assertEqual(
            expanded["nodes"][0]["fields"], [{"id": "amount"}, {"id": "status"}]
        )

    def test_filter_is_local_and_partition_order_are_distinct_from_value(self):
        graph = full("""
            SELECT SUM(x) FILTER (WHERE x > 0) OVER w AS running, y
            FROM t WINDOW w AS (PARTITION BY x ORDER BY x DESC)
        """)
        self.assertEqual(
            roles(graph, "running"),
            {("t", "x", role) for role in ["value", "filter", "partition", "order"]},
        )
        self.assertEqual(roles(graph, "y"), {("t", "y", "value")})
        self.assertEqual(len({e["id"] for e in graph["edges"]}), 5)
        self.assertIn("x DESC", [e["expression"] for e in graph["edges"]])

    def test_having_and_qualify_resolve_projection_aliases(self):
        graph = full("""
            SELECT team, SUM(amount) AS total, ROW_NUMBER() OVER (ORDER BY SUM(amount) DESC) AS rn
            FROM sales WHERE active GROUP BY team HAVING total > 10 QUALIFY rn = 1
        """)
        self.assertEqual(
            roles(graph, "rn"),
            {
                ("sales", "amount", "order"),
                ("sales", "amount", "filter"),
                ("sales", "active", "filter"),
            },
        )
        self.assertEqual(
            {
                (e["sourceField"], e["metadata"]["sqlglot"]["clause"])
                for e in graph["edges"]
                if e["targetField"] == "team" and e.get("type") == "dependency"
            },
            {("amount", "HAVING"), ("amount", "QUALIFY"), ("active", "WHERE")},
        )

    def test_window_filters_through_cte_do_not_turn_keys_into_values(self):
        graph = full("""
            WITH numbered AS (
              SELECT amount, ROW_NUMBER() OVER(PARTITION BY cid ORDER BY event_time DESC) AS rn
              FROM sales
            ) SELECT amount FROM numbered WHERE rn = 1
        """)
        self.assertEqual(
            roles(graph, "amount"),
            {
                ("sales", "amount", "value"),
                ("sales", "cid", "filter"),
                ("sales", "event_time", "filter"),
            },
        )

    def test_row_windows_do_not_invent_columns(self):
        for item in [
            "COUNT(*) OVER (PARTITION BY k)",
            "ROW_NUMBER() OVER (PARTITION BY k)",
        ]:
            with self.subTest(item=item):
                graph = full(f"SELECT {item} AS n FROM t")
                self.assertEqual(roles(graph, "n"), {("t", "k", "partition")})
                deps = graph["nodes"][-1]["fields"][0]["metadata"]["sqlglot"][
                    "dependencies"
                ]
                self.assertTrue(
                    any(d["role"] == "rows" and "sourceField" not in d for d in deps)
                )

    def test_missing_ambiguous_and_unsupported_scopes_are_diagnostics(self):
        for statement, message in [
            ("WITH RECURSIVE t AS (SELECT x FROM t) SELECT x FROM t", "Recursive"),
            (
                "WITH t AS (SELECT x FROM u), u AS (SELECT x FROM t) SELECT x FROM t",
                "forward",
            ),
            (
                "WITH a AS (SELECT x FROM t), a AS (SELECT y FROM z) SELECT x FROM a",
                "Duplicate",
            ),
            ("WITH t(a,b) AS (SELECT x FROM y) SELECT a FROM t", "unique"),
            (
                "WITH t AS (SELECT x FROM a) SELECT x FROM t WHERE missing > 0",
                "Unknown",
            ),
            (
                "WITH t AS (SELECT x FROM a) SELECT x FROM t JOIN t b ON t.x=b.x",
                "ambiguous",
            ),
            ("SELECT id FROM a UNION BY NAME SELECT other FROM b", "BY NAME"),
            ("SELECT a.id FROM a NATURAL JOIN b", "NATURAL"),
            ("SELECT x FROM a UNION ALL SELECT * FROM b", "Wildcard"),
            (
                "SELECT x FROM a UNION SELECT y FROM b WHERE EXISTS (SELECT z FROM c)",
                "subqueries",
            ),
        ]:
            with (
                self.subTest(statement=statement),
                self.assertRaisesRegex(SqlGlotAdapterError, message),
            ):
                full(statement)

    def test_committed_examples_match_cli_in_both_modes(self):
        root = Path(__file__).resolve().parents[3] / "examples" / "sqlglot-adapter"
        for name, target, flags in [
            ("query", "order_summary", []),
            ("advanced", "customer_balance", ["--include-dependencies"]),
        ]:
            sql = (root / f"{name}.sql").read_text(encoding="utf-8")
            output = StringIO()
            with patch("sys.stdin", StringIO(sql)), redirect_stdout(output):
                self.assertEqual(main(["-", "--target", target, *flags]), 0)
            expected = "graph" if name == "query" else name
            self.assertEqual(
                json.loads(output.getvalue()),
                json.loads((root / f"{expected}.json").read_text(encoding="utf-8")),
            )


if __name__ == "__main__":
    unittest.main()
