/* global document, DOMPoint */
import { chromium, expect } from "@playwright/test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [baseline, after] = process.argv.slice(2);
if (!baseline || !after) throw new Error("Pass baseline and candidate Vite origins.");
const output = "docs/evidence/large-graph";
await mkdir(output, { recursive: true });
const temporary = await mkdtemp(join(tmpdir(), "lineage-video-"));
const browser = await chromium.launch();
try {
  const fixturePage = await browser.newPage();
  await fixturePage.goto(new URL("/site/demo.html?id=wide-revenue&lang=en", after).href);
  await fixturePage.locator("lineage-viewer .node").first().waitFor();
  const fixture = await fixturePage.evaluate(() => document.querySelector("lineage-viewer").data);
  await fixturePage.close();
  for (const [label, origin] of [
    ["before", baseline],
    ["after", after],
  ]) {
    for (const [width, height] of [
      [1440, 1024],
      [1920, 1080],
      [2560, 1440],
      [390, 844],
    ]) {
      const page = await browser.newPage({
        viewport: { width, height },
        colorScheme: width === 1920 ? "dark" : "light",
        reducedMotion: "reduce",
      });
      await page.goto(new URL("/site/playground.html?lang=en", origin).href);
      await page.getByLabel("Auto-render").uncheck();
      await page.getByLabel("Lineage JSON editor").fill(JSON.stringify(fixture));
      await page.getByRole("button", { name: "Render", exact: true }).click();
      const viewer = page.locator("lineage-viewer");
      await expect(viewer.locator(".node")).toHaveCount(fixture.nodes.length);
      if (label === "after") await page.getByLabel("Field density").selectOption("related");
      const wb = page.locator(".workbench");
      // Use the real workbench in full screen so the JSON editor doesn't obscure the mobile comparison.
      await wb.getByRole("button", { name: "Full screen", exact: true }).click();
      await wb.getByRole("button", { name: "Fit view", exact: true }).click();
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: join(output, `${label}-${width}.png`) });
      await page.close();
    }
  }
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1024 },
    recordVideo: { dir: temporary, size: { width: 1440, height: 1024 } },
  });
  const page = await context.newPage();
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  await page.goto(new URL("/site/demo.html?id=large-graph&lang=zh-CN", after).href);
  const viewer = page.locator("lineage-viewer");
  await expect(viewer.locator(".node")).toHaveCount(240);
  await pause(1000);
  const search = page.getByRole("combobox", { name: "搜索资产和字段" });
  await search.pressSequentially("net_revenue_30d", { delay: 70 });
  await pause(800);
  await search.press("Enter");
  await pause(900);
  await page.getByLabel("字段展示").selectOption("related");
  await pause(800);
  await page.getByLabel("分析范围").selectOption("downstream");
  await expect(viewer.locator(".node")).toHaveCount(3);
  await pause(700);
  await page.getByRole("button", { name: "重播追溯路径" }).click();
  await expect(viewer.locator(".flow-flier")).toHaveCount(1);
  await expect(page.locator(".wb-status")).toContainText("播放完成", { timeout: 6000 });
  await pause(600);
  await page.locator(".wb-viewport button").nth(1).click();
  const node = "model_025";
  const point = await page.evaluate((id) => {
    const v = document.querySelector("lineage-viewer");
    const n = v.getSceneOverview().nodes.find((n) => n.id === id);
    const map = document.querySelector(".wb-map svg");
    const p = new DOMPoint(n.x + n.width / 2, n.y + n.height / 2).matrixTransform(
      map.getScreenCTM(),
    );
    return { x: p.x, y: p.y };
  }, node);
  await page.mouse.move(point.x, point.y, { steps: 18 });
  await page.mouse.click(point.x, point.y);
  await pause(900);
  const other = viewer.locator(`.node[data-node-id="${node}"]`);
  await other.locator(".density-toggle").click();
  await expect(other.locator(".field-row")).toHaveCount(5);
  await pause(1200);
  await page.getByLabel("分析范围").selectOption("full");
  await expect(viewer.locator(".node")).toHaveCount(240);
  await pause(750);
  await page.locator(".wb-viewport button").nth(2).click();
  await pause(1400);
  const video = page.video();
  await context.close();
  await video.saveAs(join(output, "walkthrough.webm"));
} finally {
  await browser.close();
  await rm(temporary, { recursive: true, force: true });
}
