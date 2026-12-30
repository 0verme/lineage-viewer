from __future__ import annotations

import unittest

from sqlglot import parse_one

from lineage_viewer_adapter_sqlglot.expressions import Reference, iter_references


def references(sql: str) -> list[Reference]:
    select = parse_one(sql)
    return list(iter_references(select.expressions[0], select))


class ProjectionReferencesTests(unittest.TestCase):
    def test_window_and_filter_contexts_stay_local_to_their_expression(self) -> None:
        refs = references(
            """
            SELECT COALESCE(
              SUM(o.price * o.qty) FILTER (WHERE o.paid AND o.price > 0)
                OVER (PARTITION BY LOWER(o.region), o.account_id
                      ORDER BY o.ts DESC, o.id
                      ROWS BETWEEN 6 PRECEDING AND CURRENT ROW),
              o.base
            ) AS revenue
            FROM orders o
            WHERE o.active ORDER BY o.other
            """
        )
        self.assertEqual(
            [
                (
                    r.column.sql(),
                    r.role,
                    r.clause,
                    r.context.sql() if r.context else None,
                )
                for r in refs
            ],
            [
                ("o.price", "value", "", None),
                ("o.qty", "value", "", None),
                ("o.paid", "filter", "FILTER", "o.paid AND o.price > 0"),
                ("o.price", "filter", "FILTER", "o.paid AND o.price > 0"),
                ("o.region", "partition", "PARTITION BY", "LOWER(o.region)"),
                ("o.account_id", "partition", "PARTITION BY", "o.account_id"),
                ("o.ts", "order", "ORDER BY", "o.ts DESC"),
                ("o.id", "order", "ORDER BY", "o.id"),
                ("o.base", "value", "", None),
            ],
        )

    def test_named_windows_inherit_keys_without_importing_unrelated_windows(
        self,
    ) -> None:
        refs = references(
            """
            SELECT SUM(amount) OVER (history RANGE BETWEEN INTERVAL '7' DAY PRECEDING AND CURRENT ROW)
            FROM orders
            WINDOW by_customer AS (PARTITION BY customer_id),
                   history AS (BY_CUSTOMER ORDER BY created_at),
                   ignored AS (ORDER BY other)
            """
        )
        self.assertEqual(
            [(r.column.name, r.role) for r in refs],
            [
                ("amount", "value"),
                ("customer_id", "partition"),
                ("created_at", "order"),
            ],
        )

    def test_row_functions_do_not_invent_direct_value_dependencies(self) -> None:
        refs = references(
            "SELECT ROW_NUMBER() OVER w FROM t WINDOW w AS (PARTITION BY a ORDER BY b)"
        )
        self.assertEqual(
            [(r.column.name, r.role) for r in refs],
            [("a", "partition"), ("b", "order")],
        )
        self.assertEqual(references("SELECT ROW_NUMBER() OVER () FROM t"), [])
        for aggregate in ("COUNT(*)", "COUNT(1)"):
            refs = references(f"SELECT {aggregate} FILTER (WHERE active) FROM t")
            self.assertEqual(
                [(r.column.name, r.role) for r in refs], [("active", "filter")]
            )

    def test_rejects_missing_duplicate_cyclic_and_overridden_window_keys(self) -> None:
        for sql, reason in [
            ("SELECT SUM(x) OVER w FROM t", "Unknown named window"),
            ("SELECT SUM(x) OVER w FROM t WINDOW w AS (), w AS ()", "Duplicate"),
            ("SELECT SUM(x) OVER w FROM t WINDOW w AS (v), v AS (w)", "Cyclic"),
            (
                "SELECT SUM(x) OVER (w ORDER BY y) FROM t WINDOW w AS (ORDER BY z)",
                "ORDER BY",
            ),
            (
                "SELECT SUM(x) OVER (w PARTITION BY y) FROM t WINDOW w AS (PARTITION BY z)",
                "PARTITION BY",
            ),
        ]:
            with self.subTest(sql=sql), self.assertRaisesRegex(ValueError, reason):
                references(sql)

    def test_rejects_dependencies_that_cannot_be_classified(self) -> None:
        for sql, reason in [
            ("SELECT SUM(x) OVER (ORDER BY ts ROWS n PRECEDING) FROM t", "bounds"),
            (
                "SELECT SUM(x) OVER (PARTITION BY (SELECT y FROM b)) FROM t",
                "Subqueries",
            ),
            (
                "SELECT SUM(x) FILTER (WHERE EXISTS (SELECT 1 FROM b)) FROM t",
                "Subqueries",
            ),
            ("SELECT SUM(SUM(x) OVER (ORDER BY a)) OVER (ORDER BY b) FROM t", "Nested"),
            ("SELECT ARRAY_AGG(x ORDER BY y) FROM t", "aggregate"),
        ]:
            with self.subTest(sql=sql), self.assertRaisesRegex(ValueError, reason):
                references(sql)
