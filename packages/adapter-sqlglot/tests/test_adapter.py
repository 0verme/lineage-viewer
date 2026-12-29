from __future__ import annotations

import unittest
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
from json import loads
from pathlib import Path
from tempfile import TemporaryDirectory

from lineage_viewer_adapter_sqlglot import SqlGlotAdapterError, sql_to_lineage
from lineage_viewer_adapter_sqlglot.cli import main


class SqlGlotAdapterTests(unittest.TestCase):
    def test_select_alias_and_aggregate(self) -> None:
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

        self.assertEqual(graph["schemaVersion"], "1.0")
        self.assertEqual(
            graph["nodes"],
            [
                {
                    "id": "orders",
                    "label": "orders",
                    "type": "table",
                    "fields": [{"id": "user_id"}, {"id": "amount"}],
                },
                {
                    "id": "order_summary",
                    "label": "order_summary",
                    "type": "view",
                    "fields": [{"id": "user_id"}, {"id": "total_amount"}],
                },
            ],
        )
        self.assertEqual(
            graph["edges"],
            [
                {
                    "source": "orders",
                    "target": "order_summary",
                    "sourceField": "user_id",
                    "targetField": "user_id",
                    "label": "passthrough",
                    "transformType": "passthrough",
                    "expression": "user_id",
                },
                {
                    "source": "orders",
                    "target": "order_summary",
                    "sourceField": "amount",
                    "targetField": "total_amount",
                    "label": "aggregate",
                    "transformType": "aggregate",
                    "expression": "SUM(amount)",
                },
            ],
        )

    def test_join_table_aliases_and_scalar_transform(self) -> None:
        graph = sql_to_lineage(
            """
            SELECT
              o.order_id AS order_key,
              c.segment,
              o.amount * r.rate AS normalized_amount
            FROM orders AS o
            JOIN customers AS c ON c.id = o.customer_id
            JOIN exchange_rates AS r ON r.currency = o.currency
            """,
            target_table="enriched_orders",
        )

        self.assertEqual(
            [node["id"] for node in graph["nodes"]],
            ["orders", "customers", "exchange_rates", "enriched_orders"],
        )
        self.assertEqual(
            [
                (edge["source"], edge["sourceField"], edge["targetField"])
                for edge in graph["edges"]
            ],
            [
                ("orders", "order_id", "order_key"),
                ("customers", "segment", "segment"),
                ("orders", "amount", "normalized_amount"),
                ("exchange_rates", "rate", "normalized_amount"),
            ],
        )
        self.assertEqual(graph["edges"][0]["transformType"], "rename")
        self.assertEqual(graph["edges"][2]["transformType"], "transform")

    def test_rejects_ambiguous_unqualified_join_columns(self) -> None:
        with self.assertRaisesRegex(SqlGlotAdapterError, "ambiguous"):
            sql_to_lineage(
                "SELECT id FROM orders o JOIN customers c ON c.id = o.customer_id"
            )

    def test_rejects_wildcards_and_non_select_statements(self) -> None:
        with self.assertRaisesRegex(SqlGlotAdapterError, "Wildcard"):
            sql_to_lineage("SELECT * FROM orders")
        with self.assertRaisesRegex(SqlGlotAdapterError, "containing SELECT"):
            sql_to_lineage("DELETE FROM orders")
        with self.assertRaisesRegex(SqlGlotAdapterError, "conflicts"):
            sql_to_lineage("SELECT order_id FROM orders", target_table="orders")

    def test_never_returns_a_partial_query_or_crosses_scopes(self) -> None:
        for query, message in [
            (
                "SELECT amount FROM sales UNION ALL SELECT amount, x FROM refunds",
                "UNION",
            ),
            ("SELECT x FROM a INTERSECT SELECT x FROM b", "INTERSECT"),
            ("SELECT x FROM a EXCEPT SELECT x FROM b", "EXCEPT"),
            ("WITH t AS (SELECT x FROM a) SELECT t.missing FROM t", "CTE"),
            ("SELECT n.x FROM (SELECT x FROM a) n", "subqueries"),
            ("SELECT x, (SELECT MAX(y) FROM b) AS y FROM a", "subqueries"),
            (
                "SELECT x FROM a WHERE EXISTS (SELECT 1 FROM b WHERE b.x = a.x)",
                "subqueries",
            ),
            ("SELECT x FROM a; SELECT y FROM b", "exactly one"),
            ("INSERT INTO b SELECT x FROM a", "INSERT"),
            ("CREATE TABLE b AS SELECT x FROM a", "CREATE"),
            ("SELECT x INTO b FROM a", "SELECT INTO"),
            ("SELECT FROM a", "projection"),
            ("SELECT a.* FROM a", "Wildcard"),
            ("SELECT x FROM a AS t(x)", "named tables"),
            ("SELECT v.x FROM a CROSS JOIN UNNEST(a.items) AS v(x)", "named tables"),
            ("SELECT SUM(x) OVER missing FROM a", "window"),
            (
                "SELECT SUM(x) FILTER (WHERE EXISTS (SELECT y FROM b)) FROM a",
                "subqueries",
            ),
        ]:
            with self.subTest(query=query):
                with self.assertRaisesRegex(SqlGlotAdapterError, message):
                    sql_to_lineage(query)

    def test_rejects_duplicate_outputs_and_accepts_distinct_aliases(self) -> None:
        join = " FROM orders o JOIN customers c ON o.customer_id = c.id"
        with self.assertRaisesRegex(SqlGlotAdapterError, "duplicate.*'id'.*alias"):
            sql_to_lineage("SELECT o.id, c.id" + join)
        graph = sql_to_lineage("SELECT o.id AS order_id, c.id AS customer_id" + join)
        self.assertEqual(
            [(e["source"], e["targetField"]) for e in graph["edges"]],
            [("orders", "order_id"), ("customers", "customer_id")],
        )

    def test_rejects_ambiguous_table_names_and_keeps_qualified_sources(self) -> None:
        join = (
            " FROM sales.users JOIN support.users ON sales.users.id = support.users.id"
        )
        with self.assertRaisesRegex(SqlGlotAdapterError, "ambiguous"):
            sql_to_lineage("SELECT users.id" + join)
        graph = sql_to_lineage("SELECT sales.users.id" + join)
        self.assertEqual(graph["edges"][0]["source"], "sales.users")

    def test_row_count_is_distinct_from_wildcard_expansion(self) -> None:
        with self.assertRaisesRegex(SqlGlotAdapterError, r"COUNT\(\*\).*rows"):
            sql_to_lineage("SELECT id, COUNT(*) AS n FROM orders GROUP BY id")
        with self.assertRaisesRegex(SqlGlotAdapterError, "Row-count"):
            sql_to_lineage("SELECT COUNT(1) AS n FROM orders")
        graph = sql_to_lineage(
            "SELECT COUNT(DISTINCT customer_id) AS n FROM orders "
            "WHERE status = 'paid'; -- trailing comment"
        )
        self.assertEqual([e["sourceField"] for e in graph["edges"]], ["customer_id"])
        self.assertEqual(graph["edges"][0]["transformType"], "aggregate")

    def test_parse_errors_and_invalid_dialects_use_adapter_error(self) -> None:
        for query, dialect in [
            ("SELECT ( FROM orders", None),
            ('SELECT "id FROM orders', None),
            ("SELECT id FROM orders", "not_a_dialect"),
        ]:
            with self.subTest(query=query, dialect=dialect):
                with self.assertRaisesRegex(SqlGlotAdapterError, "SQLGlot"):
                    sql_to_lineage(query, dialect=dialect)

    def test_cli_diagnostic_leaves_existing_output_untouched(self) -> None:
        with TemporaryDirectory() as directory:
            source = Path(directory) / "query.sql"
            output = Path(directory) / "graph.json"
            source.write_text(
                "SELECT x FROM a UNION ALL SELECT x, y FROM b", encoding="utf-8"
            )
            output.write_text("previous result", encoding="utf-8")
            with (
                redirect_stderr(StringIO()) as error,
                redirect_stdout(StringIO()) as out,
            ):
                with self.assertRaises(SystemExit) as exit_status:
                    main([str(source), "--output", str(output)])
            self.assertEqual(exit_status.exception.code, 2)
            self.assertIn("UNION", error.getvalue())
            self.assertEqual(out.getvalue(), "")
            self.assertEqual(output.read_text(encoding="utf-8"), "previous result")

    def test_cli_writes_viewer_json(self) -> None:
        with TemporaryDirectory() as directory:
            root = Path(directory)
            input_path = root / "query.sql"
            output_path = root / "graph.json"
            input_path.write_text("SELECT order_id FROM orders", encoding="utf-8")

            result = main(
                [
                    str(input_path),
                    "--target",
                    "selected_orders",
                    "--output",
                    str(output_path),
                ]
            )

            self.assertEqual(result, 0)
            graph = loads(output_path.read_text(encoding="utf-8"))
            self.assertEqual(graph["nodes"][-1]["id"], "selected_orders")
            self.assertEqual(graph["edges"][0]["sourceField"], "order_id")


if __name__ == "__main__":
    unittest.main()
