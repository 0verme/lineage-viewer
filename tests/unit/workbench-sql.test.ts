import { expect, test } from "vitest";
import balance from "../../examples/sqlglot-adapter/advanced.json" with { type: "json" };
import { visibleRelationships } from "../../site/src/workbench-analysis.js";
import { evidence, fieldRoles, sqlDependencies } from "../../site/src/workbench-sql.js";
import { normalizeLineageGraphData } from "../../src/graph/index.js";
import type { LineageEdge, LineageGraphData, LineageScope } from "../../src/index.js";

function expectValid(data: LineageGraphData) {
  const result = normalizeLineageGraphData(data, { validationMode: "strict" });
  expect(result.diagnostics).toEqual([]);
  expect(result.graph?.edges).toHaveLength(data.edges.length);
}

test("explicit SQLGlot edges and matching field evidence count each dependency once", () => {
  const graph = structuredClone(balance) as LineageGraphData;
  const model = fieldRoles(graph)!;
  expect(model.initial).toBe("all");
  expect(model.project("all")).toBe(graph);
  expect(Object.fromEntries(model.counts)).toEqual({ value: 2, partition: 2, order: 2, filter: 2 });
  expectValid(model.project("all"));
  for (const [role, expected] of [
    ["value", ["amount", "amount"]],
    ["filter", ["status", "approved"]],
    ["partition", ["customer_id", "customer_id"]],
    ["order", ["paid_at", "refunded_at"]],
  ] as const) {
    const projected = model.project(role);
    expectValid(projected);
    expect(projected.edges.map((e) => e.sourceField)).toEqual(expected);
    expect(projected.edges.map((e) => evidence(e.metadata?.["sqlglot"]).branch)).toEqual([
      "1",
      "2",
    ]);
  }
  expect(evidence(model.project("value").edges[1]!.metadata?.["sqlglot"]).via).toEqual([
    { cte: "paid", field: "net", expression: "-amount" },
  ]);
  expect(graph).toEqual(balance);
});

function withDependencies(dependencies: unknown[]): LineageGraphData {
  return {
    nodes: [
      { id: "orders", label: "Orders", fields: [{ id: "amount" }] },
      {
        id: "totals",
        label: "Totals",
        fields: [{ id: "net", metadata: { sqlglot: { dependencies } } }],
      },
    ],
    edges: [
      {
        id: "workbench:sql:1",
        source: "orders",
        sourceField: "amount",
        target: "totals",
        targetField: "net",
      },
    ],
  };
}

test("value-only input adds fields on demand and preserves distinct UNION paths and row evidence", () => {
  const filter = {
    role: "filter",
    source: "orders",
    sourceField: "status",
    clause: "WHERE",
    expression: "status = 'paid'",
    branch: [1, 2],
  };
  const graph = withDependencies([
    filter,
    { ...filter },
    { ...filter, branch: [2] },
    {
      source: "orders",
      sourceField: "customer_id",
      role: "join",
      clause: "ON",
      expression: "o.customer_id = c.id",
    },
    { source: "orders", role: "rows", expression: "COUNT(*)" },
  ]);
  const before = structuredClone(graph);
  const model = fieldRoles(graph)!;
  expect(model.initial).toBe("value");
  expect(model.project("value")).toBe(graph);
  expect(Object.fromEntries(model.counts)).toEqual({ value: 1, filter: 2, join: 1 });
  const filters = model.project("filter");
  expectValid(filters);
  expect(filters.nodes[0]!.fields).toEqual([{ id: "amount" }, { id: "status" }]);
  expect(filters.edges.map((e) => evidence(e.metadata?.["sqlglot"]).branch)).toEqual(["1.2", "2"]);
  const join = model.project("join");
  expectValid(join);
  expect(join.nodes[0]!.fields).toEqual([{ id: "amount" }, { id: "customer_id" }]);
  expect(join.edges[0]).toMatchObject({
    sourceField: "customer_id",
    targetField: "net",
    type: "dependency",
    metadata: { styleToken: "join" },
  });
  const all = model.project("all");
  expectValid(all);
  expect(all.edges).toHaveLength(4);
  expect(new Set(all.edges.map((e) => e.id)).size).toBe(4);
  expect(sqlDependencies(all.nodes[1]!.fields![0]!)).toContainEqual(
    expect.objectContaining({ role: "rows", sourceField: "", expression: "COUNT(*)" }),
  );
  expect(graph).toEqual(before);
});

test("ordinary graphs, missing endpoints and invalid evidence do not create role filters", () => {
  expect(fieldRoles(withDependencies([]))).toBeNull();
  const dep = { role: "filter", source: "orders", sourceField: "status" };
  const graph = withDependencies([
    null,
    1,
    [],
    "filter",
    { ...dep, sourceField: " " },
    { ...dep, source: "missing" },
    { ...dep, role: "unsupported" },
    { ...dep, source: "totals" },
    { source: "orders", role: "rows" },
  ]);
  expect(fieldRoles(graph)).toBeNull();
  for (const sqlglot of ["bad", [], {}, { role: "unsupported" }]) {
    graph.edges[0]!.metadata = { sqlglot };
    expect(fieldRoles(graph)).toBeNull();
  }
  expect(evidence({ role: "bad", branch: [1, 3], via: [null, {}, true], clause: {} })).toEqual({
    role: undefined,
    clause: "",
    branch: "",
    via: [],
  });
});

test("the original view of mixed input preserves table edges and explicit dependencies", () => {
  const graph = structuredClone(balance) as LineageGraphData;
  graph.edges.pop();
  graph.edges.push({ source: "orders", target: "customer_balance" });
  const model = fieldRoles(graph)!;
  expect(model.initial).toBe("original");
  expect(model.project("original")).toBe(graph);
  expect(model.project("filter").edges).toHaveLength(2);
  expect(model.project("all").edges).toHaveLength(9);
  expectValid(model.project("all"));
});

test("scoped evidence follows directed hops without siblings, retaining parallel and cyclic edges", () => {
  const link = (id: string, source: string, target: string, field = "f"): LineageEdge => ({
    id,
    source,
    target,
    sourceField: field,
    targetField: field,
  });
  const edges = [
    link("up", "a", "b"),
    link("parallel", "a", "b"),
    link("down", "b", "c"),
    link("next", "c", "d"),
    link("back", "c", "b"),
    link("sibling", "a", "x"),
    link("other", "b", "c", "g"),
    { id: "table", source: "b", target: "x" },
  ];
  const ids = (direction: LineageScope["direction"], depth: number) =>
    visibleRelationships(edges, { nodeId: "b", fieldId: "f", direction, depth }, "mixed").map(
      (e) => e.id,
    );
  expect(ids("both", 0)).toEqual([]);
  expect(ids("upstream", 1)).toEqual(["up", "parallel", "back"]);
  expect(ids("downstream", 1)).toEqual(["down"]);
  expect(ids("both", 2)).toEqual(["up", "parallel", "down", "next", "back"]);
  const scope = { nodeId: "b", direction: "downstream", depth: 1 } as const;
  expect(visibleRelationships(edges, scope, "column").map((e) => e.id)).toEqual(["down", "other"]);
  expect(visibleRelationships(edges, scope, "mixed").map((e) => e.id)).toEqual([
    "down",
    "other",
    "table",
  ]);
  expect(visibleRelationships(edges, null, "mixed")).toBe(edges);
});
