import { exportControls } from "./workbench-export.js";
import type {
  LineageViewerElement,
  FlowStatus,
  LineageScope,
  LineageViewerOptions,
  LineageViewMode,
  LineageGraphData,
  LineageEdgeClickEventDetail,
  ViewportTransform,
} from "lineage-viewer";
import { mountMiniMap } from "lineage-viewer/minimap";
import { element } from "./dom.js";
import { t, getLanguage } from "./i18n.js";
import { button, select, checkbox, disclosure } from "./workbench-controls.js";
import { inspect } from "./workbench-inspector.js";
import { assetSearch } from "./workbench-search.js";
import { visibleRelationships, type Endpoint } from "./workbench-analysis.js";
import { fieldRoles, type RoleFilter } from "./workbench-sql.js";
import { roleControls } from "./workbench-evidence.js";
import { layerOverview, overviewThreshold } from "./workbench-layers.js";
import { foldThreshold, traceSlice } from "./workbench-folds.js";

export function createWorkbench(viewer: LineageViewerElement, input?: LineageGraphData) {
  const root = element("div");
  root.className = "workbench";
  const toolbar = element("div");
  toolbar.className = "wb-toolbar";
  toolbar.setAttribute("aria-label", t("tools"));
  const stage = element("div");
  stage.className = "wb-stage";
  const canvas = element("div");
  canvas.className = "wb-canvas demo-viewer";
  const viewport = element("div");
  viewport.className = "wb-viewport";
  const side = element("aside");
  side.className = "wb-inspector";
  const heading = element("div");
  heading.className = "inspector-heading";
  const content = element("div");
  const summary = element("div");
  summary.className = "summary wb-status";
  const events = element("div");
  const diagnostics = element("div");
  const diagnosticPanel = disclosure(t("diagnostics", { count: 0 }), diagnostics);
  let graph: LineageGraphData = { nodes: [], edges: [] };
  let sql: ReturnType<typeof fieldRoles> = null;
  let activeRole: RoleFilter = "all";
  let roleBar = element("div");
  const zh = getLanguage() === "zh-CN";
  let projection: LineageGraphData | null = null;
  let slice: LineageGraphData | null = null;
  let priorCamera: ViewportTransform | null = null;
  let baseLayout: { nodeWidth: number; layerGap: number } | null = null;
  const layers = layerOverview((nodeId) => navigate({ nodeId }, true), changeLayers);
  const overrides = new Map<string, "all" | "collapsed">();
  let densityChosen = false;
  let autoRelated = false;
  let relationship: LineageEdgeClickEventDetail | null = null;
  const narrow = matchMedia("(max-width:760px)");
  let expanded = !narrow.matches;
  const options = viewer.options;
  function selected(): Endpoint | null {
    return (
      viewer.selectedField ??
      (viewer.selectedNodeId === null ? null : { nodeId: viewer.selectedNodeId })
    );
  }
  function navigate(end: Endpoint, fromSearch = false) {
    const layer = layers.folds?.summaries.get(end.nodeId);
    if (layer) return layers.more(layer);
    if (slice && fromSearch) setScope("full");
    const local = viewer.getLineageScope();
    const trace = viewer.options.highlightMode;
    const autoScope =
      fromSearch &&
      !local &&
      end.fieldId !== undefined &&
      graph.nodes.length >= overviewThreshold &&
      (trace === "upstream" || trace === "downstream" || trace === "both");
    const openTrace = projection && autoScope;
    if (openTrace) {
      if (mode.value === "table") mode.value = "mixed";
      setScope(trace, end);
    } else if (projection && layers.folds?.hidden.has(end.nodeId)) {
      layers.folds.hidden.delete(end.nodeId);
      layers.sync();
      loadProjection();
    }
    if (end.fieldId !== undefined) {
      if (viewer.options.viewMode === "table") {
        viewer.setOptions({ viewMode: "mixed" });
        mode.value = "mixed";
      }
      viewer.selectField(end.nodeId, end.fieldId);
      if (autoScope) {
        if (!openTrace) setScope(trace);
        if (!densityChosen && viewer.options.fieldDensity === "collapsed") {
          viewer.setOptions({ fieldDensity: "related" });
          density.value = "related";
          autoRelated = true;
          viewer.fitView();
        }
      }
      if (local && !viewer.getLineageScope()) restoreDensity();
      // Don't push the last hop off-screen when the whole path is already readable.
      if (!autoScope || (viewer.getViewportTransform()?.scale ?? 0) < 0.9 || narrow.matches)
        locateField(end.nodeId, end.fieldId);
    } else {
      viewer.selectNode(end.nodeId);
      if (local && !viewer.getLineageScope()) restoreDensity();
      viewer.focusNode(end.nodeId);
      if (fromSearch) readableZoom();
    }
    if (fromSearch) viewer.stopFlowAnimation();
    relationship = null;
    expanded = true;
    render();
    side.scrollTop = 0;
    if (fromSearch && narrow.matches) stage.scrollIntoView({ block: "nearest" });
  }
  function restoreDensity() {
    if (!autoRelated) return;
    autoRelated = false;
    density.value = "collapsed";
    viewer.setOptions({ fieldDensity: "collapsed" });
    viewer.fitView();
  }
  function readableZoom() {
    const scale = viewer.getViewportTransform()?.scale;
    if (scale && scale < 1) viewer.zoomBy(1 / scale);
  }
  function locateField(nodeId: string, fieldId: string) {
    viewer.focusField(nodeId, fieldId);
    readableZoom();
  }
  const search = assetSearch(
    viewer,
    (end) => navigate(end, true),
    () => (projection || slice ? graph : null),
  );
  function loadProjection(local: LineageScope | null = null) {
    const view = mode.value as LineageViewMode;
    const folds = layers.folds;
    if (local && projection) priorCamera = viewer.getViewportTransform();
    slice = local && folds?.hidden.size ? traceSlice(graph, local) : null;
    projection = !local && folds?.hidden.size ? folds.project(view, zh) : null;
    // Summary links have no physical field. In column mode the projection
    // already excludes table edges and needs mixed rendering for these links.
    const effective = projection && view === "column" ? "mixed" : view;
    const compact = !!projection && folds?.hidden.size === graph.nodes.length;
    if (!compact && baseLayout) {
      viewer.setOptions(baseLayout);
      baseLayout = null;
    }
    if (viewer.options.viewMode !== effective) viewer.setOptions({ viewMode: effective });
    relationship = null;
    viewer.setData(slice ?? projection ?? graph);
    if (compact) {
      baseLayout ??= { nodeWidth: viewer.options.nodeWidth, layerGap: viewer.options.layerGap };
      viewer.setOptions({ nodeWidth: narrow.matches ? 158 : 98, layerGap: 26 });
    }
    for (const [id, value] of overrides) viewer.setNodeFieldDensity(id, value);
  }
  function changeLayers(shown: string[]) {
    if (viewer.selectedNodeId && layers.folds?.summaries.has(viewer.selectedNodeId))
      viewer.clearSelection();
    search.clear();
    priorCamera = null;
    restoreDensity();
    loadProjection();
    if (shown.length) {
      viewer.fitNodes(shown, { padding: 32, minScale: 0.85, maxScale: 1.25 });
    } else if (!projection && graph.nodes.length >= foldThreshold) {
      // At full extent 1,000 parallel rows would be too small to read.
      const scene = viewer.getSceneOverview();
      if (scene) {
        let nearest = selected()?.nodeId;
        if (!nearest) {
          const dist = (n: (typeof scene.nodes)[number]) =>
            Math.abs(n.x + n.width / 2 - scene.width / 2) +
            Math.abs(n.y + n.height / 2 - scene.height / 2);
          nearest = scene.nodes.reduce((best, n) => (dist(n) < dist(best) ? n : best)).id;
        }
        viewer.fitNodes([nearest], { maxScale: 1 });
      }
    }
    render();
  }
  function change(patch: Partial<LineageViewerOptions>) {
    if (patch.fieldDensity) {
      overrides.clear();
      autoRelated = false;
      densityChosen = true;
    }
    if (patch.viewMode && projection) loadProjection();
    else viewer.setOptions(patch);
    if (patch.showSelfLoops !== undefined) {
      if (input) {
        resetProjection();
        viewer.setData(input);
      }
      return refresh(input);
    }
    if (patch.viewMode || patch.direction) relationship = null;
    render();
  }
  const mode = select(
    t("viewMode"),
    [
      ["table", t("table")],
      ["column", t("column")],
      ["mixed", t("mixed")],
    ],
    options.viewMode,
    (viewMode) => change({ viewMode }),
  );
  const highlight = select(
    t("highlight"),
    [
      ["upstream", t("upstreamTrace")],
      ["downstream", t("downstreamTrace")],
      ["both", t("bothTrace")],
      ["connected", t("connectedTrace")],
      ["none", t("noneTrace")],
    ],
    options.highlightMode,
    (highlightMode) => change({ highlightMode }),
  );
  const direction = select(
    t("direction"),
    (["LR", "RL", "TB", "BT"] as const).map((d) => [d, d] as const),
    options.direction,
    (direction) => change({ direction }),
  );

  const density = select(
    t("density"),
    [
      ["all", t("allFields")],
      ["related", t("relatedFields")],
      ["collapsed", t("collapsedFields")],
    ],
    options.fieldDensity,
    (fieldDensity) => change({ fieldDensity }),
  );
  const depth = element("input");
  depth.type = "number";
  depth.min = "0";
  depth.max = "1000";
  depth.value = "2";
  depth.setAttribute("aria-label", t("depth"));
  type Direction = LineageScope["direction"] | "full";
  const scope = select<Direction>(
    t("scope"),
    [
      ["full", t("fullGraph")],
      ["upstream", t("localUp")],
      ["downstream", t("localDown")],
      ["both", t("localBoth")],
    ],
    "full",
    setScope,
  );
  function setScope(direction: Direction, focus?: Endpoint) {
    if (direction === "full") {
      if (!slice) viewer.setLineageScope(null);
      restoreDensity();
      if (slice) {
        loadProjection();
        if (priorCamera) restoreCamera(priorCamera);
        priorCamera = null;
      }
      render();
      return;
    }
    const anchor = focus ?? selected() ?? viewer.getLineageScope();
    if (!anchor) {
      scope.value = "full";
      return;
    }
    if (!depth.checkValidity() || depth.value === "") depth.value = "2";
    const next = { ...anchor, direction, depth: Number(depth.value) };
    if (projection || slice) loadProjection(next);
    viewer.setLineageScope(next);
    highlight.value = direction;
    viewer.setOptions({ highlightMode: direction });
    render();
  }
  depth.onchange = () => {
    if (scope.value !== "full") setScope(scope.value as Direction);
  };
  const range = element("div");
  range.className = "wb-scope-range";
  range.setAttribute("role", "group");
  range.setAttribute("aria-label", t("hopRange"));
  const scopeLabel = element("strong");
  const hops = [1, 2].map((count) =>
    button(count === 1 ? t("singleHop") : t("hopCount", { count }), () => {
      const local = viewer.getLineageScope();
      if (!local) return;
      depth.value = String(count);
      setScope(local.direction, local);
    }),
  );
  range.append(
    scopeLabel,
    ...hops,
    button(t("backToGraph"), () => setScope("full")),
  );
  const depthLabel = element("label", t("depth"));
  depthLabel.append(depth);
  const status = element("span");
  status.setAttribute("role", "status");
  const stop = button(t("stopFlight"), () => viewer.stopFlowAnimation());
  stop.hidden = true;
  viewer.addEventListener("lineage-flow-status", (e) => {
    const state = (e as CustomEvent<FlowStatus>).detail;
    status.textContent = state === "idle" ? "" : t(state);
    stop.hidden = state !== "playing";
  });
  const motion = select(
    t("flightStyle"),
    [
      ["flight", t("magpie")],
      ["particle", t("particle")],
    ],
    options.flowAnimationStyle,
    (flowAnimationStyle) => change({ flowAnimationStyle }),
  );
  const replay = button(t("replayTrace"), () => viewer.replayFlowAnimation(), "play");
  const toggle = button(
    t("inspector"),
    () => {
      expanded = !expanded;
      render();
    },
    "panel",
  );
  const close = button(
    t("hideDetails"),
    () => {
      expanded = false;
      render();
      toggle.focus();
    },
    "close",
  );
  const clear = button(
    t("clearSelection"),
    () => {
      relationship = null;
      search.clear();
      viewer.clearSelection();
      render();
    },
    "clear",
  );
  const settings = disclosure(t("settings"));
  settings.className = "wb-settings";
  const config = element("div");
  for (const [caption, ctrl] of [
    [t("direction"), direction],
    [t("flightStyle"), motion],
  ] as const) {
    const label = element("label", caption);
    label.append(ctrl);
    config.append(label);
  }
  const animationSwitch = checkbox(
    t("flowAnimation"),
    options.flowAnimation === "selection",
    (enabled) => change({ flowAnimation: enabled ? "selection" : "off" }),
  );
  const labelsSwitch = checkbox(t("showEdgeLabels"), options.showEdgeLabels, (showEdgeLabels) =>
    change({ showEdgeLabels }),
  );
  const loopsSwitch = checkbox(t("showSelfLoops"), options.showSelfLoops, (showSelfLoops) =>
    change({ showSelfLoops }),
  );
  config.append(depthLabel, animationSwitch, labelsSwitch, loopsSwitch);
  settings.append(config);
  settings.onkeydown = (e) => {
    if (e.key === "Escape") {
      settings.open = false;
      settings.querySelector("summary")?.focus();
    }
  };
  settings.addEventListener("focusout", (e) => {
    if (!settings.contains(e.relatedTarget as Node | null)) settings.open = false;
  });
  const scale = element("output");
  scale.title = t("tools");
  const locate = button(
    t("locate"),
    () => {
      const end = relationship?.source ?? selected();
      if (relationship?.edge.id) viewer.focusEdgeById(relationship.edge.id);
      else if (end?.fieldId) locateField(end.nodeId, end.fieldId);
      else if (end) viewer.focusNode(end.nodeId);
    },
    "locate",
  );
  const full = button(
    t("fullScreen"),
    () => {
      void (
        document.fullscreenElement === root ? document.exitFullscreen() : root.requestFullscreen()
      ).catch(() => {});
    },
    "full",
  );
  full.disabled = !document.fullscreenEnabled;
  root.onfullscreenchange = () => {
    const active = document.fullscreenElement === root;
    full.setAttribute("aria-pressed", String(active));
    full.title = t(active ? "exitFull" : "fullScreen");
    full.setAttribute("aria-label", full.title);
  };
  viewport.append(
    button(t("zoomOut"), () => viewer.zoomBy(1 / 1.25), "minus"),
    scale,
    button(t("zoomIn"), () => viewer.zoomBy(1.25), "plus"),
    button(t("fitView"), () => viewer.fitView(), "fit"),
    button(t("resetView"), () => viewer.resetView(), "reset"),
    locate,
    full,
  );
  heading.append(element("strong", t("inspector")), close);
  side.append(
    heading,
    content,
    disclosure(
      t("events"),
      button(t("clearEvents"), () => events.replaceChildren()),
      events,
    ),
  );
  canvas.append(viewer, viewport);
  const map = mountMiniMap(canvas, viewer, {
    labels: { title: t("map"), instructions: t("mapInstructions") },
  });
  map.element.className = "wb-map";
  stage.append(canvas, side);
  const imageExport = exportControls(viewer);
  toolbar.append(
    search.root,
    mode,
    density,
    scope,
    highlight,
    replay,
    stop,
    clear,
    settings,
    imageExport.trigger,
    toggle,
  );
  root.append(toolbar, roleBar, layers.root, range, stage, summary, imageExport.dialog);
  viewer.addEventListener("lineage-viewport-change", (ev) => {
    scale.value = Math.round((ev as CustomEvent<ViewportTransform>).detail.scale * 100) + "%";
  });
  for (const name of [
    "lineage-node-click",
    "lineage-field-click",
    "lineage-selection-change",
    "lineage-edge-click",
    "lineage-ready",
    "lineage-warning",
    "lineage-error",
  ]) {
    viewer.addEventListener(name, (ev) => {
      if (name === "lineage-selection-change" && projection && viewer.selectedNodeId) {
        const layer = layers.folds?.summaries.get(viewer.selectedNodeId);
        if (layer) {
          const active = layers.folds;
          queueMicrotask(() => {
            if (layers.folds === active) layers.more(layer);
          });
          return;
        }
      }
      if (
        name === "lineage-node-click" &&
        layers.folds?.summaries.has((ev as CustomEvent<{ nodeId: string }>).detail.nodeId)
      )
        return;
      const row = element("div", name + " · " + JSON.stringify((ev as CustomEvent).detail));
      row.className = "event";
      events.prepend(row);
      if (events.children.length > 20) events.lastElementChild?.remove();
      if (name === "lineage-edge-click") {
        relationship = (ev as CustomEvent<LineageEdgeClickEventDetail>).detail;
        expanded = true;
      } else if (
        name === "lineage-selection-change" ||
        name === "lineage-field-click" ||
        name === "lineage-node-click"
      ) {
        relationship = null;
        if (name !== "lineage-selection-change") expanded = true;
      } else return;
      if (name !== "lineage-selection-change") side.scrollTop = 0;
      render();
    });
  }
  let pendingRender = false;
  function render() {
    pendingRender = false;
    const end = selected();
    toggle.setAttribute("aria-expanded", String(expanded));
    side.hidden = !expanded;
    stage.classList.toggle("is-collapsed", !expanded);
    const scoped = viewer.getLineageScope();
    layers.update(end?.nodeId ?? null);
    range.hidden = !scoped;
    if (scoped) {
      scopeLabel.textContent =
        [scoped.nodeId, scoped.fieldId].filter(Boolean).join(".") +
        " · " +
        t("depth") +
        " " +
        scoped.depth;
      scopeLabel.title = scopeLabel.textContent;
      hops.forEach((hop, i) => hop.setAttribute("aria-pressed", String(scoped.depth === i + 1)));
    }
    const available = sql?.edges ?? graph.edges;
    const visible = visibleRelationships(
      (slice ?? projection ?? graph).edges,
      slice ? null : scoped,
      viewer.options.viewMode,
    );
    const bundled =
      relationship &&
      (layers.folds?.summaries.has(relationship.edge.source) ||
        layers.folds?.summaries.has(relationship.edge.target));
    if (projection && (bundled || (!end && !relationship))) {
      const body = element("div");
      body.className = "inspect-body wb-layer-info";
      body.append(
        element("small", t(bundled ? "summaryWire" : "layerLegend")),
        element(
          "h2",
          bundled && relationship
            ? (relationship.edge.label ?? "")
            : t("foldedCount", { count: layers.folds!.hidden.size }),
        ),
        element("p", t("layerHint")),
      );
      for (const [id, layer] of layers.folds!.summaries) {
        if (
          bundled &&
          relationship &&
          id !== relationship.edge.source &&
          id !== relationship.edge.target
        )
          continue;
        const summary = projection.nodes.find((n) => n.id === id);
        if (!summary) continue;
        const total = summary.metadata?.["fullSubtitle"];
        const detail = typeof total === "string" ? total : (summary.subtitle ?? "");
        const item = button(summary.label + " · " + detail, () => layers.more(layer));
        item.replaceChildren(element("strong", summary.label), element("span", detail));
        body.append(item);
      }
      content.replaceChildren(body);
    } else {
      content.replaceChildren(
        inspect(graph, end, relationship, navigate, {
          visible: projection
            ? visible.filter(
                (e) =>
                  !layers.folds?.summaries.has(e.source) && !layers.folds?.summaries.has(e.target),
              )
            : visible.length === graph.edges.length
              ? graph.edges
              : visible,
          available,
          sql: !!sql,
          active: activeRole,
          locate(id) {
            viewer.inspectEdgeById(id);
            viewer.focusEdgeById(id);
          },
          trace(direction) {
            setScope(direction);
          },
        }),
      );
    }
    const overview = viewer.getSceneOverview();
    const n = end ? overview?.nodes.find((n) => n.id === end.nodeId) : undefined;
    if (n && n.totalFields && viewer.options.viewMode !== "table") {
      const expand = n.shownFields < n.totalFields;
      content.append(
        button(t(expand ? "expandFields" : "collapseFields"), () => {
          const next = expand ? "all" : "collapsed";
          overrides.set(n.id, next);
          viewer.setNodeFieldDensity(n.id, next);
          render();
        }),
      );
    }
    scope.disabled = !end && !scoped;
    scope.value = scoped?.direction ?? "full";
    const selection = relationship
      ? relationship.source.label + " → " + relationship.target.label
      : end
        ? [end.nodeId, end.fieldId].filter(Boolean).join(".")
        : t("noSelectedNode");
    summary.replaceChildren(
      ...[
        t("loaded"),
        graph.nodes.length + " " + t("nodes"),
        (graph.edges === available
          ? String(graph.edges.length)
          : graph.edges.length + " / " + available.length) +
          " " +
          t("edges"),
        projection
          ? t("foldedCount", { count: layers.folds!.hidden.size })
          : t("visible") + " " + (overview?.nodes.length ?? 0) + " / " + graph.nodes.length,
        scoped
          ? t("localScope") +
            " · " +
            scoped.nodeId +
            (scoped.fieldId ? "." + scoped.fieldId : "") +
            " · " +
            t(
              scoped.direction === "both"
                ? "localBoth"
                : scoped.direction === "upstream"
                  ? "localUp"
                  : "localDown",
            ) +
            " · " +
            t("depth") +
            " " +
            scoped.depth
          : t("fullGraph"),
        t("direction") + ": " + viewer.options.direction,
        t("selected", { value: selection }),
      ].map((text) => element("span", text)),
    );
    summary.append(status);
    locate.disabled = !end && !relationship;
    replay.disabled =
      !end || viewer.options.highlightMode === "none" || viewer.options.flowAnimation === "off";
  }
  function restoreCamera(before: ViewportTransform) {
    const scale = before.scale;
    viewer.fitBounds(
      {
        x: -before.translateX / scale,
        y: -before.translateY / scale,
        width: viewer.clientWidth / scale,
        height: viewer.clientHeight / scale,
      },
      { minScale: scale, maxScale: scale, padding: 0 },
    );
  }
  function filterRole(role: RoleFilter) {
    if (!sql) return;
    const local = viewer.getLineageScope();
    const before = viewer.getViewportTransform();
    const scene = viewer.getSceneOverview();
    relationship = null;
    activeRole = role;
    graph = sql.project(role);
    layers.load(graph, true);
    loadProjection(local);
    if (local) viewer.setLineageScope(local);
    const after = viewer.getSceneOverview();
    if (scene && after && before && scene.width === after.width && scene.height === after.height) {
      restoreCamera(before);
    }
    search.load(graph);
    side.scrollTop = 0;
    render();
  }
  let sourceDiagnostics = viewer.getDiagnostics();
  function refresh(
    source?: LineageGraphData,
    validated?: { data: LineageGraphData; diagnostics: typeof sourceDiagnostics },
  ) {
    projection = null;
    slice = null;
    priorCamera = null;
    input = source;
    overrides.clear();
    autoRelated = false;
    densityChosen = false;
    const current = viewer.options;
    mode.value = current.viewMode;
    density.value = current.fieldDensity;
    highlight.value = current.highlightMode;
    direction.value = current.direction;
    motion.value = current.flowAnimationStyle;
    animationSwitch.querySelector("input")!.checked = current.flowAnimation === "selection";
    labelsSwitch.querySelector("input")!.checked = current.showEdgeLabels;
    loopsSwitch.querySelector("input")!.checked = current.showSelfLoops;
    graph = validated?.data ?? viewer.data ?? { nodes: [], edges: [] };
    sql = fieldRoles(graph);
    activeRole = sql?.initial ?? "all";
    const bar = roleControls(sql, activeRole, filterRole);
    roleBar.replaceWith(bar);
    roleBar = bar;
    canvas.classList.toggle("has-sql", !!sql);
    sourceDiagnostics = validated?.diagnostics ?? viewer.getDiagnostics();
    const values = sourceDiagnostics;
    layers.load(graph);
    if (layers.folds?.hidden.size || validated) loadProjection();
    relationship = null;
    map.setOpen(
      (graph.nodes.length >= 100 || graph.nodes.some((n) => (n.fields?.length ?? 0) >= 100)) &&
        !narrow.matches,
    );
    search.load(graph);
    diagnosticPanel.querySelector("summary")!.textContent = t("diagnostics", {
      count: values.length,
    });
    diagnostics.replaceChildren(
      ...values.map((item) => {
        const row = element("div", item.code + " · " + item.message);
        row.className = "diagnostic " + item.level;
        return row;
      }),
    );
    if (!values.length) diagnostics.append(element("p", t("noDiagnostics")));
    render();
  }
  function resetProjection() {
    if (!projection && !slice) return;
    restoreDensity();
    viewer.setOptions({ ...baseLayout, viewMode: mode.value as LineageViewMode });
    baseLayout = null;
    projection = null;
    slice = null;
  }
  viewer.addEventListener("lineage-scene-change", () => {
    relationship = null;
    if (pendingRender) return;
    pendingRender = true;
    queueMicrotask(() => {
      if (pendingRender) render();
    });
  });
  refresh(input);
  return {
    root,
    refresh,
    diagnosticPanel,
    get diagnostics() {
      return sourceDiagnostics;
    },
    events,
    resetProjection,
    reveal: (end: Endpoint) => navigate(end, true),
  };
}
