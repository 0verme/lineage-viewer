import { describe, expect, it } from "vitest";
import { normalizeLineageGraphData } from "../../../src/graph/normalize.js";
import { defaultLineageViewerOptions } from "../../../src/public-api/options.js";
import { createLayeredRenderScene } from "../../../src/render/create-render-scene.js";

describe.each(["LR", "RL", "TB", "BT"] as const)("cross-layer edges in %s", (direction) => {
  const vertical = direction === "TB" || direction === "BT";
  const options = { ...defaultLineageViewerOptions, direction };
  const nodes = ["a", "b", "c", "d"].map((id, index) => ({
    id,
    label: id,
    fields: Array.from({ length: [1, 6, 3, 1][index]! }, (_, i) => ({ id: String(i) })),
  }));
  const chain = ["ab", "bc", "cd"].map((id) => ({ id, source: id[0]!, target: id[1]! }));
  if (vertical) {
    it("keeps a table connection inside the gap beside a taller target", () => {
      const scene = createLayeredRenderScene(
        normalizeLineageGraphData({
          nodes: nodes.slice(0, 3),
          edges: [
            { source: "a", target: "b" },
            { source: "a", target: "c" },
          ],
        }).graph!,
        { ...options, layerGap: 6, nodeGap: 2 },
      );
      const source = scene.nodes.find((n) => n.id === "a")!;
      const tall = scene.nodes.find((n) => n.id === "b")!;
      const wire = scene.edges.find((e) => e.edge.target === "c")!;
      const gapStart = direction === "TB" ? source.y + source.height : tall.y + tall.height;
      expect(wire.labelY).toBe(gapStart + 3);
    });
  }

  it("separates the focus points of nested shortcuts centered on the same card", () => {
    const graph = normalizeLineageGraphData({
      nodes: [..."abcde"].map((id) => ({ id, label: id, fields: [{ id: "x" }] })),
      edges: ["ab", "bc", "cd", "de", "ae", "bd"].map((id) => ({
        id,
        source: id[0]!,
        target: id[1]!,
        sourceField: "x",
        targetField: "x",
      })),
    }).graph!;
    const { edges } = createLayeredRenderScene(graph, options);
    const outer = edges.find((e) => e.edge.id === "ae")!;
    const inner = edges.find((e) => e.edge.id === "bd")!;
    const distance = vertical ? outer.labelX - inner.labelX : outer.labelY - inner.labelY;
    expect(Math.abs(distance)).toBeGreaterThanOrEqual(12);
  });

  for (const field of [false, true]) {
    it(`routes long ${field ? "field" : "table"} edges around every intervening card with stable, distinct anchors`, () => {
      const edges = [
        ...chain,
        ...["skip-1", "skip-2"].map((id) => ({
          id,
          source: "a",
          target: "d",
          ...(field ? { sourceField: "0", targetField: "0" } : {}),
        })),
      ];
      const result = createLayeredRenderScene(
        normalizeLineageGraphData({ nodes, edges }).graph!,
        options,
      );
      const shortcuts = result.edges.filter((e) => e.edge.source === "a" && e.edge.target === "d");
      expect(shortcuts).toHaveLength(2);
      expect(new Set(shortcuts.map((e) => (vertical ? e.labelX : e.labelY))).size).toBe(2);
      for (const edge of shortcuts) {
        expect(edge.path).not.toMatch(/NaN|Infinity/);
        const cross = vertical ? edge.labelX : edge.labelY;
        expect(cross).toBeGreaterThan(0);
        expect(cross).toBeLessThan(vertical ? result.width : result.height);
        for (const card of result.nodes.filter((n) => n.id === "b" || n.id === "c")) {
          const low = vertical ? card.x : card.y;
          const high = low + (vertical ? card.width : card.height);
          expect(cross < low || cross > high).toBe(true);
        }
      }
      const reversed = normalizeLineageGraphData({
        nodes: [...nodes].reverse(),
        edges: edges.reverse(),
      }).graph!;
      expect(createLayeredRenderScene(reversed, options)).toEqual(result);
    });
  }
});
