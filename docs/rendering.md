# Rendering

The renderer consumes a precomputed `RenderScene` and writes SVG into each component's isolated Shadow DOM. User labels are assigned with `textContent`; metadata is never parsed as HTML or executed.

Table nodes remain graph nodes. Fields render as internal rows through `FieldRenderer`, and node height grows from the header height plus 28px per visible field. Nodes without fields retain the legacy minimum height.

Node and field copy lives in bounded SVG `foreignObject` elements. The browser allocates space to name and type, applies native ellipsis and respects changes to inherited fonts. A row uses a single text box and two ports. Render and interaction updates require no per-string measurement or clip definitions. On touch, tapping a clipped value checks its current width and opens one full-text readout for that viewer. [Card and field dimensions](./design.md)

Column edges use field-row centers as anchors and direction-aware cubic SVG paths. Multiple mappings, fan-in/fan-out, same-layer connections, cycles, and self-loops use stable route offsets. Table edges continue to use node-level anchors.

Before layout, the view projection selects visible relations:

- `table`: field rows are removed from the render projection; column-only endpoints derive one table relation.
- `column`: only column edges participate in visible adjacency and layout.
- `mixed`: the complete normalized graph is rendered.

The SVG renderer updates selection and search attributes without rebuilding graph data. Internal attributes such as `data-selected`, `data-highlighted`, `data-search-match`, and dimming flags are implementation details, not public DOM API.

## Selection flight

The motion controller uses the visible graph’s table adjacency or field-mapping index to orient each edge outward from the selection. The walk stops at the 49th edge. Eligible traces use a queue of departures keyed by the exact table or field, with three concurrent birds and one animation frame callback per viewer. The first arrival unlocks that vertex once. A later arrival at a join still flies its own leg.

The packet follows the rendered path by arc length. Positions and tangents interpolate cached samples spaced about six SVG units apart, up to 257 per edge. A changed path `d` invalidates its samples. A bird’s roll stays consistent through vertical tangents. Its wingbeat pivots at the shoulder and its packet eases into each port. Labels and nodes paint above the non-interactive carrier layer. Pending, flying and settled edges use the existing highlight, flow and background theme colors. Wing nodes and the frame callback are released when the pass ends.

There is no obstacle avoidance, node dragging, editable connection routing, or virtualized field list.
