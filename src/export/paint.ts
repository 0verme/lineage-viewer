import { LineageExportError } from "../public-api/export.js";
import { createSvgElement } from "../render/svg-dom.js";

export function shape<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, number | string> = {},
) {
  const el = createSvgElement(name);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

// Ignore URL paints. Flatten CSS Color 4 / light-dark / host tokens to portable sRGB.
export class ExportPaint {
  readonly context: CanvasRenderingContext2D;
  private readonly colors = new Map<string, string>();
  constructor() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new LineageExportError("unavailable", "Text measurement is unavailable.");
    this.context = context;
  }
  color(value: string) {
    if (value === "none" || !CSS.supports("color", value)) return "none";
    const cached = this.colors.get(value);
    if (cached) return cached;
    const ctx = this.context;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = value;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    const hex = (n: number) => n.toString(16).padStart(2, "0");
    const result = "#" + [r!, g!, b!, ...(a === 255 ? [] : [a!])].map(hex).join("");
    this.colors.set(value, result);
    return result;
  }
}

export function cleanText(value: string) {
  // XML 1.0 permits supplementary characters, but excludes unpaired surrogates and controls.
  return value.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "�");
}
