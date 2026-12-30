import type { LineageGraphData, LineageNode, LineageEdge, LineageField } from "lineage-viewer";
import type { Language } from "./i18n.js";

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

/** Construct the stress example only when explicitly requested. */
export function tenLayerWarehouse(language: Language): LineageGraphData {
  const stores = 1000;
  const stages = [
    ["orders", "Orders", "订单", "amount_cents"],
    ["payments", "Payments", "收款", "paid_amount"],
    ["daily", "Daily sales", "每日营收", "daily_revenue"],
    ["monthly", "Monthly sales", "月度营收", "monthly_revenue"],
    ["quarterly", "Quarterly sales", "季度营收", "quarterly_revenue"],
    ["annual", "Annual sales", "年度营收", "annual_revenue"],
    ["comparison", "Peer comparison", "门店对比", "revenue_gap"],
    ["trend", "Gap trend", "差距趋势", "average_gap"],
    ["dashboard", "Dashboard", "营收看板", "average_gap"],
    ["report", "Annual report", "年度报表", "average_gap"],
  ] as const;
  const nodes: LineageNode[] = [];
  const edges: LineageEdge[] = [];
  stages.forEach(([stage, en, zh, field], layer) => {
    for (let store = 0; store < stores; store++) {
      const suffix = String(store + 1).padStart(4, "0");
      // One store uses a legacy payment column, giving search a unique physical source.
      const targetField = stage === "orders" && store === 500 ? "paid_cents" : field;
      const target = stage + "_" + suffix;
      nodes.push({
        id: target,
        label: (language === "zh-CN" ? zh : en) + " " + suffix,
        layer: "L" + (layer + 1),
        type: stage === "dashboard" || stage === "report" ? "view" : "table",
        fields: [{ id: targetField, dataType: layer === 0 ? "bigint" : "decimal(18,2)" }],
      });
      if (layer === 0) continue;
      const previous = (layer - 1) * stores;
      const source = nodes[previous + store]!;
      const sourceField = source.fields![0]!.id;
      const edge: LineageEdge = { source: source.id, sourceField, target, targetField };
      if (stage === "payments") {
        edges.push({ ...edge, transformType: "transform", expression: sourceField + " / 100.0" });
      } else if (stage === "comparison") {
        // Compare with the average of the two nearest stores in the ordered region.
        const left = nodes[previous + (store === 0 ? 2 : store - 1)]!.id;
        const right = nodes[previous + (store === stores - 1 ? stores - 3 : store + 1)]!.id;
        const comparison: LineageEdge = {
          ...edge,
          transformType: "transform",
          expression: `${source.id}.annual_revenue - (${left}.annual_revenue + ${right}.annual_revenue) / 2`,
        };
        edges.push(comparison, { ...comparison, source: left }, { ...comparison, source: right });
      } else if (stage === "dashboard" || stage === "report") {
        edges.push({ ...edge, transformType: "passthrough" });
        if (stage === "report") edges.push({ source: source.id, target });
      } else {
        const fn = stage === "trend" ? "AVG" : "SUM";
        edges.push({
          ...edge,
          transformType: "aggregate",
          expression: fn + "(" + sourceField + ")",
        });
      }
    }
  });
  return { nodes, edges };
}
