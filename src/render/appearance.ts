import { toPublicEdge } from "../graph/public-edge.js";
import type {
  LineageNodeAppearance,
  LineageEdgeStyle,
  LineageNodeRenderer,
  LineageEdgeStyleResolver,
} from "../public-api/appearance.js";
import type { ResolvedLineageViewerOptions } from "../public-api/options.js";
import { glyphs } from "./asset-icon.js";
import type { RenderScene, RenderEdge, RenderNode } from "./types.js";

// Store only portable paint values. Never pass through arbitrary CSS, URLs, HTML or SVG.
function hex(value: unknown): value is string {
  return typeof value === "string" && /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(value);
}

function styleNode(item: RenderNode, render: LineageNodeRenderer): RenderNode {
  try {
    const { node } = item;
    const result = render({
      ...node,
      ...(node.metadata ? { metadata: { ...node.metadata } } : {}),
      ...(node.fields
        ? {
            fields: node.fields.map((field) => ({
              ...field,
              ...(field.metadata ? { metadata: { ...field.metadata } } : {}),
            })),
          }
        : {}),
    });
    if (!result || typeof result !== "object") return item;
    const { context, icon, accent, badge, emphasized } = result;
    const appearance: LineageNodeAppearance = {
      ...(typeof context === "string" ? { context } : {}),
      ...(typeof icon === "string" && Object.hasOwn(glyphs, icon) ? { icon } : {}),
      ...(hex(accent) ? { accent } : {}),
      ...(typeof badge === "string" && badge.trim() ? { badge: badge.trim() } : {}),
      ...(emphasized === true ? { emphasized } : {}),
    };
    return Object.keys(appearance).length ? { ...item, appearance } : item;
  } catch {
    // A failed host formatter must not take the rest of the graph down.
    return item;
  }
}

function styleEdge(item: RenderEdge, resolve: LineageEdgeStyleResolver): RenderEdge {
  try {
    const edge = toPublicEdge(item.edge);
    if (edge.metadata) edge.metadata = { ...edge.metadata };
    const result = resolve(edge);
    if (!result || typeof result !== "object") return item;
    const { color, width, dashed } = result;
    const appearance: LineageEdgeStyle = {
      ...(hex(color) ? { color } : {}),
      ...(typeof width === "number" && width >= 0.5 && width <= 6 ? { width } : {}),
      ...(dashed === true ? { dashed } : {}),
    };
    return Object.keys(appearance).length ? { ...item, appearance } : item;
  } catch {
    return item;
  }
}

// The cached geometry is shared. Styles belong to the current viewer, including
// offscreen objects needed for a complete export. Never re-run callbacks on pan.
export function applyAppearance(
  scene: RenderScene,
  { nodeRenderer, edgeStyle }: ResolvedLineageViewerOptions,
): RenderScene {
  if (!nodeRenderer && !edgeStyle) return scene;
  return {
    ...scene,
    nodes: nodeRenderer ? scene.nodes.map((item) => styleNode(item, nodeRenderer)) : scene.nodes,
    edges: edgeStyle ? scene.edges.map((item) => styleEdge(item, edgeStyle)) : scene.edges,
  };
}
