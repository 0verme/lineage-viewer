import { element } from "./dom.js";

const icons = {
  download: "M12 3v12 m-5-5 5 5 5-5 M4 16v5h16v-5",
  play: "m8 5 11 7-11 7z",
  panel: "M3 4h18v16H3z M15 4v16",
  close: "m6 6 12 12 M18 6 6 18",
  clear: "m4 15 9-10 7 7-8 8H8z M13 20h8",
  locate: "M12 2v4 M12 18v4 M2 12h4 M18 12h4 M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0",
  full: "M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6",
  fit: "M3 8V4h4 M17 4h4v4 M21 16v4h-4 M7 20H3v-4 M7 8h10v8H7z",
  reset: "M4 11a8 8 0 1 1 2 7 M4 5v6h6",
  minus: "M5 12h14",
  plus: "M5 12h14 M12 5v14",
};
export function button(label: string, run: () => void | Promise<void>, icon?: keyof typeof icons) {
  const control = element("button", icon ? "" : label);
  if (icon) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", icons[icon]);
    svg.append(path);
    control.append(svg);
  }
  control.type = "button";
  control.title = label;
  control.setAttribute("aria-label", label);
  control.addEventListener("click", () => {
    void run();
  });
  return control;
}
export function select<T extends string>(
  label: string,
  choices: readonly (readonly [T, string])[],
  initial: T,
  change: (value: T) => void,
) {
  const control = element("select");
  control.title = label;
  control.setAttribute("aria-label", label);
  for (const [value, caption] of choices)
    control.add(new Option(caption, value, false, value === initial));
  control.onchange = () => change(control.value as T);
  return control;
}
export function checkbox(label: string, checked: boolean, change: (value: boolean) => void) {
  const wrapper = element("label");
  const input = element("input");
  input.type = "checkbox";
  input.checked = checked;
  input.onchange = () => change(input.checked);
  wrapper.append(input, label);
  return wrapper;
}
export function disclosure(title: string, ...children: Node[]) {
  const wrapper = element("details");
  wrapper.append(element("summary", title), ...children);
  return wrapper;
}
