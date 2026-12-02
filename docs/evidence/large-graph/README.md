# Large graph experience

## Use the workbench

Search for `net_revenue_30d` in **Large deterministic graph** and choose the result on `model_001`. Choose **Related fields → Local downstream**. The default depth of two yields three visible assets out of 240. Replay the trace, click or drag the MiniMap, then expand the middle card. **Full loaded graph** restores the original selection. Expanding the card changes full-scene geometry, so the current viewer fits the full graph at this step. An unchanged full scene and host size restore the original viewport exactly. The inspector describes the full loaded dependencies. The status line identifies the current visual scope. [Complete recording](./walkthrough.webm)

The screenshots use the same synthetic revenue warehouse JSON in the real Playground, fullscreen Workbench, fitted viewport and system theme. Five of its eight assets have 200 fields. The others each have five. The baseline renders 1,015 rows. Related fields shows 40. Both show all 42 relationships.

| Browser viewport   | Baseline                    | Related fields            |
| ------------------ | --------------------------- | ------------------------- |
| 1440 × 1024, light | [Before](./before-1440.png) | [After](./after-1440.png) |
| 1920 × 1080, dark  | [Before](./before-1920.png) | [After](./after-1920.png) |
| 2560 × 1440, light | [Before](./before-2560.png) | [After](./after-2560.png) |
| 390 × 844, light   | [Before](./before-390.png)  | [After](./after-390.png)  |

## Baseline and design choices

On commit `3fa1218`, the existing five-page median card benchmark measured 17.6 ms to render 500 assets with no fields. Adding eight fields per asset grew the SVG subtree from 4,612 to 33,612 elements and the synchronous render to 83.4 ms. Ten 100-field tables produced 7,124 elements. Field count dominated initial DOM work even on a small table graph.

The layout also scanned every edge for every singleton component to compute an unused flag. Removing that scan and indexing field positions address CPU work independently of row density. The new renderer projects only the requested rows, reuses existing keyed SVG elements, and skips layout when selection leaves their order intact. Default all-field behavior is measured separately. The MiniMap uses one batched path of node rectangles and one live viewport frame. Panning does not rebuild either scene.

## Fixed-seed Chromium measurements

Seed **20261202**, Chromium **149.0.7827.55**, Apple M6 arm64, 16 GiB RAM, Darwin 27.2.0. Browser viewport 1440 × 1024, viewer 1280 × 800. Each workload runs on a fresh page. These are single-run observations on this machine. The earlier card baseline above uses five-run medians. The JSONL files include isolated normalization and layout, synchronous render, time through two frames, search, selection/highlight, a per-table expand/collapse pair, viewport operations, frame intervals and cumulative animation callback time. [Baseline](./baseline.jsonl) · [Candidate with related fields](./related.jsonl) · [Candidate with all fields](./all.jsonl)

| Fixture         | Edges | Mounted fields, before → related | Shadow DOM elements, before → related | Synchronous first render, ms | Zoom and focus frame interval p95, ms |
| --------------- | ----: | -------------------------------: | ------------------------------------: | ---------------------------: | ------------------------------------: |
| 120 × 8 fields  |   476 |                        960 → 360 |                         8,646 → 4,926 |                     19 → 8.7 |                               7.6 → 7 |
| 200 × 8 fields  |   796 |                      1,600 → 600 |                        14,406 → 8,206 |                   31.4 → 8.7 |                            20.9 → 7.1 |
| 500 × 8 fields  | 1,996 |                    4,000 → 1,500 |                       36,006 → 20,506 |                  82.8 → 19.8 |                            21.3 → 7.3 |
| 1000 × 8 fields | 3,996 |                    8,000 → 3,000 |                       72,006 → 41,006 |                 161.4 → 39.6 |                           34.8 → 14.3 |
| 10 × 100 fields |    36 |                       1,000 → 30 |                           7,166 → 416 |                     13.1 → 2 |                             7.4 → 7.7 |
| 8 × 200 fields  |    28 |                       1,600 → 24 |                          11,334 → 334 |                   20.1 → 1.6 |                             7.6 → 7.8 |

The layered fixtures include three differently mapped field pairs per asset relationship and a table edge. The harness asserts the rendered edge count before each measurement. The viewport burst averages 20 scale/center operations. The frame sample measures a separate 20 frames of viewport motion. Headless RAF cadence and event timings vary with load. Layout measures the layered algorithm in isolation, and the two-frame result also includes browser scheduling and rendering.

For this fixture mix, use related fields to browse **120–500 assets** on desktop. For **1,000 assets / 3,996 edges**, prefer an initial bounded neighborhood when the user knows the root. Related mode still mounts 41,006 DOM elements. Selection rose from 2.2 to 6.5 ms in that stress case, and expanding then collapsing one table took 23.5 ms. Wide tables whose every field participates in a trace will retain more rows. Use collapsed mode or a smaller loaded response on constrained devices. Explicit expansion reflows neighbors, and coincident shared-port curves can overlap until their endpoints are expanded. These results cover the actual tested graph shapes and hardware.

## Motion and cleanup

| Trace                            |                     Before |     Candidate, related mode |
| -------------------------------- | -------------------------: | --------------------------: |
| 11-hop serial                    |                    9.092 s |                     8.643 s |
| 31-hop serial                    |                   25.604 s | Static time-budget fallback |
| 64-way split and join, 128 edges | Static path-limit fallback |  Static path-limit fallback |
| 12-asset cycle, 48 mixed edges   |                   23.785 s |                     8.586 s |

The 9 s budget leaves time to follow an 11-hop trace and the cyclic fixture. The 31-hop trace would require legs under the 420 ms leg cap floor. Narrowing the scope keeps the handoffs visible during local replay. The frame callback drops outstanding carriers at the deadline and reports a budget fallback if a busy browser misses it. Wall time includes scheduling and geometry sampling. Cumulative RAF time measures JavaScript callback execution only. A static fallback schedules zero animation frames.

Each case also replaces the graph four times, destroys and removes the component, and forces Chromium GC via CDP. `gcBefore`, `gcAfterSwitches` and `gcAfterDestroy` are page-wide document, DOM node and listener counters. All related fixtures returned to one document and five listeners after teardown. These observations cover this replacement sequence.

## Reproduce

Start two Vite servers using Node 22.13 or newer, with matching lockfile dependencies and Playwright Chromium. From the candidate checkout:

```sh
git worktree add --detach ../lineage-baseline 3fa1218
(cd ../lineage-baseline && npm ci && npm run dev -- --host 127.0.0.1 --port 4381)
```

In a second terminal run `npm ci` and `npm run dev -- --host 127.0.0.1 --port 4382`. Run the harness from a third terminal:

```sh
npx playwright install chromium
node scripts/benchmark-large.mjs http://127.0.0.1:4381 all
node scripts/benchmark-large.mjs http://127.0.0.1:4382 related
node scripts/benchmark-large.mjs http://127.0.0.1:4382 all
node scripts/capture-large.mjs http://127.0.0.1:4381 http://127.0.0.1:4382
```

The E2E matrix visits each case in English and Chinese, both themes and all four viewport sizes. The large-graph tests also check exact endpoint coordinates in LR, RL, TB and BT, selection retention, zoom without scene replacement, bounded flight, MiniMap dragging and restoration.
