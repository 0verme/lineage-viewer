import {
  defineLineageViewer,
  type LineageViewerElement,
  type LineageViewerOptions,
} from "lineage-viewer";

defineLineageViewer();
const viewer = document.querySelector("lineage-viewer") as LineageViewerElement;
const el = (id: string) => document.getElementById(id)!;
const direction = el("direction") as HTMLSelectElement;
const kinds = {
  table: ["数据表", "#3480db"],
  metric: ["指标", "#7455df"],
  report: ["报表", "#0d9e93"],
  send: ["推送", "#de851e"],
} as const;
type Kind = keyof typeof kinds;
const entries: [string, string, string, string, Kind, string][] = [
  ["raw", "订单源表", "ODS_ORDER_INFO", "ODS · 贴源层", "table", "gross_amount"],
  ["order", "订单明细表", "DWD_TRADE_ORDER_DETAIL_DI", "DWD · 明细层", "table", "gross_amount"],
  [
    "sales",
    "全渠道销售汇总日表",
    "DWS_TRADE_SALES_STAT_1D",
    "DWS · 汇总层",
    "table",
    "gross_sales_amount",
  ],
  ["gmv", "销售额", "ORD00001", "业务指标", "metric", "gross_sales_amount"],
  ["net", "净销售额", "ORD00002", "业务指标", "metric", "net_sales_amount"],
  ["count", "有效订单数", "ORD00003", "业务指标", "metric", "order_count"],
  ["campaign", "营销活动复盘报告", "RPT_CAMPAIGN", "分析报表", "report", "gross_sales_amount"],
  ["daily", "全渠道零售经营日报", "RPT_RETAIL_DAILY", "经营报表", "report", "gross_sales_amount"],
  ["push", "零售经营看板每日推送", "JOB_BI_01", "下游推送", "send", "gross_sales_amount"],
];
const links: [string, string][] = [
  ["raw", "order"],
  ["order", "sales"],
  ["sales", "gmv"],
  ["sales", "net"],
  ["sales", "count"],
  ["sales", "push"],
  ["gmv", "campaign"],
  ["gmv", "daily"],
  ["net", "daily"],
  ["count", "daily"],
];
const byId = new Map(entries.map((row) => [row[0], row]));
const kind = (id: string) => byId.get(id)![4];
const theme: LineageViewerOptions = {
  nodeAlignment: "center",
  portStyle: "circle",
  nodeRenderer: (node) => ({
    context: node.layer ?? "",
    icon: kind(node.id),
    accent: kinds[kind(node.id)][1],
    ...(node.id === "sales" ? { badge: "当前", emphasized: true } : {}),
  }),
  edgeStyle: (edge) => ({
    color: kinds[kind(edge.target)][1],
    dashed: kind(edge.target) === "send",
    width: 1.5,
  }),
};
const defaults: LineageViewerOptions = {
  nodeAlignment: "start",
  portStyle: "none",
  nodeRenderer: null,
  edgeStyle: null,
};
let themed = true;
let column = false;
const narrow = matchMedia("(max-width:730px)");
function fit() {
  const scene = viewer.getSceneOverview();
  if (scene)
    viewer.fitNodes(
      scene.nodes.map((node) => node.id),
      { padding: narrow.matches ? 15 : 35, maxScale: 1.12 },
    );
}
function configure() {
  viewer.classList.toggle("portal", themed);
  el("legend").hidden = !themed;
  for (const [key, flag] of Object.entries({
    portal: themed,
    native: !themed,
    column,
    table: !column,
  })) {
    el(key).setAttribute("aria-pressed", String(flag));
  }
  viewer.setOptions({
    ...(themed ? theme : defaults),
    direction: direction.value as NonNullable<LineageViewerOptions["direction"]>,
    viewMode: column ? "column" : "table",
    nodeWidth: narrow.matches ? (column ? 174 : 110) : column ? 209 : 190,
    nodeHeight: narrow.matches ? 79 : 94,
    layerGap: narrow.matches ? 28 : 78,
    nodeGap: narrow.matches ? 10 : 44,
    highlightMode: "both",
    directedTrace: true,
    flowAnimation: "selection",
    fitOnLoad: false,
  });
  fit();
}
function load() {
  configure();
  // Only the gross sales branch consumes the selected field.
  const visible = links.filter(
    ([a, b]) => !column || ![a, b].some((k) => ["count", "net", "push"].includes(k)),
  );
  const ids = new Set(visible.flat());
  viewer.setData({
    nodes: entries
      .filter(([id]) => ids.has(id))
      .map(([id, label, subtitle, layer, type, field]) => ({
        id,
        label,
        subtitle,
        layer,
        type: type === "table" ? "table" : type === "send" ? "job" : "dataset",
        metadata: { kind: type },
        fields: [{ id: field, dataType: "DECIMAL" }],
      })),
    edges: visible.map(([source, target]) => ({
      id: source + "-" + target,
      source,
      target,
      ...(column ? { sourceField: byId.get(source)![5], targetField: byId.get(target)![5] } : {}),
    })),
  });
  fit();
  statusText();
}
function statusText() {
  const scene = viewer.getSceneOverview();
  const id = viewer.selectedNodeId ?? viewer.selectedField?.nodeId;
  el("status").textContent = id
    ? "已选中 · " + byId.get(id)![1]
    : (scene?.nodes.length ?? 0) + " 个节点 · " + (viewer.data?.edges.length ?? 0) + " 条关系";
}
function responsiveDirection() {
  direction.value = narrow.matches ? "TB" : "LR";
  configure();
}
for (const [name, color] of Object.values(kinds)) {
  const item = document.createElement("span");
  item.textContent = name;
  item.style.setProperty("--color", color);
  el("legend").append(item);
}
el("portal").onclick = () => {
  themed = true;
  configure();
};
el("native").onclick = () => {
  themed = false;
  configure();
};
el("table").onclick = () => {
  column = false;
  load();
};
el("column").onclick = () => {
  column = true;
  load();
};
el("in").onclick = () => viewer.zoomBy(1.2);
el("out").onclick = () => viewer.zoomBy(1 / 1.2);
el("fit").onclick = fit;
el("reset").onclick = () => viewer.clearSelection();
el("export").onclick = () => {
  void viewer
    .exportSvg({ scope: "scene" })
    .then((blob) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "lineage.svg";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    })
    .catch(() => {
      el("status").textContent = "导出失败，请重试";
    });
};
direction.onchange = configure;
narrow.addEventListener("change", responsiveDirection);
viewer.addEventListener("lineage-selection-change", statusText);
viewer.addEventListener("lineage-viewport-change", () => {
  el("scale").textContent = Math.round((viewer.getViewportTransform()?.scale ?? 1) * 100) + "%";
});
new ResizeObserver(() => requestAnimationFrame(fit)).observe(viewer);
responsiveDirection();
load();
