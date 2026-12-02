import { fitTransform } from "../interactions/viewport-math.js";
import type { ViewportSize, ViewportTransform } from "../interactions/viewport-types.js";
import type { RenderScene } from "../render/types.js";

export interface ScopeViewport {
  readonly transform: ViewportTransform;
  readonly size: ViewportSize;
  readonly scene: RenderScene;
}

/** Compare the final full scene, so a round trip through another layout can restore exactly. */
export function restoreScopeViewport(
  saved: ScopeViewport | null,
  scene: RenderScene,
  size: ViewportSize,
) {
  if (
    saved &&
    saved.size.width === size.width &&
    saved.size.height === size.height &&
    (saved.scene === scene || sameAssetGeometry(saved.scene, scene))
  )
    return saved.transform;
  return fitTransform({ x: 0, y: 0, width: scene.width, height: scene.height }, size);
}

function sameAssetGeometry(previous: RenderScene, next: RenderScene): boolean {
  if (
    previous.width !== next.width ||
    previous.height !== next.height ||
    previous.nodes.length !== next.nodes.length
  )
    return false;
  return previous.nodes.every((a, i) => {
    const b = next.nodes[i]!;
    if (a.id !== b.id || a.x !== b.x || a.y !== b.y || a.width !== b.width || a.height !== b.height)
      return false;
    const oldRows = a.node.fields,
      newRows = b.node.fields;
    return (
      oldRows === newRows ||
      (oldRows?.length === newRows?.length &&
        (oldRows ?? []).every((f, j) => f.id === newRows?.[j]?.id))
    );
  });
}
