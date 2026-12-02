import type { LineageViewerElement } from "lineage-viewer";
import { disclosure } from "./workbench-controls.js";
import { t } from "./i18n.js";

export function miniMap(viewer: LineageViewerElement) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("aria-label", t("map"));
  const boundary = document.createElementNS(ns, "rect");
  boundary.setAttribute("class", "map-boundary");
  const dots = document.createElementNS(ns, "path");
  dots.setAttribute("class", "map-nodes");
  const frame = document.createElementNS(ns, "rect");
  frame.setAttribute("class", "map-frame");
  svg.append(boundary, dots, frame);
  const root = disclosure(t("map"), svg);
  root.className = "wb-map";
  let scene = viewer.getSceneOverview();
  let dirty = true;
  function viewport() {
    const transform = viewer.getViewportTransform();
    if (!transform || !root.open || !scene) return;
    const { scale, translateX, translateY } = transform;
    const x = -translateX / scale,
      y = -translateY / scale;
    const w = viewer.clientWidth / scale,
      h = viewer.clientHeight / scale;
    frame.setAttribute("x", String(x));
    frame.setAttribute("y", String(y));
    frame.setAttribute("width", String(w));
    frame.setAttribute("height", String(h));
    // Freeze the map coordinate system during a drag, even when crossing the scene boundary.
    if (!offset) {
      const left = Math.min(0, x),
        top = Math.min(0, y);
      const width = Math.max(scene.width, x + w) - left,
        height = Math.max(scene.height, y + h) - top;
      const pad = Math.max(width, height) * 0.025;
      svg.setAttribute(
        "viewBox",
        `${left - pad} ${top - pad} ${width + 2 * pad} ${height + 2 * pad}`,
      );
    }
  }
  function draw() {
    if (!root.open) return;
    if (dirty) {
      scene = viewer.getSceneOverview();
      svg.setAttribute("viewBox", `0 0 ${scene?.width ?? 1} ${scene?.height ?? 1}`);
      boundary.setAttribute("width", String(scene?.width ?? 0));
      boundary.setAttribute("height", String(scene?.height ?? 0));
      dots.setAttribute(
        "d",
        scene?.nodes.map((n) => `M${n.x} ${n.y}h${n.width}v${n.height}h-${n.width}z`).join("") ??
          "",
      );
      frame.style.display = scene ? "" : "none";
      dirty = false;
    }
    viewport();
  }
  let offset: { x: number; y: number; id: number; startX: number; startY: number } | null = null;
  function point(e: PointerEvent) {
    const matrix = svg.getScreenCTM();
    return matrix ? new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse()) : null;
  }
  svg.onpointerdown = (e) => {
    if (e.button !== 0 || !scene) return;
    const p = point(e);
    if (!p) return;
    const inside = e.target === frame;
    offset = {
      x: inside ? frame.x.baseVal.value + frame.width.baseVal.value / 2 - p.x : 0,
      y: inside ? frame.y.baseVal.value + frame.height.baseVal.value / 2 - p.y : 0,
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
    };
    svg.setPointerCapture(e.pointerId);
    if (!inside) viewer.centerViewport(p.x, p.y);
  };
  svg.onpointermove = (e) => {
    if (e.pointerId !== offset?.id) return;
    const p = point(e);
    if (p) viewer.centerViewport(p.x + offset.x, p.y + offset.y);
  };
  svg.onpointerup = (e) => {
    if (offset?.id !== e.pointerId) return;
    const p = point(e);
    if (p && Math.hypot(e.clientX - offset.startX, e.clientY - offset.startY) < 3)
      viewer.centerViewport(p.x, p.y);
    offset = null;
    viewport();
  };
  svg.onlostpointercapture = () => {
    offset = null;
    viewport();
  };
  viewer.addEventListener("lineage-scene-change", () => {
    dirty = true;
    draw();
  });
  viewer.addEventListener("lineage-viewport-change", viewport);
  root.ontoggle = draw;
  return root;
}
