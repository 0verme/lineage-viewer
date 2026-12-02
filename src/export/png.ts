import { LineageExportError } from "../public-api/export.js";
import type { ExportSize } from "../public-api/export.js";

/** The vector document already has the target intrinsic pixel dimensions. */
export async function rasterize(svg: Blob, size: ExportSize): Promise<Blob> {
  const url = URL.createObjectURL(svg);
  const image = new Image();
  let canvas: HTMLCanvasElement | undefined;
  try {
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw new LineageExportError("decode", "The browser could not decode the exported SVG.");
    }
    canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas unavailable");
    context.drawImage(image, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas!.toBlob(resolve, "image/png"));
    if (!blob || blob.type !== "image/png") throw new Error("PNG encoding failed");
    return blob;
  } catch (error) {
    if (error instanceof LineageExportError) throw error;
    throw new LineageExportError(
      "encode",
      "The browser could not render or encode the PNG. Try a smaller image or SVG.",
    );
  } finally {
    URL.revokeObjectURL(url);
    image.removeAttribute("src");
    if (canvas) canvas.width = canvas.height = 0;
  }
}
