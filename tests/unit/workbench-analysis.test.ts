import { test, expect } from "vitest";
import { traceDependencies } from "../../site/src/workbench-analysis.js";
import type { LineageEdge } from "../../src/index.js";

test("direction, depth and field identity survive cycles, diamonds and parallel mappings", () => {
  const edges: LineageEdge[] = [
    ["a", "b"],
    ["a", "c"],
    ["b", "d"],
    ["c", "d"],
    ["d", "a"],
    ["a", "a"],
    ["x", "c"],
  ].map(([source, target]) => ({
    source: source!,
    target: target!,
    sourceField: "f",
    targetField: "f",
  }));
  edges.push(
    { source: "b", target: "d", sourceField: "other", targetField: "g" },
    { source: "d", target: "e" },
  );
  const walk = (field: boolean, upstream = false) =>
    traceDependencies(edges, field ? { nodeId: "a", fieldId: "f" } : { nodeId: "a" }, upstream).map(
      ({ endpoint, depth }) => [endpoint.nodeId, depth],
    );
  expect(walk(false)).toEqual([
    ["b", 1],
    ["c", 1],
    ["d", 2],
    ["e", 3],
  ]);
  expect(walk(true)).toEqual([
    ["b", 1],
    ["c", 1],
    ["d", 2],
  ]);
  expect(walk(true, true)).toEqual([
    ["d", 1],
    ["b", 2],
    ["c", 2],
    ["x", 3],
  ]);
});
