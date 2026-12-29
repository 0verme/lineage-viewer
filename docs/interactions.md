# Interactions

The SVG scene lives inside a viewport group with a `translate(x y) scale(s)` transform. Wheel zoom is pointer-anchored, primary-button background dragging pans, and manual zoom normally ranges from 0.1× to 4×. In 1.4.0, a fit below 0.1× establishes a lower manual zoom limit at the fitted scale. `fitView`, `fitBounds`, `fitNodes`, `resetView`, `focusNode`, `focusField`, and `zoomBy` provide programmatic viewport control.

## Node and field selection

Clicking a node emits `lineage-node-click`, selects it, and then emits `lineage-selection-change` when state changes. Clicking a field row takes precedence over its owning node, emits `lineage-field-click`, and selects `{ nodeId, fieldId }`. Clicking the background clears either selection.

Node selection uses table-level adjacency. Field selection uses an independent column-edge index and iterative breadth-first traversal. The visited set prevents cycles from causing repeated work or infinite traversal.

`highlightMode` supports:

- `upstream`: recursive incoming lineage
- `downstream`: recursive outgoing lineage
- `both`: with `directedTrace: true`, combines independent upstream and downstream walks from the selection
- `connected`: includes shared inputs and sibling outputs in the workbench. The component defaults to `directedTrace: false`, preserving the 1.x field alias between `both` and `connected`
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

## Workbench on a large graph

Search the loaded graph and choose an asset or field. Switch the field density next to the view selector. The global setting clears per-table overrides. The card footer and inspector let you expand or collapse one table. Choosing a hidden field reveals its row. Broad searches page their results in groups of 40. The keyboard can move through the complete match list.

Choose a local upstream, downstream or both-direction scope. **Display settings → Depth** controls the hop limit. The status line names the root, direction, depth, visible assets and loaded assets. Inspector path summaries continue to describe the loaded graph. **Full loaded graph** restores the entry selection if the current view supports it. It restores the exact prior viewport when the full scene and host dimensions still match, and fits the current full scene when they have changed. Search lists matches from the loaded graph. Activating an in-scope result stays local. Activating an outside result opens the full graph and centers that result.

MiniMap outlines the scene and viewport, including empty space outside the nodes. Click to center or drag the frame to pan. It opens on desktop for large graphs and wide tables. The summary toggles it on smaller screens. **Replay trace** plays the current scope. **Stop trace** releases carriers and keeps the static selection. A status message reports completion, interruption or the reason for static fallback.

## Snapshot during playback

Export reads the current projected selection and search states. Its independent measurement tree strips pending and flowing styles and omits the motion layer. Snapshots emit no lifecycle, viewport or selection events. The core takes the PNG snapshot before yielding to its decoder. [Export lifecycle](./export.md)
