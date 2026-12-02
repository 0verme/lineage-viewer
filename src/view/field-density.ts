import type { NormalizedLineageGraph, NormalizedLineageNode } from "../graph/types.js";
import { fieldReferenceKey, type FieldReference } from "../interactions/field-traversal.js";
import type { FieldDensity } from "../public-api/options.js";
import type { InteractionState } from "../interactions/highlight-state.js";

export interface FieldDisplay {
  readonly node: NormalizedLineageNode;
  readonly total: number;
}

export function projectFields(
  graph: NormalizedLineageGraph,
  density: FieldDensity,
  overrides: ReadonlyMap<string, FieldDensity>,
  state: InteractionState,
  focus: FieldReference | null,
) {
  const display = new Map<string, FieldDisplay>();
  const related = new Set<string>(state.highlightedFieldKeys);
  if (density === "related" || [...overrides.values()].includes("related")) {
    for (const edge of graph.edges) {
      if (state.selectedNodeId || state.selectedFieldKey) {
        const incident =
          state.selectedNodeId === edge.source ||
          state.selectedNodeId === edge.target ||
          (edge.sourceField !== undefined &&
            state.selectedFieldKey ===
              fieldReferenceKey({ nodeId: edge.source, fieldId: edge.sourceField })) ||
          (edge.targetField !== undefined &&
            state.selectedFieldKey ===
              fieldReferenceKey({ nodeId: edge.target, fieldId: edge.targetField }));
        if (
          !state.highlightedEdgeKeys.has(edge.key) &&
          !(state.dimmedEdgeKeys.size === 0 && state.highlightedEdgeKeys.size === 0 && incident)
        )
          continue;
      }
      if (edge.sourceField !== undefined)
        related.add(fieldReferenceKey({ nodeId: edge.source, fieldId: edge.sourceField }));
      if (edge.targetField !== undefined)
        related.add(fieldReferenceKey({ nodeId: edge.target, fieldId: edge.targetField }));
    }
  }
  for (const node of graph.nodes) {
    const mode = overrides.get(node.id) ?? density;
    if (!node.fields?.length || (mode === "all" && density === "all" && !overrides.has(node.id)))
      continue;
    const fields =
      mode === "all"
        ? node.fields
        : node.fields.filter((field) => {
            const key = fieldReferenceKey({ nodeId: node.id, fieldId: field.id });
            return (
              key === state.selectedFieldKey ||
              (focus?.nodeId === node.id && focus.fieldId === field.id) ||
              (mode === "related" && related.has(key))
            );
          });
    display.set(node.id, { node: { ...node, fields }, total: node.fields.length });
  }
  return display;
}
