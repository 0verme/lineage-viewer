import type { ExportBackground } from "../public-api/export.js";
import type { SceneBounds } from "../interactions/viewport-types.js";
import { measurementSurface, type ExportFrame } from "./geometry.js";
import { exportLabelBox, overlaps } from "./labels.js";
import { cleanText, ExportPaint, shape } from "./paint.js";

let nextExport = 0;
const geometry = [
  "x",
  "y",
  "width",
  "height",
  "x1",
  "x2",
  "y1",
  "y2",
  "cx",
  "cy",
  "r",
  "d",
  "dy",
  "text-anchor",
  "transform",
] as const;

/** Read static states in a separate, non-interactive CSS context. Serialize a fresh allowlisted tree. */
export function standaloneSvg(
  source: SVGSVGElement,
  frame: ExportFrame,
  background: ExportBackground = "theme",
  batches?: Iterable<Iterable<SVGGraphicsElement>>,
) {
  const { bounds } = frame;
  const paint = new ExportPaint();
  const probe = measurementSurface(source);
  try {
    if (frame.viewport && source.dataset["detail"])
      probe.dataset["detail"] = source.dataset["detail"];
    const output = shape("svg", {
      width: frame.width,
      height: frame.height,
      viewBox: [bounds.x, bounds.y, bounds.width, bounds.height].join(" "),
      preserveAspectRatio: "none",
    });
    const defs = shape("defs");
    output.append(defs);
    if (background !== "transparent") {
      const color =
        background === "theme"
          ? paint.color(getComputedStyle(source).backgroundColor)
          : background === "light"
            ? "#f7f8f8"
            : "#171c20";
      output.append(shape("rect", { ...bounds, fill: color }));
    }
    const markerSource = source.querySelector("marker")!;
    const arrowColor = getComputedStyle(markerSource.firstElementChild!).fill;
    const markerPrefix = "lineage-export-" + ++nextExport + "-";
    const markers = new Map<string, string>();
    function marker(stroke: string) {
      const color = arrowColor === "context-stroke" ? stroke : paint.color(arrowColor);
      let id = markers.get(color);
      if (!id) {
        id = markerPrefix + markers.size;
        const el = shape("marker", { id });
        for (const name of [
          "viewBox",
          "markerUnits",
          "refX",
          "refY",
          "markerWidth",
          "markerHeight",
          "orient",
        ])
          el.setAttribute(name, markerSource.getAttribute(name)!);
        el.append(
          shape("path", { d: markerSource.firstElementChild!.getAttribute("d")!, fill: color }),
        );
        defs.append(el);
        markers.set(color, id);
      }
      return "url(#" + id + ")";
    }

    function convert(el: Element, crop: SceneBounds): SVGElement | null {
      const style = getComputedStyle(el);
      if (style.display === "none") return null;
      if (el instanceof SVGForeignObjectElement) return exportLabelBox(el, paint, crop);
      const tag = el.localName;
      if (
        tag !== "g" &&
        tag !== "path" &&
        tag !== "rect" &&
        tag !== "line" &&
        tag !== "circle" &&
        tag !== "text"
      )
        return null;
      const out = shape(tag);
      for (const name of geometry) {
        const value = el.getAttribute(name);
        if (value !== null) out.setAttribute(name, value);
      }
      if (style.opacity !== "1") out.setAttribute("opacity", style.opacity);
      if (tag === "g") {
        for (const child of el.children) {
          const converted = convert(child, crop);
          if (converted) out.append(converted);
        }
        return out;
      }
      if (
        frame.viewport &&
        !(el.classList.contains("edge") || el.classList.contains("edge-label")) &&
        !overlaps(worldBounds(el as SVGGraphicsElement), crop, 4)
      )
        return null;
      out.setAttribute("fill", paint.color(style.fill));
      if (style.stroke !== "none") {
        out.setAttribute("stroke", paint.color(style.stroke));
        if (el.hasAttribute("vector-effect"))
          out.setAttribute("vector-effect", "non-scaling-stroke");
        if (
          (el.classList.contains("edge") || el.hasAttribute("data-distant-edges")) &&
          style.strokeDasharray !== "none"
        ) {
          out.setAttribute("stroke-dasharray", style.strokeDasharray);
          out.setAttribute("stroke-dashoffset", style.strokeDashoffset);
        }
        for (const prop of ["stroke-width", "stroke-linejoin", "stroke-linecap"])
          out.setAttribute(prop, style.getPropertyValue(prop));
      }
      if (tag === "rect" && style.rx !== "auto") out.setAttribute("rx", style.rx);
      if (el.classList.contains("edge"))
        out.setAttribute("marker-end", marker(paint.color(style.stroke)));
      if (tag === "text") {
        out.textContent = cleanText(el.textContent ?? "");
        for (const prop of ["font-family", "font-size", "font-weight", "paint-order"])
          out.setAttribute(prop, style.getPropertyValue(prop));
      }
      return out;
    }
    const items = batches ?? [
      source.querySelectorAll<SVGGraphicsElement>(
        ".edge,.edge-label,.node,[data-distant-nodes],[data-distant-edges]",
      ),
    ];
    for (const batch of items) {
      const layer = document.createDocumentFragment();
      for (const el of batch) {
        if (frame.viewport && !overlaps(worldBounds(el), bounds, 5)) continue;
        const copy = el.cloneNode(true) as SVGGraphicsElement;
        for (const flag of ["data-hovered", "data-flowing", "data-flight-pending"])
          copy.removeAttribute(flag);
        layer.append(copy);
      }
      probe.replaceChildren(layer);
      for (const el of probe.children) {
        const offset = el.classList.contains("node")
          ? (el as SVGGElement).transform.baseVal.getItem(0).matrix
          : null;
        const converted = convert(el, {
          ...bounds,
          x: bounds.x - (offset?.e ?? 0),
          y: bounds.y - (offset?.f ?? 0),
        });
        if (converted) output.append(converted);
      }
    }
    return new Blob([new XMLSerializer().serializeToString(output)], { type: "image/svg+xml" });
  } finally {
    probe.remove();
    paint.context.canvas.width = paint.context.canvas.height = 0;
  }
}

function worldBounds(el: SVGGraphicsElement): SceneBounds {
  const box = el.getBBox();
  const m = el.transform.baseVal.numberOfItems ? el.transform.baseVal.getItem(0).matrix : null;
  return { x: box.x + (m?.e ?? 0), y: box.y + (m?.f ?? 0), width: box.width, height: box.height };
}
