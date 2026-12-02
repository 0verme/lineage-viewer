# Release candidate readiness · 2026-12-02

**Recommended target: 1.3.0**, as a separate release decision after the maintainers confirm package ownership and OIDC access. The manifests and exported version in this PR stay at 1.1.0. The series is recorded under Unreleased.

## Registry and history

| Package                        | Public npm versions              | Current checkout | Peer constraints                                               |
| ------------------------------ | -------------------------------- | ---------------- | -------------------------------------------------------------- |
| lineage-viewer                 | 0.1.0-alpha.2 (latest and alpha) | 1.1.0            | None                                                           |
| @lineage-viewer/domain-adapter | Public Registry returned 404     | 1.1.0            | Optional core ^1.1.0                                           |
| @lineage-viewer/react          | Public Registry returned 404     | 1.1.0            | Core ^1.1.0 (optional peer metadata), React ^18.3.0 or ^19.0.0 |

The React wrapper imports the core at runtime. Install both together. No package had a public 1.3.0 version on the audit date. A 404 establishes public visibility only. Scope ownership and permission to publish still require a maintainer. The remote had one tag, `v0.1.0-alpha.1`, and no GitHub Releases. Commits `3cf1e7c` and `03c1eb6` prepared 1.0.0 and 1.1.0 in source. The registry alpha points to `fe272ea`. [npm core metadata](https://registry.npmjs.org/lineage-viewer) · [Git tags](https://github.com/0verme/lineage-viewer/tags) · [GitHub Releases](https://github.com/0verme/lineage-viewer/releases)

## Compatibility decision

Compared the unpacked Registry alpha declarations and defaults with the candidate build. All 28 former root exports and all three package export paths remain. A strict TypeScript comparison accepted the former public element shape, the existing event payloads, search overloads, schema inputs and option inputs. The new export operations are additive. The original defaults for direction, fit, validation, dimensions, gaps, highlight, view mode, labels and loops are retained. New hosts opt in to animation, field density controls and semantic zoom.

Two migration details matter. A TypeScript consumer using an exhaustive switch or a `Record<LineageViewerEventName, …>` must account for the additional event names. For a wrapper, resolve the core and its element type from the same installation: concrete classes from two installed versions contain private members and are nominally incompatible. Existing screenshot baselines can change with card typography, field spacing, arrow hit handling and theme colors. The alpha has no published stable 1.x contract; the candidate would be the first public stable version. The 1.3.0 recommendation follows the source roadmap and requires acceptance of these alpha-to-stable changes. There is no published scoped-package API to migrate.

## Verified in the candidate

- [x] Three aligned manifests, exported version, public declarations and workspace peer constraints. An offline lockfile-only install produced no lockfile diff.
- [x] Built three real tarballs. Temporary Vanilla and Vite TypeScript consumers installed the core tarball. The clean React + domain consumer installed all three together. Browser checks decoded a 2× PNG and read labels from an SVG through the typed React ref.
- [x] All tarballs include compiled modules, declarations, package metadata, README, Apache LICENSE and NOTICE. The core includes the export guide. Evidence, screen recordings, test fixtures, local paths and caches are outside the published file lists.
- [x] Formatting, lint, typecheck, unit and release-helper tests, workflow validation, core and static site builds, package consumer and pack checks. Browser tests include the existing motion, pointer, cards, Workbench and large-graph cases. [Browser measurements and artifacts](./evidence/export/README.md)
- [x] Production build regression and live-site smoke for the gallery, Demo and Playground. The live site displays the previously deployed build.
- [x] Dry-run coordinator preflight for source version 1.1.0. It read the Registry and built an ordered three-package plan. No publish job ran.
- [x] GitHub Environment `npm` exists. Each package manifest identifies the correct public repository. The workflow pins Node 22.14.0 and npm 11.5.1 and grants the publish job OIDC permission.

## Maintainer steps for a formal release

- [ ] Recheck live versions and immutable integrities. Confirm control of the core and scope, complete any first scoped publication, then verify direct-publish trust independently for each package. [Publishing runbook](./releasing.md)
- [ ] Approve the version, synchronize versions and dependency constraints, promote the Unreleased notes, and rerun the checks on those exact tarballs.
- [ ] Create the authorized tag and verify npm provenance, dist-tags and the GitHub Release after the release workflow finishes.

## Draft release notes

- Trace selected field or table dependencies hop by hop with the optional magpie animation. The static highlight survives motion limits and reduced-motion preferences. [PR #8](https://github.com/0verme/lineage-viewer/pull/8)
- Read asset type, status and field data types directly on cards, with a bilingual gallery and host-defined light/dark palettes. [PR #10](https://github.com/0verme/lineage-viewer/pull/10)
- Inspect visible edges and receive their actual endpoints and mapping evidence. Dragging the canvas suppresses accidental edge clicks. [PR #13](https://github.com/0verme/lineage-viewer/pull/13)
- Search, trace and inspect from a shared analysis Workbench in the Demo and JSON Playground. [PR #14](https://github.com/0verme/lineage-viewer/pull/14)
- Explore large graphs with field density, semantic zoom, bounded upstream/downstream scopes, a MiniMap, and a bounded flight duration. [PR #16](https://github.com/0verme/lineage-viewer/pull/16)
- Save the viewport, projected scene or bounded lineage locally as a standalone SVG or a 1×–3× PNG. Hosts control the filename, download and feedback. [Image export guide](./export.md)
