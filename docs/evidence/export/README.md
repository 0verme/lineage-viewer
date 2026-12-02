# Image export acceptance · 2026-12-02

The selected `fct_payments.amount_usd` field, its input and its aggregate output are visible in both downloads. Open the SVG by itself or inspect the PNG at 100%. The screenshots and recording were captured in Playwright. The files were saved through the Workbench download control.

[Standalone SVG (748 × 404)](./field-lineage.svg) · [PNG (1496 × 808)](./field-lineage@2x.png) · [Export walkthrough (WebM)](./walkthrough.webm)

![Workbench with selected amount field](./workbench.png)

![Download settings](./export-dialog.png)

## Browser matrix

| Engine                 | Environment                                     | Acceptance                                                                                                                   |
| ---------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Chromium 149.0.7827.55 | macOS arm64                                     | Seven export scenarios, existing interaction and site suites, actual toolbar downloads and packed consumers                  |
| WebKit 26.5            | macOS arm64                                     | Seven export scenarios, independent SVG and narrow dark Playground dialog                                                    |
| Firefox 151.0          | Linux arm64, Playwright v1.61.1 Noble container | Seven export scenarios and an independent SVG. Native macOS headless Firefox did not initialize its compositor on this host. |

[WebKit SVG screenshot](./standalone-webkit.png) · [Firefox SVG screenshot](./standalone-firefox.png) · [390 px dark dialog](./mobile-webkit.png)

- Reopened each four-direction vector fixture as a separate SVG document. Checked field text, ellipsis, card bounds, original path coordinates and marker resolution. Decoded PNG pixels at the canvas corner, card, selected row and highlighted edge. The fixture combines CJK, ASCII punctuation, digits, long names/types, custom color tokens and dark cards.
- Exported table, column, mixed, transformation, fan-in, fan-out and cyclic projections. Compared every exported path with the visible scene and decoded image dimensions. Exported a 240-node graph, an expanded 200-field card, and local upstream and downstream projections. Tested far-detail viewport vs. full-detail scene, related and collapsed modes, offscreen text exclusion, and preserving pan, zoom and selection.
- Exercised both host surfaces at 1440, 1920, 2560 and 390 px across the export and Workbench suites. Verified actual download names, dimensions, success feedback and keyboard focus restoration. Existing Workbench tests combine both locales and themes at every width.
- Rejected concurrent PNGs on the same instance. Replaced data and destroyed the viewer during PNG encoding. Verified another viewer could export independently. Injected decode and encode failures, retried, and counted outstanding URLs and temporary DOM.
- On all three engines, decoded 8192 × 32, 32 × 8192 and 4096 × 4096 PNGs. Requests at 8193 × 32, 32 × 8193 and 4097 × 4096 were rejected with zero canvas contexts allocated. These limits are component policy, tested on desktop engines; constrained devices can still fail below them.

## Timings and image sizes

Chromium, 1440 × 1024 CSS-pixel window, synthetic gallery data, default host density except for the explicitly expanded wide table. Each timing is the median of three consecutive calls. PNG total includes the vector pass, image decoding, drawing and encoding. Encode measures the `toBlob` call through its callback. SVG bytes refer to a 1× vector regardless of the requested PNG scale.

| Fixture / range          | PNG scale | Requested PNG px | SVG ms | PNG total ms | Encode ms | SVG bytes |  PNG bytes | RGBA MiB¹ |
| ------------------------ | --------: | ---------------- | -----: | -----------: | --------: | --------: | ---------: | --------: |
| column-transform / scene |        1× | 748 × 404        |    2.3 |          6.4 |       1.5 |    16,455 |     51,635 |       1.2 |
| column-transform / scene |        2× | 1496 × 808       |    3.6 |         13.4 |       4.5 |    16,455 |    128,242 |       4.6 |
| column-transform / scene |        3× | 2244 × 1212      |    4.5 |         16.6 |       8.1 |    16,455 |    212,713 |      10.4 |
| wide-revenue / scene     |        1× | 1008 × 6036      |   31.5 |         68.0 |      29.4 |   212,189 |    981,601 |      23.2 |
| large-graph / scene      |        1× | 2520 × 2784      |   23.8 |         72.3 |      19.9 |   358,995 |    631,883 |      26.8 |
| large-graph / scene      |        3× | 7560 × 8352      |   18.5 |          0.4 |         — |   358,995 | size error |       0.0 |
| large-graph / viewport   |        2× | 2180 × 1576      |   19.5 |         42.7 |      14.4 |   186,302 |    478,157 |      13.1 |
| chain-1000 / scene       |        1× | 252000 × 144     |   45.2 |          0.5 |         — |   861,007 | size error |       0.0 |

¹ Size of one uncompressed output pixel buffer, not peak process memory. The encoder and decoded source can allocate additional native buffers. After each three-call series the instrumented exporters retained zero live object URLs, zero pixels on the observed encoding canvases and zero extra shadow-root children. This measures owned resources, not browser garbage-collection timing. The 1,000-node case is a synthetic single chain.

[Chromium samples](./chromium.jsonl) · [WebKit samples](./webkit.jsonl) · [Firefox samples](./firefox.jsonl)

Run the Vite dev server and pass its origin to `node scripts/benchmark-export.mjs http://127.0.0.1:4173 chromium`. Use `webkit` or `firefox` as the last argument for the other engines. Run `npm run test:e2e` for the regression suite. The two pre-existing screenshot-only cases were also enabled in a temporary output directory during this audit.

## Package consumers

| Local 1.1.0 tarball            | Files | Packed bytes |
| ------------------------------ | ----: | -----------: |
| lineage-viewer                 |   142 |      746,733 |
| @lineage-viewer/domain-adapter |     8 |        8,462 |
| @lineage-viewer/react          |     8 |        8,286 |

A clean Vanilla consumer decoded the packed core's 2× PNG. A Vite TypeScript consumer compiled and built. A separate React consumer installed all three tarballs, selected an adapted asset and read both asset titles from an exported SVG via its typed ref. An additional Vue 3.5.46 app installed the packed core and exported through a mounted template ref. Its built preview returned the title “Vue orders” and decoded a 504 × 288 PNG. [Release checklist and migration notes](../../release-readiness.md)
