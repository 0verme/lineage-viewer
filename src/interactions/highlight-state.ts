import {
  getConnectedNodeIds,
  getDownstreamNodeIds,
  getUpstreamNodeIds,
  type NormalizedLineageGraph,
} from "../graph/index.js";
import {
  fieldReferenceKey,
  traceMode,
  walkLineage,
  traverseFieldLineage,
  type FieldReference,
  type FieldTraversalMode,
} from "./field-traversal.js";

export interface InteractionState {
  readonly selectedNodeId: string | null;
  readonly selectedFieldKey: string | null;
  readonly highlightedNodeIds: ReadonlySet<string>;
  readonly dimmedNodeIds: ReadonlySet<string>;
  readonly highlightedFieldKeys: ReadonlySet<string>;
  readonly dimmedFieldKeys: ReadonlySet<string>;
  readonly highlightedEdgeKeys: ReadonlySet<string>;
  readonly dimmedEdgeKeys: ReadonlySet<string>;
}

export function calculateInteractionState(
  graph: NormalizedLineageGraph | null,
  selectedNodeId: string | null,
  mode: FieldTraversalMode | "none",
  selectedField: FieldReference | null = null,
  directedTrace = false,
): InteractionState {
  if (graph !== null && selectedField !== null)
    return calculateFieldInteractionState(
      graph,
      selectedField,
      mode === "none" ? mode : traceMode(mode, directedTrace),
    );
  if (graph === null || selectedNodeId === null || !graph.nodeById.has(selectedNodeId))
    return emptyState();
  if (mode === "none") return { ...emptyState(), selectedNodeId };
  const highlightedNodeIds = new Set<string>();
  const highlightedEdgeKeys = new Set<string>();
  // Historically, table selection includes any edge between the highlighted assets.
  // With directed tracing, show only edges actually visited by the selected walk.
  if (directedTrace) {
    walkLineage(graph, selectedNodeId, mode, (edge, _from, to) => {
      highlightedEdgeKeys.add(edge.key);
      if (to !== selectedNodeId) highlightedNodeIds.add(to);
    });
  } else {
    const related =
      mode === "upstream"
        ? getUpstreamNodeIds(graph, selectedNodeId)
        : mode === "downstream"
          ? getDownstreamNodeIds(graph, selectedNodeId)
          : getConnectedNodeIds(graph, selectedNodeId);
    for (const id of related) highlightedNodeIds.add(id);
    const active = (id: string) => id === selectedNodeId || highlightedNodeIds.has(id);
    for (const edge of graph.edges) {
      if (active(edge.source) && active(edge.target)) highlightedEdgeKeys.add(edge.key);
    }
  }
  return {
    selectedNodeId,
    selectedFieldKey: null,
    highlightedNodeIds,
    dimmedNodeIds: new Set(
      graph.nodes
        .map((node) => node.id)
        .filter((id) => id !== selectedNodeId && !highlightedNodeIds.has(id)),
    ),
    highlightedFieldKeys: new Set(),
    dimmedFieldKeys: new Set(),
    highlightedEdgeKeys,
    dimmedEdgeKeys: new Set(
      graph.edges.filter((edge) => !highlightedEdgeKeys.has(edge.key)).map((edge) => edge.key),
    ),
  };
}

function calculateFieldInteractionState(
  graph: NormalizedLineageGraph,
  selectedField: FieldReference,
  mode: FieldTraversalMode | "none",
): InteractionState {
  const selectedFieldKey = fieldReferenceKey(selectedField);
  const traversal =
    mode === "none"
      ? { fieldKeys: new Set([selectedFieldKey]), edgeKeys: new Set<string>() }
      : traverseFieldLineage(graph, selectedField, mode);
  if (traversal.fieldKeys.size === 0) return emptyState();
  if (mode === "none") return { ...emptyState(), selectedFieldKey };

  const activeNodeIds = new Set<string>();
  const allFieldKeys = new Set<string>();
  for (const node of graph.nodes) {
    for (const field of node.fields ?? []) {
      const key = fieldReferenceKey({ nodeId: node.id, fieldId: field.id });
      allFieldKeys.add(key);
      if (traversal.fieldKeys.has(key)) activeNodeIds.add(node.id);
    }
  }
  return {
    selectedNodeId: null,
    selectedFieldKey,
    highlightedNodeIds: activeNodeIds,
    dimmedNodeIds: new Set(
      graph.nodes.map((node) => node.id).filter((id) => !activeNodeIds.has(id)),
    ),
    highlightedFieldKeys: new Set(
      [...traversal.fieldKeys].filter((key) => key !== selectedFieldKey),
    ),
    dimmedFieldKeys: new Set([...allFieldKeys].filter((key) => !traversal.fieldKeys.has(key))),
    highlightedEdgeKeys: traversal.edgeKeys,
    dimmedEdgeKeys: new Set(
      graph.edges.filter((edge) => !traversal.edgeKeys.has(edge.key)).map((edge) => edge.key),
    ),
  };
}

function emptyState(): InteractionState {
  return {
    selectedNodeId: null,
    selectedFieldKey: null,
    highlightedNodeIds: new Set(),
    dimmedNodeIds: new Set(),
    highlightedFieldKeys: new Set(),
    dimmedFieldKeys: new Set(),
    highlightedEdgeKeys: new Set(),
    dimmedEdgeKeys: new Set(),
  };
}
