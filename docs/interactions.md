# Interactions

The SVG scene lives inside a viewport group with a `translate(x y) scale(s)` transform. Wheel zoom is pointer-anchored, primary-button background dragging pans, and scale is clamped to 0.1–4. `fitView`, `fitBounds`, `fitNodes`, `resetView`, `focusNode`, `focusField`, and `zoomBy` provide programmatic viewport control.

## Node and field selection

Clicking a node emits `lineage-node-click`, selects it, and then emits `lineage-selection-change` when state changes. Clicking a field row takes precedence over its owning node, emits `lineage-field-click`, and selects `{ nodeId, fieldId }`. Clicking the background clears either selection.

Node selection uses table-level adjacency. Field selection uses an independent column-edge index and iterative breadth-first traversal. The visited set prevents cycles from causing repeated work or infinite traversal.

`highlightMode` supports:

- `upstream`: recursive incoming lineage
- `downstream`: recursive outgoing lineage
- `both`: both directions
- `connected`: compatibility alias for `both` on fields
- `none`: selection only

Related fields, edges, and owning nodes are highlighted; unrelated content is dimmed.

Clicking an edge emits `lineage-edge-click`. Its detail includes normalized source and target
locations plus `transformType` and `expression`, so applications can render transformation
details without looking the edge up again.

With flight enabled, the first arrival at a table or mapped field releases its next legs. Each oriented edge departs once, including at joins and cycles. `replayFlowAnimation()` restarts the trace without emitting a selection change. Calling `selectNode` or `selectField` again with the same selection keeps its existing behavior.

## Search

`search()` matches table/field IDs and labels without case sensitivity. A `dataType` filter is an exact case-insensitive field filter. Search highlighting is separate from selection, so searching does not discard the current selection.

`searchFields(keyword)` is the field-analysis shortcut: it matches field names, owning table
names, and data types, returns `{ nodeId, fieldId, label }`, and focuses the first result.

In `table` mode, a matching field highlights its owning table even though field rows are hidden. In `column` and `mixed` modes, matching rows are also marked. `clearSearch()` removes all search attributes and results.

There is no node drag, edge editing, multi-select, keyboard navigation, minimap, pinch zoom, or export.

## Host analysis and search

The workbench uses `search(query, { dataType })` for table/field labels and IDs and the exact, case-insensitive type filter. Arrow keys move the active result. Enter selects it and Escape clears the query and search highlighting. Choosing a field in table view switches to mixed mode. Search navigation uses selection-only highlighting so keystrokes and result activation do not replay a path. Choose a traversal direction to highlight it and play enabled motion.

A node summary counts distinct other assets reachable upstream or downstream over all normalized, loaded relationships. A field summary follows explicit field mappings using the pair (asset ID, field ID) as identity. Each direction is traversed independently. Direct means shortest distance one, indirect means distance two or more. A cycle never counts the starting asset/field, and parallel edges and converging paths do not multiply destinations. The status strip counts actual normalized relationships, including parallel mappings with distinct identities. Projection changes the drawing; the scope label refers to the loaded graph.

Click a wire to inspect its event payload. In table projection a derived relationship has asset endpoints. Open a field mapping in column or mixed view to inspect its expression. Endpoint links select and focus the corresponding asset or field. Metadata and recent events open on demand.
