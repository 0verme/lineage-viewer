import {
  LineageExportError,
  type LineageViewerElement,
  type ExportScope,
  type ExportBackground,
} from "lineage-viewer";
import { element } from "./dom.js";
import { button, select } from "./workbench-controls.js";
import { t } from "./i18n.js";

export function exportControls(viewer: LineageViewerElement) {
  const dialog = element("dialog");
  dialog.className = "wb-export";
  dialog.setAttribute("aria-label", t("exportImage"));
  let busy = false;
  const format = select(
    t("exportFormat"),
    [
      ["svg", "SVG"],
      ["png", "PNG"],
    ],
    "svg",
    refresh,
  );
  const scope = select<ExportScope>(
    t("exportScope"),
    [
      ["viewport", t("exportViewport")],
      ["scene", t("exportScene")],
      ["local", t("exportLocal")],
    ],
    "viewport",
    refresh,
  );
  const scale = select(
    t("exportScale"),
    [
      ["1", "1×"],
      ["2", "2×"],
      ["3", "3×"],
    ],
    "1",
    refresh,
  );
  const background = select<ExportBackground>(
    t("exportBackground"),
    [
      ["theme", t("exportTheme")],
      ["light", t("exportLight")],
      ["dark", t("exportDark")],
      ["transparent", t("exportTransparent")],
    ],
    "theme",
    refresh,
  );
  const name = element("input");
  name.value = "lineage";
  const size = element("output");
  const feedback = element("p");
  feedback.setAttribute("role", "status");
  const submit = button(t("exportSave"), save);
  const close = button(t("exportClose"), () => dialog.close(), "close");
  const trigger = button(
    t("exportImage"),
    () => {
      dialog.showModal();
      refresh();
    },
    "download",
  );
  dialog.addEventListener("close", () => trigger.focus());
  const heading = element("header");
  heading.append(element("strong", t("exportImage")), close);
  function field(title: string, input: HTMLElement) {
    const label = element("label", title);
    label.append(input);
    return label;
  }
  const scaleLabel = field(t("exportScale"), scale);
  dialog.append(
    heading,
    field(t("exportFormat"), format),
    field(t("exportScope"), scope),
    scaleLabel,
    field(t("exportBackground"), background),
    field(t("exportName"), name),
    size,
    feedback,
    submit,
  );
  function options() {
    return {
      scope: scope.value as ExportScope,
      background: background.value as ExportBackground,
      scale: (format.value === "png" ? Number(scale.value) : 1) as 1 | 2 | 3,
    };
  }
  function refresh() {
    if (!dialog.open) return;
    const local = !!viewer.getLineageScope();
    scope.options[1]!.disabled = local;
    scope.options[2]!.disabled = !local;
    if (scope.selectedOptions[0]?.disabled) scope.value = local ? "local" : "scene";
    scaleLabel.hidden = format.value !== "png";
    try {
      const estimate = viewer.getExportSize(options());
      size.value = estimate.width + " × " + estimate.height + " px";
      const over = format.value === "png" && !estimate.withinPngBudget;
      feedback.textContent = over ? t("exportLimit") : "";
      submit.disabled = busy || over;
    } catch {
      size.value = "";
      feedback.textContent = t("exportUnavailable");
      submit.disabled = true;
    }
  }
  async function save() {
    if (busy) return;
    busy = true;
    for (const control of [format, scope, scale, background, name, submit]) control.disabled = true;
    const filename =
      (name.value
        .trim()
        .replace(/[/\\:*?"<>|]/gu, "_")
        .replace(/\.(svg|png)$/iu, "") || "lineage") +
      "." +
      format.value;
    feedback.textContent = t("exportWorking");
    try {
      const blob =
        format.value === "svg"
          ? await viewer.exportSvg(options())
          : await viewer.exportPng(options());
      const link = element("a");
      const url = URL.createObjectURL(blob);
      try {
        link.href = url;
        link.download = filename;
        link.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      feedback.textContent = t("exportDone", { name: filename });
    } catch (error) {
      feedback.textContent =
        error instanceof LineageExportError && error.code === "size"
          ? t("exportLimit")
          : t("exportFailed", {
              code: error instanceof LineageExportError ? error.code : "unknown",
            });
    } finally {
      busy = false;
      for (const control of [format, scope, scale, background, name, submit])
        control.disabled = false;
    }
  }
  viewer.addEventListener("lineage-scene-change", refresh);
  viewer.addEventListener("lineage-viewport-change", refresh);
  return { trigger, dialog };
}
