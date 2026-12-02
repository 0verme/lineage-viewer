import os from "node:os";
import { chromium, webkit, firefox } from "playwright";

const [origin, engine = "chromium"] = process.argv.slice(2);
if (!origin) throw new Error("Pass the origin of the Vite dev server, then a browser engine.");
const browser = await { chromium, webkit, firefox }[engine].launch();
try {
  console.log(
    JSON.stringify({
      engine,
      version: browser.version(),
      platform: os.platform(),
      arch: os.arch(),
      cpu: os.cpus()[0].model,
    }),
  );
  for (const [demo, scope, scale] of [
    ["column-transform", "scene", 1],
    ["column-transform", "scene", 2],
    ["column-transform", "scene", 3],
    ["wide-revenue", "scene", 1],
    ["large-graph", "scene", 1],
    ["large-graph", "scene", 3],
    ["large-graph", "viewport", 2],
    ["chain-1000", "scene", 1],
  ]) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1024 },
      colorScheme: "light",
    });
    const sample = demo === "chain-1000" ? "simple-pipeline" : demo;
    await page.goto(origin + "/site/demo.html?id=" + sample + "&lang=zh-CN");
    await page.locator("lineage-viewer .node").first().waitFor();
    const data = await page.locator("lineage-viewer").evaluate(
      async (viewer, options) => {
        if (options.demo === "wide-revenue") viewer.setNodeFieldDensity("ods_order_events", "all");
        if (options.demo === "chain-1000") {
          const nodes = Array.from({ length: 1000 }, (_, i) => ({
            id: String(i),
            label: "Asset " + i,
          }));
          viewer.setData({
            nodes,
            edges: nodes.slice(1).map((node, i) => ({ source: String(i), target: node.id })),
          });
        }
        const { HTMLCanvasElement, URL, performance } = globalThis;
        const original = HTMLCanvasElement.prototype.toBlob,
          create = URL.createObjectURL.bind(URL),
          revoke = URL.revokeObjectURL.bind(URL);
        const canvases = new Set(),
          urls = new Set();
        let encodeMs = 0;
        HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
          canvases.add(this);
          const start = performance.now();
          original.call(
            this,
            (blob) => {
              encodeMs = performance.now() - start;
              callback(blob);
            },
            ...args,
          );
        };
        URL.createObjectURL = (b) => {
          const u = create(b);
          urls.add(u);
          return u;
        };
        URL.revokeObjectURL = (u) => {
          urls.delete(u);
          revoke(u);
        };
        const temporaryBefore = viewer.shadowRoot.childElementCount;
        const samples = [];
        const size = viewer.getExportSize(options);
        try {
          for (let pass = 0; pass < 3; pass++) {
            const start = performance.now();
            const svg = await viewer.exportSvg(options);
            const middle = performance.now();
            let pngBytes = 0,
              code = null;
            try {
              pngBytes = (await viewer.exportPng(options)).size;
            } catch (e) {
              if (e.code !== "size") throw e;
              code = e.code;
            }
            samples.push({
              svgMs: +(middle - start).toFixed(1),
              svgBytes: svg.size,
              pngTotalMs: +(performance.now() - middle).toFixed(1),
              encodeMs: +encodeMs.toFixed(1),
              pngBytes,
              code,
            });
          }
          return {
            size,
            rgbaBytes: size.withinPngBudget ? 4 * size.width * size.height : 0,
            samples,
            liveBlobUrls: urls.size,
            retainedCanvasPixels: [...canvases].reduce((n, c) => n + c.width * c.height, 0),
            extraShadowChildren: viewer.shadowRoot.childElementCount - temporaryBefore,
          };
        } finally {
          HTMLCanvasElement.prototype.toBlob = original;
          URL.createObjectURL = create;
          URL.revokeObjectURL = revoke;
        }
      },
      { demo, scope, scale },
    );
    console.log(JSON.stringify({ demo, scope, scale, ...data }));
    await page.close();
  }
} finally {
  await browser.close();
}
