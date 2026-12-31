import type {
  NodeAlignment,
  PortStyle,
  LineageNodeRenderer,
  LineageEdgeStyleResolver,
} from "./appearance.js";
import type { ValidationMode } from "../schema/types.js";

export type LineageViewMode = "table" | "column" | "mixed";
export type FlowAnimationMode = "off" | "selection";

export type FlowAnimationStyle = "particle" | "flight";

export type FieldDensity = "all" | "related" | "collapsed";
export interface SemanticZoomThresholds {
  readonly far: number;
  readonly near: number;
  readonly hysteresis: number;
}

export interface LineageViewerOptions {
  fieldDensity?: FieldDensity;
  semanticZoom?: boolean;
  semanticZoomThresholds?: SemanticZoomThresholds;
  direction?: "LR" | "RL" | "TB" | "BT";
  fitOnLoad?: boolean;
  readonly?: boolean;
  showSelfLoops?: boolean;
  showEdgeLabels?: boolean;
  validationMode?: ValidationMode;
  nodeAlignment?: NodeAlignment;
  /** Route adjacent table connections through independent rounded lanes. */
  edgeRouting?: "curve" | "orthogonal";
  portStyle?: PortStyle;
  nodeRenderer?: LineageNodeRenderer | null;
  edgeStyle?: LineageEdgeStyleResolver | null;
  nodeWidth?: number;
  nodeHeight?: number;
  layerGap?: number;
  nodeGap?: number;
  /** Split "both" into independent upstream and downstream searches. */
  directedTrace?: boolean;
  highlightMode?: "connected" | "both" | "upstream" | "downstream" | "none";
  viewMode?: LineageViewMode;
  flowAnimation?: FlowAnimationMode;
  flowAnimationStyle?: FlowAnimationStyle;
}

export interface ResolvedLineageViewerOptions {
  readonly fieldDensity: FieldDensity;
  readonly semanticZoom: boolean;
  readonly semanticZoomThresholds: SemanticZoomThresholds;
  readonly direction: "LR" | "RL" | "TB" | "BT";
  readonly fitOnLoad: boolean;
  readonly readonly: boolean;
  readonly showSelfLoops: boolean;
  readonly showEdgeLabels: boolean;
  readonly validationMode: ValidationMode;
  readonly nodeAlignment: NodeAlignment;
  readonly edgeRouting: "curve" | "orthogonal";
  readonly portStyle: PortStyle;
  readonly nodeRenderer: LineageNodeRenderer | null;
  readonly edgeStyle: LineageEdgeStyleResolver | null;
  readonly nodeWidth: number;
  readonly nodeHeight: number;
  readonly layerGap: number;
  readonly nodeGap: number;
  readonly directedTrace?: boolean;
  readonly highlightMode: "connected" | "both" | "upstream" | "downstream" | "none";
  readonly viewMode: LineageViewMode;
  readonly flowAnimation: FlowAnimationMode;
  readonly flowAnimationStyle: FlowAnimationStyle;
}

export const defaultLineageViewerOptions: ResolvedLineageViewerOptions = {
  fieldDensity: "all",
  semanticZoom: false,
  semanticZoomThresholds: Object.freeze({ far: 0.32, near: 0.75, hysteresis: 0.05 }),
  direction: "LR",
  fitOnLoad: true,
  readonly: true,
  showSelfLoops: false,
  showEdgeLabels: false,
  validationMode: "lenient",
  nodeAlignment: "start",
  edgeRouting: "curve",
  portStyle: "none",
  nodeRenderer: null,
  edgeStyle: null,
  nodeWidth: 180,
  nodeHeight: 72,
  layerGap: 72,
  nodeGap: 32,
  directedTrace: false,
  highlightMode: "connected",
  viewMode: "mixed",
  flowAnimation: "off",
  flowAnimationStyle: "particle",
};

export function resolveOptions(
  current: ResolvedLineageViewerOptions,
  patch: unknown,
): ResolvedLineageViewerOptions {
  if (patch === null || typeof patch !== "object" || Array.isArray(patch)) return current;
  const values = patch as Record<string, unknown>;
  const alignment = values["nodeAlignment"];
  const routing = values["edgeRouting"];
  const ports = values["portStyle"];
  const renderer = values["nodeRenderer"];
  const edgeStyle = values["edgeStyle"];
  const density = values["fieldDensity"];
  const limits = values["semanticZoomThresholds"] as Partial<SemanticZoomThresholds> | null;
  const valid =
    limits &&
    typeof limits.far === "number" &&
    Number.isFinite(limits.far) &&
    limits.far > 0 &&
    typeof limits.near === "number" &&
    Number.isFinite(limits.near) &&
    limits.near > limits.far &&
    typeof limits.hysteresis === "number" &&
    Number.isFinite(limits.hysteresis) &&
    limits.hysteresis >= 0;
  return {
    fieldDensity:
      density === "all" || density === "related" || density === "collapsed"
        ? density
        : current.fieldDensity,
    semanticZoom:
      typeof values["semanticZoom"] === "boolean" ? values["semanticZoom"] : current.semanticZoom,
    semanticZoomThresholds: valid
      ? Object.freeze({ far: limits.far, near: limits.near, hysteresis: limits.hysteresis })
      : current.semanticZoomThresholds,
    direction: isDirection(values["direction"]) ? values["direction"] : current.direction,
    fitOnLoad: typeof values["fitOnLoad"] === "boolean" ? values["fitOnLoad"] : current.fitOnLoad,
    readonly: typeof values["readonly"] === "boolean" ? values["readonly"] : current.readonly,
    showSelfLoops:
      typeof values["showSelfLoops"] === "boolean"
        ? values["showSelfLoops"]
        : current.showSelfLoops,
    showEdgeLabels:
      typeof values["showEdgeLabels"] === "boolean"
        ? values["showEdgeLabels"]
        : current.showEdgeLabels,
    validationMode:
      values["validationMode"] === "strict" || values["validationMode"] === "lenient"
        ? values["validationMode"]
        : current.validationMode,
    nodeAlignment:
      alignment === "center" || alignment === "start" ? alignment : current.nodeAlignment,
    edgeRouting: routing === "orthogonal" || routing === "curve" ? routing : current.edgeRouting,
    portStyle: ports === "circle" || ports === "none" ? ports : current.portStyle,
    nodeRenderer:
      renderer === null || typeof renderer === "function"
        ? (renderer as LineageNodeRenderer | null)
        : current.nodeRenderer,
    edgeStyle:
      edgeStyle === null || typeof edgeStyle === "function"
        ? (edgeStyle as LineageEdgeStyleResolver | null)
        : current.edgeStyle,
    nodeWidth: positive(values["nodeWidth"], current.nodeWidth),
    nodeHeight: positive(values["nodeHeight"], current.nodeHeight),
    layerGap: positive(values["layerGap"], current.layerGap),
    nodeGap: positive(values["nodeGap"], current.nodeGap),
    directedTrace:
      typeof values["directedTrace"] === "boolean"
        ? values["directedTrace"]
        : (current.directedTrace ?? false),
    highlightMode: isHighlightMode(values["highlightMode"])
      ? values["highlightMode"]
      : current.highlightMode,
    viewMode: isViewMode(values["viewMode"]) ? values["viewMode"] : current.viewMode,
    flowAnimationStyle:
      values["flowAnimationStyle"] === "flight" || values["flowAnimationStyle"] === "particle"
        ? values["flowAnimationStyle"]
        : current.flowAnimationStyle,
    flowAnimation:
      values["flowAnimation"] === "off" || values["flowAnimation"] === "selection"
        ? values["flowAnimation"]
        : current.flowAnimation,
  };
}

function positive(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}
function isDirection(value: unknown): value is ResolvedLineageViewerOptions["direction"] {
  return value === "LR" || value === "RL" || value === "TB" || value === "BT";
}
function isHighlightMode(value: unknown): value is ResolvedLineageViewerOptions["highlightMode"] {
  return (
    value === "connected" ||
    value === "both" ||
    value === "upstream" ||
    value === "downstream" ||
    value === "none"
  );
}
function isViewMode(value: unknown): value is LineageViewMode {
  return value === "table" || value === "column" || value === "mixed";
}
