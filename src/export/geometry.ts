import {
  LineageExportError,
  pngExportLimits,
  type ExportSize,
  type PngExportOptions,
} from "../public-api/export.js";
import type { SceneBounds, ViewportTransform } from "../interactions/viewport-types.js";
import type { RenderScene } from "../render/types.js";
import { createSvgElement } from "../render/svg-dom.js";

export interface ExportFrame extends ExportSize {
  bounds: SceneBounds;
  viewport: boolean;
}

/** Measure label and curve overhangs in scene units, even when semantic zoom hides labels. */
function sceneBounds(
  svg: SVGSVGElement,
  scene: RenderScene,
  windowedLabels?: boolean,
): SceneBounds {
  const labels = createSvgElement("g");
  const probe = measurementSurface(svg);
  try {
    let edges: DOMRect;
    if (windowedLabels === undefined) {
      edges = svg.querySelector<SVGGElement>(".edges")!.getBBox();
      for (const label of svg.querySelectorAll(".edge-label")) labels.append(label.cloneNode(true));
    } else {
      const all = createSvgElement("path");
      all.setAttribute("d", scene.edges.map((e) => e.path).join(" "));
      probe.append(all);
      edges = all.getBBox();
      if (windowedLabels)
        for (const edge of scene.edges) {
          if (!edge.edge.label) continue;
          const label = createSvgElement("text");
          label.setAttribute("class", "edge-label");
          label.setAttribute("x", String(edge.labelX));
          label.setAttribute("y", String(edge.labelY));
          label.setAttribute("dy", "-6");
          label.setAttribute("text-anchor", "middle");
          label.textContent = edge.edge.label;
          labels.append(label);
        }
    }
    probe.append(labels);
    const text = labels.getBBox();
    const margin = 8;
    const x = Math.min(0, edges.x - margin, text.x - margin);
    const y = Math.min(0, edges.y - margin, text.y - margin);
    return {
      x,
      y,
      width: Math.ceil(
        Math.max(scene.width, edges.x + edges.width + margin, text.x + text.width + margin) - x,
      ),
      height: Math.ceil(
        Math.max(scene.height, edges.y + edges.height + margin, text.y + text.height + margin) - y,
      ),
    };
  } finally {
    probe.remove();
  }
}

export function measurementSurface(svg: SVGSVGElement) {
  const probe = createSvgElement("svg");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText =
    "width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden;background:none";
  // Hosts may apply public tokens to ::part(svg) as well as to the element itself.
  const style = getComputedStyle(svg);
  for (const property of style) {
    if (property.startsWith("--lineage-"))
      probe.style.setProperty(property, style.getPropertyValue(property));
  }
  probe.setAttribute("inert", "");
  svg.after(probe);
  return probe;
}

export function exportFrame(
  svg: SVGSVGElement,
  scene: RenderScene,
  transform: ViewportTransform,
  local: boolean,
  options: PngExportOptions,
  windowedLabels?: boolean,
): ExportFrame {
  const { scope = "viewport", scale = 1, background = "theme" } = options;
  if (
    !["scene", "local", "viewport"].includes(scope) ||
    ![1, 2, 3].includes(scale) ||
    !["theme", "light", "dark", "transparent"].includes(background)
  )
    throw new LineageExportError("options", "Unsupported export scope, scale or background.");
  if ((scope === "local" && !local) || (scope === "scene" && local))
    throw new LineageExportError(
      "scope",
      local
        ? "Use local scope for bounded lineage."
        : "Local export requires an active lineage scope.",
    );
  const viewport = scope === "viewport";
  const width = svg.viewBox.baseVal?.width ?? 0;
  const height = svg.viewBox.baseVal?.height ?? 0;
  if (viewport && (!width || !height || !svg.clientWidth || !svg.clientHeight))
    throw new LineageExportError("unavailable", "The viewport has no visible dimensions.");
  const bounds = viewport
    ? {
        x: -transform.translateX / transform.scale,
        y: -transform.translateY / transform.scale,
        width: width / transform.scale,
        height: height / transform.scale,
      }
    : sceneBounds(svg, scene, windowedLabels);
  const w = Math.ceil(viewport ? width : bounds.width) * scale;
  const h = Math.ceil(viewport ? height : bounds.height) * scale;
  if (
    ![w, h].every((n) => Number.isSafeInteger(n) && n > 0) ||
    !Number.isFinite(bounds.x) ||
    !Number.isFinite(bounds.y)
  )
    throw new LineageExportError(
      "size",
      "The scene dimensions cannot be represented. Choose a bounded scope or viewport.",
    );
  const withinPngBudget =
    w <= pngExportLimits.maxDimension &&
    h <= pngExportLimits.maxDimension &&
    w * h <= pngExportLimits.maxPixels;
  return { bounds, viewport, width: w, height: h, withinPngBudget };
}
