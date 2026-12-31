import { toPublicEdge } from "../graph/public-edge.js";
import { applyAppearance } from "../render/appearance.js";
import {
  LineageExportError,
  type ExportSize,
  type SvgExportOptions,
  type PngExportOptions,
} from "../public-api/export.js";
import { exportFrame } from "../export/geometry.js";
import { standaloneSvg } from "../export/svg.js";
import { rasterize } from "../export/png.js";
import { fieldIndex } from "../graph/field-index.js";
import type { FieldDensity } from "../public-api/options.js";
import type { FlowStatus, LineageScope, SceneOverview } from "../public-api/scene.js";
import { restoreScopeViewport, type ScopeViewport } from "../view/scope-viewport.js";
import { boundedLineage, inLineageScope } from "../view/bounded-lineage.js";
import { projectFields } from "../view/field-density.js";
import { semanticLevel, type SemanticLevel } from "../interactions/semantic-zoom.js";
import { fieldRowCenter } from "../render/node-metrics.js";
import { normalizeLineageGraphData, type NormalizedLineageGraph } from "../graph/index.js";
import {
  calculateInteractionState,
  ViewportController,
  type FieldReference,
} from "../interactions/index.js";
import type {
  SceneBounds,
  ViewportFitOptions,
  ViewportSize,
  ViewportTransform,
} from "../interactions/viewport-types.js";
import { unionBounds } from "../interactions/viewport-math.js";
import {
  createLayeredRenderScene,
  getDirectedFlowEdges,
  type RenderScene,
  SvgRenderer,
} from "../render/index.js";
import type { LineageDiagnostic, LineageGraphData } from "../schema/index.js";
import {
  defaultLineageViewerOptions,
  resolveOptions,
  type LineageViewerOptions,
  type ResolvedLineageViewerOptions,
} from "../public-api/options.js";
import type {
  LineageDiagnosticEventDetail,
  LineageEdgeClickEventDetail,
  LineageFieldClickEventDetail,
  LineageFieldSelection,
  LineageNodeClickEventDetail,
  LineageReadyEventDetail,
  LineageSelectionChangeEventDetail,
} from "../public-api/events.js";
import type {
  LineageFieldLocation,
  LineageSearchFilter,
  LineageSearchOptions,
  LineageSearchResult,
} from "../public-api/search.js";
import {
  calculateSearchState,
  normalizeSearchOptions,
  searchFields as searchFieldLocations,
  searchLineageGraph,
} from "../search/index.js";
import { createLineageViewGraph } from "../view/index.js";
import { lineageViewerStyles } from "./styles.js";
import type { LineageViewerState } from "./element-state.js";

type Endpoint = Pick<LineageScope, "nodeId" | "fieldId">;

const ElementBase: typeof HTMLElement =
  typeof HTMLElement === "undefined" ? (class {} as typeof HTMLElement) : HTMLElement;
export class LineageViewerElement extends ElementBase {
  private readonly root: ShadowRoot;
  private renderer: SvgRenderer | null = null;
  private viewport: ViewportController | null = null;
  private touchPress = false;
  private resizeObserver: ResizeObserver | null = null;
  private state: LineageViewerState = "idle";
  private graph: NormalizedLineageGraph | null = null;
  private viewGraph: NormalizedLineageGraph | null = null;
  private scene: RenderScene | null = null;
  private scopedGraph: NormalizedLineageGraph | null = null;
  private scope: LineageScope | null = null;
  private beforeScope: {
    viewport: ScopeViewport | null;
    selection: Endpoint | null;
    focus: FieldReference | null;
  } | null = null;
  private readonly densities = new Map<string, FieldDensity>();
  private focusedField: FieldReference | null = null;
  private detailLevel: SemanticLevel | null = null;
  private sceneNodes = new Map<string, RenderScene["nodes"][number]>();
  private overview: SceneOverview | null = null;
  private diagnostics: readonly LineageDiagnostic[] = [];
  private input: unknown = null;
  private resolvedOptions: ResolvedLineageViewerOptions = defaultLineageViewerOptions;
  private selectedId: string | null = null;
  private selectedFieldRef: FieldReference | null = null;
  private searchOptions: LineageSearchOptions | null = null;
  private fieldSearchKeyword: string | null = null;
  private currentSearchResults: readonly LineageSearchResult[] = [];
  private initialized = false;
  private readyDispatched = false;
  private hasObservedViewport = false;
  private observedSize: ViewportSize | null = null;
  private drag: { pointerId: number; x: number; y: number; moved: boolean } | null = null;
  private suppressClick = false;
  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
  }
  get data(): LineageGraphData | null {
    return this.graph === null
      ? null
      : {
          schemaVersion: this.graph.schemaVersion,
          nodes: this.graph.nodes.map((node) => ({ ...node })),
          edges: this.graph.edges.map(toPublicEdge),
        };
  }
  set data(data: LineageGraphData | null) {
    this.setData(data);
  }
  get options(): ResolvedLineageViewerOptions {
    return { ...this.resolvedOptions };
  }
  set options(options: Partial<LineageViewerOptions>) {
    this.setOptions(options);
  }
  get selectedNodeId(): string | null {
    return this.state === "destroyed" ? null : this.selectedId;
  }
  get selectedField(): LineageFieldSelection | null {
    return this.state === "destroyed" || this.selectedFieldRef === null
      ? null
      : { ...this.selectedFieldRef };
  }
  get searchResults(): readonly LineageSearchResult[] {
    return this.state === "destroyed"
      ? []
      : this.currentSearchResults.map((result) => ({ ...result }));
  }
  connectedCallback(): void {
    if (this.state === "destroyed") return;
    this.ensureInitialized();
    this.observe();
    this.process(false, true);
  }
  disconnectedCallback(): void {
    this.stopObserving();
    this.renderer?.clear();
  }
  setData(data: LineageGraphData | null): void {
    if (this.state === "destroyed") return;
    this.scope = null;
    this.scopedGraph = null;
    this.beforeScope = null;
    this.focusedField = null;
    this.densities.clear();
    this.input = data;
    this.process(true);
  }
  setOptions(options: Partial<LineageViewerOptions>): void {
    if (this.state === "destroyed") return;
    const previous = this.resolvedOptions;
    this.resolvedOptions = resolveOptions(previous, options);
    const normalizationChanged =
      previous.validationMode !== this.resolvedOptions.validationMode ||
      previous.showSelfLoops !== this.resolvedOptions.showSelfLoops;
    const layoutChanged =
      previous.direction !== this.resolvedOptions.direction ||
      previous.edgeRouting !== this.resolvedOptions.edgeRouting ||
      previous.nodeAlignment !== this.resolvedOptions.nodeAlignment ||
      previous.nodeWidth !== this.resolvedOptions.nodeWidth ||
      previous.nodeHeight !== this.resolvedOptions.nodeHeight ||
      previous.layerGap !== this.resolvedOptions.layerGap ||
      previous.nodeGap !== this.resolvedOptions.nodeGap;
    const appearanceChanged =
      previous.nodeRenderer !== this.resolvedOptions.nodeRenderer ||
      previous.edgeStyle !== this.resolvedOptions.edgeStyle ||
      previous.portStyle !== this.resolvedOptions.portStyle;
    const viewModeChanged = previous.viewMode !== this.resolvedOptions.viewMode;
    const traceChanged =
      previous.highlightMode !== this.resolvedOptions.highlightMode ||
      previous.directedTrace !== this.resolvedOptions.directedTrace;
    const flowOptionsChanged =
      previous.flowAnimation !== this.resolvedOptions.flowAnimation ||
      previous.flowAnimationStyle !== this.resolvedOptions.flowAnimationStyle ||
      traceChanged;
    const densityChanged = previous.fieldDensity !== this.resolvedOptions.fieldDensity;
    if (densityChanged) this.densities.clear();
    if (
      previous.semanticZoom !== this.resolvedOptions.semanticZoom ||
      previous.semanticZoomThresholds !== this.resolvedOptions.semanticZoomThresholds
    ) {
      this.detailLevel = null;
      this.updateDetail(this.viewport?.getTransform().scale ?? 1);
    }
    if (viewModeChanged && this.resolvedOptions.viewMode === "table" && this.selectedFieldRef)
      this.applySelection(null, "api");
    if (normalizationChanged) this.process(true, flowOptionsChanged);
    else if ((layoutChanged || viewModeChanged) && this.initialized) this.renderCurrent(true);
    else if (densityChanged || appearanceChanged || (traceChanged && this.hasDensity()))
      this.renderCurrent(false, this.selectedId, undefined, appearanceChanged);
    if (
      !normalizationChanged &&
      !layoutChanged &&
      !viewModeChanged &&
      previous.fitOnLoad !== this.resolvedOptions.fitOnLoad &&
      this.resolvedOptions.fitOnLoad &&
      this.scene
    )
      this.viewport?.setScene(bounds(this.scene), this.size(), true);
    if (previous.showEdgeLabels !== this.resolvedOptions.showEdgeLabels && this.initialized)
      this.renderer?.setEdgeLabels(this.resolvedOptions.showEdgeLabels);
    this.applyInteractionState();
    if (flowOptionsChanged && !normalizationChanged) this.replayFlowAnimation();
  }
  private pngPending = false;
  private prepareExport(options: PngExportOptions) {
    if (!this.isConnected || !this.scene || !this.renderer || !this.viewport)
      throw new LineageExportError(
        "unavailable",
        "A connected viewer with a rendered scene is required.",
      );
    const svg = this.renderer.svg;
    return {
      svg,
      frame: exportFrame(
        svg,
        this.scene,
        this.viewport.getTransform(),
        this.scope !== null,
        options,
        this.renderer.windowed ? this.resolvedOptions.showEdgeLabels : undefined,
      ),
      batches:
        this.renderer.windowed && options.scope && options.scope !== "viewport"
          ? this.renderer.exportBatches(this.scene)
          : undefined,
    };
  }
  getExportSize(options: PngExportOptions = {}): ExportSize {
    const { width, height, withinPngBudget } = this.prepareExport(options).frame;
    return { width, height, withinPngBudget };
  }
  async exportSvg(options: SvgExportOptions = {}): Promise<Blob> {
    const { svg, frame, batches } = this.prepareExport({ ...options, scale: 1 });
    return Promise.resolve(standaloneSvg(svg, frame, options.background, batches));
  }
  async exportPng(options: PngExportOptions = {}): Promise<Blob> {
    if (this.pngPending) throw new LineageExportError("busy", "A PNG export is already running.");
    const { svg, frame, batches } = this.prepareExport(options);
    if (!frame.withinPngBudget)
      throw new LineageExportError(
        "size",
        "PNG exceeds the pixel budget. Lower the scale, export the viewport or use SVG.",
      );
    this.pngPending = true;
    try {
      return await rasterize(standaloneSvg(svg, frame, options.background, batches), frame);
    } finally {
      this.pngPending = false;
    }
  }
  getSceneOverview(): SceneOverview | null {
    return this.overview;
  }
  getLineageScope(): LineageScope | null {
    return this.scope ? { ...this.scope } : null;
  }
  setLineageScope(scope: LineageScope | null): void {
    if (!this.graph) return;
    if (
      scope &&
      (!this.graph.nodeById.has(scope.nodeId) ||
        !Number.isSafeInteger(scope.depth) ||
        scope.depth < 0 ||
        !["both", "upstream", "downstream"].includes(scope.direction) ||
        (scope.fieldId !== undefined &&
          !this.findField({ nodeId: scope.nodeId, fieldId: scope.fieldId })))
    )
      return;
    if (!scope) {
      if (this.scope) this.leaveScope(true);
      return;
    }
    if (!this.scope) {
      const transform = this.getViewportTransform();
      this.beforeScope = {
        viewport:
          this.scene && transform
            ? { scene: this.scene, size: this.measureSize(), transform }
            : null,
        selection: this.selectedEndpoint(),
        focus: this.focusedField,
      };
    }
    this.scope = { ...scope };
    this.scopedGraph = boundedLineage(this.graph, scope);
    const selected = this.selectedEndpoint();
    if (this.focusedField && this.outsideScope(this.focusedField)) this.focusedField = null;
    this.applySelection(selected && this.outsideScope(selected) ? null : selected, "api", null);
  }
  private selectedEndpoint(): Endpoint | null {
    return this.selectedFieldRef ?? (this.selectedId === null ? null : { nodeId: this.selectedId });
  }
  private outsideScope(end: Endpoint): boolean {
    return (
      this.scope !== null &&
      this.scopedGraph !== null &&
      !inLineageScope(this.scopedGraph, this.scope, end.nodeId, end.fieldId)
    );
  }
  private detachScope() {
    const saved = this.beforeScope;
    this.scope = null;
    this.scopedGraph = null;
    this.beforeScope = null;
    return saved;
  }
  private leaveScope(restoreSelection: boolean): void {
    const saved = this.detachScope();
    let next = this.selectedEndpoint();
    if (restoreSelection && saved) {
      this.focusedField = saved.focus;
      next = saved.selection;
      if (next?.fieldId !== undefined && this.resolvedOptions.viewMode === "table") next = null;
    }
    this.applySelection(next, "api", saved?.viewport ?? null);
  }
  private revealScope(end: Endpoint): void {
    if (this.outsideScope(end)) this.leaveScope(false);
  }
  centerViewport(x: number, y: number): void {
    this.viewport?.focus({ x, y });
  }
  setNodeFieldDensity(nodeId: string, mode: FieldDensity | null): void {
    if (!this.graph?.nodeById.has(nodeId)) return;
    if (mode === null) this.densities.delete(nodeId);
    else if (mode === "all" || mode === "related" || mode === "collapsed")
      this.densities.set(nodeId, mode);
    else return;
    this.renderCurrent(false, nodeId);
  }
  stopFlowAnimation(): void {
    this.renderer?.stopFlowAnimation();
  }
  private hasDensity(): boolean {
    return (
      this.resolvedOptions.viewMode !== "table" &&
      (this.resolvedOptions.fieldDensity !== "all" || this.densities.size > 0)
    );
  }
  private updateDetail(scale: number): void {
    if (!this.renderer) return;
    if (!this.resolvedOptions.semanticZoom) {
      if (this.renderer?.svg.hasAttribute("data-detail"))
        this.renderer.svg.removeAttribute("data-detail");
      this.detailLevel = null;
      return;
    }
    const next = semanticLevel(
      scale,
      this.detailLevel,
      this.resolvedOptions.semanticZoomThresholds,
    );
    if (this.detailLevel !== next) this.renderer?.svg.setAttribute("data-detail", next);
    this.detailLevel = next;
  }
  getDiagnostics(): readonly LineageDiagnostic[] {
    return [...this.diagnostics];
  }
  getViewportTransform(): ViewportTransform | null {
    return this.viewport?.getTransform() ?? null;
  }
  /** Inspect a visible relationship without moving the camera or emitting a pointer event. */
  inspectEdgeById(id: string | null): void {
    const edge = id === null ? undefined : this.findSceneEdge(id);
    this.renderer?.inspectEdge(edge?.key ?? null);
  }
  /** Center the routed midpoint at the current zoom. Unknown or hidden IDs are ignored. */
  focusEdgeById(id: string): void {
    const edge = this.findSceneEdge(id);
    if (edge) this.viewport?.focus({ x: edge.labelX, y: edge.labelY });
  }
  private findSceneEdge(id: string) {
    const normalizedId = id.trim();
    return this.scene?.edges.find(({ edge }) => edge.id === normalizedId);
  }
  fitView(): void {
    if (this.state !== "destroyed") this.viewport?.fit();
  }
  fitBounds(bounds: SceneBounds, options?: ViewportFitOptions): void {
    if (this.state !== "destroyed") this.viewport?.fitBounds(bounds, options);
  }
  fitNodes(nodeIds: readonly string[], options?: ViewportFitOptions): void {
    if (this.state === "destroyed" || nodeIds.length === 0) return;
    const nodes = nodeIds
      .map((nodeId) => this.findSceneNode(nodeId))
      .filter((node): node is RenderScene["nodes"][number] => node !== undefined);
    if (nodes.length === 0) return;
    const bounds = unionBounds(nodes.map((node) => node));
    if (bounds) this.viewport?.fitBounds(bounds, options);
  }
  resetView(): void {
    if (this.state !== "destroyed") this.viewport?.reset();
  }
  focusNode(nodeId: string): void {
    const id = nodeId.trim();
    if (!this.graph?.nodeById.has(id)) return;
    this.revealScope({ nodeId: id });
    const node = this.findSceneNode(id);
    if (node) this.viewport?.focus({ x: node.x + node.width / 2, y: node.y + node.height / 2 });
  }
  focusField(nodeId: string, fieldId: string): void {
    const reference = { nodeId: nodeId.trim(), fieldId: fieldId.trim() };
    if (!this.findField(reference)) return;
    this.revealScope(reference);
    if (this.resolvedOptions.viewMode === "table") return this.focusNode(reference.nodeId);
    let node = this.findSceneNode(reference.nodeId);
    if (!node) return;
    const previous = this.focusedField;
    this.focusedField = reference;
    if (
      this.hasDensity() &&
      (fieldRowCenter(node.node, reference.fieldId) === null ||
        (previous &&
          (previous.nodeId !== reference.nodeId || previous.fieldId !== reference.fieldId)))
    ) {
      this.renderCurrent(false, reference.nodeId);
      node = this.findSceneNode(reference.nodeId);
      if (!node) return;
    }
    const row = fieldRowCenter(node.node, reference.fieldId);
    if (
      (this.resolvedOptions.semanticZoom || this.renderer?.compactCards) &&
      row !== null &&
      (this.viewport?.getTransform().scale ?? 1) < 1
    )
      this.viewport?.fitBounds(
        { x: node.x, y: node.y + row - 14, width: node.width, height: 28 },
        { minScale: 1, maxScale: 1, padding: 0 },
      );
    else this.viewport?.focus({ x: node.x + node.width / 2, y: node.y + (row ?? node.height / 2) });
  }
  zoomBy(factor: number): void {
    const size = this.size();
    this.viewport?.zoom({ x: size.width / 2, y: size.height / 2 }, factor);
  }
  selectNode(nodeId: string): void {
    const id = nodeId.trim();
    if (!this.graph?.nodeById.has(id)) return;
    this.applySelection({ nodeId: id }, "api");
  }
  selectField(nodeId: string, fieldId: string): void {
    if (this.resolvedOptions.viewMode === "table") return;
    const reference = { nodeId: nodeId.trim(), fieldId: fieldId.trim() };
    if (!this.findField(reference)) return;
    this.applySelection(reference, "api");
  }
  clearSelection(): void {
    this.applySelection(null, "api");
  }
  search(query: string, filter?: LineageSearchFilter): readonly LineageSearchResult[];
  search(options: LineageSearchOptions): readonly LineageSearchResult[];
  search(
    queryOrOptions: string | LineageSearchOptions,
    filter: LineageSearchFilter = {},
  ): readonly LineageSearchResult[] {
    if (this.state === "destroyed") return [];
    this.fieldSearchKeyword = null;
    this.searchOptions = normalizeSearchOptions(queryOrOptions, filter);
    this.refreshSearch();
    return this.searchResults;
  }
  searchFields(keyword: string): readonly LineageFieldLocation[] {
    if (this.state === "destroyed") return [];
    const normalized = keyword.trim();
    this.searchOptions = null;
    this.fieldSearchKeyword = normalized === "" ? null : normalized;
    const results = searchFieldLocations(this.graph, normalized);
    this.currentSearchResults = results.map(({ nodeId, fieldId }) => ({
      kind: "field",
      nodeId,
      fieldId,
    }));
    this.applySearchState();
    const first = results[0];
    if (first !== undefined) this.focusField(first.nodeId, first.fieldId);
    return results.map((result) => ({ ...result }));
  }
  clearSearch(): void {
    if (
      this.state === "destroyed" ||
      (this.searchOptions === null && this.fieldSearchKeyword === null)
    )
      return;
    this.searchOptions = null;
    this.fieldSearchKeyword = null;
    this.currentSearchResults = [];
    this.applySearchState();
  }
  destroy(): void {
    if (this.state === "destroyed") return;
    this.state = "destroyed";
    this.stopObserving();
    this.renderer?.destroy();
    this.renderer = null;
    this.viewport?.destroy();
    this.viewport = null;
    this.root.replaceChildren();
    this.input = null;
    this.scopedGraph = null;
    this.scope = null;
    this.overview = null;
    this.beforeScope = null;
    this.densities.clear();
    this.sceneNodes.clear();
    this.graph = null;
    this.viewGraph = null;
    this.scene = null;
    this.selectedId = null;
    this.selectedFieldRef = null;
    this.searchOptions = null;
    this.fieldSearchKeyword = null;
    this.currentSearchResults = [];
    this.diagnostics = [];
  }
  private ensureInitialized(): void {
    if (this.initialized) return;
    const style = document.createElement("style");
    style.textContent = lineageViewerStyles;
    const container = document.createElement("div");
    container.className = "root";
    this.root.append(style, container);
    this.renderer = new SvgRenderer(this.root, (status: FlowStatus) =>
      this.dispatchEvent(
        new CustomEvent("lineage-flow-status", { detail: status, bubbles: true, composed: true }),
      ),
    );
    this.viewport = new ViewportController((transform) => {
      this.renderer?.setViewportTransform(transform);
      this.updateDetail(transform.scale);
      this.dispatchEvent(
        new CustomEvent<ViewportTransform>("lineage-viewport-change", {
          detail: { ...transform },
          bubbles: true,
          composed: true,
        }),
      );
    });
    this.renderer.svg.addEventListener("wheel", this.onWheel, { passive: false });
    this.renderer.svg.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.svg.addEventListener("pointermove", this.onPointerMove);
    this.renderer.svg.addEventListener("pointerup", this.onPointerEnd);
    this.renderer.svg.addEventListener("pointercancel", this.onPointerEnd);
    this.renderer.svg.addEventListener("click", this.onClick);
    this.initialized = true;
  }
  private process(emitEvents: boolean, animateSelection = false): void {
    if (this.state === "destroyed") return;
    if (this.input === null) {
      this.graph = null;
      this.diagnostics = [];
      this.state = "idle";
      this.clearForData();
      this.refreshSearch();
      this.renderCurrent(true);
      return;
    }
    const result = normalizeLineageGraphData(this.input, {
      validationMode: this.resolvedOptions.validationMode,
      showSelfLoops: this.resolvedOptions.showSelfLoops,
    });
    this.graph = result.graph;
    this.scopedGraph =
      this.scope && this.graph?.nodeById.has(this.scope.nodeId)
        ? boundedLineage(this.graph, this.scope)
        : null;
    if (!this.scopedGraph) {
      this.scope = null;
      this.beforeScope = null;
    }
    this.diagnostics = result.diagnostics;
    this.state =
      result.graph === null ? "invalid" : result.graph.nodes.length === 0 ? "empty" : "rendered";
    if (this.selectedId !== null && !this.graph?.nodeById.has(this.selectedId))
      this.applySelection(null, "data");
    if (this.selectedFieldRef !== null && this.findField(this.selectedFieldRef) === null)
      this.applySelection(null, "data");
    const end = this.selectedEndpoint();
    if (end && this.outsideScope(end)) this.applySelection(null, "data");
    this.refreshSearch();
    this.renderCurrent(true);
    if (animateSelection) this.replayFlowAnimation();
    if (emitEvents && this.isConnected) this.emitDiagnostics();
    this.dispatchReadyIfPossible();
  }
  private clearForData(): void {
    if (this.selectedId !== null || this.selectedFieldRef !== null)
      this.applySelection(null, "data");
  }
  private renderCurrent(
    newScene: boolean,
    changedNodeId = this.selectedId,
    scopeViewport?: ScopeViewport | null,
    refreshAppearance = false,
  ): void {
    if (!this.initialized || this.renderer === null || this.state === "destroyed") return;
    const graph = this.graph;
    const renderer = this.renderer;
    renderer.stopFlowAnimation();
    if (this.renderer !== renderer || this.graph !== graph) return;
    this.root.querySelector(".state")?.remove();
    const field = this.focusedField ?? this.selectedFieldRef;
    const anchorId = field?.nodeId ?? changedNodeId;
    const oldAnchor = anchorId ? this.sceneNodes.get(anchorId) : null;
    if (this.state === "rendered" && this.graph !== null) {
      this.viewGraph = createLineageViewGraph(
        this.scopedGraph ?? this.graph,
        this.resolvedOptions.viewMode,
      );
      const interaction = calculateInteractionState(
        this.viewGraph,
        this.selectedId,
        this.resolvedOptions.highlightMode,
        this.selectedFieldRef,
        this.resolvedOptions.directedTrace,
      );
      const display = this.hasDensity()
        ? projectFields(
            this.viewGraph,
            this.resolvedOptions.fieldDensity,
            this.densities,
            interaction,
            this.focusedField,
          )
        : undefined;
      if (
        !newScene &&
        !refreshAppearance &&
        this.scene &&
        this.scene.nodes.every((item) => {
          const projected = display?.get(item.id);
          if (item.totalFields !== projected?.total) return false;
          if (!projected) return true;
          const rows = projected.node.fields ?? [];
          return (
            rows.length === item.node.fields?.length &&
            rows.every((field, i) => field === item.node.fields?.[i])
          );
        })
      ) {
        this.renderer.setInteractionState(interaction);
        return;
      }
      const options = this.resolvedOptions;
      const geometry = createLayeredRenderScene(this.viewGraph, options, display);
      const previousScene = this.scene;
      const scene = applyAppearance(geometry, options);
      if (renderer !== this.renderer || graph !== this.graph || previousScene !== this.scene)
        return;
      this.sceneNodes.clear();
      this.scene = scene;
      this.overview = Object.freeze({
        width: this.scene.width,
        height: this.scene.height,
        nodes: Object.freeze(
          this.scene.nodes.map((n) => {
            this.sceneNodes.set(n.id, n);
            return Object.freeze({
              id: n.id,
              x: n.x,
              y: n.y,
              width: n.width,
              height: n.height,
              shownFields: n.node.fields?.length ?? 0,
              totalFields: this.graph?.nodeById.get(n.id)?.fields?.length ?? 0,
            });
          }),
        ),
      });
      this.renderer.render(this.scene, this.resolvedOptions, refreshAppearance);
      const size = scopeViewport === undefined ? this.size() : this.measureSize();
      this.renderer.setViewportSize(size.width, size.height);
      if (newScene)
        this.viewport?.setScene(
          bounds(this.scene),
          size,
          this.resolvedOptions.fitOnLoad,
          scopeViewport === undefined
            ? undefined
            : restoreScopeViewport(scopeViewport, this.scene, size),
        );
      else {
        this.viewport?.updateBounds(bounds(this.scene));
        const anchor = anchorId ? this.sceneNodes.get(anchorId) : null;
        if (oldAnchor && anchor) {
          // A density change can move both the card and the row within it.
          const before = field && fieldRowCenter(oldAnchor.node, field.fieldId);
          const after = field && fieldRowCenter(anchor.node, field.fieldId);
          const dx = oldAnchor.x - anchor.x;
          const dy =
            oldAnchor.y - anchor.y + (before !== null && after !== null ? before - after : 0);
          if (dx || dy) {
            const scale = this.viewport?.getTransform().scale ?? 1;
            this.viewport?.pan(dx * scale, dy * scale);
          }
        }
      }
      this.renderer.setInteractionState(interaction);
      this.dispatchEvent(
        new CustomEvent("lineage-scene-change", { detail: null, bubbles: true, composed: true }),
      );
      this.applySearchState();
      return;
    }
    this.viewGraph = null;
    this.scene = null;
    this.overview = null;
    this.sceneNodes.clear();
    this.renderer.clear();
    this.dispatchEvent(
      new CustomEvent("lineage-scene-change", { detail: null, bubbles: true, composed: true }),
    );
    this.viewport?.setScene(null, this.size(), false);
    const container = document.createElement("div");
    container.className = "state";
    container.dataset["kind"] = this.state;
    const primary = document.createElement("p");
    primary.textContent =
      this.state === "empty"
        ? "No lineage nodes"
        : this.state === "invalid"
          ? "Unable to render lineage data"
          : "No lineage data";
    container.append(primary);
    if (this.state === "invalid") {
      const first = this.diagnostics.find((item) => item.level === "error");
      if (first) {
        const summary = document.createElement("p");
        summary.textContent = first.message;
        container.append(summary);
      }
    }
    this.root.append(container);
  }
  private applyInteractionState(): void {
    this.renderer?.setInteractionState(
      calculateInteractionState(
        this.viewGraph,
        this.selectedId,
        this.resolvedOptions.highlightMode,
        this.selectedFieldRef,
        this.resolvedOptions.directedTrace,
      ),
    );
  }
  replayFlowAnimation(): void {
    if (
      !this.isConnected ||
      this.state !== "rendered" ||
      this.resolvedOptions.flowAnimation !== "selection"
    ) {
      this.renderer?.stopFlowAnimation();
      return;
    }
    const edges = getDirectedFlowEdges(
      this.viewGraph,
      this.selectedId,
      this.selectedFieldRef,
      this.resolvedOptions.highlightMode,
      this.resolvedOptions.directedTrace,
    );
    this.renderer?.setFlowAnimation(edges, this.resolvedOptions.flowAnimationStyle);
  }
  private refreshSearch(): void {
    this.currentSearchResults =
      this.fieldSearchKeyword === null
        ? searchLineageGraph(this.graph, this.searchOptions)
        : searchFieldLocations(this.graph, this.fieldSearchKeyword).map(({ nodeId, fieldId }) => ({
            kind: "field",
            nodeId,
            fieldId,
          }));
    this.applySearchState();
  }
  private applySearchState(): void {
    this.renderer?.setSearchState(
      calculateSearchState(
        this.graph,
        this.viewGraph,
        this.currentSearchResults,
        this.searchOptions !== null || this.fieldSearchKeyword !== null,
      ),
    );
  }
  private applySelection(
    next: Endpoint | null,
    source: "pointer" | "api" | "data",
    scopeViewport?: ScopeViewport | null,
  ): void {
    this.renderer?.hideTouchLabel();
    this.renderer?.inspectEdge(null);
    const previousSelectedNodeId = this.selectedId,
      previousSelectedField = this.selectedFieldRef;
    const graph = this.graph;
    const previous = this.selectedEndpoint();
    const changed = previous?.nodeId !== next?.nodeId || previous?.fieldId !== next?.fieldId;
    const reveal = next !== null && this.outsideScope(next);
    if (reveal) {
      scopeViewport = this.detachScope()?.viewport ?? null;
      this.focusedField = null;
    }
    if (!changed && scopeViewport === undefined) return;
    this.selectedId = next?.fieldId === undefined ? (next?.nodeId ?? null) : null;
    this.selectedFieldRef =
      next?.fieldId === undefined ? null : { nodeId: next.nodeId, fieldId: next.fieldId };
    if (scopeViewport !== undefined) this.renderCurrent(true, null, scopeViewport);
    else {
      this.focusedField = null;
      if (source !== "data" && this.hasDensity()) this.renderCurrent(false);
      else this.applyInteractionState();
    }
    if (!changed || this.state === "destroyed" || this.graph !== graph) return;
    if (reveal) {
      if (next.fieldId === undefined) this.focusNode(next.nodeId);
      else this.focusField(next.nodeId, next.fieldId);
    }
    const node = next ? this.graph?.nodeById.get(next.nodeId) : null;
    const field = this.selectedFieldRef ? this.findField(this.selectedFieldRef)?.field : null;
    this.emitSelectionChange(
      previousSelectedNodeId,
      previousSelectedField,
      node ?? null,
      field ?? null,
      source,
    );
    if ((scopeViewport === undefined || reveal) && source !== "data") this.replayFlowAnimation();
  }
  private emitSelectionChange(
    previousSelectedNodeId: string | null,
    previousSelectedField: FieldReference | null,
    node: NormalizedLineageGraph["nodes"][number] | null,
    field: NonNullable<NormalizedLineageGraph["nodes"][number]["fields"]>[number] | null,
    source: "pointer" | "api" | "data",
  ): void {
    this.dispatchEvent(
      new CustomEvent<LineageSelectionChangeEventDetail>("lineage-selection-change", {
        detail: {
          selectedNodeId: this.selectedId,
          previousSelectedNodeId,
          selectedField: this.selectedFieldRef === null ? null : { ...this.selectedFieldRef },
          previousSelectedField:
            previousSelectedField === null ? null : { ...previousSelectedField },
          node: node === null ? null : { ...node },
          field: field === null ? null : { ...field },
          source,
        },
        bubbles: true,
        composed: true,
      }),
    );
  }
  private findField(reference: FieldReference): {
    node: NormalizedLineageGraph["nodes"][number];
    field: NonNullable<NormalizedLineageGraph["nodes"][number]["fields"]>[number];
  } | null {
    const node = this.graph?.nodeById.get(reference.nodeId);
    const field = node?.fields?.[fieldIndex(node, reference.fieldId)];
    return node && field ? { node, field } : null;
  }
  private findSceneNode(value: string): RenderScene["nodes"][number] | undefined {
    const id = value.trim();
    return this.sceneNodes.get(id);
  }
  private readonly onWheel = (event: WheelEvent): void => {
    if (this.state !== "rendered") return;
    event.preventDefault();
    this.renderer?.hideTouchLabel();
    const point = this.eventPoint(event);
    this.viewport?.zoom(point, Math.exp(-event.deltaY * 0.002));
  };
  private readonly onPointerDown = (event: PointerEvent): void => {
    this.suppressClick = false;
    this.touchPress = event.pointerType === "touch";
    this.renderer?.hideTouchLabel();
    if (
      event.button !== 0 ||
      this.state !== "rendered" ||
      (event.target instanceof Element && event.target.closest(".node"))
    )
      return;
    this.drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    // Keep native click targeted at the painted stroke or its wider hit area.
    const capture =
      (event.target instanceof Element && event.target.closest("[data-edge-key]")) ||
      this.renderer?.svg;
    capture?.setPointerCapture(event.pointerId);
    this.renderer?.svg.setAttribute("data-panning", "");
  };
  private readonly onPointerMove = (event: PointerEvent): void => {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    const x = event.clientX - this.drag.x;
    const y = event.clientY - this.drag.y;
    // Until the pan starts, measure from the press, including small successive moves.
    if (!this.drag.moved && Math.abs(x) + Math.abs(y) <= 3) return;
    this.drag.moved = true;
    this.drag.x = event.clientX;
    this.drag.y = event.clientY;
    this.viewport?.pan(x, y);
  };
  private readonly onPointerEnd = (event: PointerEvent): void => {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    this.suppressClick = this.drag.moved;
    if (this.renderer?.svg.hasPointerCapture(event.pointerId))
      this.renderer.svg.releasePointerCapture(event.pointerId);
    this.drag = null;
    this.renderer?.svg.removeAttribute("data-panning");
  };
  private readonly onClick = (event: MouseEvent): void => {
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    const edgeKey = this.renderer?.hitEdgeKey(event);
    if (edgeKey !== undefined) {
      const edge = this.viewGraph?.edges.find((candidate) => candidate.key === edgeKey);
      if (edge !== undefined) {
        this.renderer?.inspectEdge(edgeKey);
        this.emitEdgeClick(edge);
      }
      return;
    }
    const fieldTarget =
      event.target instanceof Element ? event.target.closest<SVGGElement>(".field-row") : null;
    const target =
      event.target instanceof Element ? event.target.closest<SVGGElement>(".node") : null;
    const id = target?.dataset["nodeId"] ?? this.renderer?.distantNode(event);
    if (id && event.target instanceof Element && event.target.closest(".density-toggle")) {
      const n = this.sceneNodes.get(id);
      this.setNodeFieldDensity(id, n?.node.fields?.length === n?.totalFields ? "collapsed" : "all");
      return;
    }
    const fieldId = fieldTarget?.dataset["fieldId"];
    if (id && fieldId && this.graph) {
      const match = this.findField({ nodeId: id, fieldId });
      if (!match) return;
      this.dispatchEvent(
        new CustomEvent<LineageFieldClickEventDetail>("lineage-field-click", {
          detail: {
            nodeId: id,
            fieldId,
            node: { ...match.node },
            field: { ...match.field },
          },
          bubbles: true,
          composed: true,
        }),
      );
      this.applySelection({ nodeId: id, fieldId }, "pointer");
      if (this.touchPress && fieldTarget) this.renderer?.showTouchLabel(fieldTarget);
      return;
    }
    if (id && this.graph) {
      const node = this.graph.nodeById.get(id);
      if (!node) return;
      this.dispatchEvent(
        new CustomEvent<LineageNodeClickEventDetail>("lineage-node-click", {
          detail: { nodeId: id, node: { ...node } },
          bubbles: true,
          composed: true,
        }),
      );
      this.applySelection({ nodeId: id }, "pointer");
      if (!target) this.fitNodes([id], { maxScale: 1 });
      if (this.touchPress && target) this.renderer?.showTouchLabel(target);
    } else this.applySelection(null, "pointer");
  };
  private emitEdgeClick(edge: NormalizedLineageGraph["edges"][number]): void {
    const sourceField = this.findField({
      nodeId: edge.source,
      fieldId: edge.sourceField ?? "",
    })?.field;
    const targetField = this.findField({
      nodeId: edge.target,
      fieldId: edge.targetField ?? "",
    })?.field;
    const detail: LineageEdgeClickEventDetail = {
      edgeKey: edge.key,
      edge: toPublicEdge(edge),
      source: {
        nodeId: edge.source,
        fieldId: edge.sourceField ?? null,
        label:
          edge.sourceField === undefined
            ? edge.source
            : `${edge.source}.${sourceField?.label ?? edge.sourceField}`,
      },
      target: {
        nodeId: edge.target,
        fieldId: edge.targetField ?? null,
        label:
          edge.targetField === undefined
            ? edge.target
            : `${edge.target}.${targetField?.label ?? edge.targetField}`,
      },
      transformType: edge.transformType ?? null,
      expression: edge.expression ?? null,
    };
    this.dispatchEvent(
      new CustomEvent<LineageEdgeClickEventDetail>("lineage-edge-click", {
        detail,
        bubbles: true,
        composed: true,
      }),
    );
  }
  private eventPoint(event: MouseEvent): { x: number; y: number } {
    const rect = this.renderer?.svg.getBoundingClientRect();
    const size = this.size();
    return rect && rect.width > 0 && rect.height > 0
      ? {
          x: ((event.clientX - rect.left) * size.width) / rect.width,
          y: ((event.clientY - rect.top) * size.height) / rect.height,
        }
      : { x: 0, y: 0 };
  }
  private size(): ViewportSize {
    return this.observedSize ?? this.measureSize();
  }
  private measureSize(): ViewportSize {
    const rect = this.renderer?.svg.getBoundingClientRect();
    return { width: rect?.width ?? 0, height: rect?.height ?? 0 };
  }
  private observe(): void {
    if (this.resizeObserver || typeof ResizeObserver === "undefined") {
      if (typeof ResizeObserver === "undefined") {
        this.hasObservedViewport = true;
        this.dispatchReadyIfPossible();
      }
      return;
    }
    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || this.state === "destroyed") return;
      const { width, height } = entry.contentRect;
      this.observedSize = { width, height };
      this.renderer?.setViewportSize(width, height);
      this.viewport?.resize({ width, height }, this.resolvedOptions.fitOnLoad);
      this.hasObservedViewport = width > 0 && height > 0;
      this.dispatchReadyIfPossible();
    });
    this.resizeObserver.observe(this);
  }
  private stopObserving(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.observedSize = null;
  }
  private dispatchReadyIfPossible(): void {
    if (
      this.readyDispatched ||
      !this.hasObservedViewport ||
      !this.isConnected ||
      (this.state !== "empty" && this.state !== "rendered")
    )
      return;
    this.readyDispatched = true;
    this.dispatchEvent(
      new CustomEvent<LineageReadyEventDetail>("lineage-ready", {
        detail: {
          nodeCount: this.graph?.nodes.length ?? 0,
          edgeCount: this.graph?.edges.length ?? 0,
          state: this.state,
        },
        bubbles: true,
        composed: true,
      }),
    );
  }
  private emitDiagnostics(): void {
    const errors = this.diagnostics.filter((item) => item.level === "error");
    const warnings = this.diagnostics.filter((item) => item.level === "warning");
    this.emit("lineage-error", errors, true);
    this.emit("lineage-warning", warnings, false);
  }
  private emit(
    name: "lineage-error" | "lineage-warning",
    diagnostics: readonly LineageDiagnostic[],
    hasErrors: boolean,
  ): void {
    if (diagnostics.length === 0) return;
    this.dispatchEvent(
      new CustomEvent<LineageDiagnosticEventDetail>(name, {
        detail: { diagnostics: diagnostics.map((item) => ({ ...item })), hasErrors },
        bubbles: true,
        composed: true,
      }),
    );
  }
}
function bounds(scene: RenderScene) {
  return { x: 0, y: 0, width: scene.width, height: scene.height };
}
