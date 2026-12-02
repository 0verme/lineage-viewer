// Rebuild the static thumbnails from the same localized data and component as the gallery.
import { spawnSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const server = await createServer({ server: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
await server.listen();
const origin = server.resolvedUrls.local[0];
try {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 720, height: 300 },
      colorScheme: "light",
      reducedMotion: "reduce",
    });
    await page.goto(new URL("tests/e2e/fixtures/smoke.html", origin).href);
    await page.evaluate(async () => {
      await import("/src/define.ts");
      globalThis.document.body.style.margin = "0";
    });
    for (const language of ["zh-CN", "en"]) {
      const demos = await page.evaluate(async (locale) => {
        globalThis.document.documentElement.lang = locale;
        const { getLocalizedDemoData } = await import("/site/src/demo-registry.ts");
        return getLocalizedDemoData(locale);
      }, language);
      const directory = resolve("site/previews", language);
      await mkdir(directory, { recursive: true });
      for (const demo of demos) {
        await page.evaluate(async ({ graph, viewerOptions }) => {
          const doc = globalThis.document;
          const viewer = doc.createElement("lineage-viewer");
          viewer.style.cssText = "width:720px; height:300px";
          viewer.setOptions({ ...viewerOptions, flowAnimation: "off" });
          viewer.data = graph;
          doc.body.replaceChildren(viewer);
          // ResizeObserver establishes the viewport before fitting a detail view.
          await doc.fonts.ready;
          await new Promise((done) =>
            doc.defaultView.requestAnimationFrame(() =>
              doc.defaultView.requestAnimationFrame(done),
            ),
          );
          const mapping = graph.edges.find((edge) => edge.sourceField && edge.targetField);
          if (mapping) viewer.selectField(mapping.source, mapping.sourceField);
          // On the warehouse and stress examples show the central neighborhood at a
          // readable scale. Small graphs fit in full, including labels and ports.
          viewer.fitNodes(
            graph.nodes.map((node) => node.id),
            {
              minScale: graph.nodes.length > 12 ? 0.72 : 0.1,
              maxScale: 1.2,
              padding: 18,
            },
          );
        }, demo);
        await page
          .locator("lineage-viewer")
          .screenshot({ path: resolve(directory, demo.id + ".png") });
      }
    }
    await page.setViewportSize({ width: 1440, height: 1024 });
    for (const [language, image] of [
      ["zh-CN", "demo-gallery.png"],
      ["en", "demo-gallery.en.png"],
    ]) {
      await page.goto(new URL("site/?lang=" + language, origin).href);
      await page.locator("lineage-viewer .node").first().waitFor();
      await page.evaluate(async () => {
        const doc = globalThis.document;
        await doc.fonts.ready;
        await Promise.all(
          Array.from(doc.images)
            .filter((img) => img.getBoundingClientRect().top < globalThis.innerHeight)
            .map((img) => img.decode()),
        );
      });
      await page.screenshot({ path: resolve("docs/assets", image) });
    }
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}

// Preserve the existing documented field-level screenshot and its selection assertions.
const result = spawnSync(
  process.execPath,
  [resolve("node_modules/playwright/cli.js"), "test", "tests/e2e/gallery-screenshot.spec.ts"],
  { stdio: "inherit", env: { ...process.env, GALLERY_SCREENSHOT: "1" } },
);
process.exitCode = result.status ?? 1;
