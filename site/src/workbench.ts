import { exportControls } from "./workbench-export.js";
import type {
  LineageViewerElement,
  FlowStatus,
  LineageScope,
  LineageViewerOptions,
  LineageGraphData,
  LineageEdgeClickEventDetail,
  ViewportTransform,
} from "lineage-viewer";
import { mountMiniMap } from "lineage-viewer/minimap";
import { element } from "./dom.js";
import { t } from "./i18n.js";
import { button, select, checkbox, disclosure } from "./workbench-controls.js";
import { inspect } from "./workbench-inspector.js";
import { assetSearch } from "./workbench-search.js";
import { visibleRelationships, type Endpoint } from "./workbench-analysis.js";
import { fieldRoles, type RoleFilter } from "./workbench-sql.js";
import { roleControls } from "./workbench-evidence.js";
import { layerOverview, overviewThreshold } from "./workbench-layers.js";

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
  const layers = layerOverview((nodeId) => navigate({ nodeId }, true));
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
    const local = viewer.getLineageScope();
    const trace = viewer.options.highlightMode;
    if (end.fieldId !== undefined) {
      if (viewer.options.viewMode === "table") {
        viewer.setOptions({ viewMode: "mixed" });
        mode.value = "mixed";
      }
      viewer.selectField(end.nodeId, end.fieldId);
      const autoScope =
        fromSearch &&
        !local &&
        graph.nodes.length >= overviewThreshold &&
        (trace === "upstream" || trace === "downstream" || trace === "both");
      if (autoScope) {
        setScope(trace);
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
  const search = assetSearch(viewer, (end) => navigate(end, true));
  function change(patch: Partial<LineageViewerOptions>) {
    if (patch.fieldDensity) {
      overrides.clear();
      autoRelated = false;
      densityChosen = true;
    }
    viewer.setOptions(patch);
    if (patch.showSelfLoops !== undefined) {
      if (sql && input) viewer.setData(input);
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
  function setScope(direction: Direction) {
    if (direction === "full") {
      viewer.setLineageScope(null);
      restoreDensity();
      render();
      return;
    }
    const anchor = selected() ?? viewer.getLineageScope();
    if (!anchor) {
      scope.value = "full";
      return;
    }
    if (!depth.checkValidity() || depth.value === "") depth.value = "2";
    viewer.setLineageScope({ ...anchor, direction, depth: Number(depth.value) });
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
      viewer.setLineageScope({ ...local, depth: count });
      render();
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
  function render() {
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
    const visible = visibleRelationships(graph.edges, scoped, viewer.options.viewMode);
    content.replaceChildren(
      inspect(graph, end, relationship, navigate, {
        visible: visible.length === graph.edges.length ? graph.edges : visible,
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
        t("visible") + " " + (overview?.nodes.length ?? 0) + " / " + graph.nodes.length,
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
  function filterRole(role: RoleFilter) {
    if (!sql) return;
    const local = viewer.getLineageScope();
    const before = viewer.getViewportTransform();
    const scene = viewer.getSceneOverview();
    relationship = null;
    activeRole = role;
    graph = sql.project(role);
    viewer.setData(graph);
    for (const [id, mode] of overrides) viewer.setNodeFieldDensity(id, mode);
    if (local) viewer.setLineageScope(local);
    const after = viewer.getSceneOverview();
    if (scene && after && before && scene.width === after.width && scene.height === after.height) {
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
    search.load(graph);
    layers.load(graph);
    side.scrollTop = 0;
    render();
  }
  function refresh(source?: LineageGraphData) {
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
    graph = viewer.data ?? { nodes: [], edges: [] };
    sql = fieldRoles(graph);
    activeRole = sql?.initial ?? "all";
    const bar = roleControls(sql, activeRole, filterRole);
    roleBar.replaceWith(bar);
    roleBar = bar;
    canvas.classList.toggle("has-sql", !!sql);
    layers.load(graph);
    relationship = null;
    map.setOpen(
      (graph.nodes.length >= 100 || graph.nodes.some((n) => (n.fields?.length ?? 0) >= 100)) &&
        !narrow.matches,
    );
    search.load(graph);
    const values = viewer.getDiagnostics();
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
  viewer.addEventListener("lineage-scene-change", () => {
    relationship = null;
    queueMicrotask(render);
  });
  refresh(input);
  return { root, refresh, diagnosticPanel, events };
}
