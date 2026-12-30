import type { LineageEdge, LineageScope, LineageViewMode } from "lineage-viewer";

export interface Endpoint {
  nodeId: string;
  fieldId?: string;
}

interface Neighbor {
  endpoint: Endpoint;
  edge: LineageEdge;
}
const adjacencyCache = new WeakMap<readonly LineageEdge[], Map<string, Map<string, Neighbor[]>>>();
const key = (item: Endpoint) => JSON.stringify([item.nodeId, item.fieldId]);

// A field traversal can cross only an explicit field-to-field mapping.
// A table traversal projects every loaded relationship onto its two assets.
function adjacencyFor(edges: readonly LineageEdge[], fieldLevel: boolean, upstream: boolean) {
  const cache = adjacencyCache.get(edges) ?? new Map<string, Map<string, Neighbor[]>>();
  const mode = String(fieldLevel) + "/" + String(upstream);
  const cached = cache.get(mode);
  if (cached) return cached;
  const adjacency = new Map<string, Neighbor[]>();
  for (const edge of edges) {
    let source: Endpoint = { nodeId: edge.source },
      target: Endpoint = { nodeId: edge.target };
    if (fieldLevel) {
      if (edge.sourceField === undefined || edge.targetField === undefined) continue;
      source.fieldId = edge.sourceField;
      target.fieldId = edge.targetField;
    }
    if (upstream) [source, target] = [target, source];
    const from = key(source);
    const neighbors = adjacency.get(from) ?? [];
    neighbors.push({ endpoint: target, edge });
    adjacency.set(from, neighbors);
  }
  cache.set(mode, adjacency);
  adjacencyCache.set(edges, cache);
  return adjacency;
}
export function traceDependencies(
  edges: readonly LineageEdge[],
  root: Endpoint,
  upstream: boolean,
  maxDepth = Infinity,
  traversed?: Set<LineageEdge>,
) {
  const adjacency = adjacencyFor(edges, root.fieldId !== undefined, upstream);
  const seen = new Set([key(root)]);
  const queue = [{ endpoint: root, depth: 0 }];
  for (let i = 0; i < queue.length; i++) {
    const { endpoint, depth } = queue[i]!;
    if (depth >= maxDepth) break;
    for (const { endpoint: next, edge } of adjacency.get(key(endpoint)) ?? []) {
      traversed?.add(edge);
      const id = key(next);
      if (seen.has(id)) continue;
      seen.add(id);
      queue.push({ endpoint: next, depth: depth + 1 });
    }
  }
  return queue.slice(1);
}

// Keep the inspector aligned with the scoped graph, including parallel edges and
// paths that reach an already visited field. A node ID alone is not a field key.
export function visibleRelationships(
  edges: readonly LineageEdge[],
  scope: LineageScope | null,
  view: LineageViewMode,
) {
  let result = edges;
  if (scope) {
    const keys = new Set<LineageEdge>();
    if (scope.direction !== "downstream") traceDependencies(edges, scope, true, scope.depth, keys);
    if (scope.direction !== "upstream") traceDependencies(edges, scope, false, scope.depth, keys);
    result = edges.filter((edge) => keys.has(edge));
  }
  return view === "column" ? result.filter((edge) => edge.sourceField !== undefined) : result;
}
