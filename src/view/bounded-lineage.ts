import {
  buildAdjacencyIndexes,
  detectCycleGroups,
  type NormalizedLineageGraph,
} from "../graph/index.js";
import { fieldReferenceKey, getFieldTraversalIndex } from "../interactions/field-traversal.js";
import type { LineageScope } from "../public-api/scene.js";

/** Two directed searches keep sibling branches out of an upstream + downstream trace. */
export function boundedLineage(
  graph: NormalizedLineageGraph,
  scope: LineageScope,
): NormalizedLineageGraph {
  const field = scope.fieldId;
  const index = field === undefined ? null : getFieldTraversalIndex(graph);
  const root =
    field === undefined
      ? scope.nodeId
      : fieldReferenceKey({ nodeId: scope.nodeId, fieldId: field });
  const nodes = new Set([scope.nodeId]);
  const keys = new Set<string>();
  for (const upstream of [true, false]) {
    if (scope.direction === (upstream ? "downstream" : "upstream")) continue;
    const adjacency = upstream
      ? (index?.incoming ?? graph.incomingByNodeId)
      : (index?.outgoing ?? graph.outgoingByNodeId);
    const seen = new Set([root]);
    let layer = [root];
    for (let depth = 0; depth < scope.depth && layer.length; depth++) {
      const next: string[] = [];
      for (const current of layer)
        for (const edge of adjacency.get(current) ?? []) {
          keys.add(edge.key);
          const nodeId = upstream ? edge.source : edge.target;
          nodes.add(nodeId);
          const vertex = index
            ? fieldReferenceKey({
                nodeId,
                fieldId: upstream ? edge.sourceField! : edge.targetField!,
              })
            : nodeId;
          if (!seen.has(vertex)) {
            seen.add(vertex);
            next.push(vertex);
          }
        }
      layer = next;
    }
  }
  const visible = graph.nodes.filter((n) => nodes.has(n.id));
  const edges = graph.edges.filter((e) => keys.has(e.key));
  return {
    schemaVersion: graph.schemaVersion,
    nodes: visible,
    edges,
    ...buildAdjacencyIndexes(visible, edges),
    cycleGroups: detectCycleGroups(
      visible.map((n) => n.id),
      edges,
    ),
  };
}

export function inLineageScope(
  graph: NormalizedLineageGraph,
  scope: LineageScope,
  nodeId: string,
  fieldId?: string,
): boolean {
  if (!graph.nodeById.has(nodeId)) return false;
  if (
    fieldId === undefined ||
    scope.fieldId === undefined ||
    (scope.nodeId === nodeId && scope.fieldId === fieldId)
  )
    return true;
  const key = fieldReferenceKey({ nodeId, fieldId });
  const { incoming, outgoing } = getFieldTraversalIndex(graph);
  return incoming.has(key) || outgoing.has(key);
}
