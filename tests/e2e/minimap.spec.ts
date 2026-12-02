import { expect, test, type Page } from "@playwright/test";

async function frameError(page: Page) {
  return page.evaluate(() => {
    const { viewer, map } = window.miniMapFixture.primary;
    const frame = map.element.shadowRoot!.querySelector<SVGRectElement>(".map-frame")!;
    const { scale, translateX, translateY } = viewer.getViewportTransform()!;
    // Camera translations are in the viewer SVG’s viewBox units (before CSS scaling).
    const canvas = viewer.shadowRoot!.querySelector("svg")!.viewBox.baseVal;
    return Math.max(
      Math.abs(Number(frame.getAttribute("x")) + translateX / scale),
      Math.abs(Number(frame.getAttribute("y")) + translateY / scale),
      Math.abs(Number(frame.getAttribute("width")) - canvas.width / scale),
      Math.abs(Number(frame.getAttribute("height")) - canvas.height / scale),
    );
  });
}

test("tracks camera and scope, centers a click and preserves the frame's drag offset", async ({
  page,
}) => {
  await page.goto("/tests/e2e/fixtures/minimap.html");
  const panel = page.locator("#primary");
  const frame = panel.locator(".map-frame");
  await expect(frame).toBeVisible();
  const otherFrame = page.locator("#secondary .map-frame");
  const otherX = await otherFrame.getAttribute("x");
  await page.evaluate(() => window.miniMapFixture.primary.viewer.zoomBy(3));
  const points = await frame.evaluate((rect: SVGRectElement) => {
    const box = rect.getBBox();
    const matrix = rect.getScreenCTM()!;
    // Grab the frame away from its center, drag 50 scene units.
    const start = new DOMPoint(box.x + box.width * 0.3, box.y + box.height / 2).matrixTransform(
      matrix,
    );
    return { x: start.x, y: start.y, dx: 50 * matrix.a, left: Number(rect.getAttribute("x")) };
  });
  await page.mouse.move(points.x, points.y);
  await page.mouse.down();
  await page.mouse.move(points.x + points.dx, points.y, { steps: 5 });
  await page.mouse.up();
  // Mouse input is quantized to screen pixels.
  expect(Math.abs(Number(await frame.getAttribute("x")) - points.left - 50)).toBeLessThan(
    50 / points.dx + 1,
  );
  expect(await frameError(page)).toBeLessThan(1e-6);
  const target = await panel.locator("svg[role=application]").evaluate((svg: SVGSVGElement) => {
    const matrix = svg.getScreenCTM()!;
    const screen = new DOMPoint(40, 40).matrixTransform(matrix);
    return { x: Math.round(screen.x), y: Math.round(screen.y), tolerance: 1 / matrix.a };
  });
  await page.mouse.click(target.x, target.y);
  const center = await frame.evaluate((rect: SVGRectElement) => {
    const { x, y, width, height } = rect.getBBox();
    return { x: x + width / 2, y: y + height / 2 };
  });
  expect(Math.abs(center.x - 40)).toBeLessThan(target.tolerance);
  expect(Math.abs(center.y - 40)).toBeLessThan(target.tolerance);
  const dots = panel.locator(".map-nodes");
  const full = await dots.getAttribute("d");
  await page.evaluate(() => {
    const { map, viewer } = window.miniMapFixture.primary;
    map.setOpen(false);
    viewer.setLineageScope({ nodeId: "b", direction: "downstream", depth: 1 });
    map.setOpen(true);
  });
  expect((await dots.getAttribute("d"))?.match(/M/g)).toHaveLength(2);
  expect(await frameError(page)).toBeLessThan(1e-6);
  await page.evaluate(() => {
    const { viewer } = window.miniMapFixture.primary;
    viewer.setLineageScope(null);
    viewer.style.width = "310.5px";
    viewer.style.padding = "4px 10px";
  });
  await expect(dots).toHaveAttribute("d", full!);
  await expect.poll(() => frameError(page)).toBeLessThan(1e-6);
  await page.evaluate(() => window.miniMapFixture.primary.viewer.setData(null));
  await expect(frame).toBeHidden();
  await expect(dots).toHaveAttribute("d", "");
  expect(await otherFrame.getAttribute("x")).toBe(otherX);
});

test("host controls, keyboard, labels, theme and teardown stay local to each mount", async ({
  page,
}) => {
  await page.goto("/tests/e2e/fixtures/minimap.html");
  const panel = page.locator("#primary");
  const svg = panel.getByRole("application", { name: "导航图" });
  await expect(svg).toHaveAccessibleDescription("方向键平移");
  await expect(panel.locator(".map-frame")).toHaveCSS("stroke", "rgb(150, 52, 237)");
  const transform = () =>
    page.evaluate(() => window.miniMapFixture.primary.viewer.getViewportTransform()!);
  const other = await page.locator("#secondary .map-frame").getAttribute("x");
  await page.evaluate(() => window.miniMapFixture.primary.map.focus());
  await expect(svg).toBeFocused();
  const start = await transform();
  await svg.press("ArrowRight");
  expect((await transform()).translateX).toBeCloseTo(start.translateX - 90);
  await svg.press("+");
  expect((await transform()).scale).toBeCloseTo(start.scale * 1.25);
  await svg.press("-");
  expect((await transform()).scale).toBeCloseTo(start.scale);
  await svg.press("Home");
  expect(await transform()).toEqual(start);
  await svg.press("Escape");
  const summary = panel.locator("summary");
  await expect(summary).toBeFocused();
  await expect(panel).toHaveAttribute("data-open", "false");
  await summary.press("Enter");
  await expect(svg).toBeVisible();
  await page.evaluate(() =>
    window.miniMapFixture.primary.map.setLabels({ title: "Updated overview" }),
  );
  await expect(summary).toHaveText("Updated overview");
  await expect(
    panel.getByRole("application", { name: "Updated overview" }),
  ).toHaveAccessibleDescription("方向键平移");
  const stale = await page.evaluate(() => {
    const { viewer, map } = window.miniMapFixture.primary;
    const oldFrame = map.element.shadowRoot!.querySelector(".map-frame")!;
    const before = oldFrame.getAttribute("width");
    map.destroy();
    map.destroy();
    viewer.zoomBy(2);
    return oldFrame.getAttribute("width") === before;
  });
  expect(stale).toBe(true);
  await expect(summary).toHaveCount(0);
  await expect(panel.getByText("Host content")).toBeVisible();
  expect(await page.locator("#secondary .map-frame").getAttribute("x")).toBe(other);
  await page.locator("#secondary").getByRole("application").press("Escape");
  await expect(page.locator("#secondary")).toHaveAttribute("data-open", "false");
});

test("narrow screens collapse on mount and resize, with manual reopening and host opt-out", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/tests/e2e/fixtures/minimap.html");
  const first = page.locator("#primary");
  const map = first.locator("svg[role=application]");
  await expect(first.locator("summary")).toBeVisible();
  await expect(map).toBeHidden();
  await expect(page.locator("#secondary").getByRole("application")).toBeVisible();
  await first.locator("summary").press("Space");
  await expect(map).toBeVisible();
  await page.setViewportSize({ width: 900, height: 800 });
  await page.reload();
  await expect(map).toBeVisible();
  await page.setViewportSize({ width: 760, height: 800 });
  await expect(map).toBeHidden();
  await expect(page.locator("#secondary").getByRole("application")).toBeVisible();
});
