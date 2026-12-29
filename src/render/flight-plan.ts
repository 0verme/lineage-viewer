import type { NormalizedLineageGraph } from "../graph/types.js";
import { traceMode, walkLineage, type FieldReference } from "../interactions/field-traversal.js";
import type { ResolvedLineageViewerOptions } from "../public-api/options.js";

export const MAX_FLOW_PATHS = 48;
export const MAX_FLOW_PARTICLES = 48;
export const MAX_FLIERS = 3;
export type FlowDirection = "forward" | "reverse";

export interface DirectedFlowEdge {
  readonly key: string;
  readonly direction: FlowDirection;
  readonly from: string;
  readonly to: string;
}

export function isFlowWithinPathLimit(edges: readonly DirectedFlowEdge[]): boolean {
  return edges.length <= MAX_FLOW_PATHS && edges.length <= MAX_FLOW_PARTICLES;
}

/** Orient each rendered edge once, outward from the selected table or mapped field. */
export function getDirectedFlowEdges(
  graph: NormalizedLineageGraph | null,
  selectedNodeId: string | null,
  selectedField: FieldReference | null,
  mode: ResolvedLineageViewerOptions["highlightMode"],
  directedTrace = false,
): readonly DirectedFlowEdge[] {
  const root = selectedField ?? selectedNodeId;
  if (!graph || mode === "none" || root === null) return [];
  const edges = new Set<string>();
  const result: DirectedFlowEdge[] = [];
  walkLineage(graph, root, traceMode(mode, directedTrace), (edge, from, to, forward) => {
    if (edges.has(edge.key)) return;
    edges.add(edge.key);
    result.push({ key: edge.key, direction: forward ? "forward" : "reverse", from, to });
    // One excess edge signals static fallback, even for a very large component.
    return result.length <= MAX_FLOW_PATHS;
  });
  return result;
}

/** Each arrival unlocks its outgoing legs once, including at joins and in cycles. */
export class FlightQueue<T extends DirectedFlowEdge> {
  private readonly outgoing = new Map<string, T[]>();
  private readonly ready: T[] = [];

  constructor(legs: readonly T[]) {
    for (const leg of legs) {
      const group = this.outgoing.get(leg.from);
      if (group) group.push(leg);
      else this.outgoing.set(leg.from, [leg]);
    }
    if (legs[0]) this.arrive(legs[0].from);
  }

  arrive(vertex: string): void {
    const group = this.outgoing.get(vertex);
    if (!group) return;
    this.ready.push(...group);
    this.outgoing.delete(vertex);
  }

  depart(): T | undefined {
    return this.ready.shift();
  }
}

export const FLIGHT_BUDGET_MS = 9000;

// Use synchronous waves to upper-bound the number of serial handoffs at three seats.
export function flightLegCap(legs: readonly DirectedFlowEdge[]): number {
  const queue = new FlightQueue(legs);
  let rounds = 0;
  for (;;) {
    const batch: DirectedFlowEdge[] = [];
    while (batch.length < MAX_FLIERS) {
      const next = queue.depart();
      if (!next) break;
      batch.push(next);
    }
    if (!batch.length) break;
    rounds++;
    for (const leg of batch) queue.arrive(leg.to);
  }
  return Math.min(1480, Math.floor(FLIGHT_BUDGET_MS / Math.max(1, rounds)) - 34);
}
