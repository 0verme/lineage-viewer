import { describe, expect, it } from "vitest";
import { normalizeLineageGraphData } from "../../../src/graph/index.js";
import { calculateInteractionState, fieldReferenceKey } from "../../../src/interactions/index.js";
import { defaultLineageViewerOptions, resolveOptions } from "../../../src/public-api/options.js";
import { getDirectedFlowEdges, MAX_FLOW_PATHS } from "../../../src/render/flight-plan.js";
import { boundedLineage } from "../../../src/view/bounded-lineage.js";

function makeGraph(connections: string[]) {
  const ids = [...new Set(connections.flatMap((pair) => pair.split(">")))];
  return normalizeLineageGraphData({
    nodes: ids.map((id) => ({ id, label: id, fields: [{ id: "x" }] })),
    edges: connections.map((pair, index) => {
      const [source, target] = pair.split(">");
      return { id: String(index), source, target, sourceField: "x", targetField: "x" };
    }),
  }).graph!;
}
const field = (nodeId: string) => ({ nodeId, fieldId: "x" });
const root = field("B");

describe("directed selection", () => {
  // A bypasses B on A→C. D shares its input, E shares its output.
  const graph = makeGraph(["A>B", "B>C", "B>C", "A>C", "A>D", "E>C"]);

  it("preserves default field aliases and validates the explicit opt-in", () => {
    const defaults = defaultLineageViewerOptions;
    expect(defaults.directedTrace).toBe(false);
    const optIn = resolveOptions(defaults, { directedTrace: true });
    expect(resolveOptions(optIn, { directedTrace: "invalid" }).directedTrace).toBe(true);
    expect(resolveOptions(optIn, { directedTrace: false }).directedTrace).toBe(false);
    const legacy = calculateInteractionState(graph, null, "both", root);
    expect(legacy.highlightedEdgeKeys.size).toBe(graph.edges.length);
    expect(legacy).toEqual(calculateInteractionState(graph, null, "connected", root));
    expect(legacy).toEqual(calculateInteractionState(graph, null, "connected", root, true));
    expect(getDirectedFlowEdges(graph, null, root, "both")).toEqual(
      getDirectedFlowEdges(graph, null, root, "connected", true),
    );
  });

  it.each(["field", "table"])("uses only directed paths through the selected %s", (level) => {
    const node = level === "table" ? root.nodeId : null;
    const selected = level === "field" ? root : null;
    const state = calculateInteractionState(graph, node, "both", selected, true);
    const local = boundedLineage(graph, {
      ...(selected ?? { nodeId: root.nodeId }),
      direction: "both",
      depth: 3,
    });
    expect(local.edges.map((e) => e.id).sort()).toEqual(["0", "1", "2"]);
    expect(state.highlightedEdgeKeys).toEqual(new Set(local.edges.map((e) => e.key)));
    expect(state.dimmedNodeIds).toEqual(new Set(["D", "E"]));
    if (selected)
      expect(state.highlightedFieldKeys).toEqual(
        new Set(["A", "C"].map((id) => fieldReferenceKey(field(id)))),
      );
    const flow = getDirectedFlowEdges(graph, node, selected, "both", true);
    expect(new Set(flow.map((leg) => leg.key))).toEqual(state.highlightedEdgeKeys);
    expect(flow.filter((leg) => leg.direction === "reverse")).toHaveLength(1);
    expect(flow.filter((leg) => leg.direction === "forward")).toHaveLength(2);
    const connected = calculateInteractionState(graph, node, "connected", selected, true);
    expect(connected.highlightedEdgeKeys.size).toBe(graph.edges.length);
  });

  it("explores both sides of a cycle independently and animates each edge once", () => {
    const cycle = makeGraph(["A>B", "B>A", "C>A", "A>D", "E>D"]);
    const state = calculateInteractionState(cycle, null, "both", root, true);
    expect(state.dimmedNodeIds).toEqual(new Set(["E"]));
    const flow = getDirectedFlowEdges(cycle, null, root, "both", true);
    expect(flow).toHaveLength(4);
    // The two edges touching B must both start there, even though they share A.
    expect(
      flow.filter((leg) => leg.from === fieldReferenceKey(root)).map((leg) => leg.direction),
    ).toEqual(["forward", "reverse"]);
    expect(new Set(flow.map((leg) => leg.key))).toEqual(state.highlightedEdgeKeys);
  });

  it("limits motion across both directions together without truncating static highlights", () => {
    const wide = makeGraph(
      Array.from({ length: MAX_FLOW_PATHS + 5 }, (_, i) => (i % 2 ? "B>" + i : i + ">B")),
    );
    expect(getDirectedFlowEdges(wide, null, root, "both", true)).toHaveLength(MAX_FLOW_PATHS + 1);
    expect(calculateInteractionState(wide, null, "both", root, true).highlightedEdgeKeys.size).toBe(
      wide.edges.length,
    );
  });
});
