export type ExportScope = "viewport" | "scene" | "local";
export type ExportBackground = "theme" | "light" | "dark" | "transparent";
export interface SvgExportOptions {
  scope?: ExportScope;
  background?: ExportBackground;
}
export interface PngExportOptions extends SvgExportOptions {
  scale?: 1 | 2 | 3;
}
export interface ExportSize {
  readonly width: number;
  readonly height: number;
  readonly withinPngBudget: boolean;
}
export const pngExportLimits = Object.freeze({
  maxDimension: 8192,
  maxPixels: 16_777_216,
  maxScale: 3,
});
export type ExportErrorCode =
  "unavailable" | "scope" | "options" | "size" | "decode" | "encode" | "busy";
export class LineageExportError extends Error {
  constructor(
    readonly code: ExportErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "LineageExportError";
  }
}
