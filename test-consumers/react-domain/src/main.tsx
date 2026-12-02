import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { toViewerGraph, type DomainLineageGraph } from "@lineage-viewer/domain-adapter";
import { LineageViewerCanvas, type LineageViewerCanvasHandle } from "@lineage-viewer/react";

import { mountMiniMap, type MiniMapHandle } from "lineage-viewer/minimap";

const graph: DomainLineageGraph = {
  nodes: [
    { id: "source", kind: "dataset", name: "Source" },
    { id: "target", kind: "dataset", name: "Target" },
  ],
  edges: [{ sourceId: "source", targetId: "target", kind: "copy" }],
};

function App() {
  const ref = useRef<LineageViewerCanvasHandle>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viewer = ref.current?.getElement();
    if (!viewer || !panel.current) return;
    const map: MiniMapHandle = mountMiniMap(panel.current, viewer, {
      labels: { title: "React overview" },
    });
    return () => map.destroy();
  }, []);
  const [detail, setDetail] = useState("waiting");
  return (
    <>
      <LineageViewerCanvas
        ref={ref}
        style={{ display: "block", height: 480 }}
        data={toViewerGraph(graph, { nodeTypes: { dataset: "table" } })}
        onNodeSelect={({ nodeId }) => setDetail(`selected:${nodeId}`)}
      />
      <div ref={panel} />
      <button
        onClick={async () => {
          const viewer = ref.current!.getElement()!;
          ref.current!.inspectEdgeById(null);
          const blob = await viewer.exportSvg({ scope: "scene" });
          const svg = new DOMParser().parseFromString(await blob.text(), "image/svg+xml");
          setDetail([...svg.querySelectorAll("text")].map((t) => t.textContent).join(" "));
        }}
      >
        Export
      </button>
      <output data-testid="detail">{detail}</output>
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
