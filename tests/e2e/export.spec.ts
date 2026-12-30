import { expect, test } from "@playwright/test";
import type {
  LineageViewerElement,
  LineageExportError,
  ExportBackground,
} from "../../src/index.js";

const demo = "/site/demo.html?id=column-transform&lang=en";
test("standalone vector and decoded raster retain labels, port geometry, colors and static selection", async ({
  page,
  context,
}) => {
  await page.goto(demo);
  const viewer = page.locator("lineage-viewer");
  await expect(viewer.locator(".node").first()).toBeVisible();
  await viewer.evaluate((v: LineageViewerElement) => {
    v.style.setProperty("--lineage-edge-highlight-color", "#dc1e37");
    v.style.setProperty("--lineage-field-highlight-background", "#9ce7ad");
    v.style.setProperty("--lineage-node-background", "#eef1f5");
    v.style.setProperty("--lineage-color-scheme", "dark");
    v.data = {
      nodes: [
        {
          id: "a",
          label: "订单 <&> 42",
          type: "table",
          status: "warning",
          metadata: { schema: "sales", evidence: "private-evidence" },
          fields: [
            { id: "id", label: "订单编号", dataType: "BIGINT", description: "private-description" },
            { id: "value", label: "长字段".repeat(80), dataType: "DECIMAL(38,18)".repeat(6) },
          ],
        },
        {
          id: "b",
          label: "Sales report with a long descriptive title",
          fields: [{ id: "order_id", dataType: "BIGINT" }],
        },
        { id: "c", label: "Unrelated" },
      ],
      edges: [
        {
          source: "a",
          sourceField: "id",
          target: "b",
          targetField: "order_id",
          expression: "private-expression",
        },
      ],
    };
    v.setOptions({
      highlightMode: "downstream",
      fieldDensity: "all",
      viewMode: "mixed",
      semanticZoom: false,
      flowAnimation: "selection",
      flowAnimationStyle: "flight",
    });
    v.selectField("a", "id");
  });
  for (const [direction, scale, background] of [
    ["LR", 1, "theme"],
    ["RL", 2, "dark"],
    ["TB", 3, "transparent"],
    ["BT", 1, "light"],
  ] as const) {
    const result = await viewer.evaluate(
      async (
        v: LineageViewerElement,
        options: {
          direction: "LR" | "RL" | "TB" | "BT";
          scale: 1 | 2 | 3;
          background: ExportBackground;
        },
      ) => {
        v.setOptions({ direction: options.direction });
        v.replayFlowAnimation();
        const events: string[] = [];
        const log = (e: Event) => events.push(e.type);
        for (const event of [
          "lineage-viewport-change",
          "lineage-selection-change",
          "lineage-scene-change",
          "lineage-flow-status",
        ])
          v.addEventListener(event, log);
        const before = v.getViewportTransform();
        const svg = await (
          await v.exportSvg({ scope: "scene", background: options.background })
        ).text();
        const staticEvents = [...events];
        for (const event of [
          "lineage-viewport-change",
          "lineage-selection-change",
          "lineage-scene-change",
          "lineage-flow-status",
        ])
          v.removeEventListener(event, log);
        const root = v.shadowRoot!;
        const edge = root.querySelector<SVGPathElement>(".edge")!;
        const middle = edge.getPointAtLength(edge.getTotalLength() / 2);
        const { x, y, width, height } = v.getSceneOverview()!.nodes.find((n) => n.id === "a")!;
        const blob = await v.exportPng({ ...options, scope: "scene" });
        const url = URL.createObjectURL(blob);
        try {
          const image = new Image();
          image.src = url;
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          const ctx = canvas.getContext("2d")!;
          ctx.drawImage(image, 0, 0);
          const frame = new DOMParser()
            .parseFromString(svg, "image/svg+xml")
            .documentElement.getAttribute("viewBox")!
            .split(" ")
            .map(Number);
          const pixel = (u: number, w: number) => [
            ...ctx.getImageData(
              Math.floor((u - frame[0]!) * options.scale),
              Math.floor((w - frame[1]!) * options.scale),
              1,
              1,
            ).data,
          ];
          const colors = {
            paper: pixel(x + width - 12, y + 30),
            tint: pixel(x + width / 2, y + height - 52),
            background: pixel(frame[0]! + 1, frame[1]! + 1),
            wire: pixel(middle.x, middle.y),
          };
          return {
            svg,
            colors,
            dimensions: [canvas.width, canvas.height],
            frame: frame.slice(2),
            path: edge.getAttribute("d"),
            before,
            after: v.getViewportTransform(),
            staticEvents,
            selected: v.selectedField,
          };
        } finally {
          URL.revokeObjectURL(url);
        }
      },
      { direction, scale, background },
    );
    expect(result.selected).toEqual({ nodeId: "a", fieldId: "id" });
    expect(result.after).toEqual(result.before);
    expect(result.staticEvents).toEqual([]);
    expect(result.colors.paper).toEqual([238, 241, 245, 255]);
    expect(result.colors.tint).toEqual([156, 231, 173, 255]);
    expect(result.colors.background).toEqual(
      background === "transparent"
        ? [0, 0, 0, 0]
        : background === "light"
          ? [247, 248, 248, 255]
          : [23, 28, 32, 255],
    );
    expect(result.colors.wire[0]!).toBeGreaterThan(result.colors.wire[1]! + 30);
    expect(result.dimensions).toEqual(result.frame.map((n) => n * scale));
    expect(result.svg).not.toMatch(
      /foreignObject|private-|<script|<animate|hit-area|data-edge|data-flow|class=|href=|var\(/u,
    );
    const standalone = await context.newPage();
    await standalone.route("**/lineage.svg", (route) =>
      route.fulfill({ contentType: "image/svg+xml", body: result.svg }),
    );
    await standalone.goto("/lineage.svg");
    const svg = standalone.locator("svg").first();
    await expect(svg.locator("text").filter({ hasText: "订单 <&> 42" })).toHaveCount(1);
    await expect(svg.locator("text[fill]").filter({ hasText: "订单编号" })).toHaveCount(1);
    await expect(svg.locator("text").filter({ hasText: "…" }).first()).toBeVisible();
    await expect(svg.locator("path[marker-end]")).toHaveAttribute("d", result.path!);
    expect(
      await svg.evaluate((s) =>
        [...s.querySelectorAll("[marker-end]")].every((p) =>
          s.querySelector(p.getAttribute("marker-end")!.slice(4, -1)),
        ),
      ),
    ).toBe(true);
    // Both HTML field columns must fit inside their own card after opening the SVG alone.
    expect(
      await svg.evaluate((s) =>
        [...s.querySelectorAll<SVGTextElement>("g text")].every((el) => {
          const b = el.getBBox();
          return b.x >= -1 && b.x + b.width <= 181;
        }),
      ),
    ).toBe(true);
    await standalone.close();
  }
});

test("scene, viewport, upstream and downstream scopes respect projection, density and semantic detail", async ({
  page,
}) => {
  await page.goto("/site/demo.html?id=large-graph&lang=en");
  const viewer = page.locator("lineage-viewer");
  await expect(viewer.locator(".node")).toHaveCount(240);
  const check = await viewer.evaluate(async (v: LineageViewerElement) => {
    const code = async (p: Promise<Blob>) =>
      p.then(
        () => "ok",
        (e: LineageExportError) => e.code,
      );
    const paths = (xml: string) =>
      new DOMParser().parseFromString(xml, "image/svg+xml").querySelectorAll("[marker-end]").length;
    const full = await (await v.exportSvg({ scope: "scene" })).text();
    const projectedEdges = v.shadowRoot!.querySelectorAll(".edge").length;
    const invalidScope = await code(v.exportSvg({ scope: "local" }));
    const budget = await code(v.exportPng({ scope: "scene", scale: 3 }));
    const viewport = await v.exportPng({ scope: "viewport" });
    v.setOptions({ fieldDensity: "related" });
    v.selectField("model_001", "net_revenue_30d");
    const scopes = [];
    for (const direction of ["upstream", "downstream"] as const) {
      v.setLineageScope({ nodeId: "model_001", fieldId: "net_revenue_30d", direction, depth: 2 });
      const local = await (await v.exportSvg({ scope: "local" })).text();
      scopes.push({
        expected: v.shadowRoot!.querySelectorAll(".edge").length,
        actual: paths(local),
        outside: local.includes("model_240"),
        mislabel: await code(v.exportSvg({ scope: "scene" })),
      });
    }
    return {
      full: paths(full),
      projectedEdges,
      invalidScope,
      budget,
      viewport: viewport.size,
      scopes,
    };
  });
  expect(check.full).toBe(check.projectedEdges);
  expect(check.invalidScope).toBe("scope");
  expect(check.budget).toBe("size");
  expect(check.viewport).toBeGreaterThan(0);
  for (const s of check.scopes) {
    expect(s.actual).toBe(s.expected);
    expect(s.outside).toBe(false);
    expect(s.mislabel).toBe("scope");
  }
  await page.goto("/site/demo.html?id=wide-revenue&lang=en");
  const detail = await viewer.evaluate(async (v: LineageViewerElement) => {
    v.setOptions({ nodeWidth: 520 });
    v.setNodeFieldDensity("ods_order_events", "all");
    v.zoomBy(0.001);
    const node = v.data!.nodes.find((n) => n.id === "ods_order_events")!;
    const field = node.fields![190]!.id;
    const full = await (await v.exportSvg({ scope: "scene" })).text();
    const far = await (await v.exportSvg()).text();
    v.setNodeFieldDensity(node.id, "collapsed");
    return {
      count: node.fields!.length,
      full: full.includes(field),
      far: far.includes(field),
      folded: (await (await v.exportSvg({ scope: "scene" })).text()).includes(field),
    };
  });
  expect(detail).toEqual({ count: 200, full: true, far: false, folded: false });
});

test("an in-flight snapshot survives replacement and destruction, rejects duplicates and releases temporary resources", async ({
  page,
}) => {
  await page.goto(demo);
  const result = await page.locator("lineage-viewer").evaluate(async (v: LineageViewerElement) => {
    const other = document.createElement("lineage-viewer") as LineageViewerElement;
    document.body.append(other);
    other.data = { nodes: [{ id: "different", label: "Other instance" }], edges: [] };
    const urls = new Set<string>();
    const create = URL.createObjectURL.bind(URL),
      revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (b) => {
      const url = create(b);
      urls.add(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      urls.delete(url);
      revoke(url);
    };
    const start = v.shadowRoot!.childElementCount;
    const size = v.getExportSize({ scope: "scene" });
    const first = v.exportPng({ scope: "scene" });
    const duplicate = v.exportPng().catch((e: LineageExportError) => e.code);
    const isolated = other.exportSvg({ scope: "scene" });
    v.data = other.data;
    const temporary = v.shadowRoot!.childElementCount - start;
    v.destroy();
    const blob = await first;
    const header = new DataView(await blob.slice(16, 24).arrayBuffer());
    // Keep the original prototype methods for exact restoration after injecting failures.
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const decode = HTMLImageElement.prototype.decode;
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const encode = HTMLCanvasElement.prototype.toBlob;
    const failures: string[] = [];
    try {
      HTMLImageElement.prototype.decode = () => Promise.reject(new Error("decode"));
      await other
        .exportPng({ scope: "scene" })
        .catch((e: LineageExportError) => failures.push(e.code));
      HTMLImageElement.prototype.decode = decode;
      HTMLCanvasElement.prototype.toBlob = (cb) => cb(null);
      await other
        .exportPng({ scope: "scene" })
        .catch((e: LineageExportError) => failures.push(e.code));
    } finally {
      HTMLImageElement.prototype.decode = decode;
      HTMLCanvasElement.prototype.toBlob = encode;
    }
    for (let i = 0; i < 4; i++) await other.exportPng({ scope: "scene" });
    const leaked = urls.size;
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
    return {
      size: [size.width, size.height],
      actual: [header.getUint32(0), header.getUint32(4)],
      duplicate: await duplicate,
      temporary,
      leaked,
      failures,
      isolated: (await (await isolated).text()).includes("Other instance"),
      destroyed: await v.exportSvg().catch((e: LineageExportError) => e.code),
    };
  });
  expect(result.actual).toEqual(result.size);
  expect(result).toMatchObject({
    duplicate: "busy",
    temporary: 0,
    leaked: 0,
    failures: ["decode", "encode"],
    isolated: true,
    destroyed: "unavailable",
  });
});

test("export dialog downloads from Demo and Playground at desktop and mobile widths", async ({
  page,
}) => {
  for (const [width, path] of [
    [1440, "demo.html?id=cycles&lang=en"],
    [1920, "demo.html?id=fan-in-join&lang=en"],
    [2560, "demo.html?id=fan-out-marts&lang=en"],
    [390, "playground.html?lang=zh-CN"],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/site/" + path);
    const entry = page.getByRole("button", { name: width === 390 ? "导出图片" : "Image export" });
    await entry.click();
    const dialog = page.getByRole("dialog");
    const input = dialog.locator("input");
    await input.fill("report");
    await dialog.locator("select").first().selectOption("png");
    const pending = page.waitForEvent("download");
    await dialog
      .getByRole("button", { name: width === 390 ? "下载图片" : "Download image" })
      .click();
    expect((await pending).suggestedFilename()).toBe("report.png");
    await expect(dialog.getByRole("status").last()).toContainText("report.png");
    expect((await dialog.boundingBox())!.width).toBeLessThanOrEqual(width);
    await page.keyboard.press("Escape");
    await expect(entry).toBeFocused();
  }
});

test("viewport crop uses the current pan and scale and excludes offscreen text", async ({
  page,
}) => {
  await page.goto("/tests/e2e/fixtures/edge-events.html");
  const viewer = page.locator("lineage-viewer").first();
  await expect(viewer.locator(".node").first()).toBeVisible();
  const snapshot = await viewer.evaluate(async (v: LineageViewerElement) => {
    v.setOptions({ fitOnLoad: false, nodeWidth: 220, layerGap: 2000 });
    v.data = {
      nodes: [
        { id: "source", label: "Visible source" },
        { id: "target", label: "Outside viewport" },
      ],
      edges: [{ source: "source", target: "target" }],
    };
    v.resetView();
    v.zoomBy(1.4);
    v.focusNode("source");
    const transform = v.getViewportTransform()!;
    const xml = await (await v.exportSvg()).text();
    const root = new DOMParser().parseFromString(xml, "image/svg+xml").documentElement;
    return {
      text: root.textContent,
      wire: root.querySelectorAll("[marker-end]").length,
      box: root.getAttribute("viewBox")!.split(" ").map(Number),
      transform,
      after: v.getViewportTransform(),
      size: v.getExportSize(),
    };
  });
  expect(snapshot.text).toContain("Visible source");
  expect(snapshot.text).not.toContain("Outside viewport");
  expect(snapshot.wire).toBe(1);
  expect(snapshot.box[0]).toBeCloseTo(-snapshot.transform.translateX / snapshot.transform.scale);
  expect(snapshot.box[2]).toBeCloseTo(snapshot.size.width / snapshot.transform.scale);
  expect(snapshot.after).toEqual(snapshot.transform);
});

test("PNG limits accept the pixel and side boundaries and reject the next pixel before canvas allocation", async ({
  page,
}) => {
  await page.goto(demo);
  const report = await page.locator("lineage-viewer").evaluate(async (v: LineageViewerElement) => {
    // User-space viewport dimensions come from ResizeObserver. Keep layout independent of Workbench sizing.
    document.body.append(v);
    v.style.cssText = "position:absolute;top:0;left:0";
    const rows = [];
    for (const [w, h] of [
      [8192, 32],
      [32, 8192],
      [4096, 4096],
      [4097, 4096],
      [8193, 32],
      [32, 8193],
    ] as const) {
      v.style.width = w + "px";
      v.style.height = h + "px";
      await new Promise<void>((resolve) => {
        const obs = new ResizeObserver(() => {
          obs.disconnect();
          // A rejected export can immediately set the next size during observer delivery.
          requestAnimationFrame(() => resolve());
        });
        obs.observe(v);
      });
      const size = v.getExportSize();
      let allocations = 0;
      // eslint-disable-next-line @typescript-eslint/unbound-method -- invoked with the original canvas receiver
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (
        this: HTMLCanvasElement,
        ...args: Parameters<typeof original>
      ) {
        allocations++;
        return original.apply(this, args);
      } as typeof original;
      try {
        const png = await v.exportPng();
        const img = await createImageBitmap(png);
        rows.push({ dims: [img.width, img.height], ok: size.withinPngBudget });
        img.close();
      } catch (error) {
        rows.push({ error: (error as LineageExportError).code, allocations });
      } finally {
        HTMLCanvasElement.prototype.getContext = original;
      }
    }
    return rows;
  });
  expect(report).toEqual([
    { dims: [8192, 32], ok: true },
    { dims: [32, 8192], ok: true },
    { dims: [4096, 4096], ok: true },
    ...Array.from({ length: 3 }, () => ({ error: "size", allocations: 0 })),
  ]);
});

test("gallery projections export all painted assets and every directed relation", async ({
  page,
}) => {
  for (const id of [
    "simple-pipeline",
    "column-basic",
    "mixed-lineage",
    "column-transform",
    "fan-in-join",
    "fan-out-marts",
    "cycles",
  ]) {
    await page.goto("/site/demo.html?id=" + id + "&lang=zh-CN");
    const check = await page.locator("lineage-viewer").evaluate(async (v: LineageViewerElement) => {
      const xml = await (await v.exportSvg({ scope: "scene" })).text();
      const doc = new DOMParser().parseFromString(xml, "image/svg+xml");
      const png = await createImageBitmap(await v.exportPng({ scope: "scene" }));
      const size = v.getExportSize({ scope: "scene" });
      try {
        return {
          assets: doc.querySelectorAll("svg > g[transform]").length,
          visible: v.getSceneOverview()!.nodes.length,
          paths: [...doc.querySelectorAll("path[marker-end]")].map((p) => p.getAttribute("d")),
          expected: [...v.shadowRoot!.querySelectorAll(".edge")].map((p) => p.getAttribute("d")),
          dimensionsMatch: png.width === size.width && png.height === size.height,
        };
      } finally {
        png.close();
      }
    });
    expect(check.assets).toBe(check.visible);
    expect(check.paths).toEqual(check.expected);
    expect(check.dimensionsMatch).toBe(true);
  }
});

test("edge shadow parts retain their color and dash pattern in standalone SVG and PNG", async ({
  page,
}) => {
  await page.goto("/tests/e2e/fixtures/edge-events.html");
  const viewer = page.locator("lineage-viewer");
  await expect(viewer.locator(".edge")).toHaveCount(1);
  await page.addStyleTag({
    content:
      "lineage-viewer::part(edge-planned) { stroke: #de127a; stroke-width: 4px; stroke-dasharray: 12px 8px; stroke-dashoffset: 2px; }",
  });
  const snapshot = await viewer.evaluate(async (v: LineageViewerElement) => {
    const data = v.data!;
    v.setData({
      ...data,
      edges: data.edges.map((e) => ({ ...e, metadata: { styleToken: "planned" } })),
    });
    const xml = await (await v.exportSvg({ scope: "scene", background: "transparent" })).text();
    const svg = new DOMParser().parseFromString(xml, "image/svg+xml");
    const wire = svg.querySelector("path[marker-end]")!;
    const [left, top] = svg.documentElement.getAttribute("viewBox")!.split(" ").map(Number);
    const path = v.shadowRoot!.querySelector<SVGPathElement>(".edge")!;
    const raster = await createImageBitmap(
      await v.exportPng({ scope: "scene", background: "transparent", scale: 2 }),
    );
    const canvas = document.createElement("canvas");
    canvas.width = raster.width;
    canvas.height = raster.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(raster, 0, 0);
    raster.close();
    // The first dash spans lengths 0–10, then the gap spans 10–18. Sample away from both nodes.
    const rgba = (length: number) => {
      const p = path.getPointAtLength(length);
      return [
        ...ctx.getImageData(Math.floor((p.x - left!) * 2), Math.floor((p.y - top!) * 2), 1, 1).data,
      ];
    };
    return {
      stroke: wire.getAttribute("stroke"),
      dash: wire.getAttribute("stroke-dasharray"),
      offset: wire.getAttribute("stroke-dashoffset"),
      ink: rgba(25),
      gap: rgba(34),
    };
  });
  expect(snapshot).toEqual({
    stroke: "#de127a",
    dash: "12px, 8px",
    offset: "2px",
    ink: [222, 18, 122, 255],
    gap: [0, 0, 0, 0],
  });
});
