import "./workbench.css";
import { createWorkbench } from "./workbench.js";
import { foldThreshold } from "./workbench-folds.js";
import { button, checkbox, disclosure } from "./workbench-controls.js";
import { defineLineageViewer } from "lineage-viewer";
import type { LineageDiagnostic, LineageGraphData, LineageViewerElement } from "lineage-viewer";

import {
  cloneGraph,
  getLocalizedDemoData,
  makeLargeDemo,
  workbenchOptions,
} from "./demo-registry.js";
import { append, element, installStyles, link, siteFooter, siteNavigation } from "./dom.js";
import { parseJson, type JsonParseResult } from "./playground-utils.js";
import { styles } from "./styles.js";
import { buildLocalizedUrl, getLanguage, languageSwitcher, localizeDocument, t } from "./i18n.js";

defineLineageViewer();

installStyles(styles);
localizeDocument("Playground");

const app = document.querySelector("#app");
if (!app) throw new Error("Playground root is missing.");

const MAX_FILE_BYTES = 16 * 1024 * 1024;
const demos = getLocalizedDemoData(getLanguage());
type Source = "demo" | "file" | "manual";
interface PlaygroundState {
  rawText: string;
  autoRender: boolean;
  revision: number;
  appliedRevision: number;
  selectedDemoId: string | null;
  source: Source;
  parseResult: JsonParseResult;
}

const queryDemoId = new URLSearchParams(location.search).get("demo");
const getDemo = (id: string | null) =>
  id === "warehouse-10k" ? makeLargeDemo(getLanguage()) : demos.find((demo) => demo.id === id);
const initialDemo = getDemo(queryDemoId) ?? demos[0];
if (!initialDemo) throw new Error("Playground requires a demo.");
const state: PlaygroundState = {
  rawText: JSON.stringify(cloneGraph(initialDemo.graph), null, 2),
  autoRender: true,
  revision: 0,
  appliedRevision: -1,
  selectedDemoId: initialDemo.id,
  source: "demo",
  parseResult: null,
};
let timer: number | undefined;
let hasPreview = false;

const shell = element("main");
shell.className = "wb-shell playground";
const header = element("header");
append(
  header,
  link(buildLocalizedUrl("./"), t("backGallery"), "brand"),
  element("span", t("playground")),
  element("span", t("localOnly")),
  siteNavigation(languageSwitcher()),
);
const heading = element("section");
heading.className = "playground-heading";
append(heading, element("h1", t("playgroundTitle")));
if (queryDemoId && initialDemo.id !== queryDemoId) {
  const notice = element("p", t("unknownDemo"));
  notice.className = "notice";
  heading.append(notice);
}

const editorPanel = panel(t("jsonEditor"));
const toolbar = element("div");
toolbar.className = "controls toolbar";
const textarea = element("textarea");
textarea.value = state.rawText;
textarea.spellcheck = false;
textarea.autocomplete = "off";
textarea.autocapitalize = "off";
textarea.setAttribute("aria-label", t("editorAria"));
const parseStatus = element("p", t("ready"));
parseStatus.className = "notice";
parseStatus.id = "parse-status";
parseStatus.setAttribute("aria-live", "polite");
textarea.setAttribute("aria-describedby", parseStatus.id);
const sample = element("select");
sample.setAttribute("aria-label", t("sampleAria"));
for (const demo of demos) {
  const option = element("option", demo.title);
  option.value = demo.id;
  option.selected = demo.id === initialDemo.id;
  sample.append(option);
}
sample.add(
  new Option(t("tenThousand"), "warehouse-10k", false, initialDemo.id === "warehouse-10k"),
);
const auto = element("input");
auto.type = "checkbox";
auto.checked = true;
const file = element("input");
file.type = "file";
file.accept = ".json,application/json";
file.hidden = true;
append(
  toolbar,
  button(t("run"), apply),
  labelWith(t("autoRender"), auto),
  button(t("format"), () => transform(2)),
  button(t("minify"), () => transform()),
  button(t("copy"), () => void copy()),
  button(t("download"), download),
  button(t("import"), () => file.click()),
  button(t("clear"), () => setText("", "manual")),
  button(t("restore"), resetSample),
  sample,
  file,
);
append(editorPanel, toolbar, textarea, parseStatus);

const previewPanel = panel(t("preview"));
const viewer = document.createElement("lineage-viewer") as LineageViewerElement;
const defaults = viewer.options;
let pendingSample: typeof initialDemo | undefined = initialDemo;
const wb = createWorkbench(viewer);
// Validate candidates offscreen with the same normalization rules as the displayed viewer.
const validator = document.createElement("lineage-viewer") as LineageViewerElement;
let validationMode: "lenient" | "strict" = "lenient";
let rejected: readonly LineageDiagnostic[] = [];
const previewStatus = element("p", t("previewCurrent"));
previewStatus.className = "notice";
previewStatus.setAttribute("aria-live", "polite");
toolbar.append(
  checkbox(t("strict"), false, (value) => {
    validationMode = value ? "strict" : "lenient";
    apply();
  }),
);
previewPanel.append(wb.root, previewStatus);
const layout = element("div");
layout.className = "playground-layout";
layout.append(editorPanel, previewPanel);
const diagnostics = element("div");
const diagnosticPanel = disclosure(t("diagnostics", { count: 0 }), diagnostics);
append(shell, header, heading, layout, diagnosticPanel, siteFooter());
app.append(shell);

function setText(value: string, source: Source): void {
  textarea.value = value;
  state.rawText = value;
  state.parseResult = null;
  rejected = [];
  state.source = source;
  if (source !== "demo") pendingSample = undefined;
  state.revision++;
  schedule();
}
function schedule(): void {
  if (timer !== undefined) window.clearTimeout(timer);
  if (!state.autoRender) return updatePreviewStatus();
  const revision = state.revision;
  timer = window.setTimeout(() => {
    timer = undefined;
    if (state.autoRender && revision === state.revision) apply();
  }, 350);
  updatePreviewStatus();
}
function apply(): void {
  if (timer !== undefined) window.clearTimeout(timer);
  timer = undefined;
  rejected = [];
  state.parseResult = parseJson(state.rawText);
  if (state.parseResult === null) {
    parseStatus.textContent = t("inputHint");
    updatePreviewStatus();
    renderDiagnostics();
    return;
  }
  if (!state.parseResult.ok) {
    const locationText = state.parseResult.line
      ? ` Line ${state.parseResult.line}, column ${state.parseResult.column}.`
      : "";
    parseStatus.textContent = `${t("parseError", { message: state.parseResult.message })}.${locationText}`;
    updatePreviewStatus();
    renderDiagnostics();
    return;
  }
  const options = pendingSample ? workbenchOptions(defaults, pendingSample) : null;
  validator.setOptions({
    validationMode,
    showSelfLoops: (options ?? viewer.options).showSelfLoops ?? false,
  });
  validator.setData(state.parseResult.value as LineageGraphData);
  const validated = validator.data;
  if (!validated) {
    rejected = validator.getDiagnostics();
    if (!rejected.length)
      rejected = [{ level: "error", code: "INVALID_GRAPH_DATA", message: t("inputHint") }];
    parseStatus.textContent = rejected[0]?.message ?? t("inputHint");
    updatePreviewStatus();
    renderDiagnostics();
    return;
  }
  wb.resetProjection();
  if (pendingSample) viewer.clearSelection();
  viewer.setOptions({ ...options, validationMode });
  // Let the workbench fold a validated large input before the first live layout.
  const source = state.parseResult.value as LineageGraphData;
  if (validated.nodes.length >= foldThreshold)
    wb.refresh(source, { data: validated, diagnostics: validator.getDiagnostics() });
  else {
    viewer.setData(source);
    wb.refresh(source);
  }
  if (pendingSample?.id === "lineage-flow") viewer.selectField("raw_orders", "amount");
  if (pendingSample?.id === "sql-running-balance")
    viewer.selectField("customer_balance", "running_net");
  pendingSample = undefined;
  state.appliedRevision = state.revision;
  hasPreview = true;
  parseStatus.textContent = t("parsed");
  updatePreviewStatus();
  queueMicrotask(renderDiagnostics);
}
function updatePreviewStatus(): void {
  if (!state.rawText.trim()) {
    previewStatus.textContent = hasPreview ? t("lastSuccess") : t("noPreview");
  } else if (rejected.length || (state.parseResult && !state.parseResult.ok)) {
    previewStatus.textContent = t("lastSuccess");
  } else if (state.revision !== state.appliedRevision) {
    previewStatus.textContent = t("unapplied");
  } else previewStatus.textContent = t("previewCurrent");
}
function transform(spacing?: number): void {
  const result = parseJson(state.rawText);
  if (!result?.ok) {
    state.parseResult = result;
    apply();
    return;
  }
  setText(JSON.stringify(result.value, null, spacing), "manual");
}
async function copy(): Promise<void> {
  try {
    if (!navigator.clipboard) throw new Error("Clipboard API unavailable");
    await navigator.clipboard.writeText(state.rawText);
    parseStatus.textContent = t("copied");
  } catch {
    parseStatus.textContent = t("copyFailed");
  }
}
function download(): void {
  const blob = new Blob([state.rawText], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download =
    state.source === "demo" && state.selectedDemoId
      ? `${state.selectedDemoId}.json`
      : "lineage-graph.json";
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
  parseStatus.textContent = t("downloaded");
}
function resetSample(): void {
  const demo = getDemo(sample.value);
  if (!demo) return;
  state.selectedDemoId = demo.id;
  pendingSample = demo;
  wb.events.replaceChildren();
  setText(JSON.stringify(cloneGraph(demo.graph), null, 2), "demo");
}
textarea.addEventListener("input", () => setText(textarea.value, "manual"));
textarea.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    apply();
  }
});
auto.addEventListener("change", () => {
  state.autoRender = auto.checked;
  if (state.revision !== state.appliedRevision) schedule();
  else updatePreviewStatus();
});
sample.addEventListener("change", resetSample);
file.addEventListener("change", () => {
  void importFile();
});
async function importFile(): Promise<void> {
  const selectedFile = file.files?.[0];
  file.value = "";
  if (!selectedFile) return;
  if (selectedFile.size > MAX_FILE_BYTES) {
    parseStatus.textContent = t("importedTooLarge");
    return;
  }
  try {
    setText(await selectedFile.text(), "file");
  } catch {
    parseStatus.textContent = t("fileError");
  }
}
function renderDiagnostics(): void {
  diagnostics.replaceChildren();
  if (state.parseResult && !state.parseResult.ok) {
    diagnostics.append(element("div", t("parseError", { message: state.parseResult.message })));
  }
  const values = rejected.length ? rejected : wb.diagnostics;
  diagnosticPanel.querySelector("summary")!.textContent = t("diagnostics", {
    count: values.length + Number(Boolean(state.parseResult && !state.parseResult.ok)),
  });
  if (!values.length && (!state.parseResult || state.parseResult.ok))
    diagnostics.append(element("p", t("viewerDiagnostics")));
  for (const item of values) renderDiagnostic(item);
}
function renderDiagnostic(item: LineageDiagnostic): void {
  const row = element("div", `[${item.level.toUpperCase()}] ${item.code}: ${item.message}`);
  row.className = `diagnostic ${item.level}`;
  diagnostics.append(row);
}
function panel(title: string): HTMLElement {
  const value = element("section");
  value.className = "panel";
  value.append(element("h2", title));
  return value;
}
function labelWith(text: string, input: HTMLInputElement): HTMLLabelElement {
  const value = element("label");
  append(value, input, text);
  return value;
}
apply();
