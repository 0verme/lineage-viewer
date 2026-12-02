import type { SceneBounds } from "../interactions/viewport-types.js";

export interface LineageScope {
  readonly nodeId: string;
  readonly fieldId?: string;
  readonly direction: "upstream" | "downstream" | "both";
  readonly depth: number;
}

export interface SceneOverview {
  readonly width: number;
  readonly height: number;
  readonly nodes: readonly (SceneBounds & {
    readonly id: string;
    readonly shownFields: number;
    readonly totalFields: number;
  })[];
}

export type FlowStatus =
  | "idle"
  | "playing"
  | "stopped"
  | "finished"
  | "static-limit"
  | "static-budget"
  | "static-motion"
  | "static-geometry";
