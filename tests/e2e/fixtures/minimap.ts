import "lineage-viewer/define";
import type { LineageViewerElement } from "lineage-viewer";
import { mountMiniMap, type MiniMapOptions } from "lineage-viewer/minimap";

function mount(id: string, options: MiniMapOptions) {
  const container = document.getElementById(id)!;
  const viewer = document.createElement("lineage-viewer") as LineageViewerElement;
  container.append(viewer);
  viewer.setData({
    nodes: ["a", "b", "c", "d"].map((id) => ({ id, label: id })),
    edges: [
      { source: "a", target: "b" },
      { source: "b", target: "c" },
      { source: "c", target: "d" },
    ],
  });
  const map = mountMiniMap(container, viewer, {
    ...options,
    onOpenChange(open) {
      container.dataset["open"] = String(open);
    },
  });
  return { viewer, map };
}

declare global {
  interface Window {
    miniMapFixture: { primary: ReturnType<typeof mount>; secondary: ReturnType<typeof mount> };
  }
}

window.miniMapFixture = {
  primary: mount("primary", { labels: { title: "导航图", instructions: "方向键平移" } }),
  secondary: mount("secondary", { collapseOnNarrow: false }),
};
