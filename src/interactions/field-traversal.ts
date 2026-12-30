import type { NormalizedLineageEdge, NormalizedLineageGraph } from "../graph/index.js";

export interface FieldReference {
  readonly nodeId: string;
  readonly fieldId: string;
}

export type FieldTraversalMode = "both" | "upstream" | "downstream" | "connected";

export interface FieldTraversalResult {
  readonly fieldKeys: ReadonlySet<string>;
  readonly edgeKeys: ReadonlySet<string>;
}

interface FieldTraversalIndex {
  readonly fieldKeys: ReadonlySet<string>;
  readonly incoming: ReadonlyMap<string, readonly NormalizedLineageEdge[]>;
  readonly outgoing: ReadonlyMap<string, readonly NormalizedLineageEdge[]>;
  readonly results: Map<string, FieldTraversalResult>;
}

const indexes = new WeakMap<NormalizedLineageGraph, FieldTraversalIndex>();

export function fieldReferenceKey(reference: FieldReference): string {
  return JSON.stringify([reference.nodeId, reference.fieldId]);
}

export function traverseFieldLineage(
  graph: NormalizedLineageGraph,
  start: FieldReference,
  mode: FieldTraversalMode,
): FieldTraversalResult {
  const startKey = fieldReferenceKey(start);
  const traversalIndex = getFieldTraversalIndex(graph);
  if (!traversalIndex.fieldKeys.has(startKey)) return emptyResult();
  const cacheKey = `${mode}\u0000${startKey}`;
  const cached = traversalIndex.results.get(cacheKey);
  if (cached !== undefined) return cached;

  const fieldKeys = new Set([startKey]);
  const edgeKeys = new Set<string>();
  walkLineage(graph, start, mode, (edge, _from, to) => {
    edgeKeys.add(edge.key);
    fieldKeys.add(to);
  });
  const result = { fieldKeys, edgeKeys };
  if (traversalIndex.results.size >= 32)
    traversalIndex.results.delete(traversalIndex.results.keys().next().value!);
  traversalIndex.results.set(cacheKey, result);
  return result;
}

/** Preserve 1.x field/animation semantics for hosts that have not opted in. */
export function traceMode(mode: FieldTraversalMode, directedTrace: boolean): FieldTraversalMode {
  return mode === "both" && !directedTrace ? "connected" : mode;
}

/**
 * Highlights, scopes and animation use the same walk. Return false from the visitor
 * to stop early, for example when a trace exceeds the animation budget.
 */
export function walkLineage(
  graph: NormalizedLineageGraph,
  start: string | FieldReference,
  mode: FieldTraversalMode,
  visit: (
    edge: NormalizedLineageEdge,
    from: string,
    to: string,
    forward: boolean,
  ) => boolean | void,
  maxDepth = Infinity,
): void {
  const fields = typeof start === "string" ? null : getFieldTraversalIndex(graph);
  const root = typeof start === "string" ? start : fieldReferenceKey(start);
  const incoming = fields?.incoming ?? graph.incomingByNodeId;
  const outgoing = fields?.outgoing ?? graph.outgoingByNodeId;
  // Interleave independent searches one hop at a time. When both directions reach
  // an edge in a cycle, animation can then orient it from the nearer endpoint.
  const passes = mode === "both" ? ["downstream", "upstream"] : [mode];
  const queue = passes.map((pass) => ({
    from: root,
    seen: new Set([root]),
    directions: pass === "connected" ? [true, false] : [pass === "downstream"],
  }));
  let cursor = 0;
  for (let depth = 0; depth < maxDepth && cursor < queue.length; depth++) {
    const end = queue.length;
    while (cursor < end) {
      const { from, seen, directions } = queue[cursor++]!;
      for (const forward of directions) {
        for (const edge of (forward ? outgoing : incoming).get(from) ?? []) {
          const nodeId = forward ? edge.target : edge.source;
          const to = fields
            ? fieldReferenceKey({
                nodeId,
                fieldId: forward ? edge.targetField! : edge.sourceField!,
              })
            : nodeId;
          if (visit(edge, from, to, forward) === false) return;
          if (seen.has(to)) continue;
          seen.add(to);
          queue.push({ from: to, seen, directions });
        }
      }
    }
  }
}

export function getFieldTraversalIndex(graph: NormalizedLineageGraph): FieldTraversalIndex {
  const cached = indexes.get(graph);
  if (cached !== undefined) return cached;
  const fieldKeys = new Set<string>();
  for (const node of graph.nodes)
    for (const field of node.fields ?? [])
      fieldKeys.add(fieldReferenceKey({ nodeId: node.id, fieldId: field.id }));
  const incoming = new Map<string, NormalizedLineageEdge[]>();
  const outgoing = new Map<string, NormalizedLineageEdge[]>();
  for (const edge of graph.edges) {
    if (edge.sourceField === undefined || edge.targetField === undefined) continue;
    append(outgoing, fieldReferenceKey({ nodeId: edge.source, fieldId: edge.sourceField }), edge);
    append(incoming, fieldReferenceKey({ nodeId: edge.target, fieldId: edge.targetField }), edge);
  }
  const created = { fieldKeys, incoming, outgoing, results: new Map() };
  indexes.set(graph, created);
  return created;
}

function append(
  index: Map<string, NormalizedLineageEdge[]>,
  key: string,
  edge: NormalizedLineageEdge,
): void {
  const edges = index.get(key);
  if (edges) edges.push(edge);
  else index.set(key, [edge]);
}

function emptyResult(): FieldTraversalResult {
  return { fieldKeys: new Set(), edgeKeys: new Set() };
}
