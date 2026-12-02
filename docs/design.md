# Lineage viewer visual design

## Cards and density

Give the asset name the full title line. A 14px semibold title sits above an optional 11.5px subtitle. The 16px context line holds a monochrome icon and the supplied kind, schema and layer, with duplicate values removed. A node with no context has its icon beside the title. The node's accessible name and native tooltip include the full values, including the domain adapter's original labels.

Card edges have a 9px radius, a single fine stroke and a short downward shadow. Keep 12px between content and the edge. The default 180px width and 72px minimum height preserve the host's layout contract. A node with visible fields uses a 48px header, or 68px with a subtitle, and grows by 28px per row. Set `nodeWidth` and `nodeHeight` through the existing options to reserve more room. A long string alone never expands a rank.

## Type and status marks

Draw asset glyphs as one round-ended SVG path on a 16-unit grid with a 1.5-unit stroke, displayed at 14px. The renderer uses explicit table, view, field and job types first. For generic dataset, custom or untyped assets, the domain adapter's existing `metadata.kind` can identify a database, file, report, metric, API or another supported glyph. A dataset without a recognized subtype keeps its stacked-layers glyph. An unrecognized custom kind gets a neutral cube. The schema's existing validation rules still apply to top-level `type`. Supply schema text through an existing string `metadata.schema` and layer text through `node.layer`.

A non-default business status occupies the far end of the top line. Success uses a check, warning a triangle, error a cross and muted a dash. Each has its own small tinted disc and stroke. Selection, search and hover keep that status legible.

## Field rows

Align names to the start and types to the end. The type uses a monospace face at 10.5px, as much width as it needs up to 52% of the content area. An 8px gap separates it from the 12px name. With no type the name takes the whole line. Both cells ellipsize in the browser's actual font. A pointer hover exposes the full name, type and description. Tapping a clipped row or title on a touch device displays its full text at the bottom of the canvas until the next interaction.

A rule separates the header from the fields. The rows share a baseline and reserve 12px of space at the ports. Keep the active row highlight inset so the node silhouette and its connections remain visible.

## State priority

| Surface      | Highest to lowest priority                                                                                                                                                                                                                    |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Card outline | Selected (2px), search match, upstream/downstream highlight, hover, ordinary border                                                                                                                                                           |
| Field row    | Selected inset bar and bold name, search tint and underline, lineage tint, hover, ordinary row                                                                                                                                                |
| Context      | Unrelated nodes recede once. Unrelated field names use secondary ink. The field's opacity does not multiply its parent's opacity.                                                                                                             |
| Relations    | A click emphasizes the inspected edge and label until another selection or scene replaces it. During a trace the flying leg and pending legs use their motion colors. Related links keep their highlight and unrelated search results recede. |

## Connections and motion

Ordinary table and field wires are 1.25 and 1.4 units wide, with a 12-unit pointer target. Field ports have a 2.25-unit radius. The 7-unit arrow has a fixed size independent of the line width, with clearance before the target port. Browsers with SVG context paint can match the arrow to the active path. Edge labels use compact type and a canvas-colored outline to stay legible over crossings.

Keep the visual endpoints, pointer paths, layout bounds and sampled flight geometry tied to the same scene. Field rows and ports use the same header and row metrics in each direction. The magpie uses the existing path cache, per-viewer frame scheduling, hop order, limits and teardown. Animation is opt-in. Reduced motion retains static selection and lineage highlights.

## Host palette

Set public properties on the element or any enclosing theme container. Shadow DOM descendants resolve each property at use time. The standard palette uses a pale neutral canvas, white cards, charcoal ink and green selection. The dark palette uses charcoal surfaces, pale text and mint selection. Both allow per-token overrides. The optional dot pattern is a background image with a 16px screen-space pitch, stable during pan and zoom.

| Public CSS custom properties                                                                                                   | Purpose                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `--lineage-color-scheme`, `--lineage-background`, `--lineage-canvas-pattern`                                                   | Select light (default) or dark, override the canvas fill, or provide a background image. The pattern defaults to `none`.       |
| `--lineage-node-background`, `--lineage-node-border`, `--lineage-node-radius`, `--lineage-node-shadow`                         | Card surface, outline, radius as a CSS length, and complete CSS filter value such as `drop-shadow(0 1px 2px #0002)` or `none`. |
| `--lineage-font-family`, `--lineage-mono-font-family`, `--lineage-node-text`, `--lineage-node-subtitle`, `--lineage-node-icon` | Title and secondary text, typeface for code-like information, monochrome asset glyph.                                          |
| `--lineage-node-selected-border`, `--lineage-node-selected-shadow`, `--lineage-node-search-border`, `--lineage-dimmed-opacity` | Selection ink and optional shadow color, search outline and ordinary unrelated card opacity.                                   |
| `--lineage-node-{success,warning,error,muted}-{background,border}`                                                             | Existing status tokens now color each status disc and glyph.                                                                   |
| `--lineage-field-text`, `--lineage-field-type`, `--lineage-field-border`, `--lineage-field-anchor`                             | Field name, type, separator and idle port.                                                                                     |
| `--lineage-field-highlight-background`, `--lineage-field-search-background`                                                    | Selected or related row fill, search match fill.                                                                               |
| `--lineage-edge-color`, `--lineage-edge-highlight-color`, `--lineage-arrow-color`                                              | Ordinary wire, related path and optional fixed arrow color.                                                                    |
| `--lineage-flow-color`, `--lineage-flight-carrier`, `--lineage-particle-color`                                                 | Motion accent, bird silhouette and packet. By default the silhouette uses title ink and the packet uses the motion accent.     |

```css
.catalog {
  --lineage-color-scheme: light;
  --lineage-node-radius: 8px;
  --lineage-canvas-pattern: radial-gradient(circle, #d4ded7 0.75px, transparent 1px);
}

.catalog[data-theme="dark"] {
  --lineage-color-scheme: dark;
  --lineage-node-selected-border: #91cbd7;
  --lineage-edge-highlight-color: #91cbd7;
  --lineage-canvas-pattern: none;
}

.catalog lineage-viewer {
  height: 32rem;
}
```

Use the same parent CSS with Vanilla, React or Vue. The Vanilla example follows the host's preferred color scheme.

## Gallery

The home page gives the live graph the largest area above the fold. Start with the order amount selected. Play starts one traversal, and replay starts another on demand. Changing the example destroys the previous viewer. A narrow screen uses top-to-bottom layout, shorter gaps and a fit around the actual node bounds.

Use the registry for categories, counts, links, thumbnail data and options. A card has one consistent preview aspect ratio, counts, a title, a summary and two entry points. Render thumbnails in both languages using the current component and deterministic demo data. Use a central crop for the two largest graphs so the previews still show real nodes. The gallery loads these images lazily. Keep interactive graphs on the featured stage, detail page and Playground.

The reference study compared the routing page, account rows, application palette and inline icons at Magpie commit `ffa6bd9f474db313018e1339db607314096c1ffd`. The card glyphs and layouts are original to lineage-viewer. The existing bird artwork and motion retain their attribution in NOTICE. [Routing page](https://github.com/yetone/magpie/blob/ffa6bd9f474db313018e1339db607314096c1ffd/internal/gui/assets/plugins/routing/client.js) · [Routing styles](https://github.com/yetone/magpie/blob/ffa6bd9f474db313018e1339db607314096c1ffd/internal/gui/assets/plugins/routing/routing.css) · [App palette](https://github.com/yetone/magpie/blob/ffa6bd9f474db313018e1339db607314096c1ffd/internal/gui/assets/app.css)

## Workbench hosts

The example pages use the available window width. The case switcher sits beside the page title. Search, projection, traversal and replay share one toolbar. Display settings contain layout, labels, self-loops and motion. The lower-left controls overlay the canvas and report the applied scale. The status strip identifies the loaded graph, its relationship count and selection.

The desktop inspector shares a grid row with the canvas and scrolls independently. Collapsing it releases the column to the viewer's ResizeObserver. At 760 CSS pixels and below, details open in a bottom drawer. The touch toolbar wraps and the editor stacks above the Playground preview. Fullscreen includes the toolbar, inspector and viewport controls. The host follows the system palette and continues to use the viewer's public theme tokens.

## Reading a wide table

In a compact projection the footer gives the number of mounted rows, total fields and hidden fields. A square port at each end of the footer represents the hidden rows. The ordinary round ports still identify individual fields. Expand a card to inspect an overlapping mapping, or choose a field from search. Card heights follow the projected rows. Changing one card keeps its header in the same screen position while its neighbors reflow.

Semantic zoom is opt-in. At a distance the table title and topology take precedence. At the middle level the asset context and field names return. At close range types and edge labels return when enabled. Selection and search matches keep their field name at every level. Zoom changes presentation on the existing geometry. Field density controls which rows occupy space.

## Static image layout

The export surface uses the same card CSS and field-column widths to measure text. Native SVG text carries a measured baseline and bounded advance. Status glyphs and shared field ports keep their scene coordinates. [Font and paint policy](./export.md)
