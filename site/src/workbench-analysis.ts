import type { LineageEdge } from "lineage-viewer";

export interface Endpoint {
  nodeId: string;
  fieldId?: string;
}

const adjacencyCache = new WeakMap<readonly LineageEdge[], Map<string, Map<string, Endpoint[]>>>();
const key = (item: Endpoint) => JSON.stringify([item.nodeId, item.fieldId]);

// A field traversal can cross only an explicit field-to-field mapping.
// A table traversal projects every loaded relationship onto its two assets.
function adjacencyFor(edges: readonly LineageEdge[], fieldLevel: boolean, upstream: boolean) {
  const cache = adjacencyCache.get(edges) ?? new Map<string, Map<string, Endpoint[]>>();
  const mode = String(fieldLevel) + "/" + String(upstream);
  const cached = cache.get(mode);
  if (cached) return cached;
  const adjacency = new Map<string, Endpoint[]>();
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
    neighbors.push(target);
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
) {
  const adjacency = adjacencyFor(edges, root.fieldId !== undefined, upstream);
  const seen = new Set([key(root)]);
  const queue = [{ endpoint: root, depth: 0 }];
  for (let i = 0; i < queue.length; i++) {
    const { endpoint, depth } = queue[i]!;
    for (const next of adjacency.get(key(endpoint)) ?? []) {
      const id = key(next);
      if (seen.has(id)) continue;
      seen.add(id);
      queue.push({ endpoint: next, depth: depth + 1 });
    }
  }
  return queue.slice(1);
}
