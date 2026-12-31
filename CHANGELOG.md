# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.6.0] - 2026-12-31

### Added

- Enable `edgeRouting: "orthogonal"` to separate incoming and outgoing table ports, route adjacent ranks through rounded lanes and reserve room for arrowheads in all four directions. The default curve layout is unchanged. [#37](https://github.com/0verme/lineage-viewer/issues/37)
- Hover a card in orthogonal mode to see its direct connections. Leaving restores the existing trace and inspection. Export and selection remain independent of the hover preview.

## [1.5.0] - 2026-12-30

### Added

- Center ranks within each connected component with `nodeAlignment: "center"`. Display circular ports on routed table edges with `portStyle: "circle"`.
- Customize card context, icons, colors, badges and emphasis with `nodeRenderer`. Set wire colors, widths and dashes with `edgeStyle`. The [portal example](./examples/appearance/) uses these options with table and field views, selection and SVG export.
- Trace physical source fields through nonrecursive CTEs, positional `UNION` and `UNION ALL`, window functions and predicates in the SQLGlot adapter. Inspect indirect inputs in field metadata or draw them with `include_dependencies=True` or `--include-dependencies`. The running balance example combines orders and refunds in a windowed sum.
- Filter SQLGlot field connections by role in demos and the JSON Playground. Inspect SQL expressions, CTE steps and UNION branches on fields and connections. Explore indirect dependencies from metadata without changing the input JSON.
- Fold layers in the workbench from 80 assets onward. At 1,000 assets, start with all layers folded. Reveal batches or whole layers, search hidden fields and return from a local trace to the previous folds.
- Explore a 10,000-asset retail warehouse on demand in demos and the JSON Playground. The Playground now accepts JSON files up to 16 MiB.
- Batch large SVG overviews and mount detailed elements near the viewport when zoomed in. Full-scene exports retain offscreen detail. [10,000-node benchmark](./docs/evidence/warehouse-10k/README.md)

### Fixed

- Keep the focused field in place when expanding or collapsing a wide table or changing field density.
- Trace upstream and downstream independently in the workbench and gallery. Embedded viewers can opt in with `directedTrace: true` and `highlightMode: "both"`. Use `connected` to include shared inputs and sibling branches.
- Route direct dependencies around intermediate cards in all four layout directions. Keep field ports, pointer targets, focus, animation and exported paths aligned.
- Report unsupported SQL scopes, ambiguous or duplicate outputs and unsupported row counts through `SqlGlotAdapterError`. The CLI exits with status 2 and preserves the previous output file.
- Avoid sorting the entire ready queue after each insertion when ranking wide graphs.

## [1.4.0] - 2026-12-02

- Embed the Workbench MiniMap using `mountMiniMap` from `lineage-viewer/minimap`. Hosts control placement, disclosure, focus, translated labels and theme. The panel follows the current scene and camera and supports pointer and keyboard navigation. [#29](https://github.com/0verme/lineage-viewer/issues/29)
- Inspect a visible relation and its label by stable ID with `inspectEdgeById(id)`. Pass `null` to clear it. Use `focusEdgeById(id)` to center its routed midpoint. Both methods are available on the custom element and React handle. [#26](https://github.com/0verme/lineage-viewer/issues/26)
- Preserve distinct relation IDs even with identical endpoints, type and label. Parallel relations use separate ports for the visible stroke, pointer target and export. Hosts persisting a relation should store `edge.id`; `edgeKey` is an opaque rendering key. [#27](https://github.com/0verme/lineage-viewer/issues/27)
- Fit large scenes on small canvases below 0.1× and continue zooming from the fitted scale. Padding adapts to the available size. [#28](https://github.com/0verme/lineage-viewer/issues/28)

## [1.3.1] - 2026-12-02

- Expose optional CSS shadow parts for lineage edge variants. Each visible edge has an `edge` part, and a valid `metadata.styleToken` adds a variant such as `edge-planned`. [PR #22](https://github.com/0verme/lineage-viewer/pull/22)
- Support host-defined edge colors and dash patterns in the live viewer and preserve them in standalone SVG and PNG exports.
- Preserve edge hit testing, selection, dependency direction and Magpie flight when styling individual relations.
- Enable DAP lineage reconciliation and governance visualization by styling planned and observed dependencies independently.

## [1.3.0] - 2026-12-02

### Highlights

- Follow a table or column selection through successive hops with the optional Magpie flight animation. Replay a trace, stop it, or use static highlighting with reduced motion. [Try the flight demo](https://lineage.overme.cn/demo.html?id=lineage-flow&lang=en)
- Read asset types, business status, column names and data types on light or dark cards. Select a connection to inspect its endpoints and expression. SVG hit testing distinguishes a click from a pan.
- Search by name, ID or field type in the bilingual Lineage Workbench. The gallery and JSON Playground share the inspector, path summaries and viewport controls. [Open the Playground](https://lineage.overme.cn/playground.html?lang=en)
- Explore a wide table without mounting every field row. Choose field density, zoom between detail levels, bound upstream or downstream analysis by depth, and drag the MiniMap to another neighborhood. Flight has a nine-second budget and falls back to static highlighting. [240-asset warehouse](https://lineage.overme.cn/demo.html?id=large-graph&lang=en) · [200-column revenue model](https://lineage.overme.cn/demo.html?id=wide-revenue&lang=en)
- Save the viewport, current scene or bounded lineage as a standalone SVG or a 1×–3× PNG. Exports retain field ports, selection, labels and host palette. The host controls the download. [Export guide](https://github.com/0verme/lineage-viewer/blob/v1.3.0/docs/export.md)

### Installation and integration

For the 1.3.0 release, install the core for Vanilla, Vue 3 or a TypeScript host:

```sh
npm install lineage-viewer@1.3.0
```

```js
import "lineage-viewer/define";

const viewer = document.querySelector("lineage-viewer");
viewer.data = { nodes: [{ id: "orders", label: "Orders" }], edges: [] };
```

React hosts can use the lifecycle wrapper and map their domain graph with the optional adapter. Install the three together in an existing React 18.3 or 19 app:

```sh
npm install lineage-viewer@1.3.0 @lineage-viewer/domain-adapter@1.3.0 @lineage-viewer/react@1.3.0
```

The production host example demonstrates callbacks, bounded loading and root-neighborhood fit. The Web Component has no runtime graph-library or framework dependencies. [React host](https://github.com/0verme/lineage-viewer/tree/v1.3.0/examples/production-host-min) · [Vue integration](https://github.com/0verme/lineage-viewer/tree/v1.3.0/examples/vue)

### Upgrading from 0.1.0-alpha.2

Existing graph inputs, registration paths and selection APIs remain available. Update exhaustive event-name switches and refresh visual snapshots for the refined cards and typography. Resolve the wrapper and core to one installation. Motion, semantic zoom and field folding remain opt-in. Browser regressions cover Chromium and include WebKit and Firefox image export.

### Limits and licensing

Traversal and export cover the loaded data. Large scenes can occupy the browser main thread. PNG export is capped at 8,192 pixels per side and 16,777,216 pixels overall. SVG text uses locally available fonts. The package is Apache-2.0. Each tarball includes the MIT notice for the adapted Magpie flight artwork and motion, copyright 2026 yetone. [NOTICE](https://github.com/0verme/lineage-viewer/blob/v1.3.0/NOTICE)

### 中文摘要

可在表或字段上播放喜鹊逐跳追溯，通过工作台搜索、查看映射表达式，并用字段折叠、局部上下游和小地图分析大图。当前视口、场景和局部血缘均可导出 SVG 或 PNG。原生页面和 Vue 3 直接使用 Web Component，React 可按需安装封装和领域适配器。升级时请检查事件枚举和截图基线。[在线演示](https://lineage.overme.cn/)

## [1.1.0] - 2026-07-25

### Added

- Framework-neutral domain graph adapter with configurable node, edge, and label mapping.
- Optional React canvas package for lifecycle, events, viewport fitting, and imperative controls.
- Production integration guidance for private registries and read-only enterprise hosts.

## [1.0.0] - 2026-07-23

### Added

- Independent SQLGlot Adapter package and CLI for SELECT, JOIN, alias, scalar transform, and
  aggregate column lineage.
- Runnable SQL-to-lineage browser example backed by generated Adapter JSON.
- Dependency-free OpenLineage Adapter package and CLI for RunEvent jobs, datasets, schema fields,
  and column lineage facets.
- Runnable OpenLineage-event browser example backed by generated Adapter JSON.

### Changed

- Declared the public viewer API stable under Semantic Versioning.
- Added contributor guidance, private security reporting instructions, and GitHub issue templates.

## [0.1.0-alpha.2] - 2026-07-19

### Added

- Product-focused table, column, and transformation showcases on the demo homepage.
- Field-level demo screenshots and richer field transformation details.
- npm discovery keywords and verified package-consumer installation.

### Changed

- Reworked the English and Chinese README introductions around the framework-free,
  embeddable Web Component positioning.

## [0.1.0-alpha.1] - 2026-07-11

### Added

- GitHub Actions CI, npm trusted-publishing release preparation, and GitHub Pages deployment workflows.
- Release validation helpers for version tags, npm dist-tags, changelog extraction, and workflow configuration.
- Release and deployment documentation.
