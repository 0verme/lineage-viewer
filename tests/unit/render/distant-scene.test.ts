// @vitest-environment jsdom
import { expect, test } from "vitest";
import { normalizeLineageGraphData } from "../../../src/graph/index.js";
import { calculateInteractionState } from "../../../src/interactions/index.js";
import { defaultLineageViewerOptions } from "../../../src/public-api/options.js";
import { createLayeredRenderScene } from "../../../src/render/create-render-scene.js";
import { drawDistantScene } from "../../../src/render/distant-scene.js";
import { createSvgElement } from "../../../src/render/svg-dom.js";
import type { RenderEdge, RenderNode } from "../../../src/render/types.js";
import { calculateSearchState } from "../../../src/search/index.js";

test("batches 10,000 nodes and routes without dropping geometry or accumulating stale paths", () => {
  const group = createSvgElement("g");
  const nodes: RenderNode[] = Array.from({ length: 10000 }, (_, i) => ({
    id: String(i),
    node: { id: String(i), label: String(i) },
    x: i * 300,
    y: 0,
    width: 210,
    height: 60,
  }));
  const edges: RenderEdge[] = nodes.slice(1).map(({ id, x }, i) => ({
    key: id,
    edge: { source: String(i), target: id, type: "lineage", label: "", key: id },
    path: `M ${x - 90} 30 L ${x} 30`,
    labelX: x - 45,
    labelY: 30,
  }));
  drawDistantScene(group, nodes, edges, null, null);
  expect(group.querySelectorAll("*").length).toBeLessThan(50);
  const merged = (selector: string) =>
    Array.from(group.querySelectorAll(selector), (p) => p.getAttribute("d")).join(" ");
  expect(merged("[data-distant-nodes]").match(/M/g)).toHaveLength(nodes.length);
  expect(merged("[data-distant-edges]") === edges.map((edge) => edge.path).join(" ")).toBe(true);
  drawDistantScene(group, nodes.slice(-1), [], null, null);
  expect(group.childElementCount).toBe(1);
  expect(merged("[data-distant-nodes]")).toContain(String(nodes.at(-1)!.x));
  drawDistantScene(group, [], [], null, null);
  expect(group.childElementCount).toBe(0);
});

test("paints field owners, search hits and directed traces over dimmed context", () => {
  const owner = 'orders."paid"';
  const graph = normalizeLineageGraphData({
    nodes: [owner, "b", "c", "d"].map((id) => ({ id, label: id, fields: [{ id: "f" }] })),
    edges: [
      { source: owner, target: "b", sourceField: "f", targetField: "f" },
      { source: "c", target: "d" },
    ],
  }).graph!;
  const scene = createLayeredRenderScene(graph, defaultLineageViewerOptions);
  const selection = calculateInteractionState(graph, null, "downstream", {
    nodeId: owner,
    fieldId: "f",
  });
  const search = calculateSearchState(graph, graph, [{ kind: "table", nodeId: "c" }], true);
  const group = createSvgElement("g");
  drawDistantScene(group, scene.nodes, scene.edges, selection, search);
  for (const [state, id] of [
    ["selected", owner],
    ["highlighted", "b"],
    ["match", "c"],
    ["dimmed", "d"],
  ]) {
    const node = scene.nodes.find((n) => n.id === id)!;
    const path = group.querySelector(`[data-distant-nodes="${state}"]`)!;
    expect(path.getAttribute("d")).toContain(`M${node.x} ${node.y}`);
    expect(path.getAttribute("pointer-events")).toBe("fill");
  }
  expect(group.lastElementChild?.getAttribute("data-distant-nodes")).toBe("selected");
  for (const edge of scene.edges) {
    const state = edge.edge.source === owner ? "highlighted" : "dimmed";
    const path = group.querySelector(`[data-distant-edges="${state}"]`)!;
    expect(path.getAttribute("d")).toBe(edge.path);
    expect(path.getAttribute("pointer-events")).toBe("none");
  }
});
