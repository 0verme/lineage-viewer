import type { SemanticZoomThresholds } from "../public-api/options.js";
export type SemanticLevel = "far" | "middle" | "near";
export function semanticLevel(
  scale: number,
  previous: SemanticLevel | null,
  limits: SemanticZoomThresholds,
): SemanticLevel {
  const band = Math.min(limits.hysteresis, (limits.near - limits.far) / 2);
  const far = limits.far + (previous === "far" ? band : previous ? -band : 0);
  const near = limits.near + (previous === "near" ? -band : previous ? band : 0);
  return scale < far ? "far" : scale < near ? "middle" : "near";
}
