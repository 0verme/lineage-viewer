import { expect, it } from "vitest";
import { normalizeLineageGraphData } from "../../src/graph/index.js";
import { restoreScopeViewport } from "../../src/view/scope-viewport.js";
import { fitTransform } from "../../src/interactions/viewport-math.js";
import { boundedLineage, inLineageScope } from "../../src/view/bounded-lineage.js";
import { calculateInteractionState } from "../../src/interactions/highlight-state.js";
import { projectFields } from "../../src/view/field-density.js";
import { semanticLevel } from "../../src/interactions/semantic-zoom.js";
import { defaultLineageViewerOptions, resolveOptions } from "../../src/public-api/options.js";
import { createLayeredRenderScene } from "../../src/render/create-render-scene.js";
import { flightLegCap } from "../../src/render/flight-plan.js";

const graph = normalizeLineageGraphData({
  nodes: ["a", "b", "c", "d", "e"].map((id) => ({
    id,
    label: id,
    fields: [{ id: "extra" }, { id: "x", metadata: { pii: false } }, { id: "y" }],
  })),
  edges: [
    ["a", "b", "x", "y"],
    ["b", "c", "y", "x"],
    ["c", "b", "x", "y"],
    ["a", "c", "x", "x"],
    ["c", "d", "x", "y"],
    ["e", "b", "x", "y"],
    ["b", "d", "x", "x"],
  ].map(([source, target, sourceField, targetField]) => ({
    source,
    target,
    sourceField,
    targetField,
    expression: "cast(value as int)",
  })),
}).graph!;
it("traverses only precise directed mappings within the hop bound, including joins and cycles", () => {
  const scope = { nodeId: "b", fieldId: "y", direction: "downstream" as const, depth: 1 };
  expect(boundedLineage(graph, scope).edges.map((e) => [e.source, e.target])).toEqual([["b", "c"]]);
  const two = boundedLineage(graph, { ...scope, depth: 2 });
  expect(two.edges.map((e) => [e.source, e.target])).toEqual([
    ["b", "c"],
    ["c", "b"],
    ["c", "d"],
  ]);
  expect(two.cycleGroups).toEqual([["b", "c"]]);
  expect(
    boundedLineage(graph, { ...scope, direction: "both", depth: 0 }).nodes.map((n) => n.id),
  ).toEqual(["b"]);
  expect(
    boundedLineage(graph, {
      ...scope,
      nodeId: "d",
      fieldId: "y",
      direction: "both",
      depth: 2,
    }).nodes.map((n) => n.id),
  ).toEqual(["a", "b", "c", "d"]);
  expect(
    boundedLineage(graph, { nodeId: "b", direction: "downstream", depth: 1 }).edges,
  ).toHaveLength(2);
});
it("keeps logical fields, expressions and selected anchors when the remaining rows use a shared port", () => {
  const selected = { nodeId: "b", fieldId: "y" };
  const state = calculateInteractionState(graph, null, "downstream", selected);
  const display = projectFields(graph, "collapsed", new Map(), state, null);
  const scene = createLayeredRenderScene(graph, defaultLineageViewerOptions, display);
  expect(scene.edges.map((e) => e.edge)).toEqual(graph.edges);
  const b = scene.nodes.find((n) => n.id === "b")!;
  expect(b.node.fields).toEqual([graph.nodeById.get("b")!.fields![2]]);
  expect(graph.nodeById.get("b")!.fields!.map((f) => f.id)).toEqual(["extra", "x", "y"]);
  expect(graph.nodeById.get("b")!.fields![1]!.metadata).toEqual({ pii: false });
  const fromB = scene.edges.filter((e) => e.edge.source === "b");
  expect(fromB.find((e) => e.edge.sourceField === "y")!.path).toMatch(
    new RegExp("^M " + (b.x + b.width) + " " + (b.y + 62) + " "),
  );
  expect(fromB.find((e) => e.edge.sourceField === "x")!.path).toMatch(
    new RegExp("^M " + (b.x + b.width) + " " + (b.y + b.height - 14) + " "),
  );
  expect(b.totalFields).toBe(3);
});
it("uses two hysteresis bands and rejects invalid thresholds as a unit", () => {
  const limits = { far: 0.3, near: 0.7, hysteresis: 0.05 };
  expect(semanticLevel(0.33, "far", limits)).toBe("far");
  expect(semanticLevel(0.36, "far", limits)).toBe("middle");
  expect(semanticLevel(0.28, "middle", limits)).toBe("middle");
  expect(semanticLevel(0.72, "middle", limits)).toBe("middle");
  expect(semanticLevel(0.66, "near", limits)).toBe("near");
  expect(semanticLevel(0.1, "near", limits)).toBe("far");
  expect(
    resolveOptions(defaultLineageViewerOptions, { semanticZoomThresholds: { ...limits, far: 1 } })
      .semanticZoomThresholds,
  ).toEqual(defaultLineageViewerOptions.semanticZoomThresholds);
});
it("budgets sequential handoffs separately from a three-bird fan-out", () => {
  const legs = Array.from({ length: 31 }, (_, i) => ({
    from: String(i),
    to: String(i + 1),
    direction: "forward" as const,
    key: String(i),
  }));
  expect(flightLegCap(legs)).toBeLessThan(420);
  expect(flightLegCap(legs.slice(0, 12))).toBeGreaterThanOrEqual(420);
  expect(flightLegCap(legs.map((l) => ({ ...l, from: "root" })))).toBeGreaterThan(700);
});

it("accepts nodes in the bounded graph and only traversed fields in a field scope", () => {
  const root = { nodeId: "b", fieldId: "y", direction: "downstream" as const, depth: 1 };
  const local = boundedLineage(graph, root);
  expect(inLineageScope(local, root, "a")).toBe(false);
  expect(inLineageScope(local, root, "c")).toBe(true);
  expect(inLineageScope(local, root, "b", "y")).toBe(true);
  expect(inLineageScope(local, root, "c", "x")).toBe(true);
  expect(inLineageScope(local, root, "c", "extra")).toBe(false);
  const isolated = { ...root, depth: 0 };
  expect(inLineageScope(boundedLineage(graph, isolated), isolated, "b", "y")).toBe(true);
  const nodeRoot = { nodeId: "b", direction: root.direction, depth: 1 };
  expect(inLineageScope(boundedLineage(graph, nodeRoot), nodeRoot, "c", "extra")).toBe(true);
});

it("restores exact coordinates only for the same host size and final asset and row geometry", () => {
  const scene = createLayeredRenderScene(graph, defaultLineageViewerOptions);
  const transform = { scale: 1.37, translateX: -174, translateY: 43 };
  const size = { width: 720, height: 440 };
  const saved = { scene, transform, size };
  const copy = createLayeredRenderScene(graph, defaultLineageViewerOptions);
  expect(restoreScopeViewport(saved, copy, size)).toEqual(transform);
  const fit = (width: number, height: number) =>
    fitTransform({ x: 0, y: 0, width: scene.width, height: scene.height }, { width, height });
  expect(restoreScopeViewport(saved, copy, { ...size, width: 900 })).toEqual(fit(900, 440));
  const [first, ...rest] = copy.nodes;
  const moved = { ...first!, x: first!.x + 1 };
  const reordered = {
    ...first!,
    node: { ...first!.node, fields: [...first!.node.fields!].reverse() },
  };
  for (const changed of [moved, reordered]) {
    expect(restoreScopeViewport(saved, { ...copy, nodes: [changed, ...rest] }, size)).toEqual(
      fit(720, 440),
    );
  }
});
