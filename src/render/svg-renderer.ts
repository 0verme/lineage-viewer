import type { FlowStatus } from "../public-api/scene.js";
import type { FlowAnimationStyle, ResolvedLineageViewerOptions } from "../public-api/options.js";
import type { InteractionState } from "../interactions/index.js";
import { fieldReferenceKey } from "../interactions/index.js";
import type { SearchState } from "../search/index.js";
import type { ViewportTransform } from "../interactions/viewport-types.js";
import { metadataString } from "./asset-icon.js";
import { NodeRenderer } from "./node-renderer.js";
import { FlowMotionController, type DirectedFlowEdge } from "./flow-motion.js";
import { createSvgElement } from "./svg-dom.js";
import { sceneWindow, windowThreshold, type WindowContents } from "./scene-window.js";
import { drawDistantScene } from "./distant-scene.js";
import type { RenderEdge, RenderNode, RenderScene } from "./types.js";

interface EdgeElements {
  readonly path: SVGPathElement;
  readonly hitArea: SVGPathElement;
  label: SVGTextElement | null;
  signature: string;
  item: RenderEdge;
}

interface NodeElement {
  readonly group: SVGGElement;
  readonly signature: string;
}

let rendererCount = 0;
export class SvgRenderer {
  readonly svg: SVGSVGElement;
  private readonly viewportGroup: SVGGElement;
  private readonly sceneGroup: SVGGElement;
  private viewportWidth = 0;
  private viewportHeight = 0;
  private readonly markerId = `lineage-viewer-arrow-${++rendererCount}`;
  private readonly marker = createSvgElement("marker");
  private readonly nodeRenderer = new NodeRenderer();
  private readonly hitAreasGroup = createSvgElement("g");
  private readonly edgesGroup: SVGGElement;
  private readonly motionLayer: SVGGElement;
  private readonly motionController: FlowMotionController;
  private readonly labelsGroup = createSvgElement("g");
  private readonly distantGroup = createSvgElement("g");
  private window: ReturnType<typeof sceneWindow> | null = null;
  private distant: WindowContents | null = null;
  private transform: ViewportTransform = { scale: 1, translateX: 0, translateY: 0 };
  private showLabels = false;
  private inspectedKey: string | null = null;
  private readonly nodesGroup: SVGGElement;
  private readonly edgeElements = new Map<string, EdgeElements>();
  private readonly nodeElements = new Map<string, NodeElement>();
  private fieldElements = new Map<string, SVGGElement>();
  private touchLabel: HTMLElement | null = null;
  private hitContext: CanvasRenderingContext2D | null = null;
  private hoveredPath: SVGPathElement | undefined;
  private previewEnabled = false;
  private previewedNode: string | undefined;
  private inspectedEdge: EdgeElements | null = null;
  private interactionState: InteractionState | null = null;
  private searchState: SearchState | null = null;
  private interactionDirty = true;
  private searchDirty = true;
  private destroyed = false;
  constructor(
    private readonly host: DocumentFragment,
    onFlowStatus?: (status: FlowStatus) => void,
  ) {
    this.svg = createSvgElement("svg");
    this.svg.setAttribute("part", "svg");
    this.svg.setAttribute("width", "100%");
    this.svg.setAttribute("height", "100%");
    this.svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    const defs = createSvgElement("defs");
    const marker = this.marker;
    marker.setAttribute("id", this.markerId);
    marker.setAttribute("viewBox", "0 0 10 10");
    marker.setAttribute("markerUnits", "userSpaceOnUse");
    marker.setAttribute("refX", "15");
    marker.setAttribute("refY", "5");
    marker.setAttribute("orient", "auto-start-reverse");
    const arrow = createSvgElement("path");
    arrow.setAttribute("d", "M 1 1 L 9 5 L 1 9 z");
    arrow.setAttribute("class", "arrow");
    marker.append(arrow);
    defs.append(marker);
    this.viewportGroup = createSvgElement("g");
    this.viewportGroup.setAttribute("class", "viewport");
    this.sceneGroup = createSvgElement("g");
    this.sceneGroup.setAttribute("class", "scene");
    this.edgesGroup = createSvgElement("g");
    this.edgesGroup.setAttribute("class", "edges");
    this.motionLayer = createSvgElement("g");
    this.motionLayer.setAttribute("class", "motion-layer");
    this.nodesGroup = createSvgElement("g");
    this.nodesGroup.setAttribute("class", "nodes");
    this.nodesGroup.addEventListener("pointerover", this.onNodePreview);
    this.nodesGroup.addEventListener("pointermove", this.onNodePreview);
    this.nodesGroup.addEventListener("pointerout", this.onNodePreview);
    // Focus listeners on an SVG group would add a new tab stop in Chromium.
    host.addEventListener("focusin", this.onNodePreview);
    host.addEventListener("focusout", this.onNodePreview);
    this.hitAreasGroup.addEventListener("pointermove", this.onHitAreaHover);
    this.hitAreasGroup.addEventListener("pointerout", this.onHitAreaHover);
    this.sceneGroup.append(
      this.distantGroup,
      this.hitAreasGroup,
      this.edgesGroup,
      this.motionLayer,
      this.labelsGroup,
      this.nodesGroup,
    );
    this.motionController = new FlowMotionController(this.motionLayer, onFlowStatus);
    this.viewportGroup.append(this.sceneGroup);
    this.svg.append(defs, this.viewportGroup);
    host.append(this.svg);
  }
  private readonly onNodePreview = (event: Event): void => {
    if (!this.previewEnabled || !this.edgeElements.size) return;
    // Moving the camera can invalidate a preview without firing a new pointerover.
    if (event.type === "pointermove" && this.previewedNode !== undefined) return;
    if (!(event instanceof MouseEvent || event instanceof FocusEvent)) return;
    if ("pointerType" in event && event.pointerType === "touch") return;
    const leaving = event.type === "pointerout" || event.type === "focusout";
    const target = leaving ? event.relatedTarget : event.target;
    const node = target instanceof Element ? target.closest<SVGGElement>(".node") : null;
    if (event.type === "focusin" && target instanceof Element && !target.matches(":focus-visible"))
      return;
    this.previewNode(node && this.nodesGroup.contains(node) ? node.dataset["nodeId"] : undefined);
  };
  // Keep the preview separate from recursive selection, search and edge inspection.
  // Moving between a card's title, icons and background must not repaint its wires.
  private previewNode(id: string | undefined): void {
    const previous = this.previewedNode;
    if (id === previous) return;
    this.previewedNode = id;
    setFlag(this.sceneGroup, "preview", id !== undefined);
    for (const elements of this.edgeElements.values()) {
      const { source, target } = elements.item.edge;
      const incident = source === id || target === id;
      if (incident !== (source === previous || target === previous))
        setEdgeFlag(elements, "incident", incident);
    }
  }
  private readonly onHitAreaHover = (event: PointerEvent): void => {
    const key = event.type === "pointerout" ? undefined : this.hitEdgeKey(event);
    const path = key === undefined ? undefined : this.edgeElements.get(key)?.path;
    if (path === this.hoveredPath) return;
    setFlag(this.hoveredPath, "hovered", false);
    setFlag(path, "hovered", true);
    this.hoveredPath = path;
  };
  hitEdgeKey(event: MouseEvent): string | undefined {
    const target = event.target;
    if (target === this.svg && this.distant && !this.distant.distant) {
      // Fan-in/out can put thousands of wires, but only a few cards, in view.
      // Pay for individual hit geometry only on click, in reverse paint order.
      const matrix = this.distantGroup.getScreenCTM();
      this.hitContext ??= document.createElement("canvas").getContext("2d");
      if (!matrix || !this.hitContext) return;
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      for (const tolerance of [2, 10]) {
        this.hitContext.lineWidth = tolerance / this.transform.scale;
        for (let i = this.distant.edges.length - 1; i >= 0; i--) {
          const edge = this.distant.edges[i]!;
          if (this.hitContext.isPointInStroke(new Path2D(edge.path), point.x, point.y))
            return edge.key;
        }
      }
      return;
    }
    if (!(target instanceof SVGPathElement)) return undefined;
    const key = target.dataset["edgeKey"];
    if (key === undefined || !target.classList.contains("edge-hit-area")) return key;
    const root = this.svg.getRootNode() as ShadowRoot;
    const halos = root
      .elementsFromPoint(event.clientX, event.clientY)
      .filter(
        (element): element is SVGPathElement =>
          element.parentElement === target.parentElement && element instanceof SVGPathElement,
      );
    if (halos.length < 2 || !halos.includes(target)) return key;
    const matrix = target.getScreenCTM();
    this.hitContext ??= document.createElement("canvas").getContext("2d");
    if (!matrix || !this.hitContext) return key;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    // Ask the native stroker for the narrowest stroke covering the pointer. This also
    // handles loops and steep curves. Only overlapping transparent targets need a tie-break.
    let nearest = key;
    let best = parseFloat(getComputedStyle(target).strokeWidth);
    for (const halo of halos) {
      const path = new Path2D(halo.getAttribute("d")!);
      this.hitContext.lineWidth = best;
      if (!this.hitContext.isPointInStroke(path, point.x, point.y)) continue;
      let low = 0,
        high = best;
      for (let step = 0; step < 10; step++) {
        this.hitContext.lineWidth = (low + high) / 2;
        if (this.hitContext.isPointInStroke(path, point.x, point.y))
          high = this.hitContext.lineWidth;
        else low = this.hitContext.lineWidth;
      }
      if (high < best) {
        best = high;
        nearest = halo.dataset["edgeKey"]!;
      }
    }
    return nearest;
  }
  render(
    scene: RenderScene,
    options: ResolvedLineageViewerOptions,
    preserveInspection = false,
  ): void {
    if (this.destroyed) return;
    this.hideTouchLabel();
    this.previewNode(undefined);
    this.previewEnabled = options.edgeRouting === "orthogonal";
    const arrowSize = this.previewEnabled ? "10" : "7";
    this.marker.setAttribute("markerWidth", arrowSize);
    this.marker.setAttribute("markerHeight", arrowSize);
    const inspected = preserveInspection ? this.inspectedKey : null;
    this.inspectEdge(null);
    this.svg.setAttribute("data-view-mode", options.viewMode);
    this.showLabels = options.showEdgeLabels;
    this.window = scene.nodes.length >= windowThreshold ? sceneWindow(scene) : null;
    this.distant = null;
    this.distantGroup.replaceChildren();
    updateSelected(this.nodeElements, this.interactionState?.selectedNodeId ?? null, null);
    updateSelected(this.fieldElements, this.interactionState?.selectedFieldKey ?? null, null);
    this.interactionState = null;
    this.searchState = null;
    // setScene supplies the final transform synchronously, before the next paint.
    if (!this.window) this.mount(scene);
    if (inspected) this.inspectEdge(inspected);
  }
  get windowed() {
    return this.window !== null;
  }
  get compactCards() {
    return !!this.distant?.distant;
  }
  private updateWindow() {
    const next = this.window?.(this.viewportWidth, this.viewportHeight, this.transform);
    if (!next) return;
    const batch = next.distant || next.edges.length > 768;
    this.distant = null;
    this.distantGroup.replaceChildren();
    this.mount({ nodes: next.distant ? [] : next.nodes, edges: batch ? [] : next.edges });
    if (this.interactionState) this.setInteractionState(this.interactionState);
    if (this.searchState) this.setSearchState(this.searchState);
    if (batch) {
      this.distant = next;
      this.drawOverview();
    }
    this.inspectEdge(this.inspectedKey);
  }
  private drawOverview() {
    if (this.distant) {
      drawDistantScene(
        this.distantGroup,
        this.distant.distant ? this.distant.nodes : [],
        this.distant.edges,
        this.interactionState,
        this.searchState,
      );
      this.inspectBatchedEdge();
    }
  }
  private inspectBatchedEdge() {
    this.distantGroup.querySelectorAll("[data-inspected]").forEach((el) => el.remove());
    if (!this.inspectedKey) return;
    const item = this.distant?.edges.find((e) => e.key === this.inspectedKey);
    if (!item) return;
    const path = createSvgElement("path");
    updateEdgePath(path, item, this.markerId);
    path.setAttribute("vector-effect", "non-scaling-stroke");
    setFlag(path, "inspected", true);
    this.distantGroup.append(path);
    if (this.showLabels && item.edge.label) {
      const label = createEdgeLabel();
      label.setAttribute("x", String(item.labelX));
      label.setAttribute("y", String(item.labelY));
      label.textContent = item.edge.label;
      setFlag(label, "inspected", true);
      this.distantGroup.append(label);
    }
  }
  distantNode(event: MouseEvent) {
    // A captured pointer click on a compound path can be retargeted to the root SVG.
    if (!this.distant?.distant) return;
    const matrix = this.distantGroup.getScreenCTM();
    if (!matrix) return;
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return this.distant.nodes.find(
      (n) => x >= n.x && x <= n.x + n.width && y >= n.y && y <= n.y + n.height,
    )?.id;
  }
  private mount(scene: Pick<RenderScene, "nodes" | "edges">) {
    const activeEdgeKeys = new Set<string>();
    let lastPath: Element | null = null,
      lastHit: Element | null = null;
    for (const item of scene.edges) {
      activeEdgeKeys.add(item.key);
      const signature = edgeSignature(item);
      let elements = this.edgeElements.get(item.key);
      if (elements === undefined) {
        elements = {
          path: createSvgElement("path"),
          hitArea: createSvgElement("path"),
          label: null,
          signature: "",
          item,
        };
        this.edgeElements.set(item.key, elements);
      }
      if (elements.signature !== signature) {
        updateEdgePath(elements.path, item, this.markerId);
        updateEdgeHitArea(elements.hitArea, item);
        elements.signature = signature;
        elements.item = item;
      }
      lastHit = placeAfter(this.hitAreasGroup, elements.hitArea, lastHit);
      lastPath = placeAfter(this.edgesGroup, elements.path, lastPath);
    }
    for (const [key, elements] of this.edgeElements)
      if (!activeEdgeKeys.has(key)) {
        elements.hitArea.remove();
        elements.path.remove();
        elements.label?.remove();
        this.edgeElements.delete(key);
      }

    const activeNodeIds = new Set<string>();
    let lastNode: Element | null = null;
    for (const item of scene.nodes) {
      activeNodeIds.add(item.id);
      const signature = nodeSignature(item);
      let element = this.nodeElements.get(item.id);
      if (element === undefined || element.signature !== signature) {
        element?.group.remove();
        element = { group: this.nodeRenderer.render(item), signature };
        this.nodeElements.set(item.id, element);
      }
      element.group.setAttribute("transform", `translate(${item.x} ${item.y})`);
      lastNode = placeAfter(this.nodesGroup, element.group, lastNode);
    }
    for (const [id, element] of this.nodeElements)
      if (!activeNodeIds.has(id)) {
        element.group.remove();
        this.nodeElements.delete(id);
      }
    this.fieldElements = collectFieldElements(this.nodeElements);
    this.interactionDirty = true;
    this.searchDirty = true;
    this.setEdgeLabels(this.showLabels);
  }
  setFlowAnimation(edges: readonly DirectedFlowEdge[], style: FlowAnimationStyle): void {
    if (this.destroyed) return;
    const paths = edges.flatMap((edge) => {
      const path = this.edgeElements.get(edge.key)?.path;
      return path === undefined ? [] : [{ ...edge, path }];
    });
    if (paths.length !== edges.length) this.motionController.stop("static-geometry");
    else this.motionController.play(paths, style);
  }
  stopFlowAnimation(): void {
    this.motionController.stop();
  }
  showTouchLabel(target: Element): void {
    const row = target.closest(".field-row");
    const copy = row
      ? row.querySelector<HTMLElement>(".field-columns")
      : target.closest(".node")?.querySelector<HTMLElement>(".node-heading");
    if (
      !copy ||
      !Array.from(copy.querySelectorAll(":scope > *, .node-context, .node-badge")).some(
        (line) => line.scrollWidth > line.clientWidth,
      )
    )
      return;
    const label = document.createElement("div");
    label.className = "touch-label";
    label.setAttribute("role", "status");
    label.textContent = copy.title;
    this.svg.after(label);
    this.touchLabel = label;
  }
  hideTouchLabel(): void {
    this.touchLabel?.remove();
    this.touchLabel = null;
  }
  inspectEdge(key: string | null): void {
    this.inspectedKey = key;
    if (this.distant) this.inspectBatchedEdge();
    const next = key === null ? null : (this.edgeElements.get(key) ?? null);
    if (this.inspectedEdge === next) return;
    setEdgeFlag(this.inspectedEdge, "inspected", false);
    setEdgeFlag(next, "inspected", true);
    this.inspectedEdge = next;
  }
  clear(): void {
    this.previewNode(undefined);
    this.window = null;
    this.distant = null;
    this.distantGroup.replaceChildren();
    this.hideTouchLabel();
    this.inspectEdge(null);
    this.hitAreasGroup.replaceChildren();
    this.edgesGroup.replaceChildren();
    this.labelsGroup.replaceChildren();
    this.nodesGroup.replaceChildren();
    this.edgeElements.clear();
    this.nodeElements.clear();
    this.fieldElements.clear();
    this.interactionState = null;
    this.searchState = null;
    this.interactionDirty = true;
    this.searchDirty = true;
    this.motionController.stop();
  }
  setEdgeLabels(show: boolean): void {
    if (this.destroyed) return;
    this.showLabels = show;
    if (this.distant) this.inspectBatchedEdge();
    for (const elements of this.edgeElements.values()) {
      const shouldShow = show && elements.item.edge.label !== "";
      if (!shouldShow) {
        elements.label?.remove();
        elements.label = null;
        continue;
      }
      const label = elements.label ?? createEdgeLabel();
      label.setAttribute("x", String(elements.item.labelX));
      label.setAttribute("y", String(elements.item.labelY));
      label.textContent = elements.item.edge.label;
      if (!elements.label) {
        for (const state of ["highlighted", "dimmed", "search-dimmed", "inspected", "incident"])
          setFlag(label, state, elements.path.hasAttribute(`data-${state}`));
      }
      elements.label = label;
      this.labelsGroup.append(label);
    }
  }
  setViewportSize(width: number, height: number): void {
    if (
      width > 0 &&
      height > 0 &&
      Number.isFinite(width) &&
      Number.isFinite(height) &&
      (width !== this.viewportWidth || height !== this.viewportHeight)
    ) {
      this.viewportWidth = width;
      this.viewportHeight = height;
      this.svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
      if (this.interactionState) this.updateWindow();
    }
  }
  setViewportTransform(transform: ViewportTransform): void {
    this.previewNode(undefined);
    this.transform = transform;
    this.viewportGroup.setAttribute(
      "transform",
      `translate(${transform.translateX} ${transform.translateY}) scale(${transform.scale})`,
    );
    this.updateWindow();
  }
  setInteractionState(state: InteractionState): void {
    // A density change can replace the scene without moving the camera.
    if (this.window && !this.interactionState) this.updateWindow();
    const redraw =
      this.interactionState?.selectedNodeId ||
      this.interactionState?.selectedFieldKey ||
      state.selectedNodeId ||
      state.selectedFieldKey;
    const previous = this.interactionDirty ? null : this.interactionState;
    updateSelected(
      this.nodeElements,
      this.interactionState?.selectedNodeId ?? null,
      state.selectedNodeId,
    );
    updateFlags(
      this.nodeElements,
      "highlighted",
      previous?.highlightedNodeIds,
      state.highlightedNodeIds,
    );
    updateFlags(this.nodeElements, "dimmed", previous?.dimmedNodeIds, state.dimmedNodeIds);
    updateEdgeFlags(
      this.edgeElements,
      "highlighted",
      previous?.highlightedEdgeKeys,
      state.highlightedEdgeKeys,
    );
    updateEdgeFlags(this.edgeElements, "dimmed", previous?.dimmedEdgeKeys, state.dimmedEdgeKeys);
    updateSelected(
      this.fieldElements,
      this.interactionState?.selectedFieldKey ?? null,
      state.selectedFieldKey,
    );
    updateFlags(
      this.fieldElements,
      "highlighted",
      previous?.highlightedFieldKeys,
      state.highlightedFieldKeys,
    );
    updateFlags(this.fieldElements, "dimmed", previous?.dimmedFieldKeys, state.dimmedFieldKeys);
    this.interactionState = state;
    this.interactionDirty = false;
    if (redraw) this.drawOverview();
  }
  setSearchState(state: SearchState): void {
    const redraw =
      this.searchState?.matchedNodeIds.size ||
      this.searchState?.dimmedNodeIds.size ||
      state.matchedNodeIds.size ||
      state.dimmedNodeIds.size;
    const previous = this.searchDirty ? null : this.searchState;
    updateFlags(this.nodeElements, "search-match", previous?.matchedNodeIds, state.matchedNodeIds);
    updateFlags(this.nodeElements, "search-dimmed", previous?.dimmedNodeIds, state.dimmedNodeIds);
    updateEdgeFlags(
      this.edgeElements,
      "search-dimmed",
      previous?.dimmedEdgeKeys,
      state.dimmedEdgeKeys,
    );
    updateFlags(
      this.fieldElements,
      "search-match",
      previous?.matchedFieldKeys,
      state.matchedFieldKeys,
    );
    updateFlags(
      this.fieldElements,
      "search-dimmed",
      previous?.dimmedFieldKeys,
      state.dimmedFieldKeys,
    );
    this.searchState = state;
    this.searchDirty = false;
    if (redraw) this.drawOverview();
  }
  /** Recreate the detailed scene for export without moving or expanding the live viewport. */
  *exportBatches(scene: RenderScene) {
    const copy = new SvgRenderer(document.createDocumentFragment());
    copy.showLabels = this.showLabels;
    const size = 300;
    try {
      // Keep the same painter's order as the live graph, even for crossing wires.
      for (const selector of [".edge", ".edge-label", ".node"]) {
        if (selector === ".edge-label" && !this.showLabels) continue;
        const cards = selector === ".node";
        const total = cards ? scene.nodes.length : scene.edges.length;
        for (let i = 0; i < total; i += size) {
          copy.mount({
            nodes: cards ? scene.nodes.slice(i, i + size) : [],
            edges: cards ? [] : scene.edges.slice(i, i + size),
          });
          if (this.interactionState) copy.setInteractionState(this.interactionState);
          if (this.searchState) copy.setSearchState(this.searchState);
          copy.inspectEdge(this.inspectedKey);
          yield copy.svg.querySelectorAll<SVGGraphicsElement>(selector);
        }
      }
    } finally {
      copy.destroy();
    }
  }
  destroy(): void {
    if (this.destroyed) return;
    this.host.removeEventListener("focusin", this.onNodePreview);
    this.host.removeEventListener("focusout", this.onNodePreview);
    this.clear();
    this.motionController.destroy();
    this.svg.remove();
    this.destroyed = true;
  }
}

function edgeSignature(item: RenderEdge): string {
  return JSON.stringify([
    item.path,
    item.labelX,
    item.labelY,
    item.edge.source,
    item.edge.target,
    item.edge.sourceField,
    item.edge.targetField,
    item.edge.label,
    item.edge.type,
    item.edge.transformType,
    item.edge.expression,
    edgePart(item),
    item.appearance,
  ]);
}

function nodeSignature(item: RenderNode): string {
  return JSON.stringify([
    item.totalFields,
    item.width,
    item.height,
    item.rank,
    item.appearance,
    item.ports,
    item.node.label,
    item.node.subtitle,
    item.node.type,
    item.node.layer,
    metadataString(item.node, "schema"),
    metadataString(item.node, "kind"),
    item.node.status,
    metadataString(item.node, "fullLabel"),
    metadataString(item.node, "fullSubtitle"),
    item.node.fields?.map((field) => [field.id, field.label, field.dataType, field.description]),
  ]);
}

// A single identifier is exposed as a CSS part, never interpreted as CSS.
function edgePart(item: RenderEdge): string {
  const token = item.edge.metadata?.["styleToken"];
  return typeof token === "string" && /^[a-z][a-z0-9-]{0,47}$/.test(token)
    ? `edge edge-${token}`
    : "edge";
}

function updateEdgePath(path: SVGPathElement, item: RenderEdge, markerId: string): void {
  const isColumnEdge = item.edge.sourceField !== undefined && item.edge.targetField !== undefined;
  path.setAttribute("class", isColumnEdge ? "edge column-edge" : "edge table-edge");
  path.setAttribute("d", item.path);
  path.setAttribute("part", edgePart(item));
  // Use inherited paint variables / presentation attributes. Selection, hover,
  // search and motion still override the resting wire style.
  const style = item.appearance;
  if (style?.color) path.style.setProperty("--wire", style.color);
  else path.style.removeProperty("--wire");
  if (style?.width) path.style.setProperty("--edge-width", String(style.width));
  else path.style.removeProperty("--edge-width");
  if (style?.dashed) path.setAttribute("stroke-dasharray", "5 4");
  else path.removeAttribute("stroke-dasharray");
  path.setAttribute("marker-end", `url(#${markerId})`);
  path.setAttribute("data-edge-key", item.key);
  path.setAttribute("data-edge-source", item.edge.source);
  path.setAttribute("data-edge-target", item.edge.target);
  setOptionalAttribute(path, "data-edge-source-field", item.edge.sourceField);
  setOptionalAttribute(path, "data-edge-target-field", item.edge.targetField);
}

function updateEdgeHitArea(path: SVGPathElement, item: RenderEdge): void {
  path.setAttribute("class", "edge-hit-area");
  path.setAttribute("d", item.path);
  path.setAttribute("data-edge-key", item.key);
}

function createEdgeLabel(): SVGTextElement {
  const label = createSvgElement("text");
  label.setAttribute("class", "edge-label");
  label.setAttribute("dy", "-6");
  label.setAttribute("text-anchor", "middle");
  return label;
}

function collectFieldElements(nodes: ReadonlyMap<string, NodeElement>): Map<string, SVGGElement> {
  const fields = new Map<string, SVGGElement>();
  for (const [nodeId, node] of nodes)
    for (const field of node.group.querySelectorAll<SVGGElement>(".field-row")) {
      const fieldId = field.dataset["fieldId"];
      if (fieldId !== undefined) fields.set(fieldReferenceKey({ nodeId, fieldId }), field);
    }
  return fields;
}

function updateSelected<T extends Element | NodeElement>(
  elements: ReadonlyMap<string, T>,
  previous: string | null,
  next: string | null,
): void {
  if (previous !== null && previous !== next)
    setFlag(elementFrom(elements.get(previous)), "selected", false);
  if (next !== null) setFlag(elementFrom(elements.get(next)), "selected", true);
}

function updateFlags<T extends Element | NodeElement>(
  elements: ReadonlyMap<string, T>,
  name: string,
  previous: ReadonlySet<string> | undefined,
  next: ReadonlySet<string>,
): void {
  if (previous === undefined) {
    for (const [key, value] of elements) setFlag(elementFrom(value), name, next.has(key));
    return;
  }
  for (const key of previous)
    if (!next.has(key)) setFlag(elementFrom(elements.get(key)), name, false);
  for (const key of next)
    if (!previous.has(key)) setFlag(elementFrom(elements.get(key)), name, true);
}

function updateEdgeFlags(
  elements: ReadonlyMap<string, EdgeElements>,
  name: string,
  previous: ReadonlySet<string> | undefined,
  next: ReadonlySet<string>,
): void {
  if (previous === undefined) {
    for (const [key, value] of elements) setEdgeFlag(value, name, next.has(key));
    return;
  }
  for (const key of previous) if (!next.has(key)) setEdgeFlag(elements.get(key), name, false);
  for (const key of next) if (!previous.has(key)) setEdgeFlag(elements.get(key), name, true);
}

function setEdgeFlag(edge: EdgeElements | null | undefined, name: string, active: boolean): void {
  if (!edge) return;
  setFlag(edge.path, name, active);
  if (edge.label) setFlag(edge.label, name, active);
}

function elementFrom(value: Element | NodeElement | undefined): Element | undefined {
  return value instanceof Element ? value : value?.group;
}

function setOptionalAttribute(element: Element, name: string, value: string | undefined): void {
  if (value === undefined) element.removeAttribute(name);
  else element.setAttribute(name, value);
}

function setFlag(element: Element | undefined, name: string, active: boolean): void {
  if (element === undefined) return;
  if (active) element.setAttribute(`data-${name}`, "");
  else element.removeAttribute(`data-${name}`);
}

// Preserve deterministic paint and pointer precedence when a projection adds an earlier key.
function placeAfter(group: SVGGElement, item: Element, previous: Element | null): Element {
  const next = previous ? previous.nextElementSibling : group.firstElementChild;
  if (next !== item) group.insertBefore(item, next);
  return item;
}
