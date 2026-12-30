import { describe, expect, it } from "vitest";
import { normalizeLineageGraphData } from "../../../src/graph/normalize.js";
import { defaultLineageViewerOptions } from "../../../src/public-api/options.js";
import { createLayeredRenderScene } from "../../../src/render/create-render-scene.js";

const nodes = [..."abcde"].map((id) => ({ id, label: id, fields: [{ id: "f" }] }));
const fork = normalizeLineageGraphData({
  nodes,
  edges: [
    { source: "a", target: "b" },
    { source: "a", target: "c" },
    { source: "d", target: "a", sourceField: "f", targetField: "f" },
  ],
}).graph!;

describe("table ports", () => {
  it("keeps appearance and alignment in distinct cache entries", () => {
    const plain = createLayeredRenderScene(fork, defaultLineageViewerOptions);
    const options = { ...defaultLineageViewerOptions, portStyle: "circle" } as const;
    const marked = createLayeredRenderScene(fork, options);
    const centered = createLayeredRenderScene(fork, { ...options, nodeAlignment: "center" });
    expect(marked).not.toBe(plain);
    expect(marked.edges).toEqual(plain.edges);
    expect(plain.nodes.every((node) => node.ports === undefined)).toBe(true);
    expect(centered.nodes.find((n) => n.id === "a")!.y).toBeGreaterThan(
      marked.nodes.find((n) => n.id === "a")!.y,
    );
    expect(createLayeredRenderScene(fork, options)).toBe(marked);
    expect(createLayeredRenderScene(fork, defaultLineageViewerOptions)).toBe(plain);
  });

  it.each(["LR", "RL", "TB", "BT"] as const)(
    "deduplicates shared %s endpoints and omits field and isolated ports",
    (direction) => {
      const result = createLayeredRenderScene(fork, {
        ...defaultLineageViewerOptions,
        direction,
        portStyle: "circle",
      });
      const vertical = direction === "TB" || direction === "BT";
      const forward = direction === "LR" || direction === "TB";
      for (const { id, width, height, ports } of result.nodes) {
        if (id === "d" || id === "e") {
          expect(ports).toBeUndefined();
          continue;
        }
        const side = (id === "a") === forward ? 1 : 0;
        expect(ports).toEqual([
          vertical ? { x: width / 2, y: side * height } : { x: side * width, y: height / 2 },
        ]);
      }
    },
  );

  it.each(["LR", "RL", "TB", "BT"] as const)(
    "matches the actual %s paths for loops, cycles, and parallel shortcuts",
    (direction) => {
      const graph = normalizeLineageGraphData(
        {
          nodes,
          edges: [
            { source: "a", target: "b" },
            { source: "b", target: "a" },
            { source: "b", target: "c" },
            { source: "c", target: "d" },
            { source: "a", target: "d", id: "skip-1" },
            { source: "a", target: "d", id: "skip-2" },
            { source: "e", target: "e" },
          ],
        },
        { showSelfLoops: true },
      ).graph!;
      const scene = createLayeredRenderScene(graph, {
        ...defaultLineageViewerOptions,
        direction,
        portStyle: "circle",
        nodeAlignment: "center",
      });
      const points = new Map(
        scene.nodes.map((node) => [
          node.id,
          node.ports!.map(({ x, y }) => `${node.x + x} ${node.y + y}`),
        ]),
      );
      expect(points.get("d")).toHaveLength(3);
      expect(scene.edges).toHaveLength(7);
      for (const { edge, path } of scene.edges) {
        expect(points.get(edge.source)!.some((p) => path.startsWith(`M ${p} `))).toBe(true);
        expect(points.get(edge.target)!.some((p) => path.endsWith(` ${p}`))).toBe(true);
      }
    },
  );
});
