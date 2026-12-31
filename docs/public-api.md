# Public API

The package exposes a native `<lineage-viewer>` Web Component. The root exports the element, registration helper and public types. The `./define` entry registers the element. Package metadata is available at `lineage-viewer/package.json`.

When upgrading from 0.1.0-alpha.2, handle the additional event names in exhaustive listeners and review screenshot baselines. Use a single core installation with the React wrapper.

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

## Workbench MiniMap

Version 1.4.0 exports `mountMiniMap(container, viewer, options?)` and the types `MiniMapHandle`, `MiniMapOptions` and `MiniMapLabels` from `lineage-viewer/minimap`. The gallery and Playground use this entry. Mount it in a toolbar, sidebar or overlay beside a registered viewer.

```ts
import { mountMiniMap } from "lineage-viewer/minimap";

const map = mountMiniMap(panel, viewer, {
  labels: { title: "小地图", instructions: "方向键平移，加减键缩放，Home 适配全图，Esc 收起。" },
  onOpenChange: (open) => toggle.setAttribute("aria-expanded", String(open)),
});
toggle.setAttribute("aria-expanded", String(map.open));
toggle.onclick = () => {
  map.setOpen(!map.open);
  map.focus();
};
// In the host's unmount hook
map.destroy();
```

| API                                     | Behavior                                                                                                                                                                                   |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `initialOpen?: boolean`                 | Overrides the initial disclosure state. By default the map opens on wide screens.                                                                                                          |
| `collapseOnNarrow?: boolean`            | Defaults to true. The map starts collapsed at or below 760 CSS pixels and collapses when crossing into that range. Users can reopen it at any width. Set to false for host-managed sizing. |
| `labels`, `setLabels(patch)`            | Set or update the visible and accessible `title` and keyboard `instructions` independently. Both default to English.                                                                       |
| `open`, `setOpen(open)`, `onOpenChange` | Read or change disclosure state. The callback follows native toggle notifications, including keyboard and responsive changes.                                                              |
| `focus()`                               | Focus the interactive map when open or its disclosure when closed.                                                                                                                         |
| `element`, `destroy()`                  | Position the returned panel element in the host. Destroy removes only that instance and its listeners. Remount by calling the helper again.                                                |

Click a point to center the viewer there. Drag inside the frame to pan from the grabbed point. With the map focused, arrow keys pan by a quarter viewport, +/− zoom, Home fits the current scene, and Escape collapses and focuses the disclosure. Enter or Space on the disclosure toggles it. Viewer pan, zoom, resize and local scope changes update the map. An empty scene clears the drawing.

The panel inherits fonts and the host color scheme. Set standard `color-scheme` or `--lineage-color-scheme` on a container. Its shadow styles accept `--lineage-minimap-background`, `--lineage-minimap-text`, `--lineage-minimap-border`, `--lineage-minimap-scene`, `--lineage-minimap-nodes` and `--lineage-minimap-accent` (frame and focus ring). No separate stylesheet is required.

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
| `nodeAlignment`            | `"start" \| "center"`, `"start"`                                               | Aligns ranks within each connected component.                                                          |
| `edgeRouting`              | `"curve" \| "orthogonal"`, `"curve"`                                           | Recalculates table ports, lanes and rank spacing. Available since 1.6.0.                               |
| `portStyle`                | `"none" \| "circle"`, `"none"`                                                 | Adds routed table ports. Field anchors retain their row positions.                                     |
| `nodeRenderer`             | `LineageNodeRenderer \| null`, `null`                                          | Supplies a declarative card header and emphasis.                                                       |
| `edgeStyle`                | `LineageEdgeStyleResolver \| null`, `null`                                     | Supplies the resting color, width and dash pattern of each wire.                                       |
| `nodeWidth` / `nodeHeight` | positive `number`, `180` / `72`                                                | Sets minimum node dimensions. Field rows can increase height.                                          |
| `layerGap` / `nodeGap`     | positive `number`, `72` / `32`                                                 | Recalculates layout.                                                                                   |
| `highlightMode`            | `"connected" \| "both" \| "upstream" \| "downstream" \| "none"`, `"connected"` | Controls recursive selection highlighting. By default, `connected` and `both` behave alike for fields. |
| `directedTrace`            | `boolean`, `false`                                                             | Distinguishes upstream and downstream paths from all connected relationships.                          |
| `viewMode`                 | `"table" \| "column" \| "mixed"`, `"mixed"`                                    | Chooses visible relation types.                                                                        |
| `flowAnimation`            | `"off" \| "selection"`, `"off"`                                                | Opts in to finite traversal passes on selection or flow/highlight option changes.                      |
| `flowAnimationStyle`       | `"particle" \| "flight"`, `"particle"`                                         | Selects classic circles or a magpie that carries a packet from hop to hop.                             |

Read-only properties:

- `selectedNodeId: string | null`
- `selectedField: { nodeId: string; fieldId: string } | null`
- `searchResults: readonly LineageSearchResult[]`

### Orthogonal routing

```ts
viewer.setOptions({ edgeRouting: "orthogonal", portStyle: "circle", layerGap: 80 });
```

Incoming and outgoing table ports are ordered separately by the position of the other endpoint. Parallel edges retain their own IDs and ports. Adjacent ranks use straight lines where possible and rounded right angles elsewhere. The same paths drive pointer picking, focus, motion, and SVG and PNG export. In all four directions, `layerGap` is a minimum in this mode. Only occupied gaps expand. Automatic widening stops at 208 scene units and very dense fans use closer spacing. In a crowded header, unrelated lines can still overlap. Hover or focus a card to check its direct connections. Hiding port circles leaves the routes intact.

Long table edges keep obstacle-aware corridors. Field mappings stay attached to their rows and cycles and loops retain their existing curves. The routing option leaves ranks and within-rank ordering intact. Set `edgeRouting: "curve"` to restore the previous geometry.

Hovering a card in the detailed SVG view previews only incident relationships. Moving away restores the current selection, inspection and search. Keyboard focus on a focusable card also previews its direct relationships. Touch gestures and the batched overview retain their existing interaction behavior.

### Tracing in both directions

Set `viewer.setOptions({ directedTrace: true, highlightMode: "both" })` to follow upstream and downstream paths independently for a field or table. The workbench and gallery enable this option. In `first_name → full_name ← last_name`, selecting `first_name` highlights the path to `full_name`. Switch to `"connected"` to include the other input, `last_name`. Both animations follow the highlighted paths. Local scope always follows its own direction and depth limits.

With `directedTrace` omitted or false, existing hosts keep the 1.x behavior. For field selection, `"both"` and `"connected"` are aliases that follow the entire connected component.

## Card and edge appearance

These options are available starting in 1.5.0. In [the portal example](../examples/appearance/main.ts) one dataset drives both themes. Hosts can pass the same `options` object to the React wrapper.

```ts
import type { LineageViewerOptions } from "lineage-viewer";

const options: LineageViewerOptions = {
  nodeAlignment: "center",
  portStyle: "circle",
  nodeWidth: 190,
  nodeHeight: 94,
  nodeRenderer(node) {
    if (node.id === "sales") {
      return {
        context: "DWS · 汇总层",
        icon: "table",
        accent: "#3480db",
        badge: "当前",
        emphasized: true,
      };
    }
    if (node.metadata?.["kind"] === "metric") {
      return { context: "业务指标", icon: "metric", accent: "#7455df" };
    }
  },
  edgeStyle(edge) {
    if (edge.target === "push") return { color: "#de851e", width: 1.5, dashed: true };
    if (edge.source === "sales") return { color: "#7455df" };
  },
};
viewer.setOptions(options);
```

- `center` offsets shorter ranks along the cross axis in each connected component before routing. Focus, fit, the minimap, pointer targets, motion and export share those coordinates. The rank order and gaps stay intact in all four directions.
- `circle` adds one marker for each distinct table attachment point, including parallel paths. Use `--lineage-node-port` to set the default outline. A card accent also colors its ports.
- `nodeRenderer` returns a `LineageNodeAppearance` description. Context replaces the kind/schema/layer text. An empty string hides that text. The badge is a short plain-text label. Emphasis persists independently of selection and uses `--lineage-node-selected-border`. Use a height of at least 80 for the larger header tile. Field rows keep the compact header.
- Choose a built-in `LineageNodeIcon` from `table`, `view`, `field`, `dataset`, `database`, `file`, `job`, `report`, `metric`, `api`, `send` and `unknown`. Both `accent` and `color` accept 3, 4, 6 or 8 hex digits after `#`. The component treats text literally and never inserts callback output as markup.
- `edgeStyle` returns a `LineageEdgeStyle`. Set `width` between 0.5 and 6 scene units and `dashed: true` for a 5/4 pattern. Hover, trace and flow colors take precedence. The dense overview batches up to 32 custom resting paint combinations, then falls back to the overview palette for additional combinations. Detailed rendering and full-scene export keep the complete styles.
- Use pure synchronous callbacks. Treat all arguments, including nested metadata, as read-only. They run on projected data when the scene is built. Returning `null` or `undefined` or throwing falls back to default rendering for that item. Invalid properties are ignored. Return a new function when theme inputs change. Memoize React options between changes.
- To restore defaults, call `viewer.setOptions({ nodeAlignment: "start", portStyle: "none", nodeRenderer: null, edgeStyle: null })`. Omitted keys preserve earlier options. Updating just the two callbacks or port style preserves the current viewport and selection. Alignment changes trigger layout and the configured fit behavior.

Supported style hooks include `::part(node)`, `::part(node-surface)`, `::part(node-icon)`, `::part(node-icon-background)`, `::part(node-context)`, `::part(node-badge)`, `::part(node-title)`, `::part(node-subtitle)`, `::part(node-emphasis)`, `::part(node-port)` and `::part(field-anchor)`. Context and badge parts exist on custom headers. Keep the title and subtitle line heights at 20 and 16 pixels to align with the built-in icon. SVG and PNG export use native text and shapes. Existing [export limits](./export.md) apply.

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
| `inspectEdgeById(id)`          | Marks a visible edge and label, or clears the mark (since 1.4.0).                                                |
| `focusEdgeById(id: string)`    | Centers a visible edge at the current zoom (since 1.4.0).                                                        |
| `focusNode(nodeId)`            | Centers an existing node.                                                                                        |
| `focusField(nodeId, fieldId)`  | Reveals and centers the field row in column and mixed views. In table view, centers its owner.                   |
| `getViewportTransform()`       | Returns a snapshot of the applied scale and translations, or `null` before initialization and after destruction. |
| `zoomBy(factor)`               | Zooms around the viewport center.                                                                                |
| `selectNode(nodeId)`           | Selects an existing table node.                                                                                  |
| `selectField(nodeId, fieldId)` | Selects a loaded field and reveals its row in column or mixed view. No-op in `table` mode.                       |
| `replayFlowAnimation()`        | Replays the current selection when animation is enabled.                                                         |
| `clearSelection()`             | Clears node or field selection.                                                                                  |
| `search(query, filter?)`       | Searches table/field IDs and labels, optionally filtering `dataType`.                                            |
| `search(options)`              | Searches with `{ query?, dataType? }`.                                                                           |
| `searchFields(keyword)`        | Finds fields by field/table/type and focuses the first result.                                                   |
| `clearSearch()`                | Clears search highlighting and results.                                                                          |
| `destroy()`                    | Idempotently disables the instance and releases resources.                                                       |

### Relationship inspection

Version 1.4.0 exposes these methods on `LineageViewerElement` and `LineageViewerCanvasHandle`. Use the supplied `edge.id` for round trips between a host inspector and the graph. `lineage-edge-click` supplies that ID in `detail.edge.id`. Treat `detail.edgeKey` as opaque.

```ts
viewer.inspectEdgeById(relationId);
viewer.focusEdgeById(relationId); // Optional camera navigation
viewer.inspectEdgeById(null);
```

Inspection marks one visible stroke and its label and preserves the current camera and node/field selection. Repeating a call is idempotent. A missing ID, an edge hidden by the current view or scope, or `null` clears the mark. Focus centers the routed midpoint and preserves scale. A missing or hidden ID leaves the camera in place. Both methods return `void` and emit no edge-click event.

Since 1.4.0, `fitView` and `fitNodes` can fit below 0.1×. Each axis caps fit padding at a quarter of the canvas dimension. An explicit positive `minScale` can favor readability over full visibility. Subsequent wheel and programmatic zoom start at the applied scale.

### Search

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

| Entry                                 | Behavior                                                                                                                                                                                                                      |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fieldDensity`                        | `all` (default), `related` or `collapsed`. In related mode an unselected graph shows mapped fields. A trace shows the fields on its highlighted edges. A selected or explicitly focused field can also be revealed.           |
| `setNodeFieldDensity(id, modeOrNull)` | Override one table, or pass null to inherit the global mode. Replacing data clears overrides.                                                                                                                                 |
| `semanticZoom`                        | Defaults to false. When enabled, the real viewport scale controls detail without relayout.                                                                                                                                    |
| `semanticZoomThresholds`              | Defaults to `{ far: 0.32, near: 0.75, hysteresis: 0.05 }`. Positive ordered thresholds and a finite nonnegative hysteresis are required.                                                                                      |
| `setLineageScope(scopeOrNull)`        | Set `{ nodeId, fieldId?, direction, depth }` on loaded data. Direction accepts upstream, downstream or both. Depth is a nonnegative integer. Null returns to the full graph. Invalid scopes leave the current scope in place. |
| `getLineageScope()`                   | Current scope or null. Data replacement starts a new full-graph scope.                                                                                                                                                        |
| `getSceneOverview()`                  | Read-only snapshot with width, height and node rectangles including ID, shownFields and totalFields. Returns null without a rendered scene. Coordinates use layout units.                                                     |
| `centerViewport(x, y)`                | Center on a scene point, preserving scale.                                                                                                                                                                                    |
| `stopFlowAnimation()`                 | Stop the current pass immediately. Use the existing `replayFlowAnimation()` to replay within the selected scope.                                                                                                              |
| `lineage-scene-change`                | Scene geometry or row projection changed. Detail is null. Read the new overview once.                                                                                                                                         |
| `lineage-flow-status`                 | Detail is `idle`, `playing`, `finished`, `stopped`, `static-limit`, `static-budget`, `static-motion` or `static-geometry`.                                                                                                    |

### Selection and navigation across scopes

Entering or changing a scope clears any excluded selection. A node scope includes each member table and its fields. A field scope includes each member table, the root field and the fields reached through its traversed mappings. Expanding a member table can show other fields from its schema. Selecting one of those fields opens the full graph.

| Operation                       | What the host observes                                                                                                                                                                                     |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `search()`                      | Returns matches across loaded data. Typing a query preserves the scope, camera and selection.                                                                                                              |
| `selectNode()`, `selectField()` | Selecting a valid target outside the scope opens the full graph, selects and centers the target, then plays the enabled trace. An in-scope selection stays local.                                          |
| `focusNode()`, `focusField()`   | Focusing a valid target outside the scope opens the full graph and centers the target. Focus preserves the current selection. `searchFields()` follows this rule when it focuses its first match.          |
| View changes                    | Table view keeps a selected node and clears a selected field. `selectField()` in table view leaves the scope and selection unchanged. Workbench field navigation switches to mixed view before calling it. |
| Unknown node or field           | Selection, scope and camera stay unchanged.                                                                                                                                                                |

Read `getLineageScope()` and `getSceneOverview()` on `lineage-scene-change` to synchronize host controls. When selection changes, the `lineage-selection-change` detail and the public getters identify the selection on the rendered scene. Clearing an excluded target emits null node and field details with the previous target in the event.

Explicitly calling `setLineageScope(null)` restores the selection saved when the first local scope opened, if the current view supports it. The element restores the exact saved camera when the final full-graph node rectangles, displayed field rows and viewport dimensions match. Otherwise it fits the full graph to the current viewport. Changing a layout or entering fullscreen and then returning to the original geometry allows exact restoration.

### Synchronous flow listeners

`lineage-flow-status` fires synchronously. A `playing` listener may call `stopFlowAnimation()`, replace the data or call `destroy()`. This cancels the pending animation frame and removes the carriers and pending path markers before the call returns. Every listener receives transitions in order, including listeners registered after the one that interrupted the pass. The interrupted pass reports `stopped` and cannot later report `finished`. Stopping alone keeps the static selection and its highlighted edges.

The package exports `FieldDensity`, `SemanticZoomThresholds`, `LineageScope`, `SceneOverview` and `FlowStatus` as types. Existing hosts start with all fields, semantic zoom disabled and motion off. Field metadata supplied as an object is available on field selection and in the data snapshot.

## Image export

A rendered element exposes `exportSvg(options?): Promise<Blob>`, `exportPng(options?): Promise<Blob>` and synchronous `getExportSize(options?): ExportSize`. Import `SvgExportOptions`, `PngExportOptions`, `ExportScope`, `ExportBackground`, `ExportSize`, `ExportErrorCode`, `LineageExportError` and `pngExportLimits` from the root entry. [Options, defaults and examples](./export.md)
