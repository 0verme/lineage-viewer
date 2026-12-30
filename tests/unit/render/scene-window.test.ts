import { expect, test } from "vitest";
import { sceneWindow } from "../../../src/render/scene-window.js";
import type { RenderEdge, RenderNode } from "../../../src/render/types.js";

function card(id: string, x: number, y: number, width = 160, height = 72): RenderNode {
  return { id, x, y, width, height, node: { id, label: id } };
}

function route(
  a: RenderNode,
  b: RenderNode,
  labelX: number,
  labelY: number,
  label = "",
): RenderEdge {
  const key = a.id + "→" + b.id;
  return {
    key,
    labelX,
    labelY,
    edge: { key, source: a.id, target: b.id, type: "lineage", label },
    path: `M ${a.x} ${a.y} L ${labelX} ${labelY} L ${b.x} ${b.y}`,
  };
}

const camera = (x: number, y: number, scale = 1) => ({
  scale,
  translateX: -x * scale,
  translateY: -y * scale,
});

test("a window keeps crossing wires with both ends offscreen exactly once in paint order", () => {
  const a = card("a", 0, 100),
    b = card("b", 4000, 100);
  const c = card("c", 7000, 100),
    d = card("d", 1_000_000, 100);
  const long = route(a, d, 500_000, 100);
  const short = route(b, c, 5500, 100);
  const read = sceneWindow({
    width: 1_000_200,
    height: 5000,
    nodes: [d, c, b, a],
    edges: [long, short, route(a, b, 2000, 100)],
  });
  const middle = read(1800, 300, camera(4600, 0))!;
  expect(middle.nodes).toEqual([]);
  expect(middle.edges).toEqual([long, short]);
  expect(read(1800, 300, camera(500_000, 0))!.edges).toEqual([long]);
  expect(read(1800, 300, camera(4600, 0))!.edges).toEqual(middle.edges);
  const wide = read(900_000, 300, camera(3700, 0))!;
  expect(wide.nodes).toEqual([c, b]);
  expect(wide.edges).toHaveLength(3);
});

test("routing detours, label extents and tall cards survive vertical windowing", () => {
  const a = card("a", 50, 0),
    b = card("b", 50, 2500);
  const tall = card("tall", 6000, 0, 200, 12_000);
  const bend = route(a, b, 3500, 1250, "x".repeat(100));
  const read = sceneWindow({ width: 6400, height: 12_000, nodes: [a, b, tall], edges: [bend] });
  expect(read(100, 100, camera(3450, 1200))!.edges).toEqual([bend]);
  expect(read(100, 100, camera(3900, 1200))!.edges).toEqual([bend]);
  const far = read(300, 1600, camera(5930, 8400))!;
  expect(far.nodes).toEqual([tall]);
  expect(far.edges).toEqual([]);
});

test("the overscan cache skips small pans, evicts offscreen cards and restores either direction", () => {
  const first = card("left", 100, 0, 2200),
    last = card("right", 9700, 0);
  const read = sceneWindow({ width: 10_000, height: 800, nodes: [first, last], edges: [] });
  expect(read(0, 400, camera(0, 0))).toBeNull();
  expect(read(1600, 400, camera(0, 0))!.nodes).toEqual([first]);
  expect(read(1600, 400, camera(0, 0))).toBeNull();
  expect(read(1600, 400, camera(10, 4))).toBeNull();
  expect(read(1600, 400, camera(8300, 0))!.nodes).toEqual([last]);
  expect(read(1600, 400, camera(8300, 0))).toBeNull();
  expect(read(1600, 400, camera(5100, 0))!.nodes).toEqual([]);
  expect(read(1600, 400, camera(0, 0))!.nodes).toEqual([first]);
});

test("small zooms across scale 0.5 switch rendering detail even inside the cached area", () => {
  const nodes = Array.from({ length: 1000 }, (_, i) =>
    card(String(i), (i % 40) * 44, Math.floor(i / 40) * 40, 36, 28),
  );
  const read = sceneWindow({ width: 1760, height: 1000, nodes, edges: [] });
  const zoom = (scale: number) => read(1000, 600, camera(0, 0, scale));
  expect(zoom(0.49)?.distant).toBe(true);
  expect(zoom(0.51)?.distant).toBe(false);
  expect(zoom(0.49)?.distant).toBe(true);
});

test.each([false, true])(
  "indexed 10k grid never omits a visible card (vertical %s)",
  (vertical) => {
    let seed = 37;
    const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32;
    const cols = vertical ? 50 : 200;
    const width = 260 * cols,
      height = 190 * (10_000 / cols);
    const nodes = Array.from({ length: 10_000 }, (_, i) =>
      card(
        String(i),
        (i % cols) * 260,
        Math.floor(i / cols) * 190,
        72 + random() * 180,
        30 + random() * 150,
      ),
    );
    const read = sceneWindow({ width, height, nodes, edges: [] });
    const overview = read(800, 500, camera(0, 0, 0.01))!;
    expect(overview.distant).toBe(true);
    expect(overview.nodes).toBe(nodes);
    let mounted = overview;
    for (let i = 0; i < 60; i++) {
      const { scale, translateX, translateY } = camera(
        random() * width - 320,
        random() * height - 200,
        0.08 + random() * 2,
      );
      mounted = read(800, 500, { scale, translateX, translateY }) ?? mounted;
      const active = new Set(mounted.nodes);
      expect(active.size).toBe(mounted.nodes.length);
      const missing = nodes.filter(
        (n) =>
          n.x * scale + translateX <= 800 &&
          (n.x + n.width) * scale + translateX >= 0 &&
          n.y * scale + translateY <= 500 &&
          (n.y + n.height) * scale + translateY >= 0 &&
          !active.has(n),
      );
      expect(missing).toEqual([]);
    }
    expect(read(800, 500, camera(0, 0, 1))!.distant).toBe(false);
    expect(read(800, 500, camera(0, 0, 0.01))!.nodes).toBe(nodes);
  },
);
