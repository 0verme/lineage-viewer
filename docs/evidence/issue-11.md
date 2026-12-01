# Issue 11 — native SVG edge clicks

## Browser record

Playwright drove Chromium 149.0.7827.55 with a real mouse on macOS. The default
[fixture](../../tests/e2e/fixtures/edge-events.html) renders two tables and one
edge. The probe sampled the midpoint with getPointAtLength and getScreenCTM,
listened inside the shadow root for native events, and recorded public event
details on the enclosing main element. All native events below had isTrusted=true.

| Revision and gesture                                             | pointerdown → pointerup → click target     | Received edge IDs |
| ---------------------------------------------------------------- | ------------------------------------------ | ----------------- |
| P0 upstream ee25953cfdf045f78e774bd335ca6d07bb39e019, stationary | hit path → svg → svg                       | []                |
| Main 13425d1537e216d977de15de56111b1ee03efd9a, stationary        | hit path → hit path → hit path             | [table]           |
| Same main, 18 px drag in 18 mouse moves                          | hit path → hit path → hit path             | [table]           |
| This change, stationary                                          | visible path → visible path → visible path | [table]           |
| This change, same slow drag                                      | visible path → visible path → visible path | []                |

For the column fixture, clicking the visible sum curve at 45% arc length
(screen x=403.25, y=290.73) returned [copy] on main and [sum] with this change.
The lines are distinct at that point. Exactly coincident strokes follow SVG
paint order.

## Cause and fix

The P0 revision captured every non-node press on the SVG root. The delegated
click listener therefore received a root target without an edge key. PR #10
already corrected stationary clicks by capturing the transparent path.

Two defects remained on main. The pan handler applied every delta but compared
only consecutive mouse positions against its drag threshold. Small moves could
pan the graph while the eventual captured click still inspected the edge.
The handler now accumulates displacement from the press until it crosses the
existing three-pixel threshold, then pans incrementally and consumes the click.

Each 12-unit transparent stroke was also painted immediately below its own
pointer-inert visible path. A later transparent stroke could intercept a click
on another visible line. All visible strokes now receive pointer input above
the wider hit areas. Both targets carry the same edge key and capture the press.
The delegated click listener remains the single public dispatch site. The
shared scene transform moves both layers together. Nodes and fields paint above
them, and labels, motion particles and the touch tooltip ignore pointer input.
Hover feedback on a transparent stroke is forwarded to its visible path.

## Reproduce and integrate

Run `npm ci`, `npx playwright install chromium`, then
`npx playwright test tests/e2e/edge-events.spec.ts`. For manual inspection run
`npm run dev` and open `/tests/e2e/fixtures/edge-events.html`. Read
`window.edges` after a click or drag. Add `?mode=column` for adjacent curves or
`?mode=mixed&direction=TB&react` to compare the bubbling event with the React
callback in `window.callbacks`.

The public detail still carries edgeKey, edge, source, target, transformType
and expression. Field IDs remain on both the public edge and the endpoints.
The React adapter forwards the same detail once. Graph Schema, event types,
registration and selection APIs retain their existing contracts. Edge paths
have no keyboard focus/activation API. This regression exercises mouse input.

The changes build on #9 / PR #10. Renderer and style edits are confined to
edge layering, pointer targeting and hover. The package manifest still reads
1.1.0. For DAP #705 use the verified PR commit recorded in the PR description
as the integration reference. Reconcile the embedded viewer's fit/minimum zoom
and title changes in the downstream integration PR and rerun consumer tests.
