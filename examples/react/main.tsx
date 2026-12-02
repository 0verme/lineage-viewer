import { StrictMode, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { LineageViewerCanvas, type LineageViewerCanvasHandle } from "@lineage-viewer/react";
import { mountMiniMap } from "lineage-viewer/minimap";
import type { LineageGraphData } from "lineage-viewer";
import "./style.css";

const data: LineageGraphData = {
  schemaVersion: "1.0",
  nodes: [
    { id: "orders", label: "Orders", type: "table", subtitle: "Source table" },
    { id: "clean-orders", label: "Clean orders", type: "job", subtitle: "ETL transform" },
    { id: "daily-sales", label: "Daily sales", type: "dataset", subtitle: "Analytics dataset" },
  ],
  edges: [
    { id: "orders-to-clean", source: "orders", target: "clean-orders", label: "clean" },
    { id: "clean-to-sales", source: "clean-orders", target: "daily-sales", label: "aggregate" },
  ],
};

function App() {
  const canvas = useRef<LineageViewerCanvasHandle>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viewer = canvas.current?.getElement();
    if (!viewer || !panel.current) return;
    const map = mountMiniMap(panel.current, viewer, { labels: { title: "Graph overview" } });
    return () => map.destroy();
  }, []);

  return (
    <main className="viewer-host">
      <LineageViewerCanvas
        ref={canvas}
        data={data}
        options={{ direction: "LR", flowAnimation: "selection", flowAnimationStyle: "flight" }}
      />
      <div className="map-panel" ref={panel} />
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
