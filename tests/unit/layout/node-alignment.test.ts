import { describe, expect, it } from "vitest";
import { normalizeLineageGraphData } from "../../../src/graph/normalize.js";
import { layoutLineageGraph } from "../../../src/layout/index.js";
import { defaultLineageViewerOptions } from "../../../src/public-api/options.js";

const graph = normalizeLineageGraphData({
  nodes: ["a", "b", "c", "d", "x", "y", "z"].map((id) => ({ id, label: id })),
  edges: [
    { source: "a", target: "b" },
    { source: "b", target: "c" },
    { source: "c", target: "b" },
    { source: "c", target: "d" },
    { source: "x", target: "z" },
    { source: "y", target: "z" },
  ],
}).graph!;

describe("node alignment", () => {
  it.each(["LR", "RL", "TB", "BT"] as const)(
    "centers each rank within its own block in %s while preserving the SCC and node gaps",
    (direction) => {
      const options = {
        ...defaultLineageViewerOptions,
        direction,
        nodeGap: 23,
        nodeHeightById: new Map([
          ["b", 158],
          ["c", 107],
          ["d", 121],
          ["x", 99],
        ]),
      };
      const start = layoutLineageGraph(graph, options);
      expect(layoutLineageGraph(graph, { ...options, nodeAlignment: "start" })).toEqual(start);
      const centered = layoutLineageGraph(graph, { ...options, nodeAlignment: "center" });
      expect(centered).toMatchObject({ width: start.width, height: start.height });

      const vertical = direction === "TB" || direction === "BT";
      const position = vertical ? "x" : "y";
      const size = vertical ? "width" : "height";
      const primary = vertical ? "y" : "x";
      const before = new Map(start.nodes.map((n) => [n.id, n]));
      const after = new Map(centered.nodes.map((n) => [n.id, n]));
      for (const n of centered.nodes) {
        expect(n[primary]).toEqual(before.get(n.id)![primary]);
      }

      for (const [first, second, singles] of [
        ["b", "c", ["a", "d"]],
        ["x", "y", ["z"]],
      ] as const) {
        const low = after.get(first)!;
        const high = after.get(second)!;
        expect(high[position] - low[position] - low[size]).toBe(options.nodeGap);
        expect(low[position]).toBe(before.get(first)![position]);
        const middle = (low[position] + high[position] + high[size]) / 2;
        for (const id of singles) {
          const node = after.get(id)!;
          expect(before.get(id)![position]).toBe(low[position]);
          expect(node[position] + node[size] / 2).toBe(middle);
        }
      }
    },
  );
});
