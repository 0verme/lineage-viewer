# Minimal production host

This standalone Vite + React example shows the public package path:

```text
host domain graph -> toViewerGraph -> LineageViewerCanvas -> host detail panel
```

All graph names, fields, and transform evidence are synthetic. This is not a metadata backend and
does not make network requests.

## Run

Requires Node.js `>=22.13.0`. While 1.3.0 is a candidate, install the three tarballs together in this example directory using the [host install instructions](../../docs/production-integration.md), then run `npm run dev`. After public release:

```sh
npm install
npm run dev
```

Open the local Vite URL, then select a node, field, or edge to update the detail panel. In a real
host, replace `fetchSubgraph` with the host's subgraph fetch and keep the adapter mapping, canvas,
and event callbacks at the UI boundary.

## Explore the synthetic subgraph

Use the depth selector to compare a truncated neighborhood with the full three-asset fixture. Search for `amount_cents`, inspect the aggregate wire, open its evidence, and use **Root neighborhood** to return. Append `?lang=zh-CN` for Chinese. The example follows the system color scheme.

`src/subgraph.ts` owns `fetchSubgraph(rootId, depth)`. Replace that function when wiring a service. The returned root, requested depth and truncation flag stay in the host. Domain nodes and edges go through the adapter. The React ref delegates search, selection, focus and fit to the element. Within the repository, `npm run dev` also serves this example at `/examples/production-host-min/`.

The field density selector operates on the current response. Changing it preserves the host depth and truncation flag. The large-graph APIs in this checkout are available when the example uses matching workspace or packed builds.

## Export

Use the toolbar’s Export SVG button to save the current host-loaded subgraph. It calls `exportSvg` on the public React ref’s element. A partial server response remains a partial data set in the image.
