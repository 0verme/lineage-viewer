# @lineage-viewer/react

Headless React lifecycle wrapper for `lineage-viewer`. The host owns controls, layout, and detail UI.

```tsx
const ref = useRef<LineageViewerCanvasHandle>(null);

<LineageViewerCanvas
  ref={ref}
  data={viewerGraph}
  initialFit={rootNeighborhoodIds}
  initialFitOptions={{ padding: 48, maxScale: 1 }}
  onNodeSelect={({ nodeId }) => setSelectedId(nodeId)}
/>;
```

## Image export

Inside a host click handler, obtain `const viewer = ref.current?.getElement()`. If mounted, `await viewer.exportPng({ scope: "viewport", scale: 2 })` returns an image Blob. The host supplies the download and file name.

## Workbench MiniMap

In the 1.4.0 candidate, call `mountMiniMap(panel, viewer)` from `lineage-viewer/minimap` once both the panel and the element from `ref.current?.getElement()` are mounted. Return the handle’s `destroy` method from the effect cleanup. [React integration example](https://github.com/0verme/lineage-viewer/tree/main/examples/react)
