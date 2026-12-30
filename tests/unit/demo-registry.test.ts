import { describe, expect, test } from "vitest";

import { normalizeLineageGraphData } from "../../src/graph/index.js";
import { cloneGraph, demos, findDemo, getLocalizedDemoData } from "../../site/src/demo-registry.js";

describe("demo registry", () => {
  test("has stable, unique, URL-safe demo ids", () => {
    expect(demos.length).toBeGreaterThanOrEqual(10);
    expect(new Set(demos.map((demo) => demo.id)).size).toBe(demos.length);
    expect(demos.every((demo) => /^[a-z0-9-]+$/.test(demo.id))).toBe(true);
  });
  test("has complete representative graph definitions", () => {
    for (const demo of demos) {
      expect(demo.title).not.toBe("");
      expect(demo.description).not.toBe("");
      expect(new Set(demo.graph.nodes.map((node) => node.id)).size).toBe(demo.graph.nodes.length);
      expect(
        demo.graph.edges.every(
          (edge) =>
            demo.graph.nodes.some((node) => node.id === edge.source) &&
            demo.graph.nodes.some((node) => node.id === edge.target),
        ),
      ).toBe(true);
      expect(normalizeLineageGraphData(demo.graph, { showSelfLoops: true }).graph).not.toBeNull();
    }
    expect(findDemo("unknown")).toBeNull();
    expect(findDemo("basic")?.id).toBe("simple-pipeline");
    expect(findDemo("cycles")?.viewerOptions?.showSelfLoops).toBe(true);
    expect(findDemo("warehouse-layers")?.graph.nodes.length).toBeGreaterThanOrEqual(20);
    expect(findDemo("column-basic")?.viewerOptions?.viewMode).toBe("column");
    expect(findDemo("lineage-flow")?.viewerOptions).toMatchObject({
      flowAnimation: "selection",
      highlightMode: "downstream",
    });
    const localizedFlow = getLocalizedDemoData("zh-CN").find((demo) => demo.id === "lineage-flow");
    expect(localizedFlow?.title).toBe("Lineage Flow 动态追踪");
    expect(localizedFlow?.graph.nodes.find((node) => node.id === "raw_orders")?.label).toBe(
      "RAW_订单",
    );
    expect(findDemo("column-transform")?.graph.edges.every((edge) => edge.transformType)).toBe(
      true,
    );
    expect(demos.filter((demo) => demo.featured).map((demo) => demo.id)).toEqual([
      "simple-pipeline",
      "column-basic",
      "column-transform",
      "lineage-flow",
    ]);
    expect(
      findDemo("column-transform")?.graph.edges.some(
        (edge) => edge.expression === "concat(first_name, last_name)",
      ),
    ).toBe(true);
    expect(
      findDemo("mixed-lineage")?.graph.edges.some(
        (edge) => edge.sourceField === undefined && edge.targetField === undefined,
      ),
    ).toBe(true);
  });
  test("localizes the running balance title without rewriting its physical SQL sources", () => {
    const english = findDemo("sql-running-balance")!;
    const chinese = getLocalizedDemoData("zh-CN").find((demo) => demo.id === english.id)!;
    expect(chinese.title).toBe("订单与退款累计净额");
    expect(chinese.graph).toEqual(english.graph);
    const { graph, diagnostics } = normalizeLineageGraphData(chinese.graph, {
      validationMode: "strict",
    });
    expect(diagnostics).toEqual([]);
    expect(graph?.nodes.map((node) => node.id)).toEqual(["customer_balance", "orders", "refunds"]);
    expect(graph?.edges).toHaveLength(8);
  });
  test("creates deterministic large graphs and defensive copies", () => {
    const first = findDemo("large-graph")?.graph;
    const second = findDemo("large-graph")?.graph;
    expect(first).toEqual(second);
    expect(first?.nodes.length).toBe(240);
    expect(first?.edges.length).toBeGreaterThanOrEqual(360);
    const firstDemo = demos[0];
    const copy = cloneGraph(firstDemo!.graph);
    copy.nodes[0]!.label = "changed";
    expect(firstDemo!.graph.nodes[0]!.label).not.toBe("changed");
  });
});
