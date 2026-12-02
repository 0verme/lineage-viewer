# JSON Playground

`/playground.html` is a local-only browser page for trying lineage JSON with the public viewer package. It loads a registered sample by default and accepts only a registered `?demo=<id>` URL parameter.

The page pairs a native textarea with an interactive preview, diagnostics, recent events, and the same node, field and relationship inspector as the demos. JSON is parsed with `JSON.parse` after a 350 ms debounce, or immediately with **Run** / Ctrl+Enter / Cmd+Enter. Parse failures are kept separate from viewer schema diagnostics and leave the previous successful graph visible.

Auto-render can be disabled to keep changes unapplied. The toolbar formats, minifies, copies, downloads, clears, resets samples, and imports one local JSON file up to 2 MB. File contents and editor content are never uploaded or persisted: the page does not use localStorage, IndexedDB, cloud storage, or JSON-in-URL sharing.

Run `npm run build:site` to build all static pages, `npm run preview:site` to inspect them, and `npm run screenshot:playground` to refresh the documentation screenshot.

## Preview scope

Search, viewport controls and path statistics operate on the currently applied, normalized graph. The editor validates a candidate using a detached viewer before replacing the preview. A parse error, rejected strict-mode input or an unapplied edit keeps the last successful graph and selection available. The diagnostic panel describes the attempted input. The graph status strip continues to describe the displayed data.

## Graph image download

Use Image export in the Workbench toolbar to capture the last applied graph and its current selection. Use the JSON editor download for the editor buffer, including unapplied changes. [Image options](./export.md)
