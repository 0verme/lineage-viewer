import { describe, expect, it } from "vitest";
import { normalizeLineageGraphData } from "../../../src/graph/normalize.js";
import { layoutLineageGraph } from "../../../src/layout/index.js";
import { defaultLineageViewerOptions } from "../../../src/public-api/options.js";

describe("layered layout ranking", () => {
  it("places a wide fan-out in canonical order and waits for every input to the join", () => {
    const branches = Array.from({ length: 1024 }, (_, i) => "n" + String(i).padStart(4, "0"));
    const graph = normalizeLineageGraphData({
      nodes: ["source", ...branches, "join"].map((id) => ({ id, label: id })),
      edges: branches.flatMap((id) => [
        { source: "source", target: id },
        { source: id, target: "join" },
      ]),
    }).graph!;
    const { nodes } = layoutLineageGraph(graph, defaultLineageViewerOptions);
    expect(nodes).toHaveLength(branches.length + 2);
    expect(nodes.find((node) => node.id === "source")?.rank).toBe(0);
    expect(nodes.find((node) => node.id === "join")?.rank).toBe(2);
    const middle = nodes.filter((node) => node.rank === 1).sort((a, b) => a.y - b.y);
    expect(middle.map((node) => node.id)).toEqual(branches);
  });

  it.each(["LR", "RL", "TB", "BT"] as const)(
    "keeps the same %s layout when a cycle and multiple sources feed a join in reverse order",
    (direction) => {
      const graph = normalizeLineageGraphData({
        nodes: ["a", "b", "c", "d", "x", "y", "z"].map((id) => ({ id, label: id })),
        edges: [
          { source: "a", target: "b" },
          { source: "b", target: "c" },
          { source: "c", target: "b" },
          { source: "c", target: "d" },
          { source: "z", target: "x" },
          { source: "x", target: "y" },
          { source: "d", target: "y" },
          { source: "a", target: "y" },
        ],
      }).graph!;
      const options = { ...defaultLineageViewerOptions, direction };
      const result = layoutLineageGraph(graph, options);
      expect(result.nodes.map(({ rank }) => rank)).toEqual([0, 1, 1, 2, 1, 3, 0]);
      const reversed = {
        nodes: [...graph.nodes].reverse(),
        edges: [...graph.edges].reverse(),
        cycleGroups: graph.cycleGroups.map((group) => [...group].reverse()),
      };
      expect(layoutLineageGraph(reversed, options)).toEqual(result);
    },
  );
});
