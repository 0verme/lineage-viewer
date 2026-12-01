import { describe, expect, it, vi } from "vitest";
import { FlightQueue, getDirectedFlowEdges } from "../../../src/render/flight-plan.js";
import { flightPose, measureFlightPath } from "../../../src/render/flight-geometry.js";
import { normalizeLineageGraphData } from "../../../src/graph/index.js";

describe("flight propagation", () => {
  it("releases only reached vertices and consumes each branch, join, loop and back-edge once", () => {
    const graph = normalizeLineageGraphData(
      {
        nodes: ["a", "b", "c", "d", "e"].map((id) => ({ id, label: id })),
        edges: [
          ["a", "b"],
          ["a", "c"],
          ["b", "d"],
          ["c", "d"],
          ["d", "e"],
          ["e", "e"],
          ["e", "b"],
        ].map(([source, target]) => ({ source, target })),
      },
      { showSelfLoops: true },
    ).graph!;
    const legs = getDirectedFlowEdges(graph, "a", null, "downstream");
    expect(legs).toHaveLength(7);
    const queue = new FlightQueue(legs);
    const departures = () => {
      const result = [];
      for (let leg = queue.depart(); leg; leg = queue.depart()) result.push([leg.from, leg.to]);
      return result;
    };
    expect(departures()).toEqual([
      ["a", "b"],
      ["a", "c"],
    ]);
    queue.arrive("c");
    expect(departures()).toEqual([["c", "d"]]);
    queue.arrive("d");
    expect(departures()).toEqual([["d", "e"]]);
    queue.arrive("b");
    expect(departures()).toEqual([["b", "d"]]);
    queue.arrive("d");
    expect(departures()).toEqual([]);
    queue.arrive("e");
    expect(departures().sort()).toEqual([
      ["e", "b"],
      ["e", "e"],
    ]);
    queue.arrive("e");
    queue.arrive("b");
    expect(departures()).toEqual([]);
  });

  it("keeps field handoffs on the mapped field, even when the node has another outgoing mapping", () => {
    const graph = normalizeLineageGraphData({
      nodes: ["a", "b", "c"].map((id) => ({ id, label: id, fields: [{ id: "x" }, { id: "y" }] })),
      edges: [
        { source: "a", sourceField: "x", target: "b", targetField: "y" },
        { source: "b", sourceField: "x", target: "c", targetField: "x" },
        { source: "b", sourceField: "y", target: "c", targetField: "y" },
      ],
    }).graph!;
    const legs = getDirectedFlowEdges(graph, null, { nodeId: "c", fieldId: "y" }, "upstream");
    expect(legs).toHaveLength(2);
    expect(legs[0]!.to).toBe(legs[1]!.from);
    expect(legs.map((leg) => leg.direction)).toEqual(["reverse", "reverse"]);
  });
});

describe("flight geometry", () => {
  it("samples once per shape and follows the tangent in both directions without another SVG read", () => {
    let d = "M0 0L0 120";
    const getPointAtLength = vi.fn((y: number) => ({ x: 0, y }));
    const path = {
      getAttribute: () => d,
      getTotalLength: () => 120,
      getPointAtLength,
    } as unknown as SVGPathElement;
    const geometry = measureFlightPath(path)!;
    const reads = getPointAtLength.mock.calls.length;
    expect(measureFlightPath(path)).toBe(geometry);
    expect(flightPose(geometry, 0.5, false)).toMatchObject({ x: 0, heading: 90 });
    expect(flightPose(geometry, 0.5, true)).toMatchObject({ x: 0, heading: -90 });
    expect(flightPose(geometry, 0.1, true).y).toBeGreaterThan(flightPose(geometry, 0.9, true).y);
    expect(getPointAtLength).toHaveBeenCalledTimes(reads);
    d = "M5 0L5 120";
    expect(measureFlightPath(path)).not.toBe(geometry);
    expect(getPointAtLength).toHaveBeenCalledTimes(2 * reads);
  });

  it("bounds samples on long curves and rejects unsupported or degenerate geometry", () => {
    const path = {
      getAttribute: () => "M0 0L99999 0",
      getTotalLength: () => 99999,
      getPointAtLength: (x: number) => ({ x, y: 0 }),
    };
    expect(measureFlightPath(path as unknown as SVGPathElement)?.points.length).toBeLessThanOrEqual(
      257,
    );
    for (const invalid of [
      { getTotalLength: () => 0 },
      { getPointAtLength: () => ({ x: NaN, y: 0 }) },
      {
        getTotalLength: () => {
          throw Error();
        },
      },
    ]) {
      expect(measureFlightPath({ ...path, ...invalid } as unknown as SVGPathElement)).toBeNull();
    }
  });
});
