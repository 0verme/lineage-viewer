import {
  defineLineageViewer,
  type LineageViewerElement,
  type LineageViewerOptions,
} from "lineage-viewer";
import { cloneGraph, getLocalizedDemoData, type LineageDemoDefinition } from "./demo-registry.js";
import { append, element, installStyles, link, siteFooter, siteNavigation } from "./dom.js";
import { buildLocalizedUrl, getLanguage, languageSwitcher, localizeDocument, t } from "./i18n.js";
import { styles } from "./styles.js";

defineLineageViewer();
installStyles(styles);
localizeDocument("Gallery");
const app = document.querySelector("#app");
if (!app) throw new Error("Gallery root is missing.");
const language = getLanguage();
const demos = getLocalizedDemoData(language);
const previews = import.meta.glob<string>("../previews/*/*.png", {
  eager: true,
  query: "?url",
  import: "default",
});
const shell = element("div");
shell.className = "shell gallery-shell";
const header = element("header");
append(
  header,
  link(buildLocalizedUrl("./"), "lineage-viewer", "brand"),
  link("#demos", t("gallery")),
  link(buildLocalizedUrl("./playground.html"), t("playground")),
  link("#quick-start", t("quickStartHeading")),
  siteNavigation(languageSwitcher()),
);

const hero = element("section");
hero.className = "hero";
const introduction = element("div");
introduction.className = "introduction";
append(introduction, element("h1", t("homeTitle")), element("p", t("homeLead")));
const stage = element("div");
stage.className = "showcase-stage";
const rail = element("div");
rail.className = "showcase-rail";
const controls = element("div");
controls.className = "showcase-controls";
controls.setAttribute("role", "group");
controls.setAttribute("aria-label", t("showcase"));
append(rail, element("h2", t("showcase")), controls);
const workspace = element("div");
workspace.className = "showcase-workspace";
const bar = element("div");
bar.className = "showcase-copy";
const heading = element("h2");
const replay = element("button", t("playTrace"));
replay.className = "trace-button";
const open = link("", t("openDemo"));
const viewerCard = element("div");
viewerCard.className = "viewer-card";
let viewer: LineageViewerElement;
let current: LineageDemoDefinition;
const mobile = matchMedia("(max-width:600px)");
function stageLayout(demo: LineageDemoDefinition): Partial<LineageViewerOptions> {
  return mobile.matches
    ? { direction: "TB", layerGap: 28, nodeGap: 12 }
    : {
        direction: demo.viewerOptions?.direction ?? "LR",
        layerGap: demo.viewerOptions?.layerGap ?? 72,
        nodeGap: 32,
      };
}
function fitMobile() {
  if (mobile.matches)
    viewer.fitNodes(
      current.graph.nodes.map((node) => node.id),
      { padding: 8, maxScale: 1 },
    );
}
function show(demo: LineageDemoDefinition) {
  // A fresh instance restores every option, selection, search and viewport default.
  viewer?.destroy();
  viewer = document.createElement("lineage-viewer") as LineageViewerElement;
  current = demo;
  const flight = demo.viewerOptions?.flowAnimationStyle === "flight";
  viewer.setOptions({
    ...demo.viewerOptions,
    ...stageLayout(demo),
    directedTrace: true,
    flowAnimation: "off",
  });
  viewer.data = cloneGraph(demo.graph);
  viewerCard.replaceChildren(viewer);
  if (flight) viewer.selectField("raw_orders", "amount");
  fitMobile();
  replay.hidden = !flight;
  replay.textContent = t("playTrace");
  viewer.addEventListener("lineage-selection-change", () => {
    if (flight && (viewer.selectedField || viewer.selectedNodeId)) enableFlight();
    else replay.textContent = t("playTrace");
  });
  heading.textContent = demo.title;
  open.href = demoUrl(demo);
  for (const button of controls.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset["demoId"] === demo.id));
  }
}
function enableFlight() {
  if (viewer.options.flowAnimation === "off") viewer.setOptions({ flowAnimation: "selection" });
  replay.textContent = t("replayTrace");
}
replay.addEventListener("click", () => {
  if (!viewer.selectedField && !viewer.selectedNodeId) viewer.selectField("raw_orders", "amount");
  else if (viewer.options.flowAnimation === "off") enableFlight();
  else viewer.replayFlowAnimation();
});
mobile.addEventListener("change", () => {
  viewer.setOptions(stageLayout(current));
  fitMobile();
});
// The component observes the same bounds and fits its scene on resize. Crop
// the outer layout padding after that update on narrow screens.
new ResizeObserver(() => requestAnimationFrame(fitMobile)).observe(viewerCard);
const featured = demos.filter((demo) => demo.featured);
const initial = featured.find((demo) => demo.id === "lineage-flow")!;
for (const demo of [initial, ...featured.filter((demo) => demo !== initial)]) {
  const button = element("button", demo.title);
  button.dataset["demoId"] = demo.id;
  button.addEventListener("click", () => {
    if (current !== demo) show(demo);
  });
  controls.append(button);
}
append(bar, heading, replay, open);
append(workspace, bar, viewerCard);
append(stage, rail, workspace);
append(hero, introduction, stage);

function demoUrl(demo: LineageDemoDefinition) {
  return buildLocalizedUrl(`./demo.html?id=${encodeURIComponent(demo.id)}`);
}
const gallery = element("section");
gallery.id = "demos";
const galleryBar = element("div");
galleryBar.className = "gallery-bar";
const galleryTitle = element("h2", t("galleryHeading"));
const total = element("span", String(demos.length));
galleryTitle.append(total);
const filters = element("div");
filters.className = "gallery-filters";
filters.setAttribute("role", "group");
filters.setAttribute("aria-label", t("categories"));
const grid = element("div");
grid.className = "grid";
for (const demo of demos) {
  const card = element("article");
  card.className = "card";
  card.dataset["category"] = demo.category;
  const preview = element("img");
  preview.alt = "";
  preview.width = 720;
  preview.height = 300;
  preview.loading = "lazy";
  preview.decoding = "async";
  preview.src = previews[`../previews/${language}/${demo.id}.png`]!;
  const body = element("div");
  body.className = "card-body";
  const counts = element(
    "div",
    `${demo.graph.nodes.length} ${t("nodes")} · ${demo.graph.edges.length} ${t("edges")}`,
  );
  counts.className = "counts";
  const links = element("div");
  links.className = "card-links";
  append(
    links,
    link(demoUrl(demo), t("openDemo")),
    link(buildLocalizedUrl(`./playground.html?demo=${demo.id}`), t("playground")),
  );
  append(body, counts, element("h3", demo.title), element("p", demo.summary), links);
  append(card, preview, body);
  grid.append(card);
}
for (const category of ["all", ...new Set(demos.map((demo) => demo.category))] as const) {
  const button = element("button", t(category));
  button.setAttribute("aria-pressed", String(category === "all"));
  button.addEventListener("click", () => {
    for (const choice of filters.querySelectorAll("button"))
      choice.setAttribute("aria-pressed", String(choice === button));
    for (const card of grid.querySelectorAll("article"))
      card.hidden = category !== "all" && card.dataset["category"] !== category;
    total.textContent = String(grid.querySelectorAll("article:not([hidden])").length);
  });
  filters.append(button);
}
append(galleryBar, galleryTitle, filters);
append(gallery, galleryBar, grid);
const quick = element("section");
quick.id = "quick-start";
const pre = element("pre");
pre.append(element("code", "npm install --save-exact lineage-viewer@1.4.0"));
append(
  quick,
  element("h2", t("quickStartHeading")),
  element("p", t("installStatus")),
  pre,
  link(
    "https://github.com/0verme/lineage-viewer/blob/main/docs/production-integration.md",
    t("integrationGuide"),
  ),
);
append(shell, header, hero, gallery, quick, siteFooter());
app.append(shell);
show(initial);
