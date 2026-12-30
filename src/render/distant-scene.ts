import type { InteractionState } from "../interactions/index.js";
import type { SearchState } from "../search/index.js";
import { createSvgElement } from "./svg-dom.js";
import type { RenderEdge, RenderNode } from "./types.js";

// Limit the size of each compound path while keeping thousands of tiny cards
// and their routes out of the DOM. Each subpath retains its scene coordinates.
const batchSize = 512;

export function drawDistantScene(
  group: SVGGElement,
  nodes: readonly RenderNode[],
  edges: readonly RenderEdge[],
  interaction: InteractionState | null,
  search: SearchState | null,
): void {
  const fragment = document.createDocumentFragment();
  function paint(paths: string[], state: string, stroke: string, width: number, fill?: string) {
    for (let i = 0; i < paths.length; i += batchSize) {
      const path = createSvgElement("path");
      path.setAttribute(fill ? "data-distant-nodes" : "data-distant-edges", state);
      path.setAttribute("pointer-events", fill ? "fill" : "none");
      path.setAttribute("fill", fill ?? "none");
      path.setAttribute("stroke", stroke);
      path.setAttribute("stroke-width", String(width));
      path.setAttribute("vector-effect", "non-scaling-stroke");
      if (state === "dimmed") path.setAttribute("opacity", "var(--lineage-dimmed-opacity,.38)");
      path.setAttribute("d", paths.slice(i, i + batchSize).join(" "));
      fragment.append(path);
    }
  }

  const wires = { normal: [] as string[], dimmed: [] as string[], highlighted: [] as string[] };
  for (const edge of edges) {
    if (interaction?.highlightedEdgeKeys.has(edge.key)) wires.highlighted.push(edge.path);
    else if (interaction?.dimmedEdgeKeys.has(edge.key) || search?.dimmedEdgeKeys.has(edge.key))
      wires.dimmed.push(edge.path);
    else wires.normal.push(edge.path);
  }
  paint(wires.dimmed, "dimmed", "var(--wire)", 0.6);
  paint(wires.normal, "normal", "var(--wire)", 0.6);
  paint(wires.highlighted, "highlighted", "var(--related)", 1.5);

  // A selected field has no separate row at this level of detail. Decode the
  // internal fieldReferenceKey once, even when the node's fields are folded.
  const selectedId = interaction?.selectedFieldKey
    ? (JSON.parse(interaction.selectedFieldKey) as [string, string])[0]
    : interaction?.selectedNodeId;
  const cards = {
    normal: [] as string[],
    dimmed: [] as string[],
    highlighted: [] as string[],
    match: [] as string[],
    selected: [] as string[],
  };
  for (const { id, x, y, width, height } of nodes) {
    const outline = `M${x} ${y}h${width}v${height}h${-width}Z`;
    if (id === selectedId) cards.selected.push(outline);
    else if (search?.matchedNodeIds.has(id)) cards.match.push(outline);
    else if (interaction?.highlightedNodeIds.has(id)) cards.highlighted.push(outline);
    else if (interaction?.dimmedNodeIds.has(id) || search?.dimmedNodeIds.has(id))
      cards.dimmed.push(outline);
    else cards.normal.push(outline);
  }
  paint(cards.dimmed, "dimmed", "var(--secondary)", 0.5, "var(--line)");
  paint(cards.normal, "normal", "var(--secondary)", 0.5, "var(--line)");
  paint(cards.highlighted, "highlighted", "var(--related)", 1, "var(--related)");
  paint(cards.match, "match", "var(--match)", 1.5, "var(--match)");
  paint(cards.selected, "selected", "var(--selected)", 2.5, "var(--paper)");
  group.replaceChildren(fragment);
}
