import { expect, test, type Locator, type Page } from "@playwright/test";
import type { LineageEdgeClickEventDetail, LineageViewerElement } from "../../src/index.js";

const fixture = "/tests/e2e/fixtures/edge-events.html";

function pointOn(path: Locator, fraction = 0.5, offset = 0) {
  return path.evaluate(
    (el, { fraction, offset }) => {
      const edge = el as SVGPathElement;
      const length = edge.getTotalLength() * fraction;
      const p = edge.getPointAtLength(length);
      const next = edge.getPointAtLength(length + 1);
      const dx = next.x - p.x;
      const dy = next.y - p.y;
      const norm = Math.hypot(dx, dy);
      const screen = new DOMPoint(
        p.x - (offset * dy) / norm,
        p.y + (offset * dx) / norm,
      ).matrixTransform(edge.getScreenCTM()!);
      return { x: screen.x, y: screen.y };
    },
    { fraction, offset },
  );
}

function records(page: Page) {
  return page.evaluate(() => {
    const { edges, callbacks } = window as unknown as {
      edges: LineageEdgeClickEventDetail[];
      callbacks: LineageEdgeClickEventDetail[];
    };
    return { edges, callbacks };
  });
}

for (const [mode, direction, theme, consumer] of [
  ["table", "LR", "light", ""],
  ["column", "RL", "dark", "&reverse"],
  ["mixed", "TB", "light", "&react"],
  ["mixed", "BT", "dark", "&reverse"],
] as const) {
  test(`${mode} / ${direction} / ${theme} reports each endpoint once`, async ({ page }) => {
    await page.goto(`${fixture}?mode=${mode}&direction=${direction}&theme=${theme}${consumer}`);
    await expect(page.locator("svg")).toHaveCSS("color-scheme", theme);
    const reverse = consumer.includes("reverse");
    const source = reverse ? "b" : "a";
    const target = reverse ? "a" : "b";
    const paths = page.locator(".edge");
    const count = mode === "mixed" ? 3 : mode === "column" ? 2 : 1;
    await expect(paths).toHaveCount(count);
    for (let i = 0; i < count; i++) {
      const path = paths.nth(i);
      const sourceField = await path.getAttribute("data-edge-source-field");
      const targetField =
        sourceField === "amount" ? "total" : sourceField === "total" ? "amount" : null;
      const aggregate = sourceField === "amount";
      const id = aggregate ? "sum" : sourceField ? "copy" : "table";
      const p = await pointOn(path, 0.43);
      await page.mouse.click(p.x, p.y);
      const { edges, callbacks } = await records(page);
      expect(edges).toHaveLength(i + 1);
      expect(edges[i]).toMatchObject({
        edgeKey: await path.getAttribute("data-edge-key"),
        edge: { id, source, target, ...(sourceField ? { sourceField, targetField } : {}) },
        source: { nodeId: source, fieldId: sourceField },
        target: { nodeId: target, fieldId: targetField },
        transformType: aggregate ? "aggregate" : null,
        expression: aggregate ? "SUM(amount)" : null,
      });
      if (consumer.includes("react")) expect(callbacks).toEqual(edges);
    }
  });
}

test("a painted curve wins over its neighbor's transparent stroke", async ({ page }) => {
  await page.goto(fixture + "?mode=column");
  for (const field of ["amount", "total"]) {
    const p = await pointOn(page.locator(`.edge[data-edge-source-field="${field}"]`), 0.45);
    await page.mouse.click(p.x, p.y);
  }
  expect((await records(page)).edges.map((d) => d.edge.id)).toEqual(["sum", "copy"]);
});

test("zoom, slow edge drag and background pan preserve the next hit-area click", async ({
  page,
}) => {
  await page.goto(fixture);
  const path = page.locator(".edge");
  const viewport = page.locator(".viewport");
  let p = await pointOn(path);
  const initial = await viewport.getAttribute("transform");
  await page.mouse.move(p.x, p.y);
  await page.mouse.wheel(0, -120);
  await expect(viewport).not.toHaveAttribute("transform", initial!);
  p = await pointOn(path, 0.5, 4);
  await page.mouse.click(p.x, p.y);
  expect((await records(page)).edges.map((d) => d.edge.id)).toEqual(["table"]);

  for (const start of [p, { x: 25, y: 25 }]) {
    const previous = await viewport.getAttribute("transform");
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 18, start.y, { steps: 18 });
    await page.mouse.up();
    await expect(viewport).not.toHaveAttribute("transform", previous!);
    expect((await records(page)).edges).toHaveLength(1);
  }
  p = await pointOn(path, 0.5, -4);
  await page.mouse.click(p.x, p.y);
  expect((await records(page)).edges.map((d) => d.edge.id)).toEqual(["table", "table"]);
});

test("node, field and canvas clicks keep their selection behavior", async ({ page }) => {
  await page.goto(fixture + "?mode=mixed");
  const node = page.locator('.node[data-node-id="a"]');
  await node.locator(".node-title").click();
  await expect(node).toHaveAttribute("data-selected", "");
  const field = node.locator('.field-row[data-field-id="amount"]');
  await field.click();
  await expect(field).toHaveAttribute("data-selected", "");
  await page.mouse.click(25, 25);
  await expect(field).not.toHaveAttribute("data-selected", "");
  expect((await records(page)).edges).toEqual([]);
});

test("edge shadow parts update independently and preserve hits, direction and flight", async ({
  page,
}) => {
  await page.goto(fixture);
  const viewer = page.locator("lineage-viewer");
  await expect(viewer.locator(".edge")).toHaveAttribute("part", "edge");
  await page.addStyleTag({
    content: `
    lineage-viewer::part(edge-planned) { stroke: #de127a; stroke-dasharray: 12px 8px; }
    lineage-viewer::part(edge-observed) { stroke: #107f54; }
  `,
  });
  await viewer.evaluate((v: LineageViewerElement) => {
    v.setData({
      nodes: ["a", "b", "c"].map((id) => ({ id, label: id })),
      edges: [
        { id: "ab", source: "a", target: "b", metadata: { styleToken: "planned" } },
        { id: "bc", source: "b", target: "c", metadata: { styleToken: "observed" } },
      ],
    });
    v.fitView();
  });
  const ab = viewer.locator('.edge[data-edge-source="a"]');
  const bc = viewer.locator('.edge[data-edge-source="b"]');
  await expect(ab).toHaveAttribute("part", "edge edge-planned");
  await expect(ab).toHaveCSS("stroke", "rgb(222, 18, 122)");
  await expect(ab).toHaveCSS("stroke-dasharray", "12px, 8px");
  await expect(bc).toHaveAttribute("part", "edge edge-observed");
  await expect(bc).toHaveCSS("stroke", "rgb(16, 127, 84)");
  await expect(bc).toHaveCSS("stroke-dasharray", "none");
  await expect(ab).toHaveAttribute("marker-end", /^url\(#.+\)$/);
  await expect(viewer.locator(".edge-hit-area[part]")).toHaveCount(0);
  const point = await pointOn(ab, 0.5, 4);
  await page.mouse.click(point.x, point.y);
  expect((await records(page)).edges).toMatchObject([
    {
      edge: { id: "ab", metadata: { styleToken: "planned" } },
      source: { nodeId: "a" },
      target: { nodeId: "b" },
    },
  ]);
  await viewer.evaluate((v: LineageViewerElement) => {
    v.setOptions({
      highlightMode: "downstream",
      flowAnimation: "selection",
      flowAnimationStyle: "flight",
    });
    v.selectNode("a");
  });
  await expect(viewer.locator('.node[data-node-id="a"]')).toHaveAttribute("data-selected", "");
  await expect(ab).toHaveAttribute("data-highlighted", "");
  await expect(viewer.locator('.flow-flier[data-flow-direction="forward"]').first()).toBeAttached();
  for (const token of ["observed", "two tokens", "Upper", "a".repeat(49), 42]) {
    await viewer.evaluate((v: LineageViewerElement, styleToken) => {
      const data = v.data!;
      v.setData({
        ...data,
        edges: data.edges.map((e) => (e.id === "ab" ? { ...e, metadata: { styleToken } } : e)),
      });
    }, token);
    await expect(ab).toHaveAttribute("part", token === "observed" ? "edge edge-observed" : "edge");
    await expect(bc).toHaveAttribute("part", "edge edge-observed");
  }
});
