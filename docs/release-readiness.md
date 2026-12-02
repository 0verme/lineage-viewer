# v1.3.0 candidate audit · 2026-12-02

Candidate source, public Registry state and the deployed gallery have separate release records. Publication and the M1 exit review are pending. Candidate tarball hashes, sizes and exact-commit test results are recorded in the preparation PR linked from [release issue #20](https://github.com/0verme/lineage-viewer/issues/20).

## GitHub and npm

The audit started at `22df0ea0459436b5e756f9a7be375da1d88327e4`. PRs #8, #10, #13, #14, #16 and #19 were merged. CI and the Cloudflare deployment succeeded for that commit. The only open PR, #17, documents source installation and overlaps with this candidate's README. No open issue preceded #20. The remote had one annotated tag, `v0.1.0-alpha.1`, and no GitHub Releases. GitHub Environment `npm` exists, with no reviewer or deployment-branch rule configured at audit time. [Main CI](https://github.com/0verme/lineage-viewer/actions/runs/46816814657) · [Worker deployment](https://github.com/0verme/lineage-viewer/actions/runs/46816814579)

| Package                        | Public npm state                | Candidate | Core peer                                                |
| ------------------------------ | ------------------------------- | --------- | -------------------------------------------------------- |
| lineage-viewer                 | 0.1.0-alpha.2, latest and alpha | 1.3.0     | —                                                        |
| @lineage-viewer/domain-adapter | HTTP 404                        | 1.3.0     | ^1.3.0 (optional)                                        |
| @lineage-viewer/react          | HTTP 404                        | 1.3.0     | ^1.3.0 (optional peer metadata, required when rendering) |

The public core alpha has SHA-512 integrity `sha512-FOPZlUrT4gYt+b7bdb2j5GY5oJb/YGMdzq74uB6tubkVveZTb6VRcMLWZhB5VbzyYwaKqQK2g+TgQmFcEHldWQ==`, gitHead `fe272ea`, and no published provenance attestation. The Registry lists `0verme` with read-write access. The auditing npm CLI returned ENEEDAUTH for `whoami`, the organization membership endpoint returned “Scope not found”, and package-level trust requires authenticated verification. A public 404 alone does not establish who controls a scoped name. [Core metadata](https://registry.npmjs.org/lineage-viewer) · [Tag history](https://github.com/0verme/lineage-viewer/tags)

## Compatibility with the public alpha

The three existing core export paths and the alpha's public root symbols remain. Existing graph inputs, search overloads, schema types and registration methods remain supported. Handle the additional event names when using exhaustive switches or `Record<LineageViewerEventName, …>`. The exported version literal changes with each version. Classes from different copies of the core have distinct private members. Resolve the React wrapper and core to the same installation. Card typography, spacing and light/dark palettes can change screenshot baselines.

## Release gates

- The public Registry must show direct-publish trust for each package to the authorized maintainer. Verify scope membership and first-package staging using the [publishing runbook](./releasing.md).
- Review and merge the preparation PR, confirm CI on the resulting main SHA and run the three-package Registry dry run there before pushing its annotated tag.
- Confirm all three immutable integrities, provenance, public clean installs, GitHub Release metadata and the deployed gallery. Enter the actual publication date in the changelog and switch the README and website install examples to the verified stable release.
