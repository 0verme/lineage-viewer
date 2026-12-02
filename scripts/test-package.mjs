import { mkdtemp, cp, rename, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { readWorkspacePackageVersions } from "./release/release-utils.mjs";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const npmCli = process.env.npm_execpath;
const npm = (...args) =>
  spawnSync(process.execPath, [npmCli, ...args], { cwd: root, encoding: "utf8" });
const run = (command, args, cwd) => {
  const result = spawnSync(command, args, { cwd, encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || `${command} failed`);
};

async function allocatePort() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not allocate a local port.");
  server.close();
  await once(server, "close");
  return address.port;
}

if (!npmCli) throw new Error("npm_execpath is unavailable; run this script through npm.");

let temporaryDirectory;
const previews = [];

function packPackage(packageName, destination) {
  const packed = npm(
    "pack",
    "--json",
    "--pack-destination",
    destination,
    ...(packageName === "lineage-viewer" ? [] : ["--workspace", packageName]),
  );
  if (packed.status !== 0) throw new Error(packed.stderr || `npm pack failed for ${packageName}.`);
  const report = JSON.parse(packed.stdout)[0];
  if (!report?.filename) throw new Error(`npm pack returned no tarball for ${packageName}.`);
  return join(destination, report.filename);
}

const vite = join(root, "node_modules", "vite", "bin", "vite.js");
let browser;
async function openConsumer(name) {
  const port = await allocatePort();
  const url = `http://127.0.0.1:${port}/`;
  const preview = spawn(
    process.execPath,
    [vite, "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    { cwd: join(temporaryDirectory, name), stdio: "ignore" },
  );
  previews.push(preview);
  const deadline = Date.now() + 15000;
  while (
    !(await fetch(url).then(
      (r) => r.ok,
      () => false,
    ))
  ) {
    if (preview.exitCode !== null || Date.now() >= deadline)
      throw new Error(`${name} preview failed to start.`);
    await delay(100);
  }
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: "networkidle" });
  return page;
}

try {
  const registry = process.argv.includes("--from-registry");
  if (!registry) run(process.execPath, [npmCli, "run", "build"], root);
  temporaryDirectory = await mkdtemp(join(tmpdir(), "lineage-viewer-package-"));
  const packages = Object.entries(readWorkspacePackageVersions()).map(([name, version]) =>
    registry ? `${name}@${version}` : packPackage(name, temporaryDirectory),
  );
  for (const name of ["vanilla", "vite-ts", "react-domain", "vue"]) {
    const consumer = join(temporaryDirectory, name);
    await cp(join(root, "test-consumers", name), consumer, { recursive: true });
    // Every installation gets its own manifest and node_modules outside the workspace.
    if (name !== "react-domain")
      await writeFile(
        join(consumer, "package.json"),
        JSON.stringify({ private: true, type: "module" }),
      );
    let deps = [packages[0]];
    if (name === "react-domain")
      deps = [
        ...packages,
        "react@18.3.1",
        "react-dom@18.3.1",
        "vite@8.1.4",
        "typescript@6.0.3",
        "@types/react@18.3.31",
        "@types/react-dom@18.3.7",
      ];
    if (name === "vue") {
      await rename(join(consumer, "index.html.in"), join(consumer, "index.html"));
      for (const file of ["App.vue", "style.css"])
        await cp(join(root, "examples/vue", file), join(consumer, file));
      deps.push("vue@3.5.46", "@vitejs/plugin-vue@6.1.1", "vite@8.1.4");
    }
    run(
      process.execPath,
      [
        npmCli,
        "install",
        "--registry=https://registry.npmjs.org",
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
        ...deps,
      ],
      consumer,
    );
    if (name === "vite-ts" || name === "react-domain")
      run(
        process.execPath,
        [join(root, "node_modules", "typescript", "bin", "tsc"), "-p", "tsconfig.json"],
        consumer,
      );
    run(process.execPath, [vite, "build"], consumer);
  }
  browser = await chromium.launch();
  const page = await openConsumer("vanilla");
  await page.waitForFunction(() => globalThis.__lineageViewerConsumerReady === true);
  if (
    (await page.locator("lineage-viewer").count()) !== 1 ||
    (await page
      .locator("lineage-viewer")
      .evaluate((element) => element.shadowRoot?.querySelectorAll("svg .node").length)) !== 2
  )
    throw new Error("Vanilla consumer did not render the expected SVG nodes.");

  await page.getByRole("application", { name: "Vanilla overview" }).press("+");

  const decoded = await page.locator("lineage-viewer").evaluate(async (viewer) => {
    const size = viewer.getExportSize({ scope: "scene", scale: 2 });
    const image = await globalThis.createImageBitmap(
      await viewer.exportPng({ scope: "scene", scale: 2 }),
    );
    try {
      return image.width === size.width && image.height === size.height;
    } finally {
      image.close();
    }
  });
  if (!decoded) throw new Error("Packed PNG has incorrect pixel dimensions.");

  const typed = await openConsumer("vite-ts");
  await typed.locator('lineage-viewer [data-node-id="orders"]').waitFor();
  const vue = await openConsumer("vue");
  await vue.locator('lineage-viewer [data-node-id="orders"] .node-title').click();
  await vue.locator("lineage-viewer .flow-flier").first().waitFor({ state: "attached" });
  const dense = await page.locator("lineage-viewer").evaluate((viewer) => {
    viewer.setData({
      nodes: [{ id: "wide", label: "Wide", fields: [{ id: "a" }, { id: "b" }] }],
      edges: [],
    });
    viewer.setOptions({ fieldDensity: "all" });
    const count = () => viewer.shadowRoot.querySelectorAll(".field-row").length;
    const before = count();
    viewer.setNodeFieldDensity("wide", "collapsed");
    return before === 2 && count() === 0;
  });
  if (!dense) throw new Error("Packed viewer failed to collapse fields.");
  const reactPage = await openConsumer("react-domain");
  await reactPage.getByRole("application", { name: "React overview" }).press("ArrowRight");
  const node = reactPage.locator("lineage-viewer .node").first();
  await node.click();
  await reactPage.waitForFunction(() =>
    globalThis.document
      .querySelector("[data-testid='detail']")
      ?.textContent?.startsWith("selected:"),
  );
  await reactPage.getByRole("button", { name: "Export" }).click();
  await reactPage.waitForFunction(() => {
    const text = globalThis.document.querySelector("[data-testid=detail]")?.textContent ?? "";
    return text.includes("Source") && text.includes("Target");
  });
  process.stdout.write(
    `Verified Vanilla, Vite TypeScript, React + domain adapter and Vue 3 from ${registry ? "the public npm Registry" : "packed tarballs"}.\n`,
  );
} finally {
  await browser?.close();
  for (const preview of previews) {
    if (preview.exitCode === null && preview.signalCode === null) {
      const stopped = once(preview, "exit");
      preview.kill();
      await stopped;
    }
  }
  if (temporaryDirectory)
    await rm(temporaryDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
