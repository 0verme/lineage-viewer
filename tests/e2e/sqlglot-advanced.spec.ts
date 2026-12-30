import { expect, test } from "@playwright/test";
import type { LineageViewerElement } from "../../src/index.js";

test("SQLGlot separates value, window and filter inputs to one running balance", async ({
  page,
}) => {
  await page.goto("/examples/sqlglot-adapter/");
  const viewer = page.locator("lineage-viewer");
  const example = page.getByRole("combobox", { name: "Example" });
  const roles = page.getByRole("group", { name: "Field role" });
  const evidence = page.locator(".evidence");
  const edges = viewer.locator(".column-edge");
  await expect(edges).toHaveCount(2);
  await expect(roles).toBeHidden();

  await example.selectOption("advanced");
  await expect(page.locator("[data-sql]")).toContainText("UNION ALL");
  await expect(edges).toHaveCount(8);
  await expect(viewer.locator('[data-edge-target-field="running_net"]')).toHaveCount(8);
  expect(
    await viewer.evaluate((el: LineageViewerElement) => ({
      mode: el.options.validationMode,
      diagnostics: el.getDiagnostics(),
      dependencies: el.data?.edges.filter((edge) => edge.type === "dependency").length,
    })),
  ).toEqual({ mode: "strict", diagnostics: [], dependencies: 6 });

  for (const [role, label, first, second] of [
    ["Value", "aggregate", "paid.net = amount", "paid.net = -amount"],
    ["Partition", "partition", "PARTITION BY customer_id", "refunds.customer_id"],
    ["Order", "order", "ORDER BY ts", "refunds.refunded_at"],
    ["Filter", "filter", "WHERE status = 'paid'", "WHERE approved = TRUE"],
  ] as const) {
    const button = roles.getByRole("button", { name: role });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(edges).toHaveCount(2);
    await expect(viewer.locator(".edge-label")).toHaveText([label, label]);
    await expect(evidence).toContainText(first);
    await expect(evidence).toContainText(second);
  }

  await page.setViewportSize({ width: 360, height: 780 });
  await roles.getByRole("button", { name: "All" }).click();
  await expect(edges).toHaveCount(8);
  await expect(evidence).toContainText("Solid lines");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await example.selectOption("basic");
  await expect(roles).toBeHidden();
  await expect(evidence).toBeEmpty();
  await expect(edges).toHaveCount(2);
});
