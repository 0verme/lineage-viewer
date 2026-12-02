# Exporting a lineage image

The core package exposes image export on a connected, rendered `LineageViewerElement`. All processing takes place in the browser. The core returns a Blob and the host chooses how to save, display or share it.

```ts
import type { LineageViewerElement } from "lineage-viewer";

async function reportImage(viewer: LineageViewerElement): Promise<Blob> {
  const scope = viewer.getLineageScope() ? "local" : "scene";
  const options = { scope, background: "theme", scale: 2 } as const;
  const { width, height, withinPngBudget } = viewer.getExportSize(options);
  if (!withinPngBudget) {
    throw new RangeError(`Requested PNG is ${width} × ${height}. Choose a smaller scale or SVG.`);
  }
  return viewer.exportPng(options);
}

async function downloadVector(viewer: LineageViewerElement) {
  const blob = await viewer.exportSvg({ scope: "viewport", background: "transparent" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "lineage.svg";
  try {
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
```

Vanilla hosts can use the registered element directly. A Vue template ref typed as `ref<LineageViewerElement | null>(null)` exposes the same methods. React hosts use `canvasRef.current?.getElement()` on `LineageViewerCanvasHandle`. Await readiness and handle a missing element during unmount. The [production example](../examples/production-host-min/src/main.tsx) owns its download button.

## Choosing a range

| Scope                | Contents                                                                                                                               |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `viewport` (default) | Visible canvas at the current pan, zoom and semantic detail. The image clips intersecting objects.                                     |
| `scene`              | All nodes and directed mappings in the active table, column or mixed projection of the loaded graph. Available outside local analysis. |
| `local`              | All projected assets and mappings inside the active bounded analysis, including offscreen assets. Requires a local scope.              |

The host may already have loaded a depth-limited subgraph. The component can only export that response. Whole-scene and local exports use near detail so small zoom levels do not remove type labels. Field density, per-card expansion, search, selection, edge inspection and highlight states carry through. Hidden rows stay folded, with their shared ports and counts. Animation carriers, hover hints, toolbar and MiniMap are omitted.

## Formats, theme and type

SVG keeps editable native text, vector icons, arrow markers and paths. The standalone document contains resolved sRGB paint values, including the host's CSS color tokens. Since 1.3.1 both SVG and PNG retain edge colors, dash patterns and dash offsets set through CSS shadow parts. Choose `theme` (default), `light`, `dark` or `transparent` for the **canvas background**. Card and text palettes still come from the viewer, so choose the host theme before exporting if the entire palette should change.

The export renderer measures the browser's laid-out lines and columns, truncates visible copy and writes its baseline and text advance. The font list uses the host family and local system fallbacks. Install suitable CJK fonts on machines that open the SVG. Web fonts are never embedded or fetched by the exported file. Font availability, glyph shaping, hinting and antialiasing can differ between viewers. PNG fixes the glyphs rendered by the exporting browser. Decorative CSS canvas patterns and node shadows are omitted. Only displayed labels enter the file. Metadata, SQL evidence, field descriptions and raw JSON stay in the host.

## Resolution, limits and errors

`exportSvg(options?)` returns `Promise<Blob>` with MIME type `image/svg+xml`. `exportPng(options?)` returns `image/png`. SVG uses one output unit per logical pixel. PNG accepts `scale: 1 | 2 | 3` (default 1), sets the vector image to the requested intrinsic size, and rasterizes it once. `getExportSize(options?)` returns the final integer width, height and `withinPngBudget`. An SVG estimate uses scale 1.

PNG permits up to 8,192 pixels per side and 16,777,216 pixels in total (64 MiB for one RGBA surface). A browser can need further memory for its decoded image and encoder. The checks precede raster allocation. Lower the scale, choose the viewport/local scope or choose SVG when a PNG is too large. The API never drops relations to fit the budget.

Catch `LineageExportError` and inspect its `code`. Values are `unavailable` (component/measurement state), `scope`, `options`, `size`, `busy`, `decode` and `encode`. Only one PNG can run per viewer. The vector snapshot is captured at the call. Replacing data or destroying the component during encoding still returns that snapshot. Temporary measurement DOM, object URLs and canvas backing stores are released. The synchronous vector pass can occupy the UI thread for a large scene.

[Browser evidence, examples and measurements](./evidence/export/README.md)
