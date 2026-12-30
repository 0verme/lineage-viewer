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

## Card and edge appearance

Since 1.5.0, pass `options={{ nodeAlignment: "center", portStyle: "circle" }}` to `LineageViewerCanvas` to center each rank and show table ports. Use `nodeRenderer` and `edgeStyle` in the same options object to customize individual cards and relations. [Portal example](https://github.com/0verme/lineage-viewer/tree/main/examples/appearance)

## Image export

Inside a host click handler, obtain `const viewer = ref.current?.getElement()`. If mounted, `await viewer.exportPng({ scope: "viewport", scale: 2 })` returns an image Blob. The host supplies the download and file name.

## Workbench MiniMap

In 1.4.0, call `mountMiniMap(panel, viewer)` from `lineage-viewer/minimap` once both the panel and the element from `ref.current?.getElement()` are mounted. Return the handle’s `destroy` method from the effect cleanup. [React integration example](https://github.com/0verme/lineage-viewer/tree/main/examples/react)
