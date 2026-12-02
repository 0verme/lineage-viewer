import type { LineageViewerElement, SceneOverview } from "./index.js";
import { miniMapStyles } from "./minimap-styles.js";

export interface MiniMapLabels {
  title: string;
  instructions: string;
}

export interface MiniMapOptions {
  labels?: Partial<MiniMapLabels>;
  initialOpen?: boolean;
  /** Default true. Collapse on entry to a viewport at most 760 CSS pixels wide. */
  collapseOnNarrow?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export interface MiniMapHandle {
  readonly element: HTMLElement;
  readonly open: boolean;
  setOpen(open: boolean): void;
  setLabels(labels: Partial<MiniMapLabels>): void;
  focus(): void;
  destroy(): void;
}

const defaultLabels: MiniMapLabels = {
  title: "MiniMap",
  instructions:
    "Arrow keys pan. Plus and minus zoom. Home fits the graph. Escape collapses the map.",
};

/** Mount one Workbench MiniMap next to a viewer using its public scene and camera APIs. */
export function mountMiniMap(
  container: HTMLElement,
  viewer: LineageViewerElement,
  options: MiniMapOptions = {},
): MiniMapHandle {
  const document = container.ownerDocument;
  const controller = new AbortController();
  const listeners = { signal: controller.signal };
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("tabindex", "0");
  svg.setAttribute("role", "application");
  const description = document.createElementNS(ns, "desc");
  description.id = "instructions";
  svg.setAttribute("aria-describedby", description.id);
  const boundary = document.createElementNS(ns, "rect");
  boundary.setAttribute("class", "map-boundary");
  const dots = document.createElementNS(ns, "path");
  dots.setAttribute("class", "map-nodes");
  const frame = document.createElementNS(ns, "rect");
  frame.setAttribute("class", "map-frame");
  svg.append(description, boundary, dots, frame);
  const element = document.createElement("div");
  const shadow = element.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = miniMapStyles;
  const root = document.createElement("details");
  const summary = document.createElement("summary");
  root.append(summary, svg);
  shadow.append(style, root);
  container.append(element);
  const labels = { ...defaultLabels };
  function setLabels(patch: Partial<MiniMapLabels>) {
    Object.assign(labels, patch);
    summary.textContent = labels.title;
    svg.setAttribute("aria-label", labels.title);
    description.textContent = labels.instructions;
  }
  setLabels(options.labels ?? {});
  const narrow = document.defaultView!.matchMedia("(max-width: 760px)");
  root.open = options.initialOpen ?? !(options.collapseOnNarrow !== false && narrow.matches);
  let scene: SceneOverview | null = null;
  let dirty = true;
  // Match the viewer's content box, including fractional sizes and excluding host padding.
  let size: DOMRectReadOnly | undefined;
  function frameBounds() {
    const transform = viewer.getViewportTransform();
    if (!transform) return null;
    const { scale, translateX, translateY } = transform;
    return {
      x: -translateX / scale,
      y: -translateY / scale,
      w: (size?.width ?? viewer.clientWidth) / scale,
      h: (size?.height ?? viewer.clientHeight) / scale,
    };
  }
  function viewport() {
    if (!root.open || !scene) return;
    const bounds = frameBounds();
    if (!bounds) return;
    const { x, y, w, h } = bounds;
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
  svg.addEventListener(
    "pointerdown",
    (e) => {
      if (offset || e.button !== 0 || !scene) return;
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
    },
    listeners,
  );
  svg.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerId !== offset?.id) return;
      const p = point(e);
      if (p) viewer.centerViewport(p.x + offset.x, p.y + offset.y);
    },
    listeners,
  );
  svg.addEventListener(
    "pointerup",
    (e) => {
      if (offset?.id !== e.pointerId) return;
      const p = point(e);
      if (p && Math.hypot(e.clientX - offset.startX, e.clientY - offset.startY) < 3)
        viewer.centerViewport(p.x, p.y);
      offset = null;
      viewport();
    },
    listeners,
  );
  function endDrag() {
    if (offset && svg.hasPointerCapture(offset.id)) svg.releasePointerCapture(offset.id);
    offset = null;
  }
  svg.addEventListener(
    "lostpointercapture",
    (e) => {
      if (e.pointerId === offset?.id) {
        offset = null;
        viewport();
      }
    },
    listeners,
  );
  viewer.addEventListener(
    "lineage-scene-change",
    () => {
      endDrag();
      dirty = true;
      draw();
    },
    listeners,
  );
  viewer.addEventListener("lineage-viewport-change", viewport, listeners);
  function setOpen(open: boolean) {
    if (!open) {
      endDrag();
      if (shadow.activeElement === svg) summary.focus();
    }
    root.open = open;
    draw();
  }
  root.addEventListener(
    "toggle",
    () => {
      if (!root.open) endDrag();
      draw();
      options.onOpenChange?.(root.open);
    },
    listeners,
  );
  if (options.collapseOnNarrow !== false) {
    narrow.addEventListener(
      "change",
      (event) => {
        if (event.matches) setOpen(false);
      },
      listeners,
    );
  }
  root.addEventListener(
    "keydown",
    (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "Escape" && root.open) {
        setOpen(false);
        summary.focus();
      } else {
        if (event.target !== svg || !scene) return;
        const bounds = frameBounds();
        if (!bounds) return;
        const { w, h } = bounds;
        const x = bounds.x + w / 2;
        const y = bounds.y + h / 2;
        switch (event.key) {
          case "ArrowLeft":
            viewer.centerViewport(x - w / 4, y);
            break;
          case "ArrowRight":
            viewer.centerViewport(x + w / 4, y);
            break;
          case "ArrowUp":
            viewer.centerViewport(x, y - h / 4);
            break;
          case "ArrowDown":
            viewer.centerViewport(x, y + h / 4);
            break;
          case "+":
          case "=":
            viewer.zoomBy(1.25);
            break;
          case "-":
            viewer.zoomBy(1 / 1.25);
            break;
          case "Home":
            viewer.fitView();
            break;
          default:
            return;
        }
      }
      event.preventDefault();
      event.stopPropagation();
    },
    listeners,
  );
  const resize = new ResizeObserver(([entry]) => {
    size = entry?.contentRect;
    viewport();
  });
  resize.observe(viewer);
  draw();
  return {
    element,
    get open() {
      return root.open;
    },
    setOpen,
    setLabels,
    focus() {
      (root.open ? svg : summary).focus();
    },
    destroy() {
      controller.abort();
      resize.disconnect();
      endDrag();
      element.remove();
    },
  };
}
