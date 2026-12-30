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

Long edges follow the [layout's routing channels](./layout.md) around intermediate cards. The visible stroke, hit area, animation and export use the same geometry. The viewer does not provide node dragging, editable connection routing or a virtualized field list.

## Three graph representations

1. Normalization produces the full loaded graph and its indexes. The public data getter, diagnostics, search and full-graph counts use this graph.
2. A local scope restricts the reachable nodes and exact edge keys. Table, column or mixed view then determines which relationships participate in the current analysis. Layout uses this topology, including relationships to hidden rows.
3. The renderer projects field rows in their original order. It calculates row centers from this order and routes hidden endpoints to that card's labeled footer port. Every displayed mapping retains its original edge key, field IDs, expression and metadata. In 1.4.0, parallel edges sharing a pair of visible ports are distributed across the card faces or within the corresponding field rows, including the collapsed footer. Each stroke and its transparent hit area use the same routed path. A visible stroke takes priority over neighboring transparent targets. Where several transparent targets overlap, the closest curve receives the click.

Field indexes are weakly keyed by logical or projected node identity. Layout caching retains up to eight layouts per graph for ordinary projections. A changing field subset uses the current scene and compares visible rows before relayout. SVG elements retain their identity when only their position changes. MiniMap geometry is produced once per scene. Pan and zoom update the viewport transform.

Flight has a 9,000 ms playback budget. A bounded queue estimates serial handoffs with up to three seats and reserves scheduling slack. Long routes can shorten a leg to 420 ms. A plan requiring faster legs, more than 48 edges, unavailable geometry, or reduced motion yields a static trace. The frame callback enforces the deadline if frames arrive late. The full static highlight survives every fallback. Classic particles keep their original timing.

## Static export pass

A temporary inert SVG in the same shadow root measures static copies of painted primitives and HTML line boxes. The output tree permits geometry, native text and local color-specific markers. XML serialization runs only on this new tree. Curves and edge labels contribute to scene bounds. PNG decodes the corresponding target-sized SVG. [Rendering limits](./export.md)
