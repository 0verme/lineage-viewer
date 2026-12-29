import {
  buildAdjacencyIndexes,
  detectCycleGroups,
  type NormalizedLineageGraph,
} from "../graph/index.js";
import {
  fieldReferenceKey,
  getFieldTraversalIndex,
  walkLineage,
} from "../interactions/field-traversal.js";
import type { LineageScope } from "../public-api/scene.js";

/** Two directed searches keep sibling branches out of an upstream + downstream trace. */
export function boundedLineage(
  graph: NormalizedLineageGraph,
  scope: LineageScope,
): NormalizedLineageGraph {
  const root =
    scope.fieldId === undefined ? scope.nodeId : { nodeId: scope.nodeId, fieldId: scope.fieldId };
  const nodes = new Set([scope.nodeId]);
  const keys = new Set<string>();
  walkLineage(
    graph,
    root,
    scope.direction,
    (edge) => {
      keys.add(edge.key);
      nodes.add(edge.source);
      nodes.add(edge.target);
    },
    scope.depth,
  );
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
