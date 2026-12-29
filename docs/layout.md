# Layout

Layout consumes the normalized graph, never DOM or browser APIs. It forms strongly connected components (SCCs) from the graph's stable cycle groups and singleton nodes, then deduplicates edges between SCCs to form a condensation DAG.

Weakly connected condensation components are laid out as independent blocks, sorted by their canonical minimum node key. Each block uses Kahn's algorithm with an append-only queue and a read cursor. A component enters the queue once, when all its inputs have been processed. Longest-path ranks depend on predecessors, so ties can be sorted once per layer before the four forward/backward barycentric sweeps.

A cyclic SCC remains one DAG component; its member nodes are sorted by ID and placed as a same-rank mini-stack. Logical primary/cross coordinates are mapped to LR, RL, TB, and BT after ranking. Disconnected blocks are packed on the cross axis. Edges use direction-aware node-side anchors and cubic paths; same-rank and self-loop edges use stable curves.

The output is independent of input node and edge array order for ranks, layer order, coordinates, block order, SCC member placement, paths, and bounds. Node width and row height are fixed. Skipped ranks share a cache of occupied intervals within each block. Long edges bend in the gaps between ranks to reach a clear channel. Vertical field edges leave and enter through their row's side ports. The renderer places the focus and label anchor on the channel. This routing avoids intermediate cards but cannot guarantee disjoint wires or labels.

## Local scope and field density

The scope runs a breadth-first search over indexed node IDs or exact node/field pairs. A vertex enters each directed frontier once. The traversal records traversed edge keys even when the destination has already been visited, retaining joins and cycle edges. Both-direction scope takes the union of separate upstream and downstream traversals. Depth zero includes the root alone. SCCs and ranks are computed on this result before row projection.

Compact cards reserve a 28px footer in addition to the header and displayed rows. All four directions use the same field-to-row index as the SVG renderer. An explicit card expansion can move other cards to preserve spacing. A zoom-level transition never changes ranks, rows, coordinates or paths.
