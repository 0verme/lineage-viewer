import type { LineageGraphData, LineageNode, LineageEdge, LineageField } from "lineage-viewer";

const measures = [
  "net_revenue",
  "gross_revenue",
  "refund_amount",
  "order_count",
  "units_sold",
  "discount_amount",
  "tax_amount",
  "shipping_amount",
  "customer_count",
  "return_count",
];
const windows = [1, 7, 14, 30, 90];
const channels = ["", "_web", "_store", "_partner"];
function metrics(): LineageField[] {
  return channels.flatMap((channel) =>
    windows.flatMap((days) =>
      measures.map((measure) => ({
        id: `${measure}${channel}_${days}d`,
        dataType:
          measure.endsWith("count") || measure === "units_sold" ? "bigint" : "decimal(18,2)",
        description: `${measure.replaceAll("_", " ")} over ${days} days (${channel.slice(1) || "all channels"}).`,
      })),
    ),
  );
}

export function revenueWarehouse(): LineageGraphData {
  const ids = [
    "ods_order_events",
    "ods_refund_events",
    "dwd_sales",
    "dwd_returns",
    "dws_revenue",
    "ads_finance",
    "ads_merchandising",
    "ads_forecast",
  ];
  const fields = metrics();
  const nodes = ids.map((id, i): LineageNode => ({
    id,
    label: id,
    layer: id.slice(0, 3).toUpperCase(),
    type: i < 5 ? "table" : "view",
    fields: i < 5 ? fields.map((f) => ({ ...f })) : fields.slice(30, 35),
    metadata: { schema: "commerce", grain: i < 4 ? "order" : "day" },
  }));
  const edges: LineageEdge[] = [];
  for (const [source, target] of [
    [0, 2],
    [1, 3],
    [2, 4],
    [3, 4],
    [4, 5],
    [4, 6],
    [4, 7],
  ] as const) {
    edges.push({ source: ids[source]!, target: ids[target]! });
    for (const f of fields.slice(30, 35))
      edges.push({
        source: ids[source]!,
        target: ids[target]!,
        sourceField: f.id,
        targetField: f.id,
        transformType: target === 4 ? "aggregate" : "passthrough",
        expression: target === 4 ? `SUM(${f.id})` : f.id,
      });
  }
  return { nodes, edges };
}

export function largeWarehouse(): LineageGraphData {
  const width = 24;
  const fields = metrics();
  const nodes = Array.from({ length: 240 }, (_, i): LineageNode => ({
    id: `model_${String(i + 1).padStart(3, "0")}`,
    label: `Model ${String(i + 1).padStart(3, "0")}`,
    type: "table",
    layer: `L${Math.floor(i / width) + 1}`,
    subtitle: "Commerce warehouse",
    ...(i % width === 0 ? { fields: i === 0 ? fields : fields.slice(30, 35) } : {}),
  }));
  const edges: LineageEdge[] = [];
  for (let i = width; i < nodes.length; i++) {
    const source = nodes[i - width]!.id,
      target = nodes[i]!.id;
    edges.push({ source, target });
    const offset = i % width;
    if (offset % 3 !== 1)
      edges.push({ source: nodes[i - offset - width + ((offset + 1) % width)]!.id, target });
    if (offset === 0)
      edges.push({
        source,
        target,
        sourceField: "net_revenue_30d",
        targetField: "net_revenue_30d",
        transformType: "passthrough",
      });
  }
  return { nodes, edges };
}
