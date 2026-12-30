import type { SceneBounds, ViewportTransform } from "../interactions/viewport-types.js";
import type { RenderScene, RenderNode, RenderEdge } from "./types.js";

// Small scenes retain persistent SVG nodes, including off-screen access via CSS parts.
export const windowThreshold = 1000;
const tile = 512;
const overscan = 144;
const detailScale = 0.5;

interface Entry<T> extends SceneBounds {
  item: T;
  order: number;
}

// Index along the longest axis. Long crossing edges go in a single overflow
// list instead of occupying potentially thousands of tiles.
function spatialIndex<T>(items: readonly T[], vertical: boolean, bounds: (item: T) => SceneBounds) {
  const bins = new Map<number, Entry<T>[]>();
  const long: Entry<T>[] = [];
  const start = (box: SceneBounds) => Math.floor((vertical ? box.y : box.x) / tile);
  const end = (box: SceneBounds) =>
    Math.floor((vertical ? box.y + box.height : box.x + box.width) / tile);
  items.forEach((item, order) => {
    const box = bounds(item);
    const entry = { item, order, x: box.x, y: box.y, width: box.width, height: box.height };
    const first = start(box),
      last = end(box);
    if (last - first > 8 || !Number.isSafeInteger(first) || !Number.isSafeInteger(last)) {
      long.push(entry);
      return;
    }
    for (let bin = first; bin <= last; bin++) {
      const list = bins.get(bin);
      if (list) list.push(entry);
      else bins.set(bin, [entry]);
    }
  });
  return (box: SceneBounds) => {
    const first = start(box),
      last = end(box);
    const result: Entry<T>[] = [];
    const visit = (entry: Entry<T>) => {
      if (
        entry.x <= box.x + box.width &&
        entry.x + entry.width >= box.x &&
        entry.y <= box.y + box.height &&
        entry.y + entry.height >= box.y
      )
        result.push(entry);
    };
    // Visit each item only in the first queried bin it intersects, then restore paint order.
    function read(bin: number, list?: Entry<T>[]) {
      if (list) for (const entry of list) if (bin === first || start(entry) === bin) visit(entry);
    }
    if (last - first > bins.size || !Number.isSafeInteger(first) || !Number.isSafeInteger(last)) {
      for (const [bin, list] of bins) if (bin >= first && bin <= last) read(bin, list);
    } else {
      for (let bin = first; bin <= last; bin++) read(bin, bins.get(bin));
    }
    long.forEach(visit);
    return result.sort((a, b) => a.order - b.order).map((entry) => entry.item);
  };
}

export interface WindowContents {
  nodes: readonly RenderNode[];
  edges: readonly RenderEdge[];
  distant: boolean;
}

export function sceneWindow(scene: RenderScene) {
  const vertical = scene.height >= scene.width;
  const nodes = spatialIndex(scene.nodes, vertical, (node) => node);
  const byId = new Map(scene.nodes.map((node) => [node.id, node]));
  const edges = spatialIndex(scene.edges, vertical, (edge) => {
    const a = byId.get(edge.edge.source)!,
      b = byId.get(edge.edge.target)!;
    // The routing channel can be outside both cards. Include its midpoint,
    // the label, and room for the outer handles of same-rank curves and loops.
    const half = edge.edge.label.length * 8;
    const x = Math.min(a.x, b.x, edge.labelX - half) - 64;
    const y = Math.min(a.y, b.y, edge.labelY) - 64;
    return {
      x,
      y,
      width: Math.max(a.x + a.width, b.x + b.width, edge.labelX + half) + 64 - x,
      height: Math.max(a.y + a.height, b.y + b.height, edge.labelY) + 64 - y,
    };
  });
  let cached: { box: SceneBounds; scale: number } | null = null;
  return (width: number, height: number, transform: ViewportTransform): WindowContents | null => {
    if (!width || !height) return null;
    const { scale, translateX, translateY } = transform;
    const left = -translateX / scale,
      top = -translateY / scale;
    const right = left + width / scale,
      bottom = top + height / scale;
    if (
      cached &&
      scale < detailScale === cached.scale < detailScale &&
      scale < cached.scale * 1.35 &&
      left >= cached.box.x &&
      top >= cached.box.y &&
      right <= cached.box.x + cached.box.width &&
      bottom <= cached.box.y + cached.box.height
    )
      return null;
    const pad = overscan / scale;
    const box = {
      x: left - pad,
      y: top - pad,
      width: right - left + 2 * pad,
      height: bottom - top + 2 * pad,
    };
    cached = { box, scale };
    const inside =
      box.x <= 0 &&
      box.y <= 0 &&
      box.x + box.width >= scene.width &&
      box.y + box.height >= scene.height;
    const visible = inside ? scene.nodes : nodes(box);
    return {
      nodes: visible,
      edges: inside ? scene.edges : edges(box),
      distant: visible.length > 480 && scale < detailScale,
    };
  };
}
