import type { glyphs } from "../render/asset-icon.js";
import type { LineageEdge, LineageNode } from "../schema/types.js";

export type LineageNodeIcon = keyof typeof glyphs;
export type NodeAlignment = "start" | "center";
export type PortStyle = "none" | "circle";

/** Declarative card header. All strings are plain text or validated paint values. */
export interface LineageNodeAppearance {
  /** Overrides the generated kind / schema / layer line. */
  readonly context?: string;
  readonly icon?: LineageNodeIcon;
  /** Hex color of the icon tile and ports. */
  readonly accent?: string;
  readonly badge?: string;
  /** Persistent focus ring, independent of the interactive selection. */
  readonly emphasized?: boolean;
}

export interface LineageEdgeStyle {
  /** Hex color of the resting stroke. Interaction colors still take precedence. */
  readonly color?: string;
  /** Stroke width in scene units, from 0.5 through 6. */
  readonly width?: number;
  readonly dashed?: boolean;
}

/** Return a description, not a DOM node. Pass null to setOptions to remove the callback. */
export type LineageNodeRenderer = (
  node: Readonly<LineageNode>,
) => LineageNodeAppearance | null | undefined;
export type LineageEdgeStyleResolver = (
  edge: Readonly<LineageEdge>,
) => LineageEdgeStyle | null | undefined;
