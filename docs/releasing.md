# Releasing lineage-viewer

This repository is prepared for releases but does not publish automatically from `main`. The core package is already public. Confirm package write access for the intended publisher at release time.

## One-time GitHub and npm setup

Configure npm trusted publishing on npmjs.com for GitHub owner `0verme`, repository `lineage-viewer`, workflow filename `release.yml`, and the `npm` GitHub Environment. Trusted publishing supplies the workflow's OIDC identity; do not add an npm token to this repository.

The GitHub repository already has an `npm` Environment (checked 2026-12-02). It may require reviewers and restrict deployments to protected tags. Configure the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets for the Cloudflare deployment workflow. A custom domain is configured in Cloudflare rather than through a repository `CNAME` file.

## Trusted publishing prerequisites

npm Trusted Publishing requires Node `>=22.14.0` and npm CLI `>=11.5.1`; the release workflow
pins Node `22.14.0` and npm `11.19.1` in its verification and publish jobs. The publish job runs
on a GitHub-hosted runner with `id-token: write`, uses the `npm` GitHub Environment, and publishes
to `https://registry.npmjs.org` without a long-lived npm token.

For each of the three packages, configure an npm Trusted Publisher with these exact values:

- GitHub owner: `0verme`
- Repository: `lineage-viewer`
- Workflow filename: `release.yml` (filename only, not `.github/workflows/release.yml`)
- Environment: `npm`
- Permission: allow direct `npm publish` for the current coordinator

The repository URL in `package.json` must continue to identify `0verme/lineage-viewer`. npm
Trusted Publisher configuration is per package, not per workspace, and the three package names
must each have publish permission.

A newly created connection must complete its first successful publish within two days. Configuring trust through the CLI requires npm 11.15.0 or later and an existing package. The pinned 11.19.1 CLI in CI consumes an existing OIDC configuration. [Trusted publishers](https://docs.npmjs.com/trusted-publishers/) · [npm trust](https://docs.npmjs.com/cli/commands/npm-trust/)

### First publication of the scoped packages

Use Node 22.14+ and npm 11.15+ for staged publishing. Sign in through the official login flow and confirm the account, core access and scope membership. Enable 2FA in the account settings. Create the organization if it is available and the account is authorized to own it. [npm organizations](https://www.npmjs.com/org/create) · [Staged publishing](https://docs.npmjs.com/staged-publishing/)

```sh
npm login --registry=https://registry.npmjs.org
npm whoami --registry=https://registry.npmjs.org
npm access list collaborators lineage-viewer --registry=https://registry.npmjs.org
npm org ls lineage-viewer --registry=https://registry.npmjs.org
```

For a missing scoped name, stage a distinct prerelease in an isolated directory. npm creates a public `0.0.0-stage` placeholder for a new name. The staged reservation manifest contains no executable code or dependencies. Keep its prerelease unapproved. The formal build and its provenance come from the reviewed tag workflow. Run the following only for names confirmed missing while authenticated:

```sh
reservation_dir=$(mktemp -d)
for name in domain-adapter react; do
  mkdir "$reservation_dir/$name"
  (
    set -e
    cd "$reservation_dir/$name"
    npm init -y >/dev/null
    npm pkg set "name=@lineage-viewer/$name" version=0.0.0-bootstrap.0 license=Apache-2.0 \
      description="Name reservation for lineage-viewer trusted publishing" \
      repository.type=git repository.url=git+https://github.com/0verme/lineage-viewer.git
    npm pkg delete main scripts
    npm pkg get name version dependencies peerDependencies
    npm pack --dry-run
    npm stage publish --tag bootstrap --access public --registry=https://registry.npmjs.org
    npm view "@lineage-viewer/$name" versions dist-tags dist.integrity dist.tarball --json --registry=https://registry.npmjs.org
  ) || break
done
```

Record the resulting placeholder version, URL, tags, integrity and stage ID in the release issue. Inspect each package's Settings → Trusted Publisher, add the GitHub configuration above if missing and grant direct publish. With an authenticated CLI, inspect each existing connection:

```sh
for pkg in lineage-viewer @lineage-viewer/domain-adapter @lineage-viewer/react; do
  npm trust list "$pkg" --registry=https://registry.npmjs.org
done
```

## Prepare a release

1. Start from a clean, up-to-date `main` branch and choose a SemVer version. Review the candidate compatibility notes and reconfirm the live Registry.
2. Move the relevant `Unreleased` notes in `CHANGELOG.md` into the candidate’s version section. Record the actual publication date as `## [x.y.z] - YYYY-MM-DD` once known.
3. Update all three package versions, workspace peer ranges, the lockfile, exported packageVersion, version assertions and install examples together. Run the full local checks below.
4. Open a preparation PR. Obtain a review, merge, fetch main, verify CI and repeat the Registry preflight on that commit. Verify all three package-level trusts. Create an annotated tag on the accepted main SHA: `git tag -a vX.Y.Z -m "vX.Y.Z"`.
5. Push the annotated tag to origin. The tag triggers verification, npm publication, and finally the GitHub Release. Do not create a release manually first.

Use `vX.Y.Z` for `latest`, `vX.Y.Z-alpha.N` for `alpha`, `vX.Y.Z-beta.N` for `beta`, and `vX.Y.Z-rc.N` for `next`. Other prerelease identifiers fail safely rather than publishing to `latest`.

Run these checks locally before tagging:

```sh
npm ci
npm run format:check
npm run lint
npm run typecheck
npm test
npx playwright install chromium webkit firefox
npm run test:e2e
npm run test:e2e:site
npm run build
npm run build:site
npm run test:package
npm run pack:check
npm run test:release
npm run test:workflows
npm pack --dry-run
npm run release:publish -- vX.Y.Z --dry-run
```

The release workflow performs a fresh `npm ci`, validates that the tag and all three package versions match, and repeats the build/test/package checks. Before any publication it packs all three tarballs and compares every existing Registry version with the local SHA-512 integrity. A version is skipped only when the integrity is identical; a conflicting immutable version stops the workflow before any package is published. Missing packages are then published in the fixed order `lineage-viewer`, `@lineage-viewer/domain-adapter`, `@lineage-viewer/react` with `--provenance --access public`. This makes a retry safe after a transient failure between package publishes while refusing to hide a different artifact under an existing version.

## Demo site caching

The Cloudflare deployment runs the Worker before serving `site-dist/` and enables Workers Caching with version-isolated entries. Successful responses remain in Cloudflare's edge cache for one year. Vite's fingerprinted `/assets/*` files also use a one-year immutable browser cache, while HTML and other non-fingerprinted resources use `max-age=0, must-revalidate` in browsers.

Do not enable `cross_version_cache` without also adding an explicit purge step to the deployment workflow. With the current version-isolated policy, each deployment starts with a fresh cache namespace, so changed HTML and assets take effect immediately without a manual purge. After deployment, send two requests to the same page and fingerprinted asset and inspect `CF-Cache-Status`; the warmed request should report `HIT`.

## Verify and recover

After a successful tag workflow, verify the npm package, its provenance, the GitHub Release notes, and the production gallery at `https://lineage.overme.cn/` (including `demo.html?id=<id>` and `playground.html`). Pages assets use relative paths, so the Project Pages repository subpath is preserved.

npm versions are immutable: never attempt to overwrite one. If the release coordinator reports a different Registry integrity, stop and choose a new version rather than republishing. If a transient error occurs after one or more packages publish, rerun the same tag workflow; identical published tarballs are skipped and only missing packages are attempted. If only the GitHub Release job failed, use `gh run rerun RUN_ID --failed`. The job rechecks the remote annotated tag, Registry metadata and signatures, then verifies an existing release or creates it with the job token. A full retry checks all immutable hashes before attempting missing packages. A mismatched existing release stops for inspection. If a tag, GitHub Release, and package version diverge, stop further publication and document the state.

Run `npm run test:package -- --from-registry` on the checked-out release to install the exact versions from the public Registry in fresh Vanilla, Vite TypeScript, React + adapter and Vue 3 consumers. The test builds and opens each host. After acceptance, update the website and README install commands and record the release date.
