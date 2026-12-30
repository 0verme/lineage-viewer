import { expect, test, type Page } from "@playwright/test";
import type { LineageViewerElement } from "../../src/index.js";

const warehouse = "/site/demo.html?id=warehouse-10k&lang=en";
const viewer = (page: Page) => page.locator("lineage-viewer");
const cards = (page: Page) =>
  viewer(page).evaluate((v: LineageViewerElement) => v.getSceneOverview()!.nodes.length);
const tool = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
async function find(page: Page, value: string) {
  const input = page.getByRole("combobox", { name: "Search assets and fields" });
  await input.fill(value);
  await input.press("Enter");
}

test("layer cards reveal batches, preserve the projection during a field trace and expand all", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(warehouse);
  const host = viewer(page);
  const status = page.locator(".wb-status");
  await expect(status).toContainText("10000 folded assets");
  await expect(host.locator(".node")).toHaveCount(10);
  await expect(host.locator(".edge")).toHaveCount(9);
  await expect(host.locator(".column-edge")).toHaveCount(0);
  await host.locator(".node").first().click();
  await expect(host.locator(".node")).toHaveCount(14);
  await expect(status).toContainText("9996 folded assets");
  await expect(status).not.toContainText("workbench:layer:");
  const camera = () => host.evaluate((v: LineageViewerElement) => v.getViewportTransform()!.scale);
  const scale = await camera();
  await find(page, "paid_cents");
  await expect(status).toContainText("Visible 3 / 10000");
  await expect(host.locator(".column-edge")).toHaveCount(2);
  await expect(host.locator(".field-row[data-selected]")).toHaveAttribute(
    "data-field-id",
    "paid_cents",
  );
  await expect(host.locator('[data-node-id="daily_0501"]')).toBeVisible();
  await expect(page.locator(".inspect-body")).toContainText("paid_cents / 100.0");
  await tool(page, "1 hop").click();
  await expect(host.locator(".node")).toHaveCount(2);
  await tool(page, "2 hops").click();
  await expect(host.locator(".node")).toHaveCount(3);
  await tool(page, "Return to full graph").click();
  await expect(host.locator(".node")).toHaveCount(14);
  expect(await camera()).toBeCloseTo(scale);
  await tool(page, "Expand all").click();
  expect(await cards(page)).toBe(10000);
  expect(await camera()).toBeGreaterThanOrEqual(1);
  expect(await host.locator(".node").count()).toBeLessThan(120);
  await tool(page, "Collapse all").click();
  await expect(host.locator(".node")).toHaveCount(10);
  await page.locator(".wb-layer-strip button").first().click();
  await tool(page, "Expand layer").click();
  expect(await cards(page)).toBe(1009);
  await page.locator(".wb-layer-strip button").first().click();
  await tool(page, "Collapse layer").click();
  expect(await cards(page)).toBe(10);
});

test("the layer index opens a single hidden asset and exposes the field-only links", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(warehouse);
  const host = viewer(page);
  await page.getByLabel("View mode").selectOption("column");
  await expect(host.locator(".edge")).toHaveCount(9);
  await page.locator(".wb-layer-strip button").first().click();
  const input = page.getByLabel("Search this layer");
  await input.fill("orders_0501");
  await input.press("Enter");
  await expect(host.locator('[data-node-id="orders_0501"]')).toBeInViewport();
  await expect(page.locator(".wb-status")).toContainText("9999 folded assets");
  await expect(page.locator(".inspect-body")).toContainText("orders_0501");
  await tool(page, "Trace paid_cents").click();
  await expect(host.locator(".column-edge")).toHaveCount(2);
  await expect(page.locator(".field-row[data-selected] foreignObject")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("Playground projects the original input, resets folds on replacement and retains diagnostics", async ({
  page,
}) => {
  await page.goto("/site/playground.html?demo=large-graph&lang=en");
  const editor = page.getByLabel("Lineage JSON editor");
  const original = await editor.inputValue();
  await tool(page, "Collapse all").click();
  expect(await cards(page)).toBe(10);
  await find(page, "net_revenue_30d");
  await expect(viewer(page).locator(".column-edge")).toHaveCount(2);
  expect(await editor.inputValue()).toBe(original);
  await page.getByLabel("Auto-render").uncheck();
  await editor.fill("{");
  await tool(page, "Render").click();
  await expect(page.locator("#parse-status")).toContainText("JSON parse error");
  expect(await cards(page)).toBe(3);
  await editor.fill('{"nodes":[{"id":"a","label":"A"}],"edges":[]}');
  await tool(page, "Render").click();
  await expect(page.locator(".wb-layers")).toBeHidden();
  await expect(page.locator(".wb-scope-range")).toBeHidden();
  expect(await cards(page)).toBe(1);
});
