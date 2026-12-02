import { useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { getRootNeighborhoodNodeIds, toViewerGraph } from "@lineage-viewer/domain-adapter";
import { LineageViewerCanvas, type LineageViewerCanvasHandle } from "@lineage-viewer/react";
import type {
  LineageSearchResult,
  LineageViewerOptions,
  LineageEdgeClickEventDetail,
  LineageNode,
  LineageField,
} from "lineage-viewer";
import { fetchSubgraph } from "./subgraph";
import "./style.css";

const zh = new URLSearchParams(location.search).get("lang") === "zh-CN";
document.documentElement.lang = zh ? "zh-CN" : "en";
const tr = (en: string, cn: string) => (zh ? cn : en);
const fit = { padding: 44, maxScale: 1 };
type Detail =
  | { kind: "asset"; node: LineageNode; field?: LineageField }
  | { kind: "relation"; relation: LineageEdgeClickEventDetail };
function App() {
  const canvas = useRef<LineageViewerCanvasHandle>(null);
  const [exportStatus, setExportStatus] = useState("");
  async function downloadSvg() {
    const viewer = canvas.current?.getElement();
    if (!viewer) return;
    try {
      const blob = await viewer.exportSvg({ scope: "scene" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "sales-lineage.svg";
      try {
        link.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setExportStatus(tr("Download started", "已开始下载"));
    } catch {
      setExportStatus(tr("Export failed", "导出失败"));
    }
  }
  const [depth, setDepth] = useState(1);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<readonly LineageSearchResult[]>([]);
  const [options, setOptions] = useState<LineageViewerOptions>({
    direction: "LR",
    viewMode: "mixed",
    highlightMode: "downstream",
    fitOnLoad: false,
    fieldDensity: "related",
  });
  const graph = useMemo(() => fetchSubgraph("raw_orders", depth), [depth]);
  const data = useMemo(() => {
    const mapped = toViewerGraph(graph, { nodeTypes: { dataset: "table", view: "view" } });
    for (const edge of mapped.edges) {
      if (edge.metadata?.["kind"] === "aggregate") {
        edge.transformType = "aggregate";
        edge.expression = String(edge.metadata["evidence"]);
      } else edge.transformType = "rename";
    }
    return mapped;
  }, [graph]);
  const neighborhood = useMemo(() => getRootNeighborhoodNodeIds(graph), [graph]);
  function jump(nodeId: string, fieldId?: string) {
    const viewer = canvas.current?.getElement();
    const node = data.nodes.find((n) => n.id === nodeId);
    if (!viewer || !node) return;
    viewer.clearSearch();
    setQuery("");
    setResults([]);
    const field = node.fields?.find((f) => f.id === fieldId);
    if (field) {
      if (viewer.options.viewMode === "table") {
        viewer.setOptions({ viewMode: "mixed" });
        setOptions((o) => ({ ...o, viewMode: "mixed" }));
      }
      viewer.selectField(nodeId, field.id);
      viewer.focusField(nodeId, field.id);
      setDetail({ kind: "asset", node, field });
    } else {
      viewer.selectNode(nodeId);
      viewer.focusNode(nodeId);
      setDetail({ kind: "asset", node });
    }
  }
  function control<K extends "direction" | "viewMode" | "highlightMode" | "fieldDensity">(
    key: K,
    label: string,
    values: readonly (readonly [NonNullable<LineageViewerOptions[K]>, string])[],
  ) {
    return (
      <label>
        {label}
        <select
          value={options[key]}
          onChange={(e) => {
            setOptions({ ...options, [key]: e.target.value });
            setDetail(null);
          }}
        >
          {values.map(([v, text]) => (
            <option key={v} value={v}>
              {text}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <main>
      <header>
        <h1>{tr("Sales lineage", "销售血缘")}</h1>
        <span>{tr("Production host reference · synthetic data", "生产宿主参考 · 合成数据")}</span>
      </header>
      <div className="scope">
        <label>
          {tr("Depth", "深度")}{" "}
          <select
            value={depth}
            onChange={(e) => {
              setDepth(Number(e.target.value));
              setDetail(null);
              setQuery("");
              setResults([]);
              canvas.current?.getElement()?.clearSearch();
              canvas.current?.clearSelection();
            }}
          >
            <option>1</option>
            <option>2</option>
          </select>
        </label>
        <span>
          {graph.truncated
            ? tr(
                "Partial subgraph · more assets exist beyond this depth",
                "局部子图 · 当前深度以外还有资产",
              )
            : tr("Complete synthetic graph", "完整合成图谱")}{" "}
          · {data.nodes.length} {tr("assets", "个资产")}
        </span>
      </div>
      <div className="tools">
        <button onClick={() => void downloadSvg()}>{tr("Export SVG", "导出 SVG")}</button>
        <output>{exportStatus}</output>
        <label>
          {tr("Search", "搜索")}
          <input
            value={query}
            type="search"
            onChange={(e) => {
              setQuery(e.target.value);
              setResults(canvas.current?.getElement()?.search(e.target.value) ?? []);
            }}
          />
        </label>
        {control("fieldDensity", tr("Field density", "字段展示"), [
          ["all", tr("All fields", "全部字段")],
          ["related", tr("Related fields", "相关字段")],
          ["collapsed", tr("Collapsed fields", "折叠字段")],
        ])}
        {control(
          "direction",
          tr("Direction", "方向"),
          (["LR", "RL", "TB", "BT"] as const).map((v) => [v, v]),
        )}
        {control("viewMode", tr("View mode", "视图模式"), [
          ["mixed", tr("Mixed", "混合")],
          ["table", tr("Table", "表")],
          ["column", tr("Field", "字段")],
        ])}
        {control("highlightMode", tr("Trace", "追溯"), [
          ["upstream", tr("Upstream", "上游")],
          ["downstream", tr("Downstream", "下游")],
          ["both", tr("Both directions", "双向")],
        ])}
        <button
          onClick={() => {
            jump(graph.rootId);
            canvas.current?.fitNodes(neighborhood, fit);
          }}
        >
          {tr("Root neighborhood", "根节点邻域")}
        </button>
      </div>
      {query && (
        <div className="results">
          {results.length
            ? results.map((r) => (
                <button
                  key={JSON.stringify(r)}
                  onClick={() => jump(r.nodeId, r.kind === "field" ? r.fieldId : undefined)}
                >
                  {r.kind === "field" ? tr("Field", "字段") : tr("Table", "表")} · {r.nodeId}
                  {r.kind === "field" ? "." + r.fieldId : ""}
                </button>
              ))
            : tr("No matches", "没有匹配结果")}
        </div>
      )}
      <section className="layout">
        <LineageViewerCanvas
          ref={canvas}
          className="viewer-host"
          data={data}
          options={options}
          initialFit={neighborhood}
          initialFitOptions={fit}
          onNodeSelect={({ node }) => setDetail({ kind: "asset", node })}
          onFieldSelect={({ node, field }) => setDetail({ kind: "asset", node, field })}
          onEdgeSelect={(relation) => setDetail({ kind: "relation", relation })}
        />
        <aside>
          <h2>{tr("Selection details", "选择详情")}</h2>
          <div data-testid="selection-detail">
            {detail?.kind === "relation" ? (
              <>
                {[detail.relation.source, detail.relation.target].map((end, i) => (
                  <button key={i} onClick={() => jump(end.nodeId, end.fieldId ?? undefined)}>
                    {end.label}
                  </button>
                ))}
                <p>{detail.relation.transformType}</p>
                <pre>{detail.relation.expression}</pre>
                <details>
                  <summary>{tr("Evidence", "证据")}</summary>
                  <pre>{JSON.stringify(detail.relation.edge.metadata, null, 2)}</pre>
                </details>
              </>
            ) : detail?.kind === "asset" ? (
              <>
                <h3>{detail.field?.id ?? detail.node.label}</h3>
                <p>
                  {detail.node.id} · {detail.field?.dataType ?? detail.node.type}
                </p>
                {detail.node.fields?.map((f) => (
                  <button key={f.id} onClick={() => jump(detail.node.id, f.id)}>
                    {f.id}
                  </button>
                ))}
              </>
            ) : (
              tr("Select an asset, field or connection.", "选择资产、字段或连线。")
            )}
          </div>
        </aside>
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
