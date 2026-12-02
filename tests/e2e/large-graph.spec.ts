import { test, expect } from "@playwright/test";
import type { LineageViewerElement } from "../../src/index.js";

test("search reveals a wide field, limits its trace, stops and replays, expands and restores the full graph", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1024 });
  await page.goto("/site/demo.html?id=large-graph&lang=en");
  const host = page.locator("lineage-viewer");
  await expect(host.locator(".node")).toHaveCount(240);
  await expect(host.locator(".field-row")).toHaveCount(0);
  const search = page.getByRole("combobox", { name: "Search assets and fields" });
  await search.fill("net_revenue_30d");
  await search.press("Enter");
  const row = host.locator(".field-row[data-selected]");
  await expect(row).toHaveAttribute("data-field-id", "net_revenue_30d");
  await page.getByLabel("Field density").selectOption("related");
  const saved = await host.evaluate((v: LineageViewerElement) => v.getViewportTransform());
  await page.getByLabel("Analysis scope").selectOption("downstream");
  await expect(host.locator(".node")).toHaveCount(3);
  await expect(host.locator(".column-edge")).toHaveCount(2);
  await expect(page.locator(".wb-status")).toContainText("Visible 3 / 240");
  await page.getByRole("button", { name: "Replay trace" }).click();
  await expect(host.locator(".flow-flier")).toHaveCount(1);
  await page.getByRole("button", { name: "Stop trace" }).click();
  await expect(page.locator(".wb-status")).toContainText("Flight stopped");
  await expect(host.locator(".edge[data-highlighted]")).toHaveCount(2);
  await page.getByRole("button", { name: "Replay trace" }).click();
  await expect(page.locator(".wb-status")).toContainText("Flight complete", { timeout: 5000 });
  await page.getByRole("button", { name: "Expand fields", exact: true }).click();
  await expect(host.locator('[data-node-id="model_001"] .field-row')).toHaveCount(200);
  await expect(row).toHaveCount(1);
  await page.getByLabel("Analysis scope").selectOption("full");
  await expect(host.locator(".node")).toHaveCount(240);
  const restored = await host.evaluate((v: LineageViewerElement) => v.getViewportTransform());
  expect(restored).not.toEqual(saved);
  await host.evaluate((v: LineageViewerElement) => v.fitView());
  expect(await host.evaluate((v: LineageViewerElement) => v.getViewportTransform())).toEqual(
    restored,
  );
  await expect(row).toHaveCount(1);
});

test("semantic zoom leaves scene identity intact and MiniMap drags in scene coordinates", async ({
  page,
}) => {
  await page.goto("/site/demo.html?id=large-graph&lang=en");
  const host = page.locator("lineage-viewer");
  const unchanged = await host.evaluate((v: LineageViewerElement) => {
    const overview = v.getSceneOverview(),
      node = v.shadowRoot!.querySelector(".node");
    v.zoomBy(10);
    return overview === v.getSceneOverview() && node === v.shadowRoot!.querySelector(".node");
  });
  expect(unchanged).toBe(true);
  await expect(host.locator("svg").first()).toHaveAttribute("data-detail", "near");
  const frame = page.locator(".map-frame"),
    map = page.locator(".wb-map svg");
  const start = await frame.evaluate((r: SVGRectElement) => {
    const p = new DOMPoint(
      r.x.baseVal.value + r.width.baseVal.value / 2,
      r.y.baseVal.value + r.height.baseVal.value / 2,
    ).matrixTransform(r.getScreenCTM()!);
    return { x: p.x, y: p.y };
  });
  const before = await host.evaluate((v: LineageViewerElement) => v.getViewportTransform()!);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 15, start.y + 8, { steps: 4 });
  await page.mouse.up();
  const after = await host.evaluate((v: LineageViewerElement) => v.getViewportTransform()!);
  expect(after.scale).toBe(before.scale);
  expect(after.translateX).toBeLessThan(before.translateX);
  expect(Number(await frame.getAttribute("x"))).toBeCloseTo(-after.translateX / after.scale);
  await map.click({ position: { x: 30, y: 45 } });
  expect(await host.evaluate((v: LineageViewerElement) => v.getViewportTransform())).not.toEqual(
    after,
  );
  await page.locator(".wb-map summary").click();
  await expect(map).toBeHidden();
});

test("folding uses real shared ports in all four directions and invalidates a playing path", async ({
  page,
}) => {
  await page.goto("/site/demo.html?id=wide-revenue&lang=en");
  const host = page.locator("lineage-viewer");
  for (const direction of ["LR", "RL", "TB", "BT"] as const) {
    const check = await host.evaluate((v: LineageViewerElement, direction) => {
      v.setOptions({ direction, fieldDensity: "related", highlightMode: "downstream" });
      v.selectField("ods_order_events", "net_revenue_30d");
      v.setNodeFieldDensity("dwd_sales", "all");
      v.replayFlowAnimation();
      const root = v.shadowRoot!;
      const selector =
        '.edge[data-edge-source="ods_order_events"][data-edge-source-field="net_revenue_30d"]';
      const path = root.querySelector<SVGPathElement>(selector)!;
      const old = path.getAttribute("d");
      v.setNodeFieldDensity("dwd_sales", "collapsed");
      const n = v.getSceneOverview()!.nodes.find((n) => n.id === "dwd_sales")!;
      const end = path.getPointAtLength(path.getTotalLength());
      const result = {
        x: end.x,
        y: end.y,
        expectedX: n.x + (direction === "LR" || direction === "TB" ? 0 : n.width),
        expectedY: n.y + n.height - 14,
        stopped: !root.querySelector(".flow-flier"),
        changed: path.getAttribute("d") !== old,
        field: v.selectedField?.fieldId,
      };
      v.setNodeFieldDensity("dwd_sales", null);
      return result;
    }, direction);
    expect(check.x).toBeCloseTo(check.expectedX);
    expect(check.y).toBeCloseTo(check.expectedY);
    expect(check).toMatchObject({ stopped: true, changed: true, field: "net_revenue_30d" });
  }
});

test("oversize flight reports the path limit, retains every highlighted edge and replays locally", async ({
  page,
}) => {
  await page.goto("/site/demo.html?id=large-graph&lang=en");
  const host = page.locator("lineage-viewer");
  await host.evaluate((v: LineageViewerElement) => v.selectNode("model_002"));
  await expect(page.locator(".wb-status")).toContainText("Static trace · path limit");
  const all = await host.locator(".edge[data-highlighted]").count();
  expect(all).toBeGreaterThan(48);
  await expect(host.locator(".flow-flier")).toHaveCount(0);
  await page.getByLabel("Analysis scope").selectOption("downstream");
  await page.getByRole("button", { name: "Replay trace" }).click();
  await expect(host.locator(".flow-flier").first()).toBeVisible();
  await page.getByLabel("Analysis scope").selectOption("full");
  await expect(host.locator(".edge[data-highlighted]")).toHaveCount(all);
  await expect(host.locator(".flow-flier")).toHaveCount(0);
});
