import { layoutLineageGraph, type PositionedLayoutNode } from "../layout/index.js";
import type { NormalizedLineageGraph } from "../graph/types.js";
import type { ResolvedLineageViewerOptions } from "../public-api/options.js";
import type { FieldDisplay } from "../view/field-density.js";
import {
  fieldRowCenter,
  fieldRowHeight,
  nodeHeaderHeight,
  measureNodeHeight,
} from "./node-metrics.js";
import type { RenderEdge, RenderNode, RenderScene } from "./types.js";
import { planOrthogonalRoutes } from "./orthogonal-route.js";
import { createCrossLayerRouter } from "./cross-layer-route.js";

type PlacedNode = RenderNode & PositionedLayoutNode;

const sceneCache = new WeakMap<NormalizedLineageGraph, Map<string, RenderScene>>();
const maximumCachedLayouts = 8;

export function createLayeredRenderScene(
  graph: NormalizedLineageGraph,
  options: ResolvedLineageViewerOptions,
  display?: ReadonlyMap<string, FieldDisplay>,
): RenderScene {
  const cacheKey = layoutCacheKey(options);
  const cached = sceneCache.get(graph)?.get(cacheKey);
  if (!display && cached !== undefined) return cached;
  const nodeHeightById = new Map(
    graph.nodes.map((node) => {
      const item = display?.get(node.id);
      const height = item
        ? Math.max(
            options.nodeHeight,
            nodeHeaderHeight(item.node) + ((item.node.fields?.length ?? 0) + 1) * fieldRowHeight,
          )
        : measureNodeHeight(node, options.nodeHeight);
      return [node.id, height];
    }),
  );
  const base = layoutLineageGraph(graph, { ...options, nodeHeightById });
  const plan =
    options.edgeRouting === "orthogonal" ? planOrthogonalRoutes(graph, base, options) : undefined;
  const layout = plan?.layout ?? base;
  const nodes: PlacedNode[] = layout.nodes.map((position) => ({
    ...position,
    node: display?.get(position.id)?.node ?? graph.nodeById.get(position.id)!,
    ...(display?.has(position.id) ? { totalFields: display.get(position.id)!.total } : {}),
  }));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const fractions = routeFractions(graph, byId, options.direction);
  const crossLayer = createCrossLayerRouter(layout.nodes, options);
  const ports = options.portStyle === "circle" ? new Map<PlacedNode, Map<string, Point>>() : null;
  const edges: RenderEdge[] = [];
  for (const edge of graph.edges) {
    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    if (!source || !target) continue;
    const { path, labelX, labelY, start, end } = routeEdge(
      source,
      target,
      edge,
      options.direction,
      fractions.ports.get(edge.key) ?? 0,
      fractions.lanes.get(edge.key) ?? 0,
      crossLayer,
      plan?.route(edge.key, source, target),
    );
    edges.push({ key: edge.key, edge, path, labelX, labelY });
    if (ports && edge.sourceField === undefined && edge.targetField === undefined) {
      addPort(ports, source, start);
      addPort(ports, target, end);
    }
  }
  const scene = {
    width: layout.width,
    height: layout.height,
    nodes: ports?.size
      ? nodes.map((node) => {
          const points = ports.get(node);
          return points ? { ...node, ports: [...points.values()] } : node;
        })
      : nodes,
    edges,
  };
  if (display) return scene;
  const graphCache = sceneCache.get(graph) ?? new Map<string, RenderScene>();
  if (graphCache.size >= maximumCachedLayouts) graphCache.delete(graphCache.keys().next().value!);
  graphCache.set(cacheKey, scene);
  sceneCache.set(graph, graphCache);
  return scene;
}

// Store the router's exact endpoint relative to the original card, even when
// parallel edges moved the attachment point or a loop uses a different side.
function addPort(ports: Map<PlacedNode, Map<string, Point>>, node: PlacedNode, point: Point) {
  let points = ports.get(node);
  if (!points) {
    points = new Map<string, Point>();
    ports.set(node, points);
  }
  const x = point.x - node.x;
  const y = point.y - node.y;
  points.set(`${x},${y}`, { x, y });
}

/** Distribute coincident ports separately from wires sharing a routing channel. */
function routeFractions(
  graph: NormalizedLineageGraph,
  nodes: ReadonlyMap<string, PlacedNode>,
  direction: ResolvedLineageViewerOptions["direction"],
) {
  const ports = new Map<string, string[]>();
  const lanes = new Map<string, string[]>();
  const vertical = direction === "TB" || direction === "BT";
  for (const edge of graph.edges) {
    const source = nodes.get(edge.source)!;
    const target = nodes.get(edge.target)!;
    const rows =
      edge.sourceField !== undefined && edge.targetField !== undefined
        ? [rowCenter(source, edge.sourceField), rowCenter(target, edge.targetField)]
        : [];
    group(ports, JSON.stringify([edge.source, edge.target, ...rows]), edge.key);
    if (target.rank > source.rank + 1 || (vertical && rows.length && target.rank > source.rank)) {
      // Nested shortcuts (A→E and B→D) can share the same midpoint.
      group(lanes, JSON.stringify([source.blockKey, source.rank + target.rank]), edge.key);
    }
  }
  return { ports: fractions(ports, 1), lanes: fractions(lanes, 0) };
}

function group(groups: Map<string, string[]>, pair: string, key: string) {
  const keys = groups.get(pair);
  if (keys) keys.push(key);
  else groups.set(pair, [key]);
}

// Leave a margin on each end of a port. Routing channels already include that margin.
function fractions(groups: ReadonlyMap<string, string[]>, margin: number) {
  const result = new Map<string, number>();
  for (const keys of groups.values()) {
    if (keys.length > 1)
      keys.forEach((key, i) =>
        result.set(key, (i + margin) / (keys.length - 1 + 2 * margin) - 0.5),
      );
  }
  return result;
}

function rowCenter(node: RenderNode, field: string) {
  return (
    fieldRowCenter(node.node, field) ??
    (node.totalFields === undefined ? null : node.height - fieldRowHeight / 2)
  );
}

function layoutCacheKey(options: ResolvedLineageViewerOptions): string {
  return JSON.stringify([
    options.direction,
    options.nodeAlignment,
    options.edgeRouting,
    options.portStyle,
    options.nodeWidth,
    options.nodeHeight,
    options.layerGap,
    options.nodeGap,
  ]);
}

interface RoutedEdge {
  readonly start: Point;
  readonly end: Point;
  readonly path: string;
  readonly labelX: number;
  readonly labelY: number;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

function routeEdge(
  source: PlacedNode,
  target: PlacedNode,
  edge: NormalizedLineageGraph["edges"][number],
  direction: ResolvedLineageViewerOptions["direction"],
  fraction: number,
  lane: number,
  crossLayer: ReturnType<typeof createCrossLayerRouter>,
  planned: ReturnType<ReturnType<typeof planOrthogonalRoutes>["route"]>,
): RoutedEdge {
  if (planned) {
    if (planned.path !== undefined) return planned;
    const { start, end } = planned;
    return { start, end, ...crossLayer(source, target, start, end, false, lane) };
  }
  const vertical = direction === "TB" || direction === "BT";
  const forward = direction === "LR" || direction === "TB";
  const sourceRow = edge.sourceField === undefined ? null : rowCenter(source, edge.sourceField);
  const targetRow = edge.targetField === undefined ? null : rowCenter(target, edge.targetField);
  const field = sourceRow !== null && targetRow !== null;
  let start: Point;
  let end: Point;
  if (field) {
    const offset = fraction * fieldRowHeight;
    start = { x: source.x + (forward ? source.width : 0), y: source.y + sourceRow + offset };
    end = { x: target.x + (forward ? 0 : target.width), y: target.y + targetRow + offset };
    if (source.id === target.id) return columnSelfLoop(source, start, end, forward, edge.key);
    if (source.rank === target.rank)
      return sameLayerColumnCurve(source, target, start, end, direction, edge.key);
  } else {
    if (fraction !== 0) {
      const port = (node: PlacedNode) =>
        vertical
          ? { ...node, x: node.x + node.width * fraction }
          : { ...node, y: node.y + node.height * fraction };
      source = port(source);
      target = port(target);
    }
    if (source.id === target.id) return selfLoop(source, direction);
    if (source.rank === target.rank) return sameLayerCurve(source, target, vertical, edge.key);
    if (vertical) {
      start = { x: source.x + source.width / 2, y: source.y + (forward ? source.height : 0) };
      end = { x: target.x + target.width / 2, y: target.y + (forward ? 0 : target.height) };
    } else {
      start = { x: source.x + (forward ? source.width : 0), y: source.y + source.height / 2 };
      end = { x: target.x + (forward ? 0 : target.width), y: target.y + target.height / 2 };
    }
  }
  if (target.rank > source.rank + 1 || vertical)
    return { start, end, ...crossLayer(source, target, start, end, field, lane) };
  const middle = (start.x + end.x) / 2;
  return cubicRoute(start, { x: middle, y: start.y }, { x: middle, y: end.y }, end);
}

function sameLayerColumnCurve(
  source: RenderNode,
  target: RenderNode,
  start: Point,
  end: Point,
  direction: ResolvedLineageViewerOptions["direction"],
  key: string,
): RoutedEdge {
  const forward = direction === "LR" || direction === "TB";
  const offset = 28 + (stableOffset(key) % 3) * 12;
  if (direction === "TB" || direction === "BT") {
    const y = forward
      ? Math.max(source.y + source.height, target.y + target.height) + offset
      : Math.min(source.y, target.y) - offset;
    return cubicRoute(start, { x: start.x, y }, { x: end.x, y }, end);
  }
  const x = forward
    ? Math.max(source.x + source.width, target.x + target.width) + offset
    : Math.min(source.x, target.x) - offset;
  return cubicRoute(start, { x, y: start.y }, { x, y: end.y }, end);
}

function columnSelfLoop(
  node: RenderNode,
  start: Point,
  end: Point,
  forward: boolean,
  key: string,
): RoutedEdge {
  const offset = 36 + (stableOffset(key) % 3) * 10;
  const outerX = forward ? node.x + node.width + offset : node.x - offset;
  if (start.y !== end.y) {
    return cubicRoute(start, { x: outerX, y: start.y }, { x: outerX, y: end.y }, end);
  }
  return cubicRoute(start, { x: outerX, y: start.y - 28 }, { x: outerX, y: end.y + 28 }, end);
}

function sameLayerCurve(
  source: RenderNode,
  target: RenderNode,
  vertical: boolean,
  key: string,
): RoutedEdge {
  const offset = 28 + (stableOffset(key) % 3) * 12;
  if (vertical) {
    const startX = source.x + source.width / 2;
    const endX = target.x + target.width / 2;
    const y = Math.min(source.y, target.y) - offset;
    return cubicRoute(
      { x: startX, y: source.y },
      { x: startX, y },
      { x: endX, y },
      { x: endX, y: target.y },
    );
  }
  const startY = source.y + source.height / 2;
  const endY = target.y + target.height / 2;
  const x = Math.min(source.x, target.x) - offset;
  return cubicRoute(
    { x: source.x, y: startY },
    { x, y: startY },
    { x, y: endY },
    { x: target.x, y: endY },
  );
}

function selfLoop(
  node: RenderNode,
  direction: ResolvedLineageViewerOptions["direction"],
): RoutedEdge {
  const vertical = direction === "TB" || direction === "BT";
  if (vertical) {
    const x = node.x + node.width / 2;
    const y = node.y;
    return cubicRoute({ x, y }, { x: x + 40, y: y - 36 }, { x: x - 40, y: y - 36 }, { x, y });
  }
  const x = node.x + node.width;
  const y = node.y + node.height / 2;
  return cubicRoute({ x, y }, { x: x + 40, y: y - 36 }, { x: x + 40, y: y + 36 }, { x, y: y + 1 });
}

function cubicRoute(start: Point, control1: Point, control2: Point, end: Point): RoutedEdge {
  // At t = 0.5 the cubic coefficients are 1/8, 3/8, 3/8, 1/8.
  const midpoint = (axis: "x" | "y") =>
    (start[axis] + 3 * control1[axis] + 3 * control2[axis] + end[axis]) / 8;
  return {
    start,
    end,
    path: `M ${start.x} ${start.y} C ${control1.x} ${control1.y}, ${control2.x} ${control2.y}, ${end.x} ${end.y}`,
    labelX: midpoint("x"),
    labelY: midpoint("y"),
  };
}

function stableOffset(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1)
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  return hash;
}
