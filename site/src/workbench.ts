import type {
  LineageViewerElement,
  LineageViewerOptions,
  LineageGraphData,
  LineageEdgeClickEventDetail,
  ViewportTransform,
} from "lineage-viewer";
import { element } from "./dom.js";
import { t } from "./i18n.js";
import { button, select, checkbox, disclosure } from "./workbench-controls.js";
import { inspect } from "./workbench-inspector.js";
import { assetSearch } from "./workbench-search.js";
import type { Endpoint } from "./workbench-analysis.js";

export function createWorkbench(viewer: LineageViewerElement) {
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
  let relationship: LineageEdgeClickEventDetail | null = null;
  let expanded = !matchMedia("(max-width:760px)").matches;
  const options = viewer.options;
  function selected(): Endpoint | null {
    return (
      viewer.selectedField ??
      (viewer.selectedNodeId === null ? null : { nodeId: viewer.selectedNodeId })
    );
  }
  function navigate(end: Endpoint, fromSearch = false) {
    if (fromSearch) {
      viewer.setOptions({ highlightMode: "none" });
      highlight.value = "none";
    }
    if (end.fieldId !== undefined) {
      if (viewer.options.viewMode === "table") {
        viewer.setOptions({ viewMode: "mixed" });
        mode.value = "mixed";
      }
      viewer.selectField(end.nodeId, end.fieldId);
      viewer.focusField(end.nodeId, end.fieldId);
    } else {
      viewer.selectNode(end.nodeId);
      viewer.focusNode(end.nodeId);
    }
    relationship = null;
    expanded = true;
    render();
  }
  const search = assetSearch(viewer, (end) => navigate(end, true));
  function change(patch: Partial<LineageViewerOptions>) {
    viewer.setOptions(patch);
    if (patch.showSelfLoops !== undefined) return refresh();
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
  config.append(animationSwitch, labelsSwitch, loopsSwitch);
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
      if (end?.fieldId) viewer.focusField(end.nodeId, end.fieldId);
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
  stage.append(canvas, side);
  toolbar.append(search.root, mode, highlight, replay, clear, settings, toggle);
  root.append(toolbar, stage, summary);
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
      render();
    });
  }
  function render() {
    const end = selected();
    toggle.setAttribute("aria-expanded", String(expanded));
    side.hidden = !expanded;
    stage.classList.toggle("is-collapsed", !expanded);
    content.replaceChildren(inspect(graph, end, relationship, navigate));
    const selection = relationship
      ? relationship.source.label + " → " + relationship.target.label
      : end
        ? [end.nodeId, end.fieldId].filter(Boolean).join(".")
        : t("noSelectedNode");
    summary.replaceChildren(
      ...[
        t("loaded"),
        graph.nodes.length + " " + t("nodes"),
        graph.edges.length + " " + t("edges"),
        t("direction") + ": " + viewer.options.direction,
        t("selected", { value: selection }),
      ].map((text) => element("span", text)),
    );
    locate.disabled = !end && !relationship;
    replay.disabled =
      !end || viewer.options.highlightMode === "none" || viewer.options.flowAnimation === "off";
  }
  function refresh() {
    const current = viewer.options;
    mode.value = current.viewMode;
    highlight.value = current.highlightMode;
    direction.value = current.direction;
    motion.value = current.flowAnimationStyle;
    animationSwitch.querySelector("input")!.checked = current.flowAnimation === "selection";
    labelsSwitch.querySelector("input")!.checked = current.showEdgeLabels;
    loopsSwitch.querySelector("input")!.checked = current.showSelfLoops;
    graph = viewer.data ?? { nodes: [], edges: [] };
    relationship = null;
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
  refresh();
  return { root, refresh, diagnosticPanel, events };
}
