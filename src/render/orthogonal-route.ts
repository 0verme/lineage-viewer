import type { NormalizedLineageGraph } from "../graph/types.js";
import type { LayeredLayout, PositionedLayoutNode as Card } from "../layout/index.js";
import type { ResolvedLineageViewerOptions } from "../public-api/options.js";
import { nodeHeaderHeight } from "./node-metrics.js";

interface Wire {
  key: string;
  from: number;
  to: number;
  lane: number;
}

interface Band {
  end: number;
  wires: Wire[];
  offset: number;
}

const low = (w: Wire) => Math.min(w.from, w.to);
const high = (w: Wire) => Math.max(w.from, w.to);

// Within each overlapping group, short turns from the same source go on the
// outside. Mirroring the order for up-going wires avoids crossing the fan.
function assignLanes(wires: Wire[]) {
  wires.sort((a, b) => low(a) - low(b) || high(a) - high(b) || a.key.localeCompare(b.key));
  let width = 0;
  for (let begin = 0; begin < wires.length;) {
    let end = begin + 1;
    let limit = high(wires[begin]!);
    while (end < wires.length && low(wires[end]!) < limit + 12) {
      limit = Math.max(limit, high(wires[end++]!));
    }
    const count = end - begin;
    width = Math.max(width, count);
    let left = 0,
      right = count - 1;
    for (let i = begin; i < end; i++) {
      const wire = wires[i]!;
      const index = wire.from < wire.to ? right-- : left++;
      wire.lane = count === 1 ? 0.5 : index / (count - 1);
    }
    begin = end;
  }
  return width;
}

// All measurements below are in scene units. Use one flow axis for LR/RL/TB/BT.
// Offsets on the two faces of a card are independent, even for parallel edges.
export function planOrthogonalRoutes(
  graph: NormalizedLineageGraph,
  layout: LayeredLayout,
  { direction, layerGap }: ResolvedLineageViewerOptions,
) {
  const vertical = direction === "TB" || direction === "BT";
  const sign = direction === "RL" || direction === "BT" ? -1 : 1;
  const across = (card: Card) => (vertical ? card.x : card.y);
  // In mixed scenes a horizontal table port must never land on a field row.
  const size = (card: Card) => {
    if (vertical) return card.width;
    const node = graph.nodeById.get(card.id)!;
    return node.fields?.length ? Math.min(card.height, nodeHeaderHeight(node)) : card.height;
  };
  const center = (card: Card) => across(card) + size(card) / 2;
  const along = (card: Card) => sign * (vertical ? card.y : card.x);
  const length = (card: Card) => (vertical ? card.height : card.width);
  const exit = (card: Card) => along(card) + (sign > 0 ? length(card) : 0);
  const cards = new Map(layout.nodes.map((n) => [n.id, n]));
  const blocks = new Map<string, Band[]>();
  for (const card of layout.nodes) {
    const bands = blocks.get(card.blockKey) ?? [];
    blocks.set(card.blockKey, bands);
    const band = (bands[card.rank] ??= { end: exit(card), wires: [], offset: 0 });
    band.end = Math.max(band.end, exit(card));
  }
  const bandFor = (card: Card) => blocks.get(card.blockKey)![card.rank]!;
  const wires = new Map<string, Wire>();
  const outgoing = new Map<Card, Wire[]>(),
    incoming = new Map<Card, Wire[]>();
  for (const edge of graph.edges) {
    if (edge.sourceField !== undefined || edge.targetField !== undefined) continue;
    const a = cards.get(edge.source)!,
      b = cards.get(edge.target)!;
    if (b.rank <= a.rank) continue;
    const wire = { key: edge.key, from: center(a), to: center(b), lane: 0 };
    wires.set(edge.key, wire);
    if (!outgoing.has(a)) outgoing.set(a, []);
    if (!incoming.has(b)) incoming.set(b, []);
    outgoing.get(a)!.push(wire);
    incoming.get(b)!.push(wire);
    if (b.rank === a.rank + 1) bandFor(a).wires.push(wire);
  }

  // Sort both sides by the *original* opposite centers before moving any port.
  for (const group of outgoing.values()) group.sort((a, b) => a.to - b.to);
  for (const group of incoming.values()) group.sort((a, b) => a.from - b.from);
  function distribute(groups: Map<Card, Wire[]>, side: "from" | "to") {
    for (const [card, group] of groups) {
      if (group.length < 2) continue;
      const step = Math.min(group.length === 2 ? 30 : 21, (size(card) * 0.72) / (group.length - 1));
      group.forEach((w, i) => {
        w[side] += (i - (group.length - 1) / 2) * step;
      });
    }
  }
  distribute(outgoing, "from");
  distribute(incoming, "to");
  // Keep aligned edges straight. Otherwise stagger lone ports towards their
  // peer, so unrelated horizontal stubs in the same row do not line up.
  const nudge = (card: Card, to: number) => {
    const delta = to - center(card);
    return (
      center(card) +
      Math.sign(delta) *
        Math.min(Math.abs(delta), size(card) * 0.24, Math.abs(delta) <= 21 ? 21 : 15)
    );
  };
  for (const [card, group] of outgoing) {
    if (group.length === 1) group[0]!.from = nudge(card, group[0]!.to);
  }
  for (const [card, group] of incoming) {
    if (group.length === 1) group[0]!.to = nudge(card, group[0]!.from);
  }

  const targetPorts = new Map<Wire, { card: Card; index: number }>();
  for (const [card, group] of incoming)
    group.forEach((wire, index) => targetPorts.set(wire, { card, index }));
  // Stagger unrelated ports across the gap. With a many-to-many mapping the
  // symmetrical outgoing and incoming offsets can otherwise form a false
  // straight connection. Search locally so large ranks stay O(E log E).
  for (const bands of blocks.values()) {
    for (const band of bands) {
      const starts = band.wires.map((w) => w.from).sort((a, b) => a - b);
      const clear = (y: number, clearance = 8) => {
        let l = 0,
          r = starts.length;
        while (l < r) {
          const m = (l + r) >>> 1;
          if (starts[m]! < y - clearance) l = m + 1;
          else r = m;
        }
        return l === starts.length || starts[l]! >= y + clearance;
      };
      // Short field headers may not fit a full stagger. Prefer the widest
      // spacing that keeps the incoming ports ordered and inside the header.
      const spacing = [
        { shift: 9, separation: 12, clearance: 8 },
        { shift: 5, separation: 8, clearance: 4 },
        { shift: 3, separation: 5, clearance: 2 },
      ];
      for (const w of band.wires) {
        if (w.from === w.to || clear(w.to)) continue;
        const { card, index } = targetPorts.get(w)!;
        const group = incoming.get(card)!;
        const start = across(card);
        for (const { shift, separation, clearance } of spacing) {
          const min = Math.max(start + 6, (group[index - 1]?.to ?? -Infinity) + separation);
          const max = Math.min(
            start + size(card) - 6,
            (group[index + 1]?.to ?? Infinity) - separation,
          );
          const step = Math.sign(w.from - w.to) * shift;
          const candidate = [w.to + step, w.to - step].find(
            (y) => y >= min && y <= max && clear(y, clearance),
          );
          if (candidate !== undefined) {
            w.to = candidate;
            break;
          }
        }
      }
    }
  }

  // Only widen occupied gaps, and keep a bounded scene for high fan-out.
  // The tallest sibling determines the boundary in vertical layouts.
  let oldEnd = -Infinity,
    newEnd = -Infinity;
  for (const bands of blocks.values()) {
    let offset = 0;
    for (const band of bands) {
      band.offset = offset;
      oldEnd = Math.max(oldEnd, band.end);
      newEnd = Math.max(newEnd, band.end + offset);
      if (!band.wires.length) continue;
      const count = assignLanes(band.wires.filter((w) => w.from !== w.to));
      const gap = Math.max(layerGap, count ? Math.min(208, 52 + 26 * (count - 1)) : 24);
      for (const wire of band.wires) {
        wire.lane =
          band.end + offset + (wire.from === wire.to ? gap / 2 : 24 + wire.lane * (gap - 52));
      }
      offset += gap - layerGap;
    }
  }
  const extra = blocks.size ? newEnd - oldEnd : 0;
  const shift = sign < 0 ? extra : 0;
  const nodes = layout.nodes.map((card) => {
    const delta = shift + sign * bandFor(card).offset;
    return vertical ? { ...card, y: card.y + delta } : { ...card, x: card.x + delta };
  });
  const point = (u: number, v: number) =>
    vertical ? { x: v, y: sign * u } : { x: sign * u, y: v };
  const xy = (u: number, v: number) => (vertical ? `${v} ${sign * u}` : `${sign * u} ${v}`);
  return {
    layout: {
      nodes,
      width: layout.width + (vertical ? 0 : extra),
      height: layout.height + (vertical ? extra : 0),
    },
    route(key: string, a: Card, b: Card) {
      const wire = wires.get(key);
      if (!wire) return;
      const { from, to } = wire;
      const u = exit(a),
        v = exit(b) - length(b);
      const start = point(u, from),
        end = point(v, to);
      // Long jumps keep the obstacle-aware corridor router, using the new ports.
      if (b.rank > a.rank + 1) return { start, end };
      const lane = wire.lane + sign * shift;
      const r = Math.min(9, Math.abs(to - from) / 2);
      const dy = Math.sign(to - from) * r;
      let path = `M ${xy(u, from)}`;
      if (r) {
        path += ` L ${xy(lane - r, from)} Q ${xy(lane, from)}, ${xy(lane, from + dy)}`;
        path += ` L ${xy(lane, to - dy)} Q ${xy(lane, to)}, ${xy(lane + r, to)}`;
      }
      path += ` L ${xy(v, to)}`;
      const label = point(r ? lane : (u + v) / 2, (from + to) / 2);
      return { start, end, path, labelX: label.x, labelY: label.y };
    },
  };
}
