// Arc-length sampling and tangent-based posing adapted from Magpie (MIT, see NOTICE).
interface Point {
  readonly x: number;
  readonly y: number;
}
export interface FlightGeometry {
  readonly length: number;
  readonly points: readonly Point[];
}

const measured = new WeakMap<SVGPathElement, { d: string; geometry: FlightGeometry }>();

export function measureFlightPath(path: SVGPathElement): FlightGeometry | null {
  const d = path.getAttribute("d");
  if (!d) return null;
  const cached = measured.get(path);
  if (cached?.d === d) return cached.geometry;
  try {
    const length = path.getTotalLength();
    if (!Number.isFinite(length) || length <= 0) return null;
    const steps = Math.min(256, Math.max(2, Math.ceil(length / 6)));
    const points: Point[] = [];
    for (let i = 0; i <= steps; i++) {
      const point = path.getPointAtLength((length * i) / steps);
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
      points.push(point);
    }
    const geometry = { length, points };
    measured.set(path, { d, geometry });
    return geometry;
  } catch {
    return null;
  }
}

export function pointAt({ points }: FlightGeometry, fraction: number): Point {
  const sample = Math.max(0, Math.min(1, fraction)) * (points.length - 1);
  const index = Math.min(points.length - 2, Math.floor(sample));
  const a = points[index]!;
  const b = points[index + 1]!;
  return { x: a.x + (b.x - a.x) * (sample - index), y: a.y + (b.y - a.y) * (sample - index) };
}

export function flightPose(geometry: FlightGeometry, progress: number, reverse: boolean) {
  // Approach and leave the ports gently, keeping the packet clear of the arrowhead.
  const inset = Math.min(5 / geometry.length, 0.16);
  const eased = (1 - Math.cos(Math.PI * progress)) / 2;
  const fraction = inset + (reverse ? 1 - eased : eased) * (1 - 2 * inset);
  const look = Math.min(4 / geometry.length, 0.1) * (reverse ? -1 : 1);
  const before = pointAt(geometry, fraction - look);
  const after = pointAt(geometry, fraction + look);
  const heading = (Math.atan2(after.y - before.y, after.x - before.x) * 180) / Math.PI;
  return { ...pointAt(geometry, fraction), heading };
}
