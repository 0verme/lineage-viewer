/** The current package version. */
export const packageVersion = "1.6.0" as const;

export { LineageViewerElement } from "./element/index.js";
export { defineLineageViewer } from "./registration.js";
export type {
  SceneBounds,
  ViewportFitOptions,
  ViewportSize,
  ViewportTransform,
} from "./interactions/index.js";
export type {
  LineageDiagnosticEventDetail,
  LineageEdgeClickEventDetail,
  LineageEdgeEndpoint,
  LineageFieldClickEventDetail,
  LineageFieldLocation,
  LineageFieldSelection,
  LineageFieldSearchResult,
  LineageNodeClickEventDetail,
  LineageReadyEventDetail,
  LineageSelectionChangeEventDetail,
  LineageSearchFilter,
  LineageSearchOptions,
  LineageSearchResult,
  LineageTableSearchResult,
  LineageViewerEventName,
  LineageViewerEventDetailMap,
  FieldDensity,
  SemanticZoomThresholds,
  FlowAnimationMode,
  FlowAnimationStyle,
  LineageViewerOptions,
  LineageViewMode,
} from "./public-api/index.js";

export type {
  LineageDiagnostic,
  LineageEdge,
  LineageEdgeType,
  LineageField,
  LineageGraphData,
  LineageNode,
  LineageNodeStatus,
  LineageNodeType,
  LineageTransformType,
} from "./schema/index.js";

export type { LineageScope, SceneOverview, FlowStatus } from "./public-api/scene.js";

export * from "./public-api/export.js";

export type {
  LineageNodeAppearance,
  LineageNodeIcon,
  LineageNodeRenderer,
  LineageEdgeStyle,
  LineageEdgeStyleResolver,
  NodeAlignment,
  PortStyle,
} from "./public-api/appearance.js";
