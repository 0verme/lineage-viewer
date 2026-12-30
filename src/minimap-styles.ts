export const mapWidth = 164;
export const mapHeight = 94;

/** Styles live inside each panel's shadow root. Host layout and color tokens inherit. */
export const miniMapStyles = `
:host {
  display: inline-block;
  max-width: 100%;
  color-scheme: var(--lineage-color-scheme, inherit);
}
:host([hidden]) { display: none; }
details {
  color: var(--lineage-minimap-text, CanvasText);
  background: var(--lineage-minimap-background, Canvas);
  border: 1px solid var(--lineage-minimap-border, GrayText);
  border-radius: 6px;
}
summary {
  padding: 4px 8px;
  font-size: 12px;
  cursor: pointer;
}
svg {
  display: block;
  width: ${mapWidth}px;
  max-width: 100%;
  height: ${mapHeight}px;
  border-top: 1px solid var(--lineage-minimap-border, GrayText);
  touch-action: none;
  cursor: crosshair;
}
.map-boundary {
  fill: var(--lineage-minimap-scene, Canvas);
  stroke: var(--lineage-minimap-border, GrayText);
  vector-effect: non-scaling-stroke;
}
.map-nodes { fill: var(--lineage-minimap-nodes, GrayText); }
.map-frame {
  fill: color-mix(in srgb, var(--lineage-minimap-accent, Highlight) 14%, transparent);
  stroke: var(--lineage-minimap-accent, Highlight);
  stroke-width: 1.4;
  vector-effect: non-scaling-stroke;
  cursor: grab;
}
:focus-visible { outline: 2px solid var(--lineage-minimap-accent, Highlight); outline-offset: -2px; }
@media (max-width: 760px) { svg { height: 78px; } }
`;
