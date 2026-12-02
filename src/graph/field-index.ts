import type { NormalizedLineageNode } from "./types.js";

const indexes = new WeakMap<NormalizedLineageNode, ReadonlyMap<string, number>>();
/** Logical nodes and render projections have independent field orders. */
export function fieldIndex(node: NormalizedLineageNode | undefined, id: string): number {
  if (!node?.fields?.length) return -1;
  let index = indexes.get(node);
  if (!index) {
    index = new Map(node.fields.map((field, i) => [field.id, i]));
    indexes.set(node, index);
  }
  return index.get(id) ?? -1;
}
