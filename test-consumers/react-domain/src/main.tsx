import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { toViewerGraph, type DomainLineageGraph } from "@lineage-viewer/domain-adapter";
import { LineageViewerCanvas, type LineageViewerCanvasHandle } from "@lineage-viewer/react";

const graph: DomainLineageGraph = {
  nodes: [
    { id: "source", kind: "dataset", name: "Source" },
    { id: "target", kind: "dataset", name: "Target" },
  ],
  edges: [{ sourceId: "source", targetId: "target", kind: "copy" }],
};

function App() {
  const ref = useRef<LineageViewerCanvasHandle>(null);
  const [detail, setDetail] = useState("waiting");
  return (
    <>
      <LineageViewerCanvas
        ref={ref}
        style={{ display: "block", height: 480 }}
        data={toViewerGraph(graph, { nodeTypes: { dataset: "table" } })}
        onNodeSelect={({ nodeId }) => setDetail(`selected:${nodeId}`)}
      />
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

createRoot(document.getElementById("root")!).render(<App />);
