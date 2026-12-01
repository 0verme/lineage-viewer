import type { FlowAnimationStyle } from "../public-api/options.js";
import { createFlier } from "./flight-carrier.js";
import { flightPose, measureFlightPath, pointAt, type FlightGeometry } from "./flight-geometry.js";
import {
  FlightQueue,
  MAX_FLIERS,
  isFlowWithinPathLimit,
  type DirectedFlowEdge,
} from "./flight-plan.js";
import { createSvgElement } from "./svg-dom.js";

export {
  getDirectedFlowEdges,
  isFlowWithinPathLimit,
  MAX_FLOW_PATHS,
  MAX_FLOW_PARTICLES,
  type DirectedFlowEdge,
  type FlowDirection,
} from "./flight-plan.js";

interface FlowPath extends DirectedFlowEdge {
  readonly path: SVGPathElement;
}
interface MeasuredLeg extends FlowPath {
  readonly geometry: FlightGeometry;
}
interface ActiveLeg {
  readonly leg: MeasuredLeg;
  readonly carrier: SVGGElement | SVGCircleElement;
  readonly start: number;
  readonly duration: number;
  readonly mirror: number;
}

export class FlowMotionController {
  private readonly particlesLayer: SVGGElement;
  private readonly waiting = new Set<SVGPathElement>();
  private queue: FlightQueue<MeasuredLeg> | null = null;
  private active: ActiveLeg[] = [];
  private frameId: number | null = null;
  private startTime: number | null = null;
  private mediaQuery: MediaQueryList | null = null;
  private listening = false;
  private destroyed = false;

  constructor(parent: SVGGElement) {
    this.particlesLayer = createSvgElement("g");
    this.particlesLayer.setAttribute("class", "flow-particles");
    this.particlesLayer.setAttribute("aria-hidden", "true");
    this.particlesLayer.setAttribute("pointer-events", "none");
    parent.append(this.particlesLayer);
  }

  play(paths: readonly FlowPath[], style: FlowAnimationStyle): void {
    this.stop();
    if (
      this.destroyed ||
      paths.length === 0 ||
      !isFlowWithinPathLimit(paths) ||
      typeof globalThis.requestAnimationFrame !== "function" ||
      isMotionReduced() ||
      (typeof document !== "undefined" && document.hidden)
    )
      return;

    const legs: MeasuredLeg[] = [];
    for (const item of paths) {
      const geometry = measureFlightPath(item.path);
      // A broken leg cannot hand a packet to its successor.
      if (!geometry) return;
      legs.push({ ...item, geometry });
    }
    if (style === "flight") {
      for (const { path } of legs) {
        path.setAttribute("data-flight-pending", "");
        this.waiting.add(path);
      }
      this.queue = new FlightQueue(legs);
      this.launchReady(0);
    } else {
      legs.forEach((leg, index) => {
        const circle = createSvgElement("circle");
        circle.setAttribute("class", "flow-particle");
        circle.setAttribute("r", "4");
        this.launch(leg, circle, index * 16, 1800);
      });
    }
    this.listenForEnvironmentChanges();
    this.frameId = globalThis.requestAnimationFrame(this.animate);
  }

  stop(): void {
    if (this.frameId !== null && typeof globalThis.cancelAnimationFrame === "function")
      globalThis.cancelAnimationFrame(this.frameId);
    this.frameId = null;
    this.startTime = null;
    for (const { leg } of this.active) leg.path.removeAttribute("data-flowing");
    this.active = [];
    this.queue = null;
    for (const path of this.waiting) path.removeAttribute("data-flight-pending");
    this.waiting.clear();
    this.particlesLayer.replaceChildren();
    this.stopListeningForEnvironmentChanges();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.stop();
    this.particlesLayer.remove();
    this.destroyed = true;
  }

  private launch(
    leg: MeasuredLeg,
    carrier: ActiveLeg["carrier"],
    start: number,
    duration: number,
  ): void {
    if (this.waiting.delete(leg.path)) leg.path.removeAttribute("data-flight-pending");
    leg.path.setAttribute("data-flowing", this.queue ? "flight" : "");
    carrier.setAttribute("opacity", "0");
    carrier.dataset["flowEdgeKey"] = leg.key;
    carrier.dataset["flowDirection"] = leg.direction;
    this.particlesLayer.append(carrier);
    // Keep the back uppermost on leftward legs. Fix roll for the whole leg so a
    // near-vertical tangent or a self-loop can turn without a mid-flight flip.
    const points = leg.geometry.points;
    const dx = points[points.length - 1]!.x - points[0]!.x;
    const mirror = (leg.direction === "reverse" ? -dx : dx) < 0 ? -1 : 1;
    this.active.push({ leg, carrier, start, duration, mirror });
  }

  private launchReady(elapsed: number): void {
    while (this.active.length < MAX_FLIERS) {
      const leg = this.queue?.depart();
      if (!leg) break;
      const duration = Math.max(820, Math.min(1480, 500 + leg.geometry.length * 3));
      this.launch(leg, createFlier(), elapsed, duration);
    }
  }

  private readonly animate = (timestamp: number): void => {
    this.frameId = null;
    this.startTime ??= timestamp;
    const elapsed = timestamp - this.startTime;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const { leg, carrier, start, duration, mirror } = this.active[i]!;
      const progress = (elapsed - start) / duration;
      if (progress < 0) continue;
      if (progress >= 1) {
        carrier.remove();
        leg.path.removeAttribute("data-flowing");
        this.active.splice(i, 1);
        this.queue?.arrive(leg.to);
        continue;
      }
      const reverse = leg.direction === "reverse";
      if (this.queue) {
        const { x, y, heading } = flightPose(leg.geometry, progress, reverse);
        carrier.setAttribute(
          "transform",
          `translate(${x} ${y}) rotate(${heading}) scale(1 ${mirror})`,
        );
      } else {
        const { x, y } = pointAt(leg.geometry, reverse ? 1 - progress : progress);
        carrier.setAttribute("cx", String(x));
        carrier.setAttribute("cy", String(y));
      }
      carrier.setAttribute("opacity", String(Math.min(1, progress * 8, (1 - progress) * 8)));
    }
    if (this.queue) this.launchReady(elapsed);
    if (this.active.length) this.frameId = globalThis.requestAnimationFrame(this.animate);
    else this.stop();
  };

  private readonly onVisibilityChange = (): void => {
    if (document.hidden) this.stop();
  };

  private readonly onMotionPreferenceChange = (event: MediaQueryListEvent): void => {
    if (event.matches) this.stop();
  };

  private listenForEnvironmentChanges(): void {
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.onVisibilityChange);
      this.listening = true;
    }
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      this.mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
      this.mediaQuery.addEventListener("change", this.onMotionPreferenceChange);
      this.listening = true;
    }
  }

  private stopListeningForEnvironmentChanges(): void {
    if (!this.listening) return;
    if (typeof document !== "undefined")
      document.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.mediaQuery?.removeEventListener("change", this.onMotionPreferenceChange);
    this.mediaQuery = null;
    this.listening = false;
  }
}

function isMotionReduced(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
