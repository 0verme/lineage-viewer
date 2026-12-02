# Production host integration

`lineage-viewer` is the rendering kernel. The host remains responsible for lineage collection,
subgraph APIs, pagination or truncation, routing, toolbars, and detail panels.

## Public npm packages

Install the three aligned packages in the host application:

```sh
npm install lineage-viewer@1.3.1 @lineage-viewer/domain-adapter@1.3.1 @lineage-viewer/react@1.3.1
```

The example's independent SVG download obtains the component via `canvas.current?.getElement()`. A server-truncated response can produce a complete picture of that response only. [Export scopes and code](./export.md)

### Candidate integration

The published install above uses 1.3.1. To evaluate the unreleased 1.3.2 source, install its three tarballs together using the steps below. Give each fact a stable, graph-wide unique edge ID. Route pointer events to your inspector using `detail.edge.id`. When opening evidence from a list or the keyboard, call `viewer.inspectEdgeById(id)` and optionally `viewer.focusEdgeById(id)`. Both also work through a React canvas ref. [Relationship inspection](./public-api.md#relationship-inspection)

## Source development and offline builds

Vanilla and Vue hosts can install just the published core. To test a specific revision, check out its tag or commit and build all three packages from the same checkout using Node.js 22.13 or later:

```sh
npm ci
npm run build
npm pack --workspaces --include-workspace-root
```

Copy the resulting tarballs to the host. Pass their three local paths together to `npm install --save-exact` so the wrappers resolve the same core. For an offline build, copy the checkout and a populated npm cache for the target platform. Use `npm ci --offline` in the checkout and `npm install --offline` in the host with its other dependencies already cached.

## Enterprise registry mirror (optional)

An enterprise can proxy the public packages through an internal registry. Configure credentials in
the deployment environment, never in this repository:

```ini
@lineage-viewer:registry=https://registry.example.internal/
//registry.example.internal/:_authToken=${NPM_TOKEN}
```

The mirror must retain the same public package names and versions so the install command above
continues to resolve an aligned release.

## Data flow

```text
host subgraph API
  -> host domain graph (nodes, edges, rootId, evidence)
  -> toViewerGraph(domainGraph, host mappings)
  -> LineageViewerCanvas
  -> node / field / edge callbacks
  -> host detail panel
```

The adapter preserves full node labels in `metadata.fullLabel` and
`metadata.fullSubtitle`. Edge evidence, confidence, and host attributes remain available under
edge metadata and are returned by `lineage-edge-click`.

## Root neighborhood fit

For bounded subgraphs, start with the root and its direct neighbors at a readable scale:

```tsx
const rootNeighborhood = getRootNeighborhoodNodeIds(domainGraph);

<LineageViewerCanvas
  data={toViewerGraph(domainGraph, adapterOptions)}
  options={{ direction: "LR", fitOnLoad: false }}
  initialFit={rootNeighborhood}
  initialFitOptions={{ padding: 48, maxScale: 1 }}
/>;
```

The host can keep its own controls and call `fitView`, `fitNodes`, `zoomBy`, and focus methods
through the component ref.

## Read-only host reference

Run the [standalone React example](../examples/production-host-min/README.md). The synthetic `fetchSubgraph(rootId, depth)` in [subgraph.ts](../examples/production-host-min/src/subgraph.ts) returns `rootId`, `depth`, `truncated`, domain nodes and domain edges. At depth one the orders neighborhood contains two assets. At depth two it also contains the report. The host shows the scope before the viewer and fits the root and its immediate neighbors after loading. Replace that function with your own data source and preserve the response boundary.

The adapter maps node kinds and keeps supplied evidence in edge metadata. The example promotes its own aggregate expression to the viewer's expression field. Its own toolbar searches with the element returned by the React ref. It consumes node, field and relationship payloads for details and navigation. The workbench's optional styles and its path-summary presentation remain host code. For direction, field identity and counting rules see [Interactions](./interactions.md#host-analysis-and-search).

## DAP and other large-graph hosts

Start wide datasets with related fields and enable semantic zoom on the viewer element. Search still covers the loaded graph. Attach your own inspector to the existing selection and relation events. The React reference exposes the density selector beside its host-owned depth selector. Its `fetchSubgraph` fixture returns a bounded slice of synthetic data. Keep authorization, remote requests, truncation flags and stale-response handling in the host.

```ts
viewer.setOptions({ fieldDensity: "related", semanticZoom: true });
viewer.setData(loadedGraph);
viewer.setLineageScope({ nodeId: rootId, direction: "downstream", depth: 2 });
```

For a MiniMap, read `getSceneOverview()` initially and on `lineage-scene-change`. Draw one rectangle per node or batch the rectangles into one path. On `lineage-viewport-change`, use the event detail and viewer dimensions. The frame origin is `(-translateX / scale, -translateY / scale)` and its size is `(clientWidth / scale, clientHeight / scale)`. Convert map pointer coordinates into scene units using the map's inverse screen matrix and call `centerViewport(x, y)`. Remove host subscriptions when unmounting. [Workbench implementation](../site/src/workbench-minimap.ts)

Report the server's loaded subset separately from the current visible subset. Use the local scope for interactive exploration of an existing response. Size the requested response from a benchmark of your own field widths, join density, device and viewport. [Measured workloads and integration limits](./evidence/large-graph/README.md)

Hosts can style visible edge paths through CSS shadow parts. Supply a lowercase
identifier in `edge.metadata.styleToken`, for example `planned`, then select
`lineage-viewer::part(edge-planned)` to set stroke or dash pattern. Each visible
path also exposes the base part `edge`. Pointer hit areas retain their own style.

In 1.3.1, the following host rule gives planned dependencies a dashed purple line in the viewer and exported images:

```css
lineage-viewer::part(edge-planned) {
  stroke: #8c3eb8;
  stroke-dasharray: 8 4;
}
```
