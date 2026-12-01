import { StrictMode, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import "lineage-viewer/define";
import type { LineageViewerElement, LineageGraphData } from "lineage-viewer";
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
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const viewer = document.createElement("lineage-viewer") as LineageViewerElement;
    viewer.options = {
      fitOnLoad: true,
      direction: "LR",
      flowAnimation: "selection",
      flowAnimationStyle: "flight",
    };
    viewer.data = data;
    host.append(viewer);

    return () => {
      viewer.destroy();
      viewer.remove();
    };
  }, []);

  return <div ref={hostRef} className="viewer-host" />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
