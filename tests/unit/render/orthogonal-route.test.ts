import { describe, expect, it } from "vitest";
import { normalizeLineageGraphData } from "../../../src/graph/normalize.js";
import {
  defaultLineageViewerOptions as defaults,
  resolveOptions,
} from "../../../src/public-api/options.js";
import { createLayeredRenderScene } from "../../../src/render/create-render-scene.js";

const options = {
  ...defaults,
  edgeRouting: "orthogonal",
  nodeWidth: 224,
  nodeHeight: 94,
  layerGap: 48,
  nodeGap: 42,
  portStyle: "circle",
  nodeAlignment: "center",
} as const;
function graph(pairs: string[], fields = false) {
  const nodes = Array.from(new Set(pairs.join("")), (id) => ({
    id,
    label: id,
    ...(fields ? { fields: [{ id: "f" }] } : {}),
  }));
  const edges = pairs.map((pair, i) => ({
    id: pair + i,
    source: pair[0]!,
    target: pair[1]!,
    ...(pair.endsWith("*") ? { sourceField: "f", targetField: "f" } : {}),
  }));
  return normalizeLineageGraphData(
    { nodes: nodes.filter((n) => n.id !== "*"), edges },
    { showSelfLoops: true },
  ).graph!;
}
const fork = graph(["ax", "ay", "az", "bz", "ra", "rb", "rc"]);

it("keeps curves by default and invalidates the cache only for a real routing change", () => {
  const curve = resolveOptions(options, { edgeRouting: "curve" });
  expect(defaults.edgeRouting).toBe("curve");
  expect(resolveOptions(options, { edgeRouting: "other" })).toEqual(options);
  const before = createLayeredRenderScene(fork, curve);
  expect(before.edges.every((e) => e.path.includes(" C "))).toBe(true);
  expect(createLayeredRenderScene(fork, options)).not.toBe(before);
  expect(createLayeredRenderScene(fork, curve)).toBe(before);
});

describe.each(["LR", "RL", "TB", "BT"] as const)("orthogonal %s", (direction) => {
  const vertical = direction === "TB" || direction === "BT";
  const sign = direction === "RL" || direction === "BT" ? -1 : 1;
  const opts = { ...options, direction };
  const transverse = (path: string) => {
    const nums = path.match(/-?[\d.]+/g)!.map(Number);
    return [nums[vertical ? 0 : 1]!, nums.at(vertical ? -2 : -1)!] as const;
  };
  it("keeps the top wire straight and separates the other three lanes, exits and entries", () => {
    const s = createLayeredRenderScene(fork, opts);
    const card = (id: string) => s.nodes.find((n) => n.id === id)!;
    const wire = (id: string) => s.edges.find((e) => e.edge.id!.startsWith(id))!;
    expect(card("a").ports).toHaveLength(4);
    expect(card("y").ports).toHaveLength(1);
    expect(card("z").ports).toHaveLength(2);
    expect(wire("ax").path).toMatch(/^M [\d.]+ [\d.]+ L [\d.]+ [\d.]+$/);
    const bends = ["ay", "az", "bz"].map((id) => {
      const e = wire(id);
      expect(e.path.match(/ Q /g)).toHaveLength(2);
      return sign * (vertical ? e.labelY : e.labelX);
    });
    expect(bends[0]! - bends[1]!).toBeGreaterThanOrEqual(12);
    expect(bends[1]! - bends[2]!).toBeGreaterThanOrEqual(12);
    expect(
      Math.abs(transverse(wire("ay").path)[1] - transverse(wire("bz").path)[0]),
    ).toBeGreaterThanOrEqual(12);
    for (const node of s.nodes) {
      expect(node.x).toBeGreaterThanOrEqual(0);
      expect(node.y).toBeGreaterThanOrEqual(0);
      expect(node.x + node.width).toBeLessThanOrEqual(s.width);
      expect(node.y + node.height).toBeLessThanOrEqual(s.height);
    }
    const reverse = normalizeLineageGraphData({
      nodes: [...fork.nodes].reverse(),
      edges: [...fork.edges].reverse(),
    }).graph!;
    expect(createLayeredRenderScene(reverse, opts)).toEqual(s);
  });
  it.each([{ pairs: ["ac", "ad", "bc", "bd"] }, { pairs: ["ad", "ae", "be", "bf", "cd"] }])(
    "avoids false straight-through paths in $pairs",
    ({ pairs }) => {
      const s = createLayeredRenderScene(graph(pairs), opts);
      for (const a of s.edges)
        for (const b of s.edges) {
          if (a === b) continue;
          expect(Math.abs(transverse(a.path)[0] - transverse(b.path)[1])).toBeGreaterThanOrEqual(8);
        }
    },
  );
  it("separates unrelated wire ends even in a crowded field header", () => {
    const mixed = graph(["aw", "ax", "ay", "bw", "bx", "cx", "cy", "cz", "dw", "ax*"], true);
    const s = createLayeredRenderScene(mixed, opts);
    const table = s.edges.filter((e) => !e.edge.sourceField);
    for (const a of table)
      for (const b of table) {
        if (a === b) continue;
        expect(Math.abs(transverse(a.path)[0] - transverse(b.path)[1])).toBeGreaterThanOrEqual(3);
      }
  });
  it("keeps parallel edges, loops, shortcuts and cycles addressable", () => {
    const s = createLayeredRenderScene(graph(["ab", "ba", "bc", "bc", "cd", "ad", "ee"]), opts);
    expect(s.edges).toHaveLength(7);
    expect(new Set(s.edges.map((e) => e.path)).size).toBe(7);
    for (const { edge, path } of s.edges) {
      expect(path).not.toMatch(/NaN|Infinity/);
      for (const [id, first] of [
        [edge.source, true],
        [edge.target, false],
      ] as const) {
        const card = s.nodes.find((n) => n.id === id)!;
        expect(
          card.ports!.some((p) => {
            const pt = `${card.x + p.x} ${card.y + p.y}`;
            return first ? path.startsWith("M " + pt + " ") : path.endsWith(" " + pt);
          }),
        ).toBe(true);
      }
    }
  });
});
it("keeps mixed table ports off field anchors and preserves field routing", () => {
  const mixed = graph(["ac", "ad", "bc", "bd", "bd*"], true);
  const s = createLayeredRenderScene(mixed, options);
  const field = s.edges.find((e) => e.edge.sourceField)!;
  expect(field.path).toContain(" C ");
  for (const card of s.nodes) for (const port of card.ports!) expect(port.y).toBeLessThan(48);
  expect(field.path.startsWith("M 256 230 ")).toBe(true);
});
it("bounds automatic gap growth for a high-degree rank without dropping edges", () => {
  const nodes = Array.from({ length: 160 }, (_, i) => ({ id: String(i), label: String(i) }));
  const g = normalizeLineageGraphData({
    nodes,
    edges: nodes.slice(1).map((n) => ({ source: "0", target: n.id })),
  }).graph!;
  const s = createLayeredRenderScene(g, options);
  expect(s.edges).toHaveLength(159);
  expect(new Set(s.edges.map((e) => e.path)).size).toBe(159);
  expect(s.width).toBeLessThanOrEqual(2 * options.nodeWidth + 208 + 64);
  expect(s.nodes.find((n) => n.id === "0")!.ports).toHaveLength(159);
});
