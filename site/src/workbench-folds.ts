import type { LineageGraphData, LineageEdge, LineageViewMode } from "lineage-viewer";
import type { Layer } from "./workbench-layers.js";
import { visibleRelationships } from "./workbench-analysis.js";
import type { LineageScope } from "lineage-viewer";

export const foldThreshold = 1000;
export const layerBatch = 4;

/** A trace crosses collapsed boundaries via real edges, never the bundled links. */
export function traceSlice(graph: LineageGraphData, scope: LineageScope): LineageGraphData {
  const edges = visibleRelationships(graph.edges, scope, "mixed");
  const ids = new Set([scope.nodeId]);
  for (const edge of edges) {
    ids.add(edge.source);
    ids.add(edge.target);
  }
  return { ...graph, nodes: graph.nodes.filter((n) => ids.has(n.id)), edges: [...edges] };
}

/** Folding is a display projection. All analysis continues to use the physical graph. */
export function layerFolds(
  graph: LineageGraphData,
  layers: Layer[],
  previous?: ReadonlySet<string>,
) {
  const hidden = new Set<string>();
  const identifiers = new Set(graph.nodes.map((n) => n.id));
  const summaries = new Map<string, Layer>();
  const parent = new Map<string, string>();
  layers.forEach((layer, index) => {
    let key = "workbench:layer:" + index;
    while (identifiers.has(key)) key += "_";
    summaries.set(key, layer);
    for (const node of layer.assets) {
      parent.set(node.id, key);
      if (previous ? previous.has(node.id) : graph.nodes.length >= foldThreshold)
        hidden.add(node.id);
    }
  });
  function setFolded(folded: boolean, layer?: Layer) {
    for (const node of layer?.assets ?? graph.nodes) {
      if (folded) hidden.add(node.id);
      else hidden.delete(node.id);
    }
  }
  function revealNext(layer: Layer) {
    const shown: string[] = [];
    for (const node of layer.assets) {
      if (hidden.delete(node.id)) shown.push(node.id);
      if (shown.length === layerBatch) break;
    }
    return shown;
  }
  function project(view: LineageViewMode, zh: boolean): LineageGraphData {
    if (!hidden.size) return graph;
    const nodes = graph.nodes.filter((n) => !hidden.has(n.id));
    for (const [id, layer] of summaries) {
      let count = 0,
        fields = 0;
      for (const node of layer.assets)
        if (hidden.has(node.id)) {
          count++;
          fields += node.fields?.length ?? 0;
        }
      if (!count) continue;
      const name = layer.name ?? (zh ? "未分层" : "Unassigned");
      const total = zh
        ? count + " 个资产 · " + fields + " 个字段"
        : count +
          (count === 1 ? " asset · " : " assets · ") +
          fields +
          (fields === 1 ? " field" : " fields");
      nodes.push({
        id,
        type: "dataset",
        label: name,
        subtitle:
          hidden.size === graph.nodes.length
            ? count + (zh ? " 个资产" : count === 1 ? " asset" : " assets")
            : total,
        metadata: { kind: zh ? "展开" : "Expand", fullSubtitle: total },
      });
    }
    const edges: LineageEdge[] = [];
    const bundles = new Map<string, { edge: LineageEdge; count: number }>();
    for (const original of graph.edges) {
      if (view === "column" && original.sourceField === undefined) continue;
      const source = hidden.has(original.source) ? parent.get(original.source)! : original.source;
      const target = hidden.has(original.target) ? parent.get(original.target)! : original.target;
      if (source === original.source && target === original.target) {
        edges.push(original);
        continue;
      }
      if (source === target) continue;
      const key = JSON.stringify([source, target]);
      const bundle = bundles.get(key);
      if (bundle) bundle.count++;
      else
        bundles.set(key, {
          edge: { source, target, type: "dependency", metadata: { styleToken: "layer" } },
          count: 1,
        });
    }
    for (const { edge, count } of bundles.values()) {
      edge.label = zh ? count + " 条血缘" : count + (count === 1 ? " link" : " links");
      edges.push(edge);
    }
    return { ...graph, nodes, edges };
  }
  return { hidden, summaries, setFolded, revealNext, project };
}
