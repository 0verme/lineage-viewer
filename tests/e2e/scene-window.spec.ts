import { expect, test, type Page } from "@playwright/test";
import type { LineageViewerElement } from "../../src/index.js";

// Independent rows of column lineage. Build the fixture in the page so the
// browser exercises a real embedded viewer, without the workbench collapsing layers.
async function grid(page: Page, rows: number, columns: number) {
  await page.goto("/tests/e2e/fixtures/edge-events.html?mode=column");
  const viewer = page.locator("lineage-viewer");
  await viewer.evaluate(
    (v: LineageViewerElement, { rows, columns }) => {
      const nodes = Array.from({ length: rows * columns }, (_, i) => ({
        id: "n" + i,
        label: "Node " + i,
        fields: [{ id: "amount", label: "Metric " + i }],
      }));
      const edges = [];
      for (let i = 1; i < nodes.length; i++) {
        if (i % columns === 0) continue;
        edges.push({
          source: "n" + (i - 1),
          target: "n" + i,
          sourceField: "amount",
          targetField: "amount",
        });
      }
      v.setOptions({ highlightMode: "upstream" });
      v.setData({ nodes, edges });
    },
    { rows, columns },
  );
  await expect(viewer.locator("[data-distant-nodes]").first()).toBeAttached();
  return viewer;
}

test("10k assets stay searchable and retain field state across camera and scope changes", async ({
  page,
}) => {
  const viewer = await grid(page, 100, 100);
  const full = await viewer.evaluate((v: LineageViewerElement) => {
    v.setOptions({ semanticZoom: true });
    const graph = v.data!;
    return {
      nodes: graph.nodes.length,
      edges: graph.edges.length,
      overview: v.getSceneOverview()!.nodes.length,
      elements: v.shadowRoot!.querySelectorAll("*").length,
      hits: v.search("Metric 9999"),
    };
  });
  const anchor = { nodeId: "n9999", fieldId: "amount" };
  expect(full).toMatchObject({
    nodes: 10_000,
    edges: 9900,
    overview: 10_000,
    hits: [{ kind: "field", ...anchor }],
  });
  expect(full.elements).toBeLessThan(150);
  await expect(viewer.locator('[data-distant-nodes="match"]')).toHaveCount(1);
  const target = viewer.locator('[data-node-id="n9999"]');
  const field = target.locator(".field-row[data-selected][data-search-match]");
  const before = await viewer.evaluate((v: LineageViewerElement, { nodeId, fieldId }) => {
    v.selectField(nodeId, fieldId);
    v.focusField(nodeId, fieldId);
    return v.getViewportTransform();
  }, anchor);
  await expect(field.locator(".field-name")).toHaveText("Metric 9999");
  await expect(field).toBeInViewport();
  expect(await viewer.locator(".node").count()).toBeLessThan(100);
  await viewer.evaluate((v: LineageViewerElement) => v.focusNode("n0"));
  await expect(target).toHaveCount(0);
  await expect(viewer.locator('[data-node-id="n0"][data-search-dimmed]')).toBeInViewport();
  await viewer.evaluate((v: LineageViewerElement) => v.focusField("n9999", "amount"));
  await expect(field).toBeInViewport();
  await expect(
    viewer.locator('.column-edge[data-edge-target="n9999"][data-highlighted]'),
  ).toHaveCount(1);
  await viewer.evaluate(
    (v: LineageViewerElement, end) =>
      v.setLineageScope({ ...end, direction: "upstream", depth: 2 }),
    anchor,
  );
  await expect(viewer.locator(".node")).toHaveCount(3);
  await expect(viewer.locator(".column-edge")).toHaveCount(2);
  const restored = await viewer.evaluate((v: LineageViewerElement) => {
    v.setLineageScope(null);
    return {
      viewport: v.getViewportTransform(),
      nodes: v.getSceneOverview()!.nodes.length,
      selected: v.selectedField,
    };
  });
  expect(restored).toEqual({ viewport: before, nodes: 10_000, selected: anchor });
  await expect(field).toBeInViewport();
  await viewer.evaluate((v: LineageViewerElement) => v.fitView());
  await expect(viewer.locator('[data-distant-nodes="selected"]')).toHaveCount(1);
  await expect(viewer.locator(".node")).toHaveCount(0);
});

test("focusField reveals a distant row with the default semanticZoom setting", async ({ page }) => {
  const viewer = await grid(page, 32, 32);
  const state = await viewer.evaluate((v: LineageViewerElement) => {
    v.focusField("n532", "amount");
    return { semanticZoom: v.options.semanticZoom, selection: v.selectedField };
  });
  expect(state).toEqual({ semanticZoom: false, selection: null });
  const field = viewer.locator('[data-node-id="n532"] .field-name');
  await expect(field).toHaveText("Metric 532");
  await expect(field).toBeInViewport();
});

test("10k fan-out keeps readable cards and can inspect one wire without mounting all of them", async ({
  page,
}) => {
  await page.goto("/tests/e2e/fixtures/edge-events.html");
  const viewer = page.locator("lineage-viewer");
  const result = await viewer.evaluate((v: LineageViewerElement) => {
    const nodes = Array.from({ length: 10_000 }, (_, i) => ({ id: "n" + i, label: "Node " + i }));
    const edges = nodes.slice(1).map(({ id }) => ({ source: "n0", target: id, id: "to-" + id }));
    v.setData({ nodes, edges });
    v.fitNodes(["n0"], { minScale: 1, maxScale: 1 });
    v.inspectEdgeById("to-n10");
    return {
      scale: v.getViewportTransform()!.scale,
      elements: v.shadowRoot!.querySelectorAll("*").length,
    };
  });
  expect(result.scale).toBe(1);
  expect(result.elements).toBeLessThan(1000);
  await expect(viewer.locator('[data-node-id="n0"] .node-title')).toBeInViewport();
  const wire = viewer.locator(".edge[data-inspected]");
  await expect(wire).toHaveAttribute("data-edge-target", "n10");
  await expect(wire).toBeInViewport();
  await viewer.evaluate((v: LineageViewerElement) => v.inspectEdgeById(null));
  await expect(wire).toHaveCount(0);
});

test("clicking a batched outline selects and zooms into the intended card", async ({ page }) => {
  const viewer = await grid(page, 32, 32);
  const point = await viewer.evaluate((v: LineageViewerElement) => {
    const node = v.getSceneOverview()!.nodes.find((n) => n.id === "n532")!;
    const path = v.shadowRoot!.querySelector<SVGPathElement>("[data-distant-nodes]")!;
    const screen = new DOMPoint(node.x + node.width / 2, node.y + node.height / 2).matrixTransform(
      path.getScreenCTM()!,
    );
    return { x: screen.x, y: screen.y };
  });
  await page.mouse.click(point.x, point.y);
  await expect(viewer.locator(".node[data-selected]")).toHaveAttribute("data-node-id", "n532");
  await expect(viewer.locator(".node[data-selected] .field-name")).toHaveText("Metric 532");
  await expect(viewer.locator("[data-distant-nodes]")).toHaveCount(0);
  expect(await viewer.evaluate((v: LineageViewerElement) => v.getViewportTransform()!.scale)).toBe(
    1,
  );
});

test("scene SVG includes offscreen names and connections without remounting the viewport", async ({
  page,
}) => {
  const viewer = await grid(page, 40, 25);
  const result = await viewer.evaluate(async (v: LineageViewerElement) => {
    v.fitNodes(["n0"], { maxScale: 1 });
    const root = v.shadowRoot!;
    const origin = root.querySelector('[data-node-id="n0"]');
    const offscreen = !root.querySelector('[data-node-id="n999"]');
    const source = await (await v.exportSvg({ scope: "scene" })).text();
    const svg = new DOMParser().parseFromString(source, "image/svg+xml");
    const names = new Set(Array.from(svg.querySelectorAll("text"), (label) => label.textContent));
    return {
      offscreen,
      retained: origin !== null && origin === root.querySelector('[data-node-id="n0"]'),
      allNodes: v.data!.nodes.every((n) => names.has(n.label)),
      lastField: names.has("Metric 999"),
      connections: svg.querySelectorAll("path[marker-end]").length,
    };
  });
  expect(result).toEqual({
    offscreen: true,
    retained: true,
    allNodes: true,
    lastField: true,
    connections: 960,
  });
});
