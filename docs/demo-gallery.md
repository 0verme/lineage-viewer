# Demo Gallery

The public Gallery is a static, framework-free showcase for the real `<lineage-viewer>` Web Component. It is separate from `examples/vanilla/`, which remains the minimal integration example.

## Language

The Demo site defaults to Simplified Chinese. Use the `中文 | English` control in the upper-right corner to switch languages; the selection is saved in local storage. Direct links can explicitly select a language with `?lang=zh-CN` or `?lang=en` (for example, `demo.html?id=basic&lang=en`).

## Scenarios

The default featured graph shows the order amount's downstream path. **Play trace** runs one pass. Switching examples creates a fresh viewer with the selected registry entry's options. The library provides one lazy-loaded real graph thumbnail per example in the visitor's language.

| Category          | Registered examples                                                                     |
| ----------------- | --------------------------------------------------------------------------------------- |
| Tables            | Simple pipeline, fan-in join, fan-out marts, warehouse layers                           |
| Fields and motion | Basic column lineage, column transformations, Lineage Flow, mixed lineage, wide revenue |
| Graph layouts     | Cycles, disconnected components, the deterministic 240-node graph                       |

The `lineage-flow` demo opens on the order amount field. Trace it through sales and refunds to dashboard revenue, or choose the dashboard field and trace upstream. Use **Motion style** to compare Magpie and Classic particle, and **Replay trace** to repeat the selected traversal. The animation toggle also works with the current selection. [Watch the downstream and upstream passes](./assets/lineage-flow/flight.webm).

## Interaction

Each stable URL has the form `demo.html?id=<demo-id>`. Each case opens in the full-width Lineage Workbench. Search assets and fields, choose the traversal direction, then select a wire to inspect its endpoints and expression. All cases have the same fit, reset, selection, projection and motion controls. It also shows safe node details, bounded in-memory event history, public diagnostics, and formatted read-only JSON with Clipboard API feedback. Unknown IDs show a static Not Found page.

## Development and deployment

Run `npm run build:site` to produce `site-dist/`, then `npm run preview:site` to inspect it. Vite uses a relative asset base so the generated multi-page site works under a custom domain and `demo.html` refreshes without an SPA fallback. `.github/workflows/cloudflare.yml` builds the site and deploys it as Cloudflare Workers Static Assets on `main` pushes and manual dispatch.

Run `npm run screenshot:gallery` after changing card geometry, the registry or gallery presentation. It opens Chromium, regenerates both languages in `site/previews/` and updates the documented gallery and column-lineage screenshots. Vite includes the resulting images as hashed static assets. [Website presentation and themes](./design.md)

## Standalone column lineage examples

The repository also contains source-level examples that run through the Vite development server:

- `examples/column-basic/` for direct field mappings and recursive selection
- `examples/column-transform/` for transform metadata and expressions
- `examples/mixed-lineage/` for view switching, name search, and data-type filtering
- `examples/sqlglot-adapter/` for rendering column lineage generated from SQL by the independent
  Python Adapter
- `examples/openlineage-adapter/` for rendering a job, datasets, and column lineage generated from
  an OpenLineage RunEvent

These examples are intentionally separate from the hosted Gallery registry and use synthetic data only.

## Phase 7 boundary

The Gallery does not edit, parse, import, persist, or encode user JSON. Phase 7 can reuse the registry while keeping editor state separate from the most recently successful render, preserving the prior graph on parse errors and separating parse errors from schema diagnostics.

## Browser evidence

The [before](./assets/workbench/before.png) and [after](./assets/workbench/after.png) images use the English column transformations fixture, 1440 × 1024 viewport and selected `fct_payments.amount_usd` field. [Watch a complete field analysis](./assets/workbench/analysis.webm), from asset search to downstream flight, relationship inspection and upstream navigation.

## Large graph walkthrough

Open `demo.html?id=large-graph` and search for `model_001.net_revenue_30d` by its field name `net_revenue_30d`. Select the first match, switch to related fields, then choose two downstream hops. Replay the magpie, use the MiniMap to locate the next table, expand its fields and return to the full graph. Selecting the asset `model_002` and tracing downstream in mixed view exercises the 48-path fallback. The bilingual `wide-revenue` case has five 200-field commerce models and three reporting views. Both cases use deterministic synthetic data. [Full interaction recording](./evidence/large-graph/walkthrough.webm)

## Downloading the displayed lineage

Open Image export in the Demo toolbar, select SVG or PNG and review the dimensions before downloading. Local scope becomes available when a bounded trace is active. [Scope and background choices](./export.md)
