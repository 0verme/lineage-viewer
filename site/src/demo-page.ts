import { defineLineageViewer, type LineageViewerElement } from "lineage-viewer";
import { createWorkbench } from "./workbench.js";
import { foldThreshold } from "./workbench-folds.js";
import { button, select, disclosure } from "./workbench-controls.js";
import "./workbench.css";
import {
  cloneGraph,
  getLocalizedDemoData,
  makeLargeDemo,
  workbenchOptions,
  type LineageDemoDefinition,
} from "./demo-registry.js";
import { append, element, installStyles, link, siteFooter, siteNavigation } from "./dom.js";
import { buildLocalizedUrl, getLanguage, languageSwitcher, localizeDocument, t } from "./i18n.js";
import { styles } from "./styles.js";
defineLineageViewer();
installStyles(styles);
localizeDocument("Demo");
const app = document.querySelector("#app");
if (!app) throw new Error("Demo root is missing.");
const appRoot = app;
const id = new URLSearchParams(location.search).get("id");
const demos = getLocalizedDemoData(getLanguage());
const demo =
  id === "warehouse-10k"
    ? makeLargeDemo(getLanguage())
    : (demos.find((item) => item.id === (id === "basic" ? "simple-pipeline" : id)) ??
      (!id ? demos[0] : null));
if (!demo) {
  const shell = element("main");
  shell.className = "shell not-found";
  append(
    shell,
    element("p", t("demoNotFound")),
    element("h1", t("demoNotFoundLead")),
    element("p", t("demoNotFoundHint")),
    link(buildLocalizedUrl("./"), t("backGallery"), "primary"),
    siteFooter(),
  );
  appRoot.append(shell);
} else render(demo);
function render(current: LineageDemoDefinition): void {
  document.title = `${current.title} — ${t("titleDemo")}`;

  const shell = element("main");
  shell.className = "wb-shell";
  const header = element("header");
  header.append(
    link(buildLocalizedUrl("./"), t("backGallery"), "brand"),
    element("span", t("workbench")),
    siteNavigation(languageSwitcher()),
  );
  const heading = element("div");
  heading.className = "wb-heading";
  const switcher = select(
    t("caseSwitch"),
    [
      ["", t("caseSwitch")],
      ...(current.id === "warehouse-10k" ? [] : [["warehouse-10k", t("tenThousand")] as const]),
      ...demos.filter((d) => d !== current).map((d) => [d.id, d.title] as const),
    ],
    "",
    (id) => {
      location.href = buildLocalizedUrl("./demo.html?id=" + encodeURIComponent(id));
    },
  );
  switcher.options[0]!.disabled = true;
  heading.append(
    element("h1", current.title),
    switcher,
    link(buildLocalizedUrl("./playground.html?demo=" + current.id), t("editJson")),
  );
  const viewer = document.createElement("lineage-viewer") as LineageViewerElement;
  viewer.setOptions(workbenchOptions(viewer.options, current));
  viewer.data = cloneGraph(current.graph);
  const wb = createWorkbench(viewer, current.graph);
  if (current.id === "warehouse-10k")
    switcher.after(
      button(getLanguage() === "zh-CN" ? "追溯 paid_cents" : "Trace paid_cents", () =>
        wb.reveal({ nodeId: "orders_0501", fieldId: "paid_cents" }),
      ),
    );
  const json = () => JSON.stringify(current.graph, null, 2);
  const pre = element("pre");
  const data = disclosure(t("readOnlyJson"), pre);
  if (current.graph.nodes.length < foldThreshold) pre.textContent = json();
  else
    data.ontoggle = () => {
      if (data.open && !pre.textContent) pre.textContent = json();
    };
  const tools = element("div");
  tools.className = "wb-aux";
  const notice = element("span");
  notice.className = "notice";
  tools.append(
    data,
    button(t("copyJson"), async () => {
      try {
        await navigator.clipboard.writeText(json());
        notice.textContent = t("copied");
      } catch {
        notice.textContent = t("copyFailed");
      }
    }),
    wb.diagnosticPanel,
    notice,
  );
  shell.append(header, heading, wb.root, tools, siteFooter());
  appRoot.append(shell);
  if (current.id === "lineage-flow") viewer.selectField("raw_orders", "amount");
  if (current.id === "sql-running-balance") viewer.selectField("customer_balance", "running_net");
}
