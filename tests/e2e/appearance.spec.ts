import { expect, test } from "@playwright/test";
import type { LineageViewerElement } from "../../src/index.js";

test("portal appearance uses the native scene, selection and export pipeline", async ({ page }) => {
  await page.goto("/examples/appearance/");
  const viewer = page.locator("lineage-viewer");
  const focus = viewer.locator('[data-node-id="sales"]');
  await expect(viewer.locator('[part="node"]')).toHaveCount(9);
  await expect(viewer.locator(".edge")).toHaveCount(10);
  await expect(focus.locator('[part="node-badge"]')).toHaveText("当前");
  await expect(focus.locator('[part="node-port"]')).toHaveCount(2);
  await expect(viewer.locator('[data-edge-target="push"]')).toHaveAttribute(
    "stroke-dasharray",
    "5 4",
  );
  const state = await viewer.evaluate(async (el) => {
    const v = el as LineageViewerElement;
    const items = v.getSceneOverview()!.nodes;
    const focus = items.find((n) => n.id === "sales")!;
    const column = items.filter((n) => ["gmv", "net", "count", "push"].includes(n.id));
    const bounds = [
      Math.min(...column.map((n) => n.y)),
      Math.max(...column.map((n) => n.y + n.height)),
    ];
    const svg = await (await v.exportSvg({ scope: "scene" })).text();
    const png = await v.exportPng({ scope: "scene" });
    return {
      y: focus.y + focus.height / 2,
      center: (bounds[0]! + bounds[1]!) / 2,
      svg,
      png: png.type,
      size: png.size,
    };
  });
  expect(state.y).toBeCloseTo(state.center);
  expect(state.svg).toContain("当前");
  expect(state.svg).toContain("业务指标");
  expect(state.svg).toContain("#de851e");
  expect(state.svg).toContain("stroke-dasharray");
  expect(state.svg).not.toContain("foreignObject");
  expect(state.png).toBe("image/png");
  expect(state.size).toBeGreaterThan(500);
  await page.locator("#native").click();
  await expect(
    viewer.locator('[part="node-badge"],[part="node-port"],.edge[stroke-dasharray]'),
  ).toHaveCount(0);
  await page.locator("#portal").click();
  await page.locator("#column").click();
  await expect(viewer.locator(".column-edge")).toHaveCount(5);
  await expect(viewer.locator('[part="node-port"]')).toHaveCount(0);
  await focus.locator(".field-name").click();
  await expect(focus.locator(".field-row[data-selected]")).toHaveCount(1);
  for (const direction of ["TB", "BT", "RL", "LR"]) {
    await page.locator("#direction").selectOption(direction);
    await expect(focus.locator(".field-row[data-selected]")).toHaveCount(1);
  }
});

test("changing only appearance preserves focus, camera, inspection and native hit testing", async ({
  page,
}) => {
  await page.goto("/tests/e2e/fixtures/edge-events.html");
  const viewer = page.locator("lineage-viewer");
  await expect(viewer.locator(".node")).toHaveCount(2);
  const state = await viewer.evaluate((el) => {
    const v = el as LineageViewerElement;
    v.selectNode("a");
    v.zoomBy(0.89);
    v.inspectEdgeById("table");
    const before = v.getViewportTransform();
    v.setOptions({
      portStyle: "circle",
      nodeRenderer: (node) => ({ badge: node.id, accent: "#2a84cc" }),
      edgeStyle: () => ({ color: "#537ce2", width: 2, dashed: true }),
    });
    return { before, after: v.getViewportTransform(), id: v.selectedNodeId };
  });
  expect(state.before).toEqual(state.after);
  expect(state.id).toBe("a");
  await expect(viewer.locator(".edge[data-inspected]")).toHaveCount(1);
  await viewer.evaluate((el) => {
    const v = el as LineageViewerElement;
    v.clearSelection();
    v.inspectEdgeById(null);
  });
  const edge = viewer.locator(".edge");
  await expect(edge).toHaveCSS("stroke", "rgb(83, 124, 226)");
  await expect(edge).toHaveCSS("stroke-width", "2px");
  const point = await edge.evaluate((el) => {
    const path = el as SVGPathElement;
    const p = path
      .getPointAtLength(path.getTotalLength() / 2)
      .matrixTransform(path.getScreenCTM()!);
    return { x: p.x, y: p.y };
  });
  await page.mouse.click(point.x, point.y);
  await expect(viewer.locator(".edge[data-inspected]")).toHaveCount(1);
  await viewer.evaluate((el) =>
    (el as LineageViewerElement).setOptions({
      edgeStyle: null,
      nodeRenderer: null,
      portStyle: "none",
    }),
  );
  await expect(viewer.locator(".edge[stroke-dasharray],.node-port,.node-badge")).toHaveCount(0);
  expect(await edge.evaluate((el) => (el as SVGElement).style.getPropertyValue("--wire"))).toBe("");
});
