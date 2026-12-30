# JSON Playground

`/playground.html` is a local-only browser page for trying lineage JSON with the public viewer package. The `?demo=<id>` parameter selects a built-in sample.

The page pairs a native textarea with an interactive preview, diagnostics, recent events, and the same node, field and relationship inspector as the demos. JSON is parsed with `JSON.parse` after a 350 ms debounce, or immediately with **Render** / Ctrl+Enter / Cmd+Enter. Parse failures are kept separate from viewer schema diagnostics and leave the previous successful graph visible.

Auto-render can be disabled to keep changes unapplied. The toolbar formats, minifies, copies, downloads, clears, resets samples, and imports one local JSON file up to 16 MiB. The page keeps file and editor content in memory without uploading it or saving it to browser storage or URLs.

Run `npm run build:site` to build all static pages, `npm run preview:site` to inspect them, and `npm run screenshot:playground` to refresh the documentation screenshot.

## Explore the 10,000-asset warehouse

Run `npm run dev` and open `/site/playground.html?demo=warehouse-10k&lang=en`. You can also choose **10,000-asset retail warehouse** from the sample list. This example loads only when selected.

1. The workbench offers layer folding at 80 assets and starts fully folded at 1,000. Click a layer card to reveal a batch, or select a layer in the overview and choose **Expand layer**.
2. Search all layers for `paid_cents` and select the field, even if its table is hidden. The local trace follows `orders_0501.paid_cents` through `payments_0501.paid_amount` to `daily_0501.daily_revenue`.
3. Choose **Return to full graph** to restore the earlier folds. Folding and tracing leave the editor JSON unchanged.

## Preview scope

Search, viewport controls and path statistics operate on the currently applied, normalized graph. The editor validates a candidate using a detached viewer before replacing the preview. A parse error, rejected strict-mode input or an unapplied edit keeps the last successful graph and selection available. The diagnostic panel describes the attempted input. The graph status strip continues to describe the displayed data.

## Graph image download

Use **Image export** to capture the applied graph and its current selection. Large overviews batch shapes and omit text and individual edge interactions. Zoom in to inspect specific connections. **Entire current scene** includes offscreen details and preserves folded layers. To export every asset separately, leave local analysis, choose **Expand all** and export the scene as SVG. The JSON editor download includes unapplied changes. [Image options](./export.md) · [10,000-node benchmark](./evidence/warehouse-10k/README.md)
