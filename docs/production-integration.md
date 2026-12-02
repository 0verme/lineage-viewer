# Production host integration

`lineage-viewer` is the rendering kernel. The host remains responsible for lineage collection,
subgraph APIs, pagination or truncation, routing, toolbars, and detail panels.

## Public npm packages

The source at `3fa1218` contains three aligned 1.1.0 packages. At verification on
2026-12-02, the official npm registry returned `0.1.0-alpha.2` for the core's
`latest` tag and 404 for both scoped packages. To use all three from this source
revision, follow the [source build](../README.en.md#quick-start), then run:

```sh
npm pack --workspace=@lineage-viewer/domain-adapter
npm pack --workspace=@lineage-viewer/react
```

Install the core tarball and both workspace tarballs together in the host with
`npm install` and their local paths. For a published release, verify the exact
version of each package before installing from the registry:

```sh
npm view lineage-viewer@1.1.0 version --registry=https://registry.npmjs.org
npm view @lineage-viewer/domain-adapter@1.1.0 version --registry=https://registry.npmjs.org
npm view @lineage-viewer/react@1.1.0 version --registry=https://registry.npmjs.org
```

All three packages follow Semantic Versioning and always share the same release version. Hosts
should upgrade and validate one minor release at a time; breaking schema or element API changes
are reserved for a new major version.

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
