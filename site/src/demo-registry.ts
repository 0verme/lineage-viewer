import runningBalance from "../../examples/sqlglot-adapter/advanced.json" with { type: "json" };
import { largeWarehouse, revenueWarehouse, tenLayerWarehouse } from "./warehouse-fixtures.js";
import type {
  LineageEdge,
  LineageGraphData,
  LineageNode,
  LineageViewerOptions,
} from "lineage-viewer";
import type { Language } from "./i18n.js";

export type DemoCategory = "tables" | "fields" | "topology";

export interface LineageDemoDefinition {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly description: string;
  readonly category: DemoCategory;
  readonly tags: readonly string[];
  readonly graph: LineageGraphData;
  readonly viewerOptions?: Partial<LineageViewerOptions>;
  readonly featured?: boolean;
}

export function workbenchOptions(
  defaults: LineageViewerOptions,
  demo: LineageDemoDefinition,
): LineageViewerOptions {
  return {
    ...defaults,
    directedTrace: true,
    flowAnimationStyle: "flight",
    ...demo.viewerOptions,
    ...(matchMedia("(max-width:600px)").matches
      ? { direction: "TB", nodeGap: 18, layerGap: 66 }
      : {}),
  };
}

const node = (
  id: string,
  layer: string,
  subtitle: string,
  metadata?: Record<string, string>,
): LineageNode => ({
  id,
  label: id.toUpperCase(),
  layer,
  subtitle,
  type: "table",
  ...(metadata ? { metadata } : {}),
});
const edge = (source: string, target: string, label?: string): LineageEdge => ({
  source,
  target,
  ...(label ? { label } : {}),
});

const warehouseNodes = [
  node("ods_orders", "ODS", "Orders ingestion", { owner: "commerce" }),
  node("ods_customers", "ODS", "Customers ingestion"),
  node("ods_payments", "ODS", "Payments ingestion"),
  node("ods_products", "ODS", "Products ingestion"),
  node("dwd_order", "DWD", "Order detail model"),
  node("dwd_customer", "DWD", "Customer detail model"),
  node("dwd_payment", "DWD", "Payment detail model"),
  node("dwd_product", "DWD", "Product detail model"),
  node("dwd_refund", "DWD", "Refund detail model"),
  node("dws_customer_trade", "DWS", "Customer trade aggregate"),
  node("dws_product_sales", "DWS", "Product sales aggregate"),
  node("dws_finance", "DWS", "Finance aggregate"),
  node("dwm_order_funnel", "DWM", "Order funnel metric"),
  node("ads_growth_dashboard", "ADS", "Growth dashboard"),
  node("ads_finance_dashboard", "ADS", "Finance dashboard"),
  node("ads_customer_360", "ADS", "Customer 360"),
  node("ads_product_dashboard", "ADS", "Product dashboard"),
  node("dwp_executive_kpis", "DWP", "Executive KPI portal"),
  node("dwp_risk_monitor", "DWP", "Risk monitoring portal"),
  node("ads_refund_watch", "ADS", "Refund watchlist"),
];
const warehouseEdges = [
  edge("ods_orders", "dwd_order"),
  edge("ods_customers", "dwd_customer"),
  edge("ods_payments", "dwd_payment"),
  edge("ods_products", "dwd_product"),
  edge("ods_orders", "dwd_refund"),
  edge("dwd_order", "dws_customer_trade"),
  edge("dwd_customer", "dws_customer_trade"),
  edge("dwd_payment", "dws_customer_trade"),
  edge("dwd_order", "dws_product_sales"),
  edge("dwd_product", "dws_product_sales"),
  edge("dwd_payment", "dws_finance"),
  edge("dwd_refund", "dws_finance"),
  edge("dwd_order", "dwm_order_funnel"),
  edge("dws_customer_trade", "ads_growth_dashboard"),
  edge("dwm_order_funnel", "ads_growth_dashboard"),
  edge("dws_finance", "ads_finance_dashboard"),
  edge("dws_customer_trade", "ads_customer_360"),
  edge("dws_product_sales", "ads_product_dashboard"),
  edge("dws_customer_trade", "dwp_executive_kpis"),
  edge("dws_finance", "dwp_executive_kpis"),
  edge("dws_finance", "dwp_risk_monitor"),
  edge("dwd_refund", "ads_refund_watch"),
  edge("dws_finance", "ads_refund_watch"),
  edge("dws_product_sales", "dwp_executive_kpis"),
  edge("dwd_customer", "ads_customer_360"),
  edge("dwd_product", "ads_product_dashboard"),
  edge("dwd_order", "ads_refund_watch"),
  edge("dwm_order_funnel", "dwp_executive_kpis"),
  edge("ods_payments", "dwd_refund"),
  edge("dwd_order", "dws_finance"),
  edge("dwd_customer", "dwm_order_funnel"),
];

function columnBasicGraph(): LineageGraphData {
  return {
    schemaVersion: "1.0",
    nodes: [
      {
        id: "raw_orders",
        type: "table",
        label: "RAW_ORDERS",
        subtitle: "Source",
        fields: [
          { id: "order_id", dataType: "bigint" },
          { id: "customer_id", dataType: "bigint" },
          { id: "created_at", dataType: "timestamp" },
        ],
      },
      {
        id: "stg_orders",
        type: "table",
        label: "STG_ORDERS",
        subtitle: "Staging",
        fields: [
          { id: "order_id", dataType: "bigint" },
          { id: "customer_id", dataType: "bigint" },
          { id: "created_at", dataType: "timestamp" },
        ],
      },
      {
        id: "fct_orders",
        type: "table",
        label: "FCT_ORDERS",
        subtitle: "Warehouse",
        fields: [
          { id: "order_key", dataType: "bigint" },
          { id: "customer_key", dataType: "bigint" },
          { id: "ordered_at", dataType: "timestamp" },
        ],
      },
    ],
    edges: [
      ["raw_orders", "stg_orders", "order_id", "order_id"],
      ["raw_orders", "stg_orders", "customer_id", "customer_id"],
      ["raw_orders", "stg_orders", "created_at", "created_at"],
      ["stg_orders", "fct_orders", "order_id", "order_key"],
      ["stg_orders", "fct_orders", "customer_id", "customer_key"],
      ["stg_orders", "fct_orders", "created_at", "ordered_at"],
    ].map(([source, target, sourceField, targetField], index) => ({
      source: source!,
      target: target!,
      sourceField: sourceField!,
      targetField: targetField!,
      ...(index < 3 ? {} : { transformType: "rename" as const }),
    })),
  };
}

function columnTransformGraph(): LineageGraphData {
  return {
    schemaVersion: "1.0",
    nodes: [
      {
        id: "raw_payments",
        type: "table",
        label: "RAW_PAYMENTS",
        fields: [
          { id: "payment_id", dataType: "string" },
          { id: "amount_cents", dataType: "bigint" },
          { id: "currency", dataType: "string" },
        ],
      },
      {
        id: "fct_payments",
        type: "table",
        label: "FCT_PAYMENTS",
        fields: [
          { id: "payment_key", dataType: "string" },
          { id: "amount_usd", dataType: "decimal(18,2)" },
        ],
      },
      {
        id: "daily_revenue",
        type: "table",
        label: "DAILY_REVENUE",
        fields: [{ id: "gross_revenue_usd", dataType: "decimal(18,2)" }],
      },
      {
        id: "raw_customers",
        type: "table",
        label: "RAW_CUSTOMERS",
        fields: [
          { id: "first_name", dataType: "string" },
          { id: "last_name", dataType: "string" },
        ],
      },
      {
        id: "dim_customers",
        type: "table",
        label: "DIM_CUSTOMERS",
        fields: [{ id: "full_name", dataType: "string" }],
      },
    ],
    edges: [
      {
        source: "raw_payments",
        target: "fct_payments",
        sourceField: "payment_id",
        targetField: "payment_key",
        label: "rename",
        transformType: "rename",
        expression: "payment_id",
      },
      {
        source: "raw_payments",
        target: "fct_payments",
        sourceField: "amount_cents",
        targetField: "amount_usd",
        label: "convert",
        transformType: "transform",
        expression: "amount_cents / 100.0",
      },
      {
        source: "fct_payments",
        target: "daily_revenue",
        sourceField: "amount_usd",
        targetField: "gross_revenue_usd",
        label: "sum",
        transformType: "aggregate",
        expression: "SUM(amount_usd)",
      },
      {
        source: "raw_customers",
        target: "dim_customers",
        sourceField: "first_name",
        targetField: "full_name",
        label: "concat",
        transformType: "transform",
        expression: "concat(first_name, last_name)",
      },
      {
        source: "raw_customers",
        target: "dim_customers",
        sourceField: "last_name",
        targetField: "full_name",
        label: "concat",
        transformType: "transform",
        expression: "concat(first_name, last_name)",
      },
    ],
  };
}

function flowAnimationGraph(): LineageGraphData {
  return {
    schemaVersion: "1.0",
    nodes: [
      {
        id: "raw_orders",
        type: "table",
        label: "RAW_ORDERS",
        subtitle: "Order source",
        fields: [
          { id: "order_id", dataType: "bigint" },
          { id: "amount", dataType: "decimal" },
        ],
      },
      {
        id: "stg_orders",
        type: "table",
        label: "STG_ORDERS",
        subtitle: "Cleaned orders",
        fields: [
          { id: "order_key", dataType: "bigint" },
          { id: "net_amount", dataType: "decimal" },
        ],
      },
      {
        id: "order_returns",
        type: "table",
        label: "ORDER_RETURNS",
        subtitle: "Refunded orders",
        fields: [{ id: "refund_amount", dataType: "decimal" }],
      },
      {
        id: "raw_customers",
        type: "table",
        label: "RAW_CUSTOMERS",
        subtitle: "Customer source",
        fields: [{ id: "customer_id", dataType: "bigint" }],
      },
      {
        id: "fact_sales",
        type: "table",
        label: "FACT_SALES",
        subtitle: "Joined sales",
        fields: [
          { id: "order_id", dataType: "bigint" },
          { id: "customer_id", dataType: "bigint" },
          { id: "revenue", dataType: "decimal" },
          { id: "refunds", dataType: "decimal" },
        ],
      },
      {
        id: "sales_dashboard",
        type: "custom",
        metadata: { kind: "report" },
        label: "SALES_DASHBOARD",
        subtitle: "Business dashboard",
        fields: [{ id: "total_revenue", dataType: "decimal" }],
      },
    ],
    edges: [
      edge("raw_orders", "stg_orders"),
      {
        source: "raw_orders",
        target: "stg_orders",
        sourceField: "order_id",
        targetField: "order_key",
      },
      {
        source: "raw_orders",
        target: "stg_orders",
        sourceField: "amount",
        targetField: "net_amount",
      },
      edge("stg_orders", "fact_sales"),
      {
        source: "stg_orders",
        target: "fact_sales",
        sourceField: "order_key",
        targetField: "order_id",
      },
      {
        source: "stg_orders",
        target: "fact_sales",
        sourceField: "net_amount",
        targetField: "revenue",
      },
      {
        source: "raw_orders",
        sourceField: "amount",
        target: "order_returns",
        targetField: "refund_amount",
      },
      {
        source: "order_returns",
        sourceField: "refund_amount",
        target: "fact_sales",
        targetField: "refunds",
      },
      {
        source: "fact_sales",
        sourceField: "refunds",
        target: "sales_dashboard",
        targetField: "total_revenue",
      },
      {
        source: "raw_customers",
        target: "fact_sales",
        sourceField: "customer_id",
        targetField: "customer_id",
      },
      edge("fact_sales", "sales_dashboard"),
      {
        source: "fact_sales",
        target: "sales_dashboard",
        sourceField: "revenue",
        targetField: "total_revenue",
      },
    ],
  };
}

function mixedLineageGraph(): LineageGraphData {
  return {
    schemaVersion: "1.0",
    nodes: [
      {
        id: "ods_orders",
        type: "table",
        label: "ODS_ORDERS",
        subtitle: "Source table",
        fields: [
          { id: "order_id", dataType: "bigint" },
          { id: "ordered_at", dataType: "timestamp" },
          { id: "amount", dataType: "decimal(18,2)" },
        ],
      },
      {
        id: "dwd_orders",
        type: "table",
        label: "DWD_ORDERS",
        subtitle: "Detail model",
        fields: [
          { id: "order_key", dataType: "bigint" },
          { id: "ordered_at", dataType: "timestamp" },
          { id: "net_amount", dataType: "decimal(18,2)" },
        ],
      },
      {
        id: "dws_sales",
        type: "table",
        label: "DWS_SALES",
        subtitle: "Aggregate model",
        fields: [{ id: "gross_sales", dataType: "decimal(18,2)" }],
      },
      { id: "quality_job", label: "ORDER_QUALITY_CHECK", type: "job" },
    ],
    edges: [
      { source: "ods_orders", target: "dwd_orders", label: "table dependency" },
      { source: "dwd_orders", target: "quality_job", type: "dependency" },
      {
        source: "ods_orders",
        target: "dwd_orders",
        sourceField: "order_id",
        targetField: "order_key",
        transformType: "rename",
      },
      {
        source: "ods_orders",
        target: "dwd_orders",
        sourceField: "ordered_at",
        targetField: "ordered_at",
        transformType: "passthrough",
      },
      {
        source: "ods_orders",
        target: "dwd_orders",
        sourceField: "amount",
        targetField: "net_amount",
        transformType: "transform",
        expression: "amount - discount",
      },
      {
        source: "dwd_orders",
        target: "dws_sales",
        sourceField: "net_amount",
        targetField: "gross_sales",
        transformType: "aggregate",
        expression: "SUM(net_amount)",
      },
    ],
  };
}

export const demos: readonly LineageDemoDefinition[] = [
  {
    id: "simple-pipeline",
    title: "Simple warehouse pipeline",
    summary: "A minimal ODS to ADS lineage chain.",
    description: "A compact Quick Start scenario for inspecting the basic layered layout.",
    category: "tables",
    tags: ["quick start", "layout"],
    featured: true,
    graph: {
      schemaVersion: "1.0",
      nodes: [
        node("ods_orders", "ODS", "Raw order feed"),
        node("dwd_orders", "DWD", "Order detail"),
        node("dws_trade", "DWS", "Trade summary"),
        node("ads_daily_sales", "ADS", "Daily sales mart"),
      ],
      edges: [
        edge("ods_orders", "dwd_orders"),
        edge("dwd_orders", "dws_trade"),
        edge("dws_trade", "ads_daily_sales"),
      ],
    },
  },
  {
    id: "column-basic",
    title: "Basic column lineage",
    summary: "Direct field mappings across raw, staging, and warehouse tables.",
    description:
      "Select any field to highlight its complete upstream and downstream column lineage.",
    category: "fields",
    tags: ["columns", "field selection", "lineage"],
    featured: true,
    viewerOptions: { viewMode: "column", highlightMode: "both" },
    graph: columnBasicGraph(),
  },
  {
    id: "column-transform",
    title: "Column transformations",
    summary: "Rename, transform, and aggregate mappings with expressions.",
    description: "Inspect field-level transformation types, expressions, and labeled column edges.",
    category: "fields",
    tags: ["columns", "transforms", "expressions"],
    featured: true,
    viewerOptions: {
      viewMode: "column",
      highlightMode: "both",
      showEdgeLabels: true,
    },
    graph: columnTransformGraph(),
  },
  {
    id: "sql-running-balance",
    title: "Running balance",
    summary: "Trace the SQL behind a running total of paid orders and approved refunds.",
    description:
      "Select running_net to inspect the UNION ALL branches, row filters and window keys used to calculate each customer's balance.",
    category: "fields",
    tags: ["SQLGlot", "CTE", "UNION ALL", "window functions"],
    viewerOptions: {
      viewMode: "column",
      highlightMode: "both",
      showEdgeLabels: false,
      layerGap: 160,
      nodeWidth: 190,
    },
    graph: runningBalance as LineageGraphData,
  },
  {
    id: "lineage-flow",
    title: "Lineage Flow animation",
    summary: "Follow selected table and field lineage in either direction.",
    description:
      "Follow an order amount through sales and refunds to the dashboard. Select a table or field to trace its connections. This animation explains lineage, not live job activity or transfer speed.",
    category: "fields",
    featured: true,
    tags: ["motion", "upstream", "downstream"],
    viewerOptions: {
      viewMode: "mixed",
      highlightMode: "downstream",
      flowAnimation: "selection",
      flowAnimationStyle: "flight",
      layerGap: 116,
    },
    graph: flowAnimationGraph(),
  },
  {
    id: "mixed-lineage",
    title: "Mixed table and column lineage",
    summary: "Table dependencies and field mappings in one graph.",
    description:
      "Switch between table, column, and mixed projections while preserving the source lineage data.",
    category: "fields",
    tags: ["mixed lineage", "view modes", "columns"],
    viewerOptions: { viewMode: "mixed", highlightMode: "both" },
    graph: mixedLineageGraph(),
  },
  {
    id: "fan-in-join",
    title: "Multiple sources converge",
    summary: "Three upstream sources join into a customer-trade model.",
    description: "Select the join model and use upstream highlighting to inspect its dependencies.",
    category: "tables",
    tags: ["fan-in", "upstream"],
    graph: {
      schemaVersion: "1.0",
      nodes: [
        node("ods_order", "ODS", "Order source"),
        node("ods_customer", "ODS", "Customer source"),
        node("ods_payment", "ODS", "Payment source"),
        node("dwd_order_detail", "DWD", "Joined order detail"),
        node("dws_customer_trade", "DWS", "Customer trade"),
      ],
      edges: [
        edge("ods_order", "dwd_order_detail"),
        edge("ods_customer", "dwd_order_detail"),
        edge("ods_payment", "dwd_order_detail"),
        edge("dwd_order_detail", "dws_customer_trade"),
      ],
    },
  },
  {
    id: "fan-out-marts",
    title: "One model serves multiple marts",
    summary: "A customer aggregate fans out to four business marts.",
    description: "Select the shared model and use downstream highlighting to inspect consumers.",
    category: "tables",
    tags: ["fan-out", "downstream"],
    graph: {
      schemaVersion: "1.0",
      nodes: [
        node("dws_customer", "DWS", "Customer aggregate"),
        node("ads_marketing", "ADS", "Marketing mart"),
        node("ads_risk", "ADS", "Risk mart"),
        node("ads_operation", "ADS", "Operations mart"),
        node("ads_finance", "ADS", "Finance mart"),
      ],
      edges: [
        edge("dws_customer", "ads_marketing"),
        edge("dws_customer", "ads_risk"),
        edge("dws_customer", "ads_operation"),
        edge("dws_customer", "ads_finance"),
      ],
    },
  },
  {
    id: "warehouse-layers",
    title: "Multi-layer warehouse",
    summary: "A medium warehouse lineage graph across ODS, DWD, DWM/DWS, ADS and DWP.",
    description: "A realistic-sized synthetic warehouse showcasing fit, pan, zoom and metadata.",
    category: "tables",
    tags: ["warehouse", "metadata", "zoom"],
    graph: { schemaVersion: "1.0", nodes: warehouseNodes, edges: warehouseEdges },
  },
  {
    id: "cycles",
    title: "Cycles and self-reference",
    summary: "Cycles, an SCC, and a preserved self-loop in one valid graph.",
    description:
      "Cyclic SCC members use deterministic mini-stack placement. This demo intentionally emits cycle diagnostics.",
    category: "topology",
    tags: ["SCC", "diagnostics", "self-loop"],
    viewerOptions: { showSelfLoops: true },
    graph: {
      schemaVersion: "1.0",
      nodes: [
        node("raw_events", "ODS", "Upstream feed"),
        node("model_a", "DWD", "Cycle member A"),
        node("model_b", "DWD", "Cycle member B"),
        node("model_c", "DWS", "SCC member C"),
        node("model_d", "DWS", "SCC member D"),
        node("model_e", "DWS", "SCC member E"),
        node("report", "ADS", "Downstream report"),
      ],
      edges: [
        edge("raw_events", "model_a"),
        edge("model_a", "model_b"),
        edge("model_b", "model_a"),
        edge("model_b", "model_c"),
        edge("model_c", "model_d"),
        edge("model_d", "model_e"),
        edge("model_e", "model_c"),
        edge("model_e", "report"),
        edge("model_d", "model_d", "refresh"),
      ],
    },
  },
  {
    id: "disconnected-components",
    title: "Disconnected graphs",
    summary: "Independent pipelines, an isolated node, and a small disconnected cycle.",
    description: "Weakly connected blocks are packed independently without overlap.",
    category: "topology",
    tags: ["components", "packing"],
    graph: {
      schemaVersion: "1.0",
      nodes: [
        node("orders_raw", "ODS", "Orders feed"),
        node("orders_clean", "DWD", "Orders clean"),
        node("orders_mart", "ADS", "Orders mart"),
        node("finance_raw", "ODS", "Finance feed"),
        node("finance_clean", "DWD", "Finance clean"),
        node("finance_mart", "ADS", "Finance mart"),
        node("reference_calendar", "REF", "Isolated reference"),
        node("loop_left", "DWD", "Cycle A"),
        node("loop_right", "DWD", "Cycle B"),
      ],
      edges: [
        edge("orders_raw", "orders_clean"),
        edge("orders_clean", "orders_mart"),
        edge("finance_raw", "finance_clean"),
        edge("finance_clean", "finance_mart"),
        edge("loop_left", "loop_right"),
        edge("loop_right", "loop_left"),
      ],
    },
  },
  {
    id: "large-graph",
    title: "Large deterministic graph",
    summary:
      "Navigate 240 warehouse assets across ten layers and trace a revenue field from a 200-column source.",
    description:
      "Search net_revenue_30d, limit the trace to two downstream hops, then use the MiniMap to return to the surrounding models.",
    category: "topology",
    tags: ["240 nodes", "MiniMap", "local lineage"],
    graph: largeWarehouse(),
    viewerOptions: {
      fieldDensity: "collapsed",
      semanticZoom: true,
      highlightMode: "downstream",
      flowAnimation: "selection",
    },
  },
  {
    id: "wide-revenue",
    title: "Revenue across channels",
    category: "fields",
    summary: "Follow rolling revenue through five 200-column tables and three reporting views.",
    description:
      "Explore a synthetic commerce warehouse with field mappings for refunds, revenue and units sold.",
    tags: ["200 columns", "field density", "aggregation"],
    graph: revenueWarehouse(),
    viewerOptions: {
      fieldDensity: "related",
      semanticZoom: true,
      highlightMode: "downstream",
      flowAnimation: "selection",
    },
  },
];

// Keep the stress fixture out of the gallery, which prepares every listed graph on load.
export function makeLargeDemo(language: Language): LineageDemoDefinition {
  const zh = language === "zh-CN";
  return {
    id: "warehouse-10k",
    title: zh ? "万节点零售数仓" : "10,000-asset retail warehouse",
    summary: zh
      ? "从 1,000 家门店的订单追溯到年度营收报表，共十层、10,000 个资产。"
      : "Trace orders from 1,000 stores through ten layers of sales reporting.",
    description: zh
      ? "搜索 paid_cents，查看门店 0501 的实付金额如何换算并汇总为每日营收。"
      : "Search paid_cents to follow store 0501's payments from cents to daily revenue.",
    category: "topology",
    tags: zh
      ? ["10,000 个资产", "分层总览", "字段血缘"]
      : ["10,000 assets", "Layers", "Field lineage"],
    graph: tenLayerWarehouse(language),
    viewerOptions: {
      viewMode: "mixed",
      fieldDensity: "collapsed",
      semanticZoom: true,
      highlightMode: "downstream",
      flowAnimation: "selection",
    },
  };
}

export function findDemo(id: string | null): LineageDemoDefinition | null {
  const canonicalId = id === "basic" ? "simple-pipeline" : id;
  return demos.find((demo) => demo.id === canonicalId) ?? null;
}
export function cloneGraph(graph: LineageGraphData): LineageGraphData {
  return JSON.parse(JSON.stringify(graph)) as LineageGraphData;
}

const chineseDemoText: Record<
  string,
  Pick<LineageDemoDefinition, "title" | "summary" | "description" | "tags">
> = {
  "simple-pipeline": {
    title: "基础链路",
    summary: "从 ODS 到 ADS 的最小血缘链路。",
    description: "用于查看基础分层布局的紧凑快速开始场景。",
    tags: ["快速开始", "布局"],
  },
  "column-basic": {
    title: "基础字段血缘",
    summary: "展示原始表、暂存表和事实表之间的直接字段映射。",
    description: "选择任意字段，高亮其完整的上游和下游字段血缘路径。",
    tags: ["字段血缘", "字段选择", "路径高亮"],
  },
  "column-transform": {
    title: "字段转换",
    summary: "展示带表达式的重命名、转换和聚合映射。",
    description: "查看字段级转换类型、计算表达式和带标签的字段连线。",
    tags: ["字段血缘", "数据转换", "表达式"],
  },
  "sql-running-balance": {
    title: "订单与退款累计净额",
    summary: "按字段角色查看已支付订单和已批准退款如何计入客户累计净额。",
    description:
      "选择 running_net，查看 UNION ALL 两个分支的 SQL、行筛选条件以及窗口函数的分区和排序字段。",
    tags: ["SQLGlot", "CTE", "UNION ALL", "窗口函数"],
  },
  "lineage-flow": {
    title: "Lineage Flow 动态追踪",
    summary: "沿上游或下游方向查看选中的表级与字段级血缘。",
    description:
      "跟随一笔订单金额，沿销售和退款两条路径追踪到看板。点击表或字段可更换追踪起点。动效仅用于解释血缘关系，不代表实时作业状态或传输速度。",
    tags: ["动态血缘", "上游", "下游"],
  },
  "mixed-lineage": {
    title: "表与字段混合血缘",
    summary: "在同一张图中展示表依赖和字段映射。",
    description: "在表级、字段级和混合视图之间切换，同时保留原始血缘数据。",
    tags: ["混合血缘", "视图模式", "字段血缘"],
  },
  "fan-in-join": {
    title: "多路汇聚",
    summary: "三个上游来源汇聚为客户交易模型。",
    description: "选择汇聚模型并使用上游高亮查看依赖关系。",
    tags: ["多路汇聚", "上游"],
  },
  "fan-out-marts": {
    title: "一对多分发",
    summary: "一个客户汇总模型分发到四个业务集市。",
    description: "选择共享模型并使用下游高亮查看使用方。",
    tags: ["一对多", "下游"],
  },
  "warehouse-layers": {
    title: "多层数据仓库",
    summary: "跨 ODS、DWD、DWM/DWS、ADS 和 DWP 的中型数仓血缘图。",
    description: "真实尺寸的模拟数仓，展示适应画布、拖拽、缩放和元数据。",
    tags: ["数据仓库", "元数据", "缩放"],
  },
  cycles: {
    title: "环路与强连通分量",
    summary: "一个有效图中同时包含环、强连通分量和保留的自环。",
    description: "环形 SCC 成员使用确定性小堆栈布局，本演示会产生环路诊断。",
    tags: ["强连通分量", "诊断", "自环"],
  },
  "disconnected-components": {
    title: "非连通图",
    summary: "独立管道、孤立节点和一个小型断开的环路。",
    description: "弱连通块被独立打包，互不重叠。",
    tags: ["连通分量", "打包"],
  },
  "wide-revenue": {
    title: "跨渠道营收宽表",
    summary: "从五张 200 字段宽表追溯到三张报表视图。",
    description: "查看合成零售数仓中的滚动营收、退款与销量汇总，展开其余字段。",
    tags: ["200 个字段", "字段密度", "聚合"],
  },
  "large-graph": {
    title: "大型确定性图",
    summary: "浏览十层数仓中的 240 个资产，追溯 200 字段来源表中的营收指标。",
    description: "搜索 net_revenue_30d，查看两层下游映射，用小地图定位其他模型。",
    tags: ["240 个节点", "小地图", "局部血缘"],
  },
};
const chineseNames: Record<string, [string, string]> = {
  ods_orders: ["ODS_订单", "原始订单数据"],
  raw_orders: ["RAW_订单", "订单来源"],
  stg_orders: ["STG_订单", "清洗后的订单"],
  raw_customers: ["RAW_客户", "客户来源"],
  fact_sales: ["FACT_销售", "关联后的销售明细"],
  order_returns: ["订单退款", "已退款订单"],
  sales_dashboard: ["SALES_看板", "业务销售看板"],
  dwd_orders: ["DWD_订单明细", "标准订单明细"],
  dws_trade: ["DWS_交易汇总", "交易主题汇总"],
  ads_daily_sales: ["ADS_每日销售", "每日销售集市"],
  ods_order: ["ODS_订单", "订单来源"],
  ods_customer: ["ODS_客户", "客户来源"],
  ods_payment: ["ODS_支付", "支付来源"],
  dwd_order_detail: ["DWD_订单明细", "订单关联明细"],
  dws_customer_trade: ["DWS_客户交易", "客户交易汇总"],
  dws_customer: ["DWS_客户汇总", "客户主题汇总"],
  ads_marketing: ["ADS_营销", "营销数据集市"],
  ads_risk: ["ADS_风控", "风控数据集市"],
  ads_operation: ["ADS_运营", "运营数据集市"],
  ads_finance: ["ADS_财务", "财务数据集市"],
  raw_events: ["ODS_事件", "上游事件流"],
  model_a: ["模型_A", "环路成员 A"],
  model_b: ["模型_B", "环路成员 B"],
  model_c: ["模型_C", "强连通成员 C"],
  model_d: ["模型_D", "强连通成员 D"],
  model_e: ["模型_E", "强连通成员 E"],
  report: ["ADS_报表", "下游报表"],
};
function localizedGraph(graph: LineageGraphData): LineageGraphData {
  const copy = cloneGraph(graph);
  copy.nodes = copy.nodes.map((item) => {
    const names = chineseNames[item.id];
    if (names) return { ...item, label: names[0], subtitle: names[1] };
    if (item.id.startsWith("model_"))
      return { ...item, label: `模型_${item.id.slice(6)}`, subtitle: "确定性展示模型" };
    const layer = item.layer ?? "数据";
    return {
      ...item,
      label: `${layer}_${item.id.replace(/^(ods|dwd|dws|dwm|ads|dwp)_?/i, "")}`,
      subtitle:
        item.subtitle?.replace(
          /Orders|order|Customer|customer|Finance|finance|Product|product/g,
          "数据",
        ) ?? "数据模型",
    };
  });
  copy.edges = copy.edges.map((item) =>
    item.label === "refresh" ? { ...item, label: "刷新" } : item,
  );
  return copy;
}
export function getLocalizedDemoData(language: Language): readonly LineageDemoDefinition[] {
  if (language === "en") return demos;
  return demos.map((demo) => ({
    ...demo,
    ...chineseDemoText[demo.id]!,
    // Keep physical table names identical to the adapter's SQL in both languages.
    graph: demo.id === "sql-running-balance" ? cloneGraph(demo.graph) : localizedGraph(demo.graph),
  }));
}
