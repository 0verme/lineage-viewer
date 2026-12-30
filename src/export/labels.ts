import type { SceneBounds } from "../interactions/viewport-types.js";
import { cleanText, ExportPaint, shape } from "./paint.js";

export function overlaps(a: SceneBounds, b: SceneBounds, pad = 0) {
  return (
    a.x <= b.x + b.width + pad &&
    b.x <= a.x + a.width + pad &&
    a.y <= b.y + b.height + pad &&
    b.y <= a.y + a.height + pad
  );
}

const graphemes =
  typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;
function fitText(ctx: CanvasRenderingContext2D, value: string, width: number) {
  const measure = (s: string) => ctx.measureText(s).width;
  if (measure(value) <= width) return value;
  if (measure("…") > width) return "";
  // Stop scanning after the first overflowing cluster. Long metadata strings are common.
  let prefix = "";
  for (const part of graphemes?.segment(value) ?? value) {
    const segment = typeof part === "string" ? part : part.segment;
    if (measure(prefix + segment + "…") > width) break;
    prefix += segment;
  }
  return prefix + "…";
}

/** Convert only the copy that the browser laid out inside this foreignObject. */
export function exportLabelBox(
  box: SVGForeignObjectElement,
  paint: ExportPaint,
  crop: SceneBounds,
) {
  const result = shape("g");
  const top = box.y.baseVal.value;
  const width = box.width.baseVal.value;
  const height = box.height.baseVal.value;
  if (!overlaps({ x: 0, y: top, width, height }, crop)) return result;
  const origin = box.getBoundingClientRect();
  if (!origin.width || !origin.height) return result;
  const rect = (el: Element) => {
    const r = el.getBoundingClientRect();
    return {
      x: ((r.left - origin.left) * width) / origin.width,
      y: top + ((r.top - origin.top) * height) / origin.height,
      width: (r.width * width) / origin.width,
      height: (r.height * height) / origin.height,
    };
  };
  function line(value: string, style: CSSStyleDeclaration, area: SceneBounds, align = "start") {
    const left = parseFloat(style.paddingLeft) || 0;
    const right = parseFloat(style.paddingRight) || 0;
    const room = area.width - left - right;
    if (!value || !area.height || room <= 0 || style.display === "none" || !overlaps(area, crop))
      return;
    const ctx = paint.context;
    ctx.font = style.fontWeight + " " + style.fontSize + " " + style.fontFamily;
    ctx.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
    const fitted = fitText(ctx, cleanText(value).replace(/\s+/gu, " ").trim(), room);
    if (!fitted) return;
    const metrics = ctx.measureText(fitted);
    const baseline = (metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2;
    const x =
      align === "end"
        ? area.x + area.width - right
        : align === "middle"
          ? area.x + (area.width + left - right) / 2
          : area.x + left;
    const inkX = x - (align === "end" ? metrics.width : align === "middle" ? metrics.width / 2 : 0);
    if (!overlaps({ ...area, x: inkX, width: metrics.width }, crop, 1)) return;
    const text = shape("text", {
      x,
      y:
        area.y +
        area.height / 2 +
        (Number.isFinite(baseline) ? baseline : parseFloat(style.fontSize) * 0.34),
      "font-family": style.fontFamily + ", sans-serif",
      "font-size": style.fontSize,
      "font-weight": style.fontWeight,
      "text-anchor": align,
      fill: paint.color(style.color),
      textLength: Math.min(room, metrics.width),
      lengthAdjust: "spacingAndGlyphs",
    });
    if (style.textDecorationLine.includes("underline"))
      text.setAttribute("text-decoration", "underline");
    text.textContent = fitted;
    result.append(text);
  }
  const content = box.firstElementChild as HTMLElement;
  const contentStyle = getComputedStyle(content);
  if (content.classList.contains("density-toggle")) {
    result.append(
      shape("rect", {
        x: 0,
        y: top,
        width,
        height,
        fill: paint.color(contentStyle.backgroundColor),
      }),
      shape("line", {
        x1: 0,
        x2: width,
        y1: top,
        y2: top,
        stroke: paint.color(contentStyle.borderTopColor),
      }),
    );
    line(content.textContent ?? "", contentStyle, { x: 0, y: top, width, height }, "middle");
    return result;
  }
  if (content.classList.contains("field-columns")) {
    const area = rect(content);
    const fill = paint.color(contentStyle.backgroundColor);
    if (fill !== "#00000000" && fill !== "none")
      result.append(shape("rect", { ...area, rx: 4, fill }));
    if (content.closest("[data-selected].field-row")) {
      const label = content.querySelector(".field-name")!;
      result.append(
        shape("rect", { ...area, width: 2, fill: paint.color(getComputedStyle(label).color) }),
      );
    }
  }
  const context = content.dataset["context"];
  if (context) {
    const pseudo = getComputedStyle(content, "::before");
    const title = rect(content.firstElementChild!);
    const h = parseFloat(pseudo.lineHeight);
    line(context.toUpperCase(), pseudo, { ...title, y: title.y - h, height: h });
  }
  for (const el of content.children) {
    if (el.classList.contains("node-topline")) {
      for (const label of el.children) {
        line(
          label.textContent ?? "",
          getComputedStyle(label),
          rect(label),
          label.classList.contains("node-badge") ? "end" : "start",
        );
      }
      continue;
    }
    line(
      el.textContent ?? "",
      getComputedStyle(el),
      rect(el),
      el.classList.contains("field-data-type") ? "end" : "start",
    );
  }
  return result;
}
