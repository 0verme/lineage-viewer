import { expect, test, type Page } from "@playwright/test";
import type { LineageViewerElement } from "../../src/index.js";

const role = (page: Page, name: string) =>
  page.getByRole("group", { name: "Field role" }).getByRole("button", { name, exact: true });

async function search(page: Page, field: string) {
  const input = page.getByRole("combobox", { name: "Search assets and fields" });
  await input.fill(field);
  await input.press("Enter");
}

test("SQL roles reconcile the canvas, evidence, selected field and scoped export", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/site/demo.html?id=sql-running-balance&lang=en");
  const host = page.locator("lineage-viewer");
  const details = page.locator(".inspect-body");
  const cards = details.locator(".sql-fact");
  const source = await page.locator(".wb-aux pre").textContent();
  await expect(host.locator(".column-edge")).toHaveCount(8);
  await expect(cards).toHaveCount(8);
  await expect(cards.filter({ hasText: "paid.net = -amount" })).toContainText("Branch 2");
  await role(page, "Filter").click();
  await expect(role(page, "Filter")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".wb-status")).toContainText("2 / 8 edges");
  await expect(host.locator(".column-edge")).toHaveCount(2);
  await expect(cards).toHaveCount(2);
  await expect(cards.locator("pre")).toHaveText(["WHERE status = 'paid'", "WHERE approved = TRUE"]);
  await expect(details).toContainText("Upstream · 2 / 8");
  await expect(details).not.toContainText("PARTITION BY");
  const point = await host
    .locator('.column-edge[data-edge-source-field="status"]')
    .evaluate((path: SVGPathElement) => {
      const mid = path
        .getPointAtLength(path.getTotalLength() / 2)
        .matrixTransform(path.getScreenCTM()!);
      return { x: mid.x, y: mid.y };
    });
  await page.mouse.click(point.x, point.y);
  await expect(cards).toHaveCount(1);
  await expect(details).toContainText("sql:customer_balance:1:7");
  await expect(cards).toContainText("WHERE status = 'paid'");
  await role(page, "Partition").click();
  await expect(cards.locator("pre")).toHaveText([
    "PARTITION BY customer_id",
    "PARTITION BY customer_id",
  ]);
  await page.getByRole("button", { name: "Trace sources" }).click();
  await role(page, "Order").click();
  await expect(details).toContainText("paid.ts = refunded_at");
  await expect(page.getByLabel("Analysis scope")).toHaveValue("upstream");
  expect(
    await host.evaluate(async (v: LineageViewerElement) => {
      const svg = await (await v.exportSvg({ scope: "local" })).text();
      return {
        edges: new DOMParser()
          .parseFromString(svg, "image/svg+xml")
          .querySelectorAll("path[marker-end]").length,
        selected: v.selectedField,
        scope: v.getLineageScope(),
      };
    }),
  ).toMatchObject({
    edges: 2,
    selected: { nodeId: "customer_balance", fieldId: "running_net" },
    scope: { fieldId: "running_net", direction: "upstream", depth: 2 },
  });
  await role(page, "All").click();
  await expect(host.locator(".column-edge")).toHaveCount(8);
  await expect(cards).toHaveCount(8);
  const refund = cards.filter({ hasText: "paid.net = -amount" });
  await refund.getByRole("button", { name: "Locate this connection" }).click();
  await expect(host.locator(".column-edge[data-inspected]")).toHaveAttribute(
    "data-edge-source",
    "refunds",
  );
  await expect(cards).toHaveCount(8);
  await expect(refund).toContainText("Branch 2");
  expect(await page.locator(".wb-aux pre").textContent()).toBe(source);
});

test("Playground projects metadata-only dependencies without changing the source or accepting an invalid edit", async ({
  page,
}) => {
  await page.goto("/site/playground.html?demo=sql-running-balance&lang=en");
  const host = page.locator("lineage-viewer");
  const editor = page.getByLabel("Lineage JSON editor");
  const render = page.getByRole("button", { name: "Render", exact: true });
  await expect(page.locator(".sql-fact")).toHaveCount(8);
  await page.getByLabel("Auto-render").uncheck();
  await page.getByLabel("Strict mode").check();
  const source = JSON.stringify({
    nodes: [
      { id: "orders", label: "Orders", fields: [{ id: "amount" }] },
      {
        id: "summary",
        label: "Summary",
        fields: [
          {
            id: "revenue",
            metadata: {
              sqlglot: {
                dependencies: [
                  {
                    source: "orders",
                    sourceField: "status",
                    role: "filter",
                    clause: "WHERE",
                    expression: "status <> '<br>'",
                  },
                  {
                    source: "orders",
                    sourceField: "account",
                    role: "join",
                    clause: "ON",
                    expression: "account = id",
                  },
                  { source: "orders", role: "rows", expression: "COUNT(*)" },
                ],
              },
            },
          },
        ],
      },
    ],
    edges: [{ source: "orders", sourceField: "amount", target: "summary", targetField: "revenue" }],
  });
  await editor.fill(source);
  await render.click();
  await expect(role(page, "Value")).toHaveAttribute("aria-pressed", "true");
  await expect(host.locator(".column-edge")).toHaveCount(1);
  await search(page, "revenue");
  await role(page, "Filter").click();
  await expect(page.locator(".sql-fact")).toContainText("WHERE status <> '<br>'");
  await expect(host.locator('.field-row[data-field-id="status"]')).toHaveCount(1);
  await role(page, "Join").click();
  await expect(page.locator(".sql-fact")).toContainText("ON account = id");
  await role(page, "All").click();
  await expect(host.locator(".column-edge")).toHaveCount(3);
  await expect(page.locator(".sql-fact")).toHaveCount(4);
  await expect(page.locator('.sql-fact[data-role="rows"]')).toContainText("COUNT(*)");
  expect(await host.evaluate((v: LineageViewerElement) => v.getDiagnostics())).toEqual([]);
  expect(await editor.inputValue()).toEqual(source);
  await editor.fill("{");
  await render.click();
  await expect(role(page, "All")).toHaveAttribute("aria-pressed", "true");
  await expect(host.locator(".column-edge")).toHaveCount(3);
  await role(page, "Value").click();
  await expect(host.locator('.field-row[data-field-id="status"]')).toHaveCount(0);
  await editor.fill('{"nodes":[{"id":"other","label":"other"}],"edges":[]}');
  await render.click();
  await expect(page.locator(".wb-roles")).toBeHidden();
  await expect(page.locator(".sql-fact")).toHaveCount(0);
});

test("layer navigation and field search keep the full two-hop path in view", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/site/demo.html?id=large-graph&lang=en");
  const host = page.locator("lineage-viewer");
  const layers = page.locator(".wb-layer-strip button");
  await expect(layers).toHaveCount(10);
  await expect(layers.first()).toHaveAccessibleName("L1 · 24 assets · 200 fields");
  await layers.nth(2).click();
  const input = page.getByLabel("Search this layer");
  await input.fill("model_049");
  await expect(page.locator(".wb-layer-results button")).toHaveCount(1);
  await input.press("Enter");
  await expect(layers.nth(2)).toHaveAttribute("aria-current", "true");
  await expect(page.locator(".wb-layer-panel")).toBeHidden();
  expect(
    await host.evaluate((v: LineageViewerElement) => v.getViewportTransform()!.scale),
  ).toBeGreaterThanOrEqual(1);
  await search(page, "net_revenue_30d");
  await expect(host.locator(".node")).toHaveCount(3);
  await expect(host.locator(".field-row")).toHaveCount(3);
  await expect(page.getByLabel("Analysis scope")).toHaveValue("downstream");
  await expect(page.locator(".inspect-body")).toContainText("Downstream · 2 / 9");
  const canvas = await host.boundingBox();
  for (const row of await host.locator(".field-row foreignObject").all()) {
    const bounds = await row.boundingBox();
    expect(bounds!.x).toBeGreaterThan(canvas!.x);
    expect(bounds!.x + bounds!.width).toBeLessThan(canvas!.x + canvas!.width);
  }
  await page.getByRole("button", { name: "1 hop" }).click();
  await expect(host.locator(".node")).toHaveCount(2);
  await expect(page.locator(".inspect-body")).toContainText("Downstream · 1 / 9");
  await page.getByRole("button", { name: "2 hops" }).click();
  await expect(host.locator(".node")).toHaveCount(3);
  await page.getByRole("button", { name: "Return to full graph" }).click();
  await expect(host.locator(".node")).toHaveCount(240);
  await expect(page.getByLabel("Field density")).toHaveValue("collapsed");
  await expect(page.locator(".wb-scope-range")).toBeHidden();
  await expect(host.locator(".field-row[data-selected]")).toHaveCount(1);
});

test("narrow layouts keep role choices and the focused field clear of the inspector", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/site/demo.html?id=sql-running-balance&lang=en");
  const bar = page.locator(".wb-roles");
  await expect(role(page, "Order")).toBeInViewport();
  expect(await bar.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await role(page, "Order").click();
  await expect(page.locator("lineage-viewer .column-edge")).toHaveCount(2);
  await page.goto("/site/demo.html?id=large-graph&lang=en");
  await page.getByLabel("Highlight").selectOption("upstream");
  await search(page, "net_revenue_30d");
  await expect(page.getByLabel("Analysis scope")).toHaveValue("upstream");
  const row = page.locator("lineage-viewer .field-row[data-selected] foreignObject");
  await expect(row).toBeInViewport({ ratio: 0.99 });
  const inspector = await page.locator(".wb-inspector").boundingBox();
  const canvas = await page.locator("lineage-viewer").boundingBox();
  expect(canvas!.y + canvas!.height).toBeLessThanOrEqual(inspector!.y + 1);
  const bounds = await row.boundingBox();
  expect(bounds!.y + bounds!.height).toBeLessThan(inspector!.y);
});
