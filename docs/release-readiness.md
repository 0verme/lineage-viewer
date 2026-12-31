# Release readiness

## Published v1.6.0 · 2026-12-31

All three packages resolved to `latest=1.6.0` on the public npm Registry. Annotated tag `8c9dbea4e6d012df495965c03db2a26c7273d9bb` points to commit `e58479951f3612c75e73dd846f2dd18a72660363` from [PR #38](https://github.com/0verme/lineage-viewer/pull/38). The [GitHub Release](https://github.com/0verme/lineage-viewer/releases/tag/v1.6.0) notes match the tagged changelog. [Main CI](https://github.com/0verme/lineage-viewer/actions/runs/52892444562) · [Release workflow](https://github.com/0verme/lineage-viewer/actions/runs/52893127239)

| Registry package                                                                                       | Verified SHA-512 integrity                                                                        |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| [lineage-viewer](https://www.npmjs.com/package/lineage-viewer/v/1.6.0)                                 | `sha512-WOte/9LVbKeyGE72o/HXARq7Xl59pmvwyPdmRlEEY7MJxcBtl9mJ+eF+0HUBerdD70g/Er72RUiO6mZWJeOe2Q==` |
| [@lineage-viewer/domain-adapter](https://www.npmjs.com/package/@lineage-viewer/domain-adapter/v/1.6.0) | `sha512-Wm5IZj8GmN0W5ZBgGoRq2RTiWOTxPTs9cYMkTtajLCM0Nmm7dd5DvK5X+jFdEj7pB00uKQX0Lxe3+UfIx5czRw==` |
| [@lineage-viewer/react](https://www.npmjs.com/package/@lineage-viewer/react/v/1.6.0)                   | `sha512-IjRiP/26T3sOxMRa5HR/sieZxrGD4latyQyUAfaH9C5ZIrBrnSgksJAXZ2sro6HM4N7wp7WllR/VduhIYamcSA==` |

Registry reads initially lagged publication. A retry encountered an existing domain adapter version. Once the Registry returned all three matching digests, the coordinator skipped all three packages. After a cached HTTP 404 for the core tarball expired, the release job verified the signatures and SLSA provenance for the workflow, tag, commit and package digests.

The public tarballs matched the preflight builds byte for byte. An empty-cache installation passed the npm signature audit. The Vanilla, Vite TypeScript, React with domain adapter, and Vue consumers passed against the published packages. [Host installation guide](./production-integration.md)

## Historical v1.5.0 release · 2026-12-30

All three packages resolved to `latest=1.5.0` on the public npm Registry. Annotated tag `bd3374fe6ce17a59054cc95c077943cadb004f74` points to main commit `20dab81ad87ceb17e8ac1978a78ca023f0fe2885` from [PR #35](https://github.com/0verme/lineage-viewer/pull/35). The stable GitHub Release notes match the tagged changelog. [Release](https://github.com/0verme/lineage-viewer/releases/tag/v1.5.0) · [Main CI](https://github.com/0verme/lineage-viewer/actions/runs/52680984339) · [Release workflow](https://github.com/0verme/lineage-viewer/actions/runs/52681509929)

| Registry package                                                                                       | Verified SHA-512 integrity                                                                        |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| [lineage-viewer](https://www.npmjs.com/package/lineage-viewer/v/1.5.0)                                 | `sha512-/IXgkYpUXTJJAzE8KScPvCP0dSMbPkClKxdrQD4001GLXeGhHjGfOA7xfHuc1nAnUuCjEXNur6bB7D4gJS4Jtg==` |
| [@lineage-viewer/domain-adapter](https://www.npmjs.com/package/@lineage-viewer/domain-adapter/v/1.5.0) | `sha512-XUSr/CvqTAeFM+cmghe/7ZqqWEoHS0MHrhYPpGWuZzl9WnjjOLo9RSQ6zR43pIU1vU1loZxoRAdXx321xFtT6g==` |
| [@lineage-viewer/react](https://www.npmjs.com/package/@lineage-viewer/react/v/1.5.0)                   | `sha512-8vAE/106ui/+CZ8rYkobHhXdq1lLnhZ0TPpTdkyn1nApHMUXdZUKeACWUd3ucZ65OivKrJwc+x6vLMahUDnDrw==` |

The first verification ran before all three versions were visible on the Registry. Once the versions appeared, the workflow recognized all three published artifacts and skipped publication on retry. The GitHub Release job succeeded after a cached HTTP 404 for the core tarball expired. Downloaded tarballs matched the preflight hashes. Registry signatures and SLSA provenance verified for the release workflow, tag, commit and package digests.

Fresh installs passed the Vanilla, Vite TypeScript, React with domain adapter, and Vue consumer checks. Six additional browser tests exercised the published packages in Chromium, Firefox and WebKit, covering card and edge styling, field selection, hit testing and SVG and PNG export. [Host installation guide](./production-integration.md)

## Historical v1.4.0 release · 2026-12-02

All three npm packages resolved to `latest=1.4.0` at verification. Annotated tag `68be945fc9756b29e1182f4a8b4bf87c4f2700e1` points to main commit `4faf0690d31645193341670ee2e155b43ca2729f`, which contains PRs #30 and #31. The stable GitHub Release notes match the tagged CHANGELOG. [Release](https://github.com/0verme/lineage-viewer/releases/tag/v1.4.0) · [Main CI](https://github.com/0verme/lineage-viewer/actions/runs/46885993311) · [Release workflow](https://github.com/0verme/lineage-viewer/actions/runs/46886581152)

| Registry package                                                                                       | Verified SHA-512 integrity                                                                        |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| [lineage-viewer](https://www.npmjs.com/package/lineage-viewer/v/1.4.0)                                 | `sha512-/puPi2UEyhO4v6fSrlOI6br/Ltx1ucNP9tuc0MlJ59kDkbhnFZJGVarpkNS31/eLCxRIjRTgT9cGPnu8wyFQHA==` |
| [@lineage-viewer/domain-adapter](https://www.npmjs.com/package/@lineage-viewer/domain-adapter/v/1.4.0) | `sha512-TfLUOqJ5FsrzkgomMDe7WG1AamZ4QaKJJ+N9tpidA31ZEV7jKe1icZ+R737q15zk73QcImA5EG4nQqMUvOUnsA==` |
| [@lineage-viewer/react](https://www.npmjs.com/package/@lineage-viewer/react/v/1.4.0)                   | `sha512-F1XQX+pNhd5WjR8MrNBaGQkySMhhDj+patlopuinYXJ6/z9GXEwpwhOr/2/jD0VPoHTdC26QFHcX3y7MenxrgQ==` |

The Registry tarballs matched the preflight artifacts byte for byte. Registry signatures and SLSA provenance verified for the release workflow, tag, commit and package digests.

Fresh Registry installs passed the Vanilla, Vite TypeScript, React with domain adapter, and Vue consumer checks. A separate consumer passed 21 browser tests across Chromium, Firefox and WebKit for the public MiniMap, stable relation inspection, parallel stroke and halo picking, fitting 100 nodes on a 390×360 canvas, and standalone SVG and decoded PNG export. The DAP integration snapshot also passed its 21 Remote tests with the official packages. [Host installation guide](./production-integration.md)

## Historical v1.3.1 release · 2026-12-02

At publication all three npm packages had `latest=1.3.1`. The stable GitHub Release was published at 08:54 UTC from annotated tag `v1.3.1` at commit `5cdc139`. [Release](https://github.com/0verme/lineage-viewer/releases/tag/v1.3.1) · [Release workflow](https://github.com/0verme/lineage-viewer/actions/runs/46844503409)

## Historical v1.3.1 patch candidate · 2026-12-02

The published v1.3.0 tag resolves to `e0646eeb9182467a99b94dbaeea38fad8391ebe0`. The patch starts from `f30cac66954be79645ddc9517ffa7e8faeb9e3f8`, the merge of [PR #22](https://github.com/0verme/lineage-viewer/pull/22). The only intervening changes add edge shadow parts and document their use. At preflight all three public packages had `latest=1.3.0` and no 1.3.1 version. The [previous release workflow](https://github.com/0verme/lineage-viewer/actions/runs/46830025494) published all three with GitHub Actions OIDC.

Before tagging, verify the preparation merge and #22 with `git merge-base --is-ancestor` against the exact remote main commit, confirm its CI and run the three-package Registry preflight. Push the annotated tag only after rechecking remote main. [Publishing runbook](./releasing.md)

## Historical v1.3.0 release verification · 2026-12-02

At publication the three public npm packages resolved to 1.3.0 on `latest`. Annotated tag `ab544d913ae36d7c57e55da7698870db64358cae` points to main commit `e0646eeb9182467a99b94dbaeea38fad8391ebe0`. The stable GitHub Release was published at 07:31 UTC. Its notes match the tagged changelog. [Release](https://github.com/0verme/lineage-viewer/releases/tag/v1.3.0) · [Release workflow](https://github.com/0verme/lineage-viewer/actions/runs/46830025494) · [Preparation PR](https://github.com/0verme/lineage-viewer/pull/21)

Each public tarball matches the candidate integrity. The Registry signatures and SLSA provenance verified, including the workflow filename, tag, commit and tarball digest.

| Package                                                                                        | Public version | SHA-512 integrity                                                                                 |
| ---------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------- |
| [lineage-viewer](https://www.npmjs.com/package/lineage-viewer)                                 | 1.3.0          | `sha512-qL7VzyP+MmKCm52WLXNWIbaUm/KGgEaUmc+umYQ70VNGtTcO1U6K1Vfa4LVRhDw35/C9Xv5BeRuEvf5a8bIMqQ==` |
| [@lineage-viewer/domain-adapter](https://www.npmjs.com/package/@lineage-viewer/domain-adapter) | 1.3.0          | `sha512-uD2KLvwnCRwoPpy67kZSth/HdjIpgMOJKJhz3+RCNpfiSRwbrDGN7QlT3IaQzljvKEv/mTl8awDV5ijvQodPjQ==` |
| [@lineage-viewer/react](https://www.npmjs.com/package/@lineage-viewer/react)                   | 1.3.0          | `sha512-GZOrwyRZNFlK4NhSUst0EKRlWNvQkDfWGO3F3MTI/mezNUjrf/gVJiQjz3+mgsQvpOpU0b7T+10x95cENm7S7A==` |

Clean Registry installs resolved both the core by default and the three exact versions together. Vanilla, Vite TypeScript, React + domain adapter and Vue 3 passed production-build browser checks for rendering, selection, density, flight and SVG/PNG export. Twelve live browser checks covered both languages, all gallery and Playground links, wide tables, bounded analysis, the MiniMap and downloads. The deployed HTML and referenced JS/CSS at main `f30cac6` matched that commit's local site build. [Production gallery](https://lineage.overme.cn/) · [Cloudflare deployment](https://github.com/0verme/lineage-viewer/actions/runs/46830809963)

## Historical v1.3.0 candidate audit · 2026-12-02

Candidate source, public Registry state and the deployed gallery have separate release records. Publication and the M1 exit review were pending at preflight. Candidate tarball hashes, sizes and exact-commit test results are recorded in the preparation PR linked from [release issue #20](https://github.com/0verme/lineage-viewer/issues/20).

### GitHub and npm

The audit started at `22df0ea0459436b5e756f9a7be375da1d88327e4`. PRs #8, #10, #13, #14, #16 and #19 were merged. CI and the Cloudflare deployment succeeded for that commit. The only open PR, #17, documents source installation and overlaps with this candidate's README. No open issue preceded #20. The remote had one annotated tag, `v0.1.0-alpha.1`, and no GitHub Releases. GitHub Environment `npm` exists, with no reviewer or deployment-branch rule configured at audit time. [Main CI](https://github.com/0verme/lineage-viewer/actions/runs/46816814657) · [Worker deployment](https://github.com/0verme/lineage-viewer/actions/runs/46816814579)

| Package                        | Public npm state                | Candidate | Core peer                                                |
| ------------------------------ | ------------------------------- | --------- | -------------------------------------------------------- |
| lineage-viewer                 | 0.1.0-alpha.2, latest and alpha | 1.3.0     | —                                                        |
| @lineage-viewer/domain-adapter | HTTP 404                        | 1.3.0     | ^1.3.0 (optional)                                        |
| @lineage-viewer/react          | HTTP 404                        | 1.3.0     | ^1.3.0 (optional peer metadata, required when rendering) |

The public core alpha has SHA-512 integrity `sha512-FOPZlUrT4gYt+b7bdb2j5GY5oJb/YGMdzq74uB6tubkVveZTb6VRcMLWZhB5VbzyYwaKqQK2g+TgQmFcEHldWQ==`, gitHead `fe272ea`, and no published provenance attestation. The Registry lists `0verme` with read-write access. The auditing npm CLI returned ENEEDAUTH for `whoami`, the organization membership endpoint returned “Scope not found”, and package-level trust requires authenticated verification. A public 404 alone does not establish who controls a scoped name. [Core metadata](https://registry.npmjs.org/lineage-viewer) · [Tag history](https://github.com/0verme/lineage-viewer/tags)

### Compatibility with the public alpha

The three existing core export paths and the alpha's public root symbols remain. Existing graph inputs, search overloads, schema types and registration methods remain supported. Handle the additional event names when using exhaustive switches or `Record<LineageViewerEventName, …>`. The exported version literal changes with each version. Classes from different copies of the core have distinct private members. Resolve the React wrapper and core to the same installation. Card typography, spacing and light/dark palettes can change screenshot baselines.

### Release gates

- The public Registry must show direct-publish trust for each package to the authorized maintainer. Verify scope membership and first-package staging using the [publishing runbook](./releasing.md).
- Review and merge the preparation PR, confirm CI on the resulting main SHA and run the three-package Registry dry run there before pushing its annotated tag.
- Confirm all three immutable integrities, provenance, public clean installs, GitHub Release metadata and the deployed gallery. Enter the actual publication date in the changelog and switch the README and website install examples to the verified stable release.
