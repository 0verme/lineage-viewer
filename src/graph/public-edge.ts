import type { LineageEdge } from "../schema/index.js";
import type { NormalizedLineageEdge } from "./types.js";

export function toPublicEdge(edge: NormalizedLineageEdge): LineageEdge {
  return {
    source: edge.source,
    target: edge.target,
    ...(edge.id === undefined ? {} : { id: edge.id }),
    ...(edge.sourceField === undefined ? {} : { sourceField: edge.sourceField }),
    ...(edge.targetField === undefined ? {} : { targetField: edge.targetField }),
    ...(edge.label === "" ? {} : { label: edge.label }),
    ...(edge.type === "lineage" ? {} : { type: edge.type }),
    ...(edge.transformType === undefined ? {} : { transformType: edge.transformType }),
    ...(edge.expression === undefined ? {} : { expression: edge.expression }),
    ...(edge.metadata === undefined ? {} : { metadata: edge.metadata }),
  };
}
