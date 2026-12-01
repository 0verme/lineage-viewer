import type { DomainLineageGraph } from "@lineage-viewer/domain-adapter";

const catalog: DomainLineageGraph = {
  nodes: [
    {
      id: "raw_orders",
      kind: "dataset",
      name: "Order lines",
      fields: [{ id: "amount_cents", dataType: "bigint" }],
    },
    {
      id: "fct_daily_sales",
      kind: "dataset",
      name: "Daily sales",
      fields: [{ id: "sales_usd", dataType: "decimal" }],
    },
    {
      id: "sales_report",
      kind: "view",
      name: "Sales report",
      fields: [{ id: "revenue", dataType: "decimal" }],
    },
  ],
  edges: [
    {
      id: "orders-to-sales",
      sourceId: "raw_orders",
      targetId: "fct_daily_sales",
      kind: "aggregate",
      sourceField: "amount_cents",
      targetField: "sales_usd",
      evidence: "SUM(amount_cents) / 100",
    },
    {
      id: "sales-to-report",
      sourceId: "fct_daily_sales",
      targetId: "sales_report",
      kind: "rename",
      sourceField: "sales_usd",
      targetField: "revenue",
    },
  ],
};

// The host owns the root, depth, truncation and fetch policy.
export function fetchSubgraph(rootId: string, depth: number) {
  const ids = new Set([rootId]);
  let frontier = [rootId];
  for (let hop = 0; hop < depth; hop++) {
    const next = new Set<string>();
    for (const id of frontier)
      for (const edge of catalog.edges) {
        if (edge.sourceId === id && !ids.has(edge.targetId)) next.add(edge.targetId);
        if (edge.targetId === id && !ids.has(edge.sourceId)) next.add(edge.sourceId);
      }
    frontier = [...next];
    for (const id of frontier) ids.add(id);
  }
  return {
    rootId,
    depth,
    truncated: ids.size < catalog.nodes.length,
    nodes: catalog.nodes.filter((n) => ids.has(n.id)),
    edges: catalog.edges.filter((e) => ids.has(e.sourceId) && ids.has(e.targetId)),
  };
}
