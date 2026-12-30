import { expect, test } from "vitest";
import { tenLayerWarehouse } from "../../site/src/warehouse-fixtures.js";
import { foldThreshold, layerBatch, layerFolds } from "../../site/src/workbench-folds.js";
import { summarizeLayers } from "../../site/src/workbench-layers.js";
import { normalizeLineageGraphData } from "../../src/graph/index.js";
import type { LineageGraphData } from "../../src/index.js";

function valid(graph: LineageGraphData) {
  const result = normalizeLineageGraphData(graph, { validationMode: "strict" });
  expect(result.hasErrors).toBe(false);
  expect(result.graph?.nodes).toHaveLength(graph.nodes.length);
  expect(result.graph?.edges).toHaveLength(graph.edges.length);
  return graph;
}

test("folding starts at the threshold and preserves explicit state across graph changes", () => {
  const nodes = Array.from({ length: foldThreshold }, (_, i) => ({
    id: String(i),
    label: String(i),
  }));
  const graph = { nodes, edges: [] };
  const smaller = { nodes: nodes.slice(1), edges: [] };
  const folds = layerFolds(graph, summarizeLayers(graph));
  expect(folds.hidden.size).toBe(foldThreshold);
  expect(layerFolds(smaller, summarizeLayers(smaller)).hidden.size).toBe(0);
  folds.hidden.delete("1");
  const next = layerFolds(smaller, summarizeLayers(smaller), folds.hidden);
  expect(next.hidden.size).toBe(foldThreshold - 2);
  expect(next.hidden.has("1")).toBe(false);
});

test("10k assets fold into ten layers and expand in batches without losing physical fields", () => {
  const graph = tenLayerWarehouse("en");
  const layers = summarizeLayers(graph);
  const folds = layerFolds(graph, layers);
  expect(folds.hidden.size).toBe(10_000);
  const summary = valid(folds.project("mixed", false));
  expect(summary.nodes).toHaveLength(10);
  expect(summary.edges).toHaveLength(9);
  expect(summary.nodes.every((n) => !n.fields)).toBe(true);
  expect(layers[8]!.outgoing.get("L10")).toBe(1000);
  expect(layers[9]!.incoming.get("L9")).toBe(1000);
  expect(summary.edges.map((e) => e.label)).toContain("2000 links");
  const columns = valid(folds.project("column", false));
  expect(columns.edges.filter((e) => e.label === "1000 links")).toHaveLength(8);
  expect(columns.edges.filter((e) => e.label === "3000 links")).toHaveLength(1);

  const orders = layers[0]!;
  const summaryId = summary.nodes.find((n) => n.label === orders.name)!.id;
  const batch = folds.revealNext(orders);
  expect(batch).toEqual(orders.assets.slice(0, layerBatch).map((n) => n.id));
  const partial = valid(folds.project("mixed", true));
  expect(partial.nodes).toHaveLength(10 + layerBatch);
  expect(partial.edges).toHaveLength(9 + layerBatch);
  expect(partial.nodes.find((n) => n.id === summaryId)?.subtitle).toContain(
    orders.assets.length - layerBatch + " 个资产",
  );
  expect(folds.revealNext(orders)).toEqual(
    orders.assets.slice(layerBatch, 2 * layerBatch).map((n) => n.id),
  );
  folds.setFolded(false, orders);
  expect(folds.revealNext(orders)).toEqual([]);
  const expanded = valid(folds.project("mixed", false));
  expect(expanded.nodes).toHaveLength(orders.assets.length + 9);
  expect(expanded.nodes.some((n) => n.id === summaryId)).toBe(false);
  folds.setFolded(false);
  expect(folds.project("column", false)).toBe(graph);
  expect(graph.nodes.find((n) => n.id === "orders_0501")!.fields![0]!.id).toBe("paid_cents");
  folds.setFolded(true);
  expect(folds.project("mixed", false)).toEqual(summary);
});

test("bundles keep opposite directions and avoid ID collisions, internal loops and invented fields", () => {
  const a = "workbench:layer:0",
    b = a + "_";
  const graph: LineageGraphData = {
    nodes: [a, b, "c", "orphan"].map((id) => ({
      id,
      label: id,
      layer: id === a ? "A" : "B",
      fields: [{ id: "f" }],
    })),
    edges: [
      { source: a, target: b },
      { id: "physical", source: a, target: b, sourceField: "f", targetField: "f", expression: "f" },
      { source: b, target: a },
      { source: b, target: "c" },
    ],
  };
  const before = structuredClone(graph);
  const layers = summarizeLayers(graph);
  const folds = layerFolds(graph, layers);
  folds.setFolded(true, layers[0]);
  const view = valid(folds.project("mixed", false));
  const id = view.nodes.find((n) => folds.summaries.has(n.id))!.id;
  expect([a, b]).not.toContain(id);
  expect(view.nodes.map((n) => n.id)).toContain("orphan");
  expect(view.edges.map((e) => [e.source, e.target])).toEqual(
    expect.arrayContaining([
      [id, b],
      [b, id],
      [b, "c"],
    ]),
  );
  expect(view.edges).toHaveLength(3);
  expect(view.edges).toContain(graph.edges[3]);
  const column = valid(folds.project("column", true));
  expect(column.edges).toMatchObject([{ source: id, target: b, label: "1 条血缘" }]);
  expect(column.edges[0]).not.toHaveProperty("sourceField");
  expect(column.edges[0]).not.toHaveProperty("targetField");
  folds.setFolded(true);
  expect(valid(folds.project("mixed", false)).edges).toHaveLength(2);
  expect(graph).toEqual(before);
});

test("implicit ranks keep a 10k chain in bounded contiguous ranges", () => {
  const nodes = Array.from({ length: 10_000 }, (_, i) => ({ id: String(i), label: String(i) }));
  const edges = nodes.slice(1).map((n, i) => ({ source: nodes[i]!.id, target: n.id }));
  const graph = { nodes, edges };
  const layers = summarizeLayers(graph);
  expect(layers.length).toBeGreaterThan(1);
  expect(layers.length).toBeLessThanOrEqual(60);
  expect(layers.flatMap((l) => l.assets.map((n) => n.id))).toEqual(nodes.map((n) => n.id));
  const folds = layerFolds(graph, layers);
  const view = valid(folds.project("table", false));
  expect(view.nodes).toHaveLength(layers.length);
  expect(view.edges).toHaveLength(layers.length - 1);
  expect(layers[0]!.outgoing.get(layers[1]!.name)).toBe(1);
});
