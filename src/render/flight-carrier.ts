import { createSvgElement } from "./svg-dom.js";

// Magpie FLIER silhouette, adapted from internal/gui/assets/plugins/routing/client.js.
// Copyright (c) 2026 yetone. MIT license in NOTICE.
function shape<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string>,
): SVGElementTagNameMap[K] {
  const element = createSvgElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

let template: SVGGElement | undefined;
export function createFlier(): SVGGElement {
  if (!template) {
    const body = shape("g", { transform: "translate(-3 2.6) scale(.85)" });
    body.append(
      shape("path", {
        class: "flight-wing far",
        d: "M-14.5 -3.4C-16.5 -9.5 -14.2 -15 -8.6 -18.6C-9.4 -12.6 -9.6 -7.4 -9.2 -3.2Z",
      }),
      shape("path", { d: "M-31.5 3.1L-18.6 -1.8L-17.4 1.2L-30.8 4.6Z" }),
      shape("ellipse", { cx: "-12.2", cy: "-1.4", rx: "7.6", ry: "3.9" }),
      shape("ellipse", { class: "flight-belly", cx: "-12.8", cy: ".4", rx: "4.3", ry: "1.6" }),
      shape("circle", { cx: "-4.9", cy: "-3.7", r: "3.1" }),
      shape("path", { d: "M-2.3 -4.8L1.4 -3.3L-2.3 -2.2Z" }),
    );
    const wing = shape("g", { class: "flight-wing" });
    wing.append(
      shape("path", {
        d: "M-15.6 -3.2C-17.8 -10.2 -15.2 -16.4 -8.4 -20.4C-9.3 -13.6 -9.4 -7.8 -8.8 -2.8Z",
      }),
      shape("path", { class: "flight-bar", d: "M-14.6 -5.6C-15.4 -10.4 -13.8 -14.4 -10.4 -17.2" }),
    );
    body.append(wing);
    template = shape("g", { class: "flow-flier" });
    template.append(body, shape("circle", { class: "flight-packet", r: "3.2" }));
  }
  return template.cloneNode(true) as SVGGElement;
}
