# Public API

The package exposes a native `<lineage-viewer>` Web Component. Only the root and `./define` package exports are supported.

## Registration and data

```ts
import "lineage-viewer/define";
import type { LineageViewerElement } from "lineage-viewer";

const viewer = document.querySelector("lineage-viewer") as LineageViewerElement;
viewer.data = {
  nodes: [{ id: "orders", label: "Orders", fields: [{ id: "order_id" }] }],
  edges: [],
};
```

`data` accepts `LineageGraphData | null`. Object mutation after assignment is not observed; assign again or call `setData()` after changing the input.

## Properties and options

Reading `options` returns a resolved snapshot. Setting it accepts a partial `LineageViewerOptions` patch.

| Property                   | Type and default                                                               | Effect                                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `direction`                | `"LR" \| "RL" \| "TB" \| "BT"`, `"LR"`                                         | Recalculates layout.                                                                                   |
| `fitOnLoad`                | `boolean`, `true`                                                              | Fits new scenes.                                                                                       |
| `readonly`                 | `boolean`, `true`                                                              | Reserved; no separate behavior yet.                                                                    |
| `showSelfLoops`            | `boolean`, `false`                                                             | Renormalizes data.                                                                                     |
| `showEdgeLabels`           | `boolean`, `false`                                                             | Renders edge labels.                                                                                   |
| `validationMode`           | `"strict" \| "lenient"`, `"lenient"`                                           | Controls validation recovery.                                                                          |
| `nodeWidth` / `nodeHeight` | positive `number`, `180` / `72`                                                | Sets minimum node dimensions. Field rows can increase height.                                          |
| `layerGap` / `nodeGap`     | positive `number`, `72` / `32`                                                 | Recalculates layout.                                                                                   |
| `highlightMode`            | `"connected" \| "both" \| "upstream" \| "downstream" \| "none"`, `"connected"` | Controls recursive selection highlighting. `connected` is a compatibility alias for `both` for fields. |
| `viewMode`                 | `"table" \| "column" \| "mixed"`, `"mixed"`                                    | Chooses visible relation types.                                                                        |
| `flowAnimation`            | `"off" \| "selection"`, `"off"`                                                | Opts in to finite traversal passes on selection or flow/highlight option changes.                      |
| `flowAnimationStyle`       | `"particle" \| "flight"`, `"particle"`                                         | Selects classic circles or a magpie that carries a packet from hop to hop.                             |

Read-only properties:

- `selectedNodeId: string | null`
- `selectedField: { nodeId: string; fieldId: string } | null`
- `searchResults: readonly LineageSearchResult[]`

## View modes

- `table` hides fields and renders table edges. If data only has column mappings, mappings with the same table endpoints collapse into a derived table relation.
- `column` renders fields and column edges only.
- `mixed` renders table and column edges together and is the default.

Changing the mode rebuilds visible adjacency, cycle groups, layout, and interaction state without changing `data`. Switching to `table` clears a field selection because its row is hidden.

## Lineage Flow motion

Select a starting field or table, then replay the same trace from a host control.

```ts
viewer.setOptions({
  flowAnimation: "selection",
  flowAnimationStyle: "flight",
  highlightMode: "downstream",
});
viewer.selectField("orders", "amount");
replayButton.onclick = () => viewer.replayFlowAnimation();
```

`flowAnimation` defaults to `"off"`. Hosts that already set it to `"selection"` retain the classic particle style. Changing the style, highlight mode or animation switch applies to the current selection immediately. Replaying preserves selection, viewport and selection events.

Flight follows the rendered table or field mapping. At each first arrival, the next outgoing legs become eligible, with up to three birds in flight. Upstream traces travel toward the source while the dependency arrows continue to point toward the target. Both-direction traces spread outward from the selection. The explanation represents lineage only. ETL progress, throughput and scheduling are outside its scope.

Both styles fall back to static highlights for traces over 48 edges, unavailable geometry, hidden documents or reduced motion. Clearing selection, replacing the graph, changing layout or view, disconnecting or destroying the element cancels the pass.

## Methods

| Method                         | Behavior                                                                                                         |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `setData(data)`                | Sets and normalizes graph data.                                                                                  |
| `setOptions(options)`          | Applies an options patch.                                                                                        |
| `getDiagnostics()`             | Returns the latest diagnostic snapshot.                                                                          |
| `fitView()` / `resetView()`    | Fits the scene or restores its baseline.                                                                         |
| `fitBounds(bounds, options?)`  | Fits an arbitrary scene rectangle.                                                                               |
| `fitNodes(nodeIds, options?)`  | Fits existing nodes.                                                                                             |
| `focusNode(nodeId)`            | Centers an existing node.                                                                                        |
| `focusField(nodeId, fieldId)`  | Centers the table containing an existing field.                                                                  |
| `getViewportTransform()`       | Returns a snapshot of the applied scale and translations, or `null` before initialization and after destruction. |
| `zoomBy(factor)`               | Zooms around the viewport center.                                                                                |
| `selectNode(nodeId)`           | Selects an existing table node.                                                                                  |
| `selectField(nodeId, fieldId)` | Selects an existing visible field. No-op in `table` mode.                                                        |
| `replayFlowAnimation()`        | Replays the current selection when animation is enabled.                                                         |
| `clearSelection()`             | Clears node or field selection.                                                                                  |
| `search(query, filter?)`       | Searches table/field IDs and labels, optionally filtering `dataType`.                                            |
| `search(options)`              | Searches with `{ query?, dataType? }`.                                                                           |
| `searchFields(keyword)`        | Finds fields by field/table/type and focuses the first result.                                                   |
| `clearSearch()`                | Clears search highlighting and results.                                                                          |
| `destroy()`                    | Idempotently disables the instance and releases resources.                                                       |

Search is case-insensitive. Name matching is substring-based; `dataType` filtering is an exact case-insensitive match. Empty criteria clear search.

```ts
viewer.search("customer");
viewer.search("", { dataType: "bigint" });
viewer.search({ query: "amount", dataType: "decimal(18,2)" });
const fields = viewer.searchFields("decimal");
viewer.clearSearch();
```

`searchFields()` returns stable `{ nodeId, fieldId, label }` snapshots. A table-name match
returns its fields, and the first result is positioned in the viewport. Use `focusField()` to
position any other result.

## Events

All events are bubbling, composed, non-cancelable `CustomEvent`s.

| Event                               | Detail                                                                                                                                      |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `lineage-viewport-change`           | `ViewportTransform` with `scale`, `translateX` and `translateY`, emitted after each applied transform including resize, fit, wheel and pan. |
| `lineage-ready`                     | `{ nodeCount, edgeCount, state }`                                                                                                           |
| `lineage-error` / `lineage-warning` | `{ diagnostics, hasErrors }`                                                                                                                |
| `lineage-node-click`                | `{ nodeId, node }`                                                                                                                          |
| `lineage-field-click`               | `{ nodeId, fieldId, node, field }`                                                                                                          |
| `lineage-edge-click`                | `{ edgeKey, edge, source, target, transformType, expression }`                                                                              |
| `lineage-selection-change`          | `{ selectedNodeId, previousSelectedNodeId, selectedField, previousSelectedField, node, field, source }`                                     |

## Styling boundary

Give the custom element a height. Host CSS properties inherit through its open Shadow DOM. Set `--lineage-color-scheme: dark` on an enclosing panel to use the dark palette, or set individual `--lineage-*` properties on the viewer. `nodeWidth` and `nodeHeight` retain their existing meanings. Internal class names, SVG structure and generated IDs are implementation details. [Design tokens and embedding examples](./design.md)

## Large graph controls

| Entry                                 | Behavior                                                                                                                                                                                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `fieldDensity`                        | `all` (default), `related` or `collapsed`. In related mode an unselected graph shows mapped fields. A trace shows the fields on its highlighted edges. A selected or explicitly focused field can also be revealed.                                          |
| `setNodeFieldDensity(id, modeOrNull)` | Override one table, or pass null to inherit the global mode. Replacing data clears overrides.                                                                                                                                                                |
| `semanticZoom`                        | Defaults to false. When enabled, the real viewport scale controls detail without relayout.                                                                                                                                                                   |
| `semanticZoomThresholds`              | Defaults to `{ far: 0.32, near: 0.75, hysteresis: 0.05 }`. Positive ordered thresholds and a finite nonnegative hysteresis are required.                                                                                                                     |
| `setLineageScope(scopeOrNull)`        | Set `{ nodeId, fieldId?, direction, depth }` on loaded data. Direction accepts upstream, downstream or both. Depth is a nonnegative integer. Null restores the full loaded scene and its previous viewport. Invalid scopes leave the current scope in place. |
| `getLineageScope()`                   | Current scope or null. Data replacement starts a new full-graph scope.                                                                                                                                                                                       |
| `getSceneOverview()`                  | Read-only snapshot with width, height and node rectangles including ID, shownFields and totalFields. Returns null without a rendered scene. Coordinates use layout units.                                                                                    |
| `centerViewport(x, y)`                | Center on a scene point, preserving scale.                                                                                                                                                                                                                   |
| `stopFlowAnimation()`                 | Stop the current pass immediately. Use the existing `replayFlowAnimation()` to replay within the selected scope.                                                                                                                                             |
| `lineage-scene-change`                | Scene geometry or row projection changed. Detail is null. Read the new overview once.                                                                                                                                                                        |
| `lineage-flow-status`                 | Detail is `idle`, `playing`, `finished`, `stopped`, `static-limit`, `static-budget`, `static-motion` or `static-geometry`.                                                                                                                                   |

The package exports `FieldDensity`, `SemanticZoomThresholds`, `LineageScope`, `SceneOverview` and `FlowStatus` as types. Existing hosts start with all fields, semantic zoom disabled and motion off. Field metadata supplied as an object is available on field selection and in the data snapshot.
