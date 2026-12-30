# 10,000-node rendering benchmark

The same [Chromium harness](../../../scripts/benchmark-10k.mjs) loads each production build directly into a fresh page. It exercises the embedded viewer without workbench folding. All 10,000 nodes, their 10,000 fields and 10,800 field mappings participate in normalization, layout and search. The harness checks the graph size, ten ranks, unique last-layer search result, field centering at 1× or higher, and the physical card at the pan destination.

## Measurements

Each cell is the median of three runs per build on Apple M6, headless Chromium 149.0.7827.55, 1440 × 900 CSS pixels, device scale 1. Input generation and module loading happen before timing. Raw samples are in [P2](./p2.jsonl) and [P3](./p3.jsonl).

| Metric                                            | P2 · `e1a4f08` |      P3 |
| ------------------------------------------------- | -------------: | ------: |
| Synchronous `setData`                             |       170.8 ms | 49.4 ms |
| From `setData` start through two animation frames |       480.6 ms | 54.4 ms |
| Search only                                       |        16.2 ms |  6.5 ms |
| Search, clear, select, focus and wait two frames  |     1,074.2 ms | 33.8 ms |
| Frame interval while panning, p50                 |        51.3 ms | 12.3 ms |
| Frame interval while panning, p95                 |        60.6 ms | 27.3 ms |
| Shadow DOM elements at fit                        |        171,614 |      57 |
| Shadow DOM elements after field focus             |        171,614 |     893 |

Frame intervals cover 30 successive row-to-row moves per run. The two-frame measurements include rendering opportunities and browser scheduling. They are neither GPU completion times nor a frame rate guarantee. CPU load, card widths, field counts, topology and browser affect results.

## Reproduce

Run the following after installing the repository's development dependencies and Playwright Chromium. To compare another version, pass its built distribution directory to the same script.

```sh
npm run build
node scripts/benchmark-10k.mjs dist 3
node scripts/benchmark-10k.mjs /path/to/previous/dist 3
```

## Rendering and interaction

- The embedded viewer keeps the entire scene in memory. At 1,000 nodes, it indexes card bounds and wire corridors along the longest axis. A margin around the viewport lets short pans reuse the mounted objects.
- At low zoom, a window containing more than 480 cards can draw compound SVG paths. Clicking a card zooms to the corresponding asset. Selection, trace and search colors remain visible. Zoom in to inspect fields and individual edges.
- When more than 768 candidate wires cross the detailed window, they draw in batches while cards retain their full detail. The viewer tests individual paths on click and draws the inspected connection separately. Dense batches omit per-wire labels, markers, hover and animation. Trace locally to see the detailed links.
- A viewport export captures the current level of detail. A scene or local export reconstructs detailed cards and edges in bounded batches. A large SVG still takes time and memory to serialize, and PNG pixel limits still apply.

The separate workbench demo at `/site/demo.html?id=warehouse-10k` uses 10,000 retail assets and 12,000 relationships. It opens on ten folded layers. Expand one layer, search for `paid_cents`, then return to the previous folds. The workbench keeps the source JSON locally and projects the requested assets and physical trace from it. No remote fetch or server pagination is involved.
