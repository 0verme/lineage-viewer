import type { PositionedLayoutNode } from "../layout/index.js";
import type { ResolvedLineageViewerOptions } from "../public-api/options.js";
import type { RenderEdge } from "./types.js";

type Point = { x: number; y: number };
type Span = { low: number; high: number };
type Band = {
  start: number;
  end: number;
  cards: Span[];
  corridors: Map<number, Span[]>;
};

/** Work in (distance along the flow, transverse position) for all four directions. */
export function createCrossLayerRouter(
  nodes: readonly PositionedLayoutNode[],
  { direction, layerGap, nodeGap }: ResolvedLineageViewerOptions,
) {
  const vertical = direction === "TB" || direction === "BT";
  const sign = direction === "RL" || direction === "BT" ? -1 : 1;
  const along = (p: Point) => sign * (vertical ? p.y : p.x);
  const across = (p: Point) => (vertical ? p.x : p.y);
  const point = (u: number, v: number) => (vertical ? `${v} ${sign * u}` : `${sign * u} ${v}`);
  const blocks = new Map<string, Band[]>();

  // Disconnected blocks have independent ranks and, in vertical layouts, different rank heights.
  function indexBands() {
    for (const node of nodes) {
      const bands = blocks.get(node.blockKey) ?? [];
      blocks.set(node.blockKey, bands);
      const size = vertical ? node.height : node.width;
      const start = along(node) - (sign < 0 ? size : 0);
      const band = (bands[node.rank] ??= {
        start,
        end: start + size,
        cards: [],
        corridors: new Map(),
      });
      band.start = Math.min(start, band.start);
      band.end = Math.max(start + size, band.end);
      const low = across(node);
      band.cards.push({ low: low - 16, high: low + (vertical ? node.width : node.height) + 16 });
    }
  }

  return function route(
    source: PositionedLayoutNode,
    target: PositionedLayoutNode,
    start: Point,
    end: Point,
    field: boolean,
    fraction: number,
  ): Pick<RenderEdge, "path" | "labelX" | "labelY"> {
    if (!blocks.size) indexBands();
    const bands = blocks.get(source.blockKey)!;
    const first = bands[source.rank]!;
    const last = bands[target.rank]!;
    let from = across(start);
    let to = across(end);
    let path = `M ${start.x} ${start.y}`;
    let tail = "";
    // Vertical field wires still attach to the left/right of a row. Leave the card
    // sideways before travelling along its face, including when a sibling is taller.
    if (vertical && field) {
      const side = Math.min(12, nodeGap / 2) * (1 + fraction * 0.7);
      from += sign * side;
      to -= sign * side;
      const turn = Math.min(side, layerGap / 10);
      const a = along(start);
      const b = along(end);
      path += ` C ${point(a, from)}, ${point(a, from)}, ${point(a + turn, from)}`;
      tail = ` L ${point(b - turn, to)} C ${point(b, to)}, ${point(b, to)}, ${end.x} ${end.y}`;
    }
    // Short table cards are centered in their rank. Stay within their width until
    // the tallest sibling clears, then turn entirely inside the vertical gap.
    if (target.rank === source.rank + 1) {
      const mid = first.end + layerGap * (0.5 + fraction * 0.5);
      const a = field ? mid - layerGap * 0.15 : first.end;
      const b = field ? mid + layerGap * 0.15 : last.start;
      if (along(start) < a) path += ` L ${point(a, from)}`;
      path += ` C ${point(mid, from)}, ${point(mid, to)}, ${point(b, to)}`;
      if (!field && b < along(end)) tail = ` L ${end.x} ${end.y}`;
      return { path: path + tail, labelX: (from + to) / 2, labelY: sign * mid };
    }
    const spans = blockedSpans(bands, source.rank + 1, target.rank);
    const lane = freeLane(spans, (across(start) + across(end)) / 2) + fraction * 12;
    // Keep the middle of the gap free for wires between adjacent field rows.
    const inset = layerGap * (vertical && field ? 0.24 : 0.5);
    const depart = first.end + inset;
    const arrive = last.start - inset;
    const bend = inset - layerGap * 0.1;
    // Keep both bends inside the inter-rank gaps. Only the clear straight section
    // crosses intervening ranks. The focus and label anchor lie on that section.
    path += ` L ${point(depart - bend, from)} C ${point(depart, from)}, ${point(depart, lane)}, ${point(depart + bend, lane)}`;
    path += ` L ${point(arrive - bend, lane)} C ${point(arrive, lane)}, ${point(arrive, to)}, ${point(arrive + bend, to)}`;
    path += tail || ` L ${end.x} ${end.y}`;
    const center = (sign * (depart + arrive)) / 2;
    return { path, labelX: vertical ? lane : center, labelY: vertical ? center : lane };
  };
}

/** Merge occupied intervals in [from, to). Reuse power-of-two ranges across long edges. */
function blockedSpans(bands: Band[], from: number, to: number): Span[] {
  const cache = bands[from]!.corridors;
  const existing = cache.get(to);
  if (existing) return existing;
  let cards = bands[from]!.cards;
  if (to - from > 1) {
    const size = 2 ** Math.floor(Math.log2(to - from - 1));
    const pivot = from + size;
    cards = [...blockedSpans(bands, from, pivot), ...blockedSpans(bands, pivot, to)];
  }
  const spans: Span[] = [];
  for (const { low, high } of cards.sort((a, b) => a.low - b.low)) {
    const previous = spans.at(-1);
    // A 32px gap can fit a channel with up to 6px offset on either side.
    if (previous && low < previous.high) previous.high = Math.max(previous.high, high);
    else spans.push({ low, high });
  }
  cache.set(to, spans);
  return spans;
}

function freeLane(spans: Span[], preferred: number): number {
  let left = 0;
  let right = spans.length;
  while (left < right) {
    const mid = Math.floor((left + right) / 2);
    const { low, high } = spans[mid]!;
    if (preferred <= low) right = mid;
    else if (preferred >= high) left = mid + 1;
    else return preferred - low < high - preferred ? low : high;
  }
  return preferred;
}
