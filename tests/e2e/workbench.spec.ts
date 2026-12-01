import { test, expect, type Page } from "@playwright/test";
import type { LineageViewerElement, ViewportTransform } from "../../src/index.js";

async function clickWire(page: Page, selector: string) {
  const path = page.locator("lineage-viewer " + selector);
  await path.scrollIntoViewIfNeeded();
  const point = await path.evaluate((p: SVGPathElement) => {
    const pt = p.getPointAtLength(p.getTotalLength() * 0.55).matrixTransform(p.getScreenCTM()!);
    return { x: pt.x, y: pt.y };
  });
  await page.mouse.click(point.x, point.y);
}
test("field search, explicit flight, wire inspection and upstream asset navigation", async ({
  page,
}) => {
  await page.goto("/site/demo.html?id=column-transform&lang=en");
  const search = page.getByRole("combobox", { name: "Search assets and fields" });
  const viewer = page.locator("lineage-viewer");
  await page.getByText("Display settings", { exact: true }).click();
  await page.getByLabel("Animate selected lineage paths").check();
  await page.getByText("Display settings", { exact: true }).click();
  await page.getByLabel("View mode").selectOption("table");
  await search.fill("absent123");
  await expect(page.getByText("No matching assets or fields")).toBeVisible();
  await search.press("Escape");
  await expect(viewer.locator("[data-search-dimmed]")).toHaveCount(0);
  await page.getByLabel("Data type", { exact: true }).selectOption("bigint");
  await search.fill("amount_cents");
  await search.press("ArrowDown");
  await search.press("ArrowUp");
  await expect(
    page.getByRole("option", { selected: true }).filter({ hasText: "amount_cents" }),
  ).toContainText("raw_payments");
  await search.press("Enter");
  await expect(viewer.locator(".field-row[data-selected]")).toHaveAttribute(
    "data-field-id",
    "amount_cents",
  );
  await expect(viewer.locator(".flow-flier")).toHaveCount(0);
  await page.getByLabel("Highlight").selectOption("downstream");
  await expect(viewer.locator(".flow-flier").first()).toBeVisible();
  await page.getByRole("button", { name: "Fit view", exact: true }).click();
  await clickWire(page, '.edge[data-edge-source-field="amount_cents"]');
  const inspector = page.locator("aside");
  await expect(inspector.getByText("amount_cents / 100.0", { exact: true })).toBeVisible();
  await inspector.getByRole("button", { name: "raw_payments", exact: true }).click();
  await expect(viewer.locator(".node[data-selected]")).toHaveAttribute(
    "data-node-id",
    "raw_payments",
  );
});

test("viewport readout follows the SVG, wheel, API, resize and fullscreen", async ({ page }) => {
  await page.goto("/site/demo.html?id=mixed-lineage&lang=en");
  const viewer = page.locator("lineage-viewer");
  const snapshots = await viewer.evaluateHandle((v: LineageViewerElement) => {
    const values: number[] = [];
    v.addEventListener("lineage-viewport-change", (e) =>
      values.push((e as CustomEvent<ViewportTransform>).detail.scale),
    );
    return values;
  });
  const sync = async () => {
    await expect
      .poll(() =>
        viewer.evaluate((v: LineageViewerElement) => {
          const actual = v
            .shadowRoot!.querySelector<SVGGElement>(".viewport")!
            .transform.baseVal.consolidate()!.matrix.a;
          return [
            Math.round(actual * 100) + "%",
            Math.abs(actual - v.getViewportTransform()!.scale) < 1e-5,
          ];
        }),
      )
      .toEqual([await page.locator(".wb-viewport output").textContent(), true]);
  };
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await sync();
  const before = await page.locator(".wb-viewport output").textContent();
  await viewer.hover();
  await page.mouse.wheel(0, -160);
  await expect(page.locator(".wb-viewport output")).not.toHaveText(before!);
  await sync();
  const width = (await viewer.boundingBox())!.width;
  await page.getByRole("button", { name: "Close inspector", exact: true }).click();
  await expect.poll(async () => (await viewer.boundingBox())!.width).toBeGreaterThan(width);
  await page.getByRole("button", { name: "Fit view", exact: true }).click();
  await sync();
  await page.getByRole("button", { name: "Full screen", exact: true }).click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  await page.getByRole("button", { name: "Exit full screen", exact: true }).click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
  expect((await snapshots.jsonValue()).length).toBeGreaterThan(2);
});

test("Playground inspector and counts stay on last applied valid graph", async ({ page }) => {
  await page.goto("/site/playground.html?demo=column-transform&lang=en");
  await page.getByLabel("Strict mode").check();
  await clickWire(page, '.edge[data-edge-source-field="amount_cents"]');
  await expect(page.locator("aside")).toContainText("amount_cents / 100.0");
  await page.getByLabel("Auto-render").uncheck();
  await page.getByLabel("Lineage JSON editor").fill('{"nodes":[{"label":"bad"}],"edges":[]}');
  const summary = page.locator(".wb-status");
  await expect(summary).toContainText("5 nodes");
  await page.getByRole("button", { name: "Render", exact: true }).click();
  await expect(
    page.getByText("Preview is showing the last successfully parsed JSON."),
  ).toBeVisible();
  await expect(summary).toContainText("5 nodes");
  await expect(page.locator("aside")).toContainText("amount_cents / 100.0");
  await page.getByLabel("Lineage JSON editor").fill('{"nodes":[],"edges":[]}');
  await page.getByRole("button", { name: "Render", exact: true }).click();
  await expect(summary).toContainText("0 nodes");
  await expect(page.locator("aside .inspect-body")).not.toContainText("amount_cents");
});

test("React reference fits the root, searches, shows actual evidence and changes subgraph", async ({
  page,
}) => {
  await page.goto("/examples/production-host-min/?lang=en");
  await expect(page.getByText(/Partial subgraph/)).toBeVisible();
  await page.getByLabel("Search").fill("amount_cents");
  await page.getByRole("button", { name: /Field · raw_orders.amount_cents/ }).click();
  await expect(page.getByTestId("selection-detail")).toContainText("bigint");
  await page.getByRole("button", { name: "Root neighborhood" }).click();
  await expect(page.getByTestId("selection-detail")).toContainText("Order lines");
  await clickWire(page, ".column-edge");
  await expect(page.getByTestId("selection-detail")).toContainText("SUM(amount_cents) / 100");
  await page.getByText("Evidence", { exact: true }).click();
  await expect(page.locator("aside details pre")).toContainText("SUM(amount_cents) / 100");
  await page.getByLabel("Depth").selectOption("2");
  await expect(page.getByText(/Complete synthetic graph/)).toBeVisible();
  await expect(page.locator("lineage-viewer .node")).toHaveCount(3);
});

test("viewport snapshots and subscriptions stay isolated across instances and teardown", async ({
  page,
}) => {
  await page.goto("/site/demo.html?id=basic&lang=en");
  const result = await page.locator("lineage-viewer").evaluate((first: LineageViewerElement) => {
    const other = document.createElement("lineage-viewer") as LineageViewerElement;
    const pending = other.getViewportTransform();
    const changes: number[] = [];
    other.addEventListener("lineage-viewport-change", (ev) =>
      changes.push((ev as CustomEvent<ViewportTransform>).detail.scale),
    );
    other.style.cssText = "width:600px;height:300px";
    other.data = first.data;
    document.body.append(other);
    const before = first.getViewportTransform();
    other.zoomBy(1.2);
    const zoom = other.getViewportTransform()!;
    other.search("orders");
    other.selectNode(other.data!.nodes[0]!.id);
    const observed = changes.at(-1);
    other.destroy();
    other.remove();
    const count = changes.length;
    other.zoomBy(2);
    first.zoomBy(1.5);
    return {
      pending,
      disposed: other.getViewportTransform(),
      isolated: before!.scale !== first.getViewportTransform()!.scale,
      search: first.searchResults,
      selection: first.selectedNodeId,
      observed,
      zoom: zoom.scale,
      unchanged: count === changes.length,
    };
  });
  expect(result).toMatchObject({
    pending: null,
    disposed: null,
    isolated: true,
    search: [],
    selection: null,
    unchanged: true,
  });
  expect(result.observed).toBe(result.zoom);
});

test("Playground imports, formats, minifies, copies and downloads the unapplied editor text", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/site/playground.html?lang=en");
  const editor = page.getByLabel("Lineage JSON editor");
  const source = '{"nodes":[{"id":"local","label":"Local"}],"edges":[]}';
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await page.locator("input[type=file]").setInputFiles({
    name: "local.json",
    mimeType: "application/json",
    buffer: Buffer.from(source),
  });
  await expect(editor).toHaveValue(source);
  await page.getByLabel("Auto-render").uncheck();
  await page.clock.runFor(400);
  await expect(page.locator(".wb-status")).toContainText("4 nodes");
  await page.getByRole("button", { name: "Format", exact: true }).click();
  await expect(editor).toHaveValue(JSON.stringify(JSON.parse(source), null, 2));
  await page.getByRole("button", { name: "Minify", exact: true }).click();
  await expect(editor).toHaveValue(source);
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(source);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download JSON", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("lineage-graph.json");
  await editor.press("Control+Enter");
  await expect(page.locator(".wb-status")).toContainText("1 nodes");
  await page.getByLabel("Demo sample").selectOption("cycles");
  await expect(page.locator(".wb-status")).toContainText("1 nodes");
  await page.getByLabel("Auto-render").check();
  await page.clock.runFor(400);
  await expect(page.locator(".wb-status")).toContainText("7 nodes");
  await expect(page.getByLabel("Show self-loops")).toBeChecked();
});
