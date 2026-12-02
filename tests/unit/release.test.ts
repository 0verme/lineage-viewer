import { describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { checkTag } from "../../scripts/release/check-tag.mjs";
import { checkExistingRelease } from "../../scripts/release/github-release.mjs";

import {
  extractChangelogEntry,
  readWorkspacePackageVersions,
  resolveDistTag,
  validateVersionTag,
  validateWorkspaceVersions,
  versionFromTag,
} from "../../scripts/release/release-utils.mjs";
import {
  classifyPublishedVersion,
  createPublishPlan,
  integrityForBytes,
  publicPackages,
  viewMetadata,
  verifyPublishedPackage,
  verifyProvenanceSource,
} from "../../scripts/release/publish-packages.mjs";

describe("release helpers", () => {
  it("publishes discoverable package metadata for the stable release", () => {
    const packageJson = JSON.parse(
      readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
    ) as {
      version: string;
      keywords: string[];
      engines: { node: string };
      files: string[];
    };
    expect(packageJson.version).toBe("1.3.2");
    expect(packageJson.keywords).toEqual([
      "data-lineage",
      "column-lineage",
      "metadata",
      "data-catalog",
      "web-component",
      "svg",
    ]);
    expect(packageJson.engines.node).toBe(">=22.13.0");
    expect(packageJson.files).toContain("docs/assets/column-lineage.png");
  });
  it("accepts a matching semantic-version tag", () => {
    expect(validateVersionTag("v1.2.3", "1.2.3")).toBe("1.2.3");
  });

  it("requires all public workspace packages to share a release version", () => {
    expect(validateWorkspaceVersions(readWorkspacePackageVersions())).toBe("1.3.2");
    expect(() =>
      validateWorkspaceVersions({
        "lineage-viewer": "1.1.0",
        "@lineage-viewer/domain-adapter": "1.1.1",
        "@lineage-viewer/react": "1.1.0",
      }),
    ).toThrow(/must match/u);
  });

  it("rejects mismatched and malformed tags", () => {
    expect(() => validateVersionTag("v1.2.4", "1.2.3")).toThrow(/does not match/u);
    expect(() => versionFromTag("latest")).toThrow(/v<semver>/u);
  });

  it("maps release channels without leaking prereleases to latest", () => {
    expect(resolveDistTag("1.2.3")).toBe("latest");
    expect(resolveDistTag("1.2.3-alpha.1")).toBe("alpha");
    expect(resolveDistTag("1.2.3-beta.1")).toBe("beta");
    expect(resolveDistTag("1.2.3-rc.1")).toBe("next");
    expect(() => resolveDistTag("1.2.3-preview.1")).toThrow(/Unsupported/u);
  });

  it("extracts only the requested changelog entry", () => {
    const changelog =
      "# Changelog\n\n## [1.2.3] - 2026-01-01\n\n### Added\n\n- Release notes.\n\n## [1.2.2]\n\n- Older notes.\n";
    expect(extractChangelogEntry(changelog, "1.2.3")).toContain("Release notes.");
    expect(extractChangelogEntry(changelog, "1.2.3")).not.toContain("Older notes.");
    expect(() => extractChangelogEntry(changelog, "1.2.4")).toThrow(/No CHANGELOG/u);
  });

  it("only skips an already published version when the tarball integrity matches", () => {
    const integrity = integrityForBytes(Buffer.from("release artifact"));
    expect(
      classifyPublishedVersion({
        name: "lineage-viewer",
        version: "1.1.0",
        expectedIntegrity: integrity,
        metadata: { versions: { "1.1.0": { dist: { integrity } } } },
      }),
    ).toMatchObject({ action: "skip" });
    expect(
      classifyPublishedVersion({
        name: "lineage-viewer",
        version: "1.1.0",
        expectedIntegrity: integrity,
        metadata: { versions: {} },
      }),
    ).toMatchObject({ action: "publish" });
    expect(() =>
      classifyPublishedVersion({
        name: "lineage-viewer",
        version: "1.1.0",
        expectedIntegrity: integrity,
        metadata: { versions: { "1.1.0": { dist: { integrity: "sha512-different" } } } },
      }),
    ).toThrow(/refusing to publish/u);
  });

  it("reads historical integrity from the registry and fails closed on manifest-shaped responses", async () => {
    const request = vi.spyOn(globalThis, "fetch");
    try {
      request.mockResolvedValueOnce(
        Response.json({
          name: "example",
          versions: { "1.0.0": { dist: { integrity: "sha512-old" } } },
        }),
      );
      expect((await viewMetadata("example"))?.versions["1.0.0"]?.dist?.integrity).toBe(
        "sha512-old",
      );
      request.mockResolvedValueOnce(Response.json({ name: "example", versions: ["1.0.0"] }));
      await expect(viewMetadata("example")).rejects.toThrow(/Invalid registry version metadata/u);
      request.mockResolvedValueOnce(new Response(null, { status: 403 }));
      await expect(viewMetadata("example")).rejects.toThrow(/HTTP 403/u);
      request.mockResolvedValueOnce(new Response(null, { status: 404 }));
      expect(await viewMetadata("@scope/missing")).toBeNull();
    } finally {
      request.mockRestore();
    }
  });

  it("plans all aligned packages before publishing any of them", () => {
    const packages = publicPackages.map((pkg) => ({
      ...pkg,
      integrity: integrityForBytes(Buffer.from(pkg.name)),
    }));
    expect(createPublishPlan(packages, {}, "1.1.0")).toEqual(
      packages.map((pkg) => ({ name: pkg.name, version: "1.1.0", action: "publish" })),
    );
  });
});

describe("release recovery", () => {
  it("preflights the whole batch and resumes in dependency order", () => {
    const version = "1.3.0";
    const packages = publicPackages.map((p) => ({
      ...p,
      integrity: integrityForBytes(Buffer.from(p.name)),
    }));
    expect(packages.map((p) => p.name)).toEqual([
      "lineage-viewer",
      "@lineage-viewer/domain-adapter",
      "@lineage-viewer/react",
    ]);
    expect(() => createPublishPlan(packages, {}, version, true)).toThrow(/first-package setup/);
    const first = packages[0]!;
    const metadata = {
      [first.name]: { versions: { [version]: { dist: { integrity: first.integrity } } } },
    };
    expect(createPublishPlan(packages, metadata, version).map((p) => p.action)).toEqual([
      "skip",
      "publish",
      "publish",
    ]);
    expect(() =>
      createPublishPlan(
        packages,
        { ...metadata, [packages[2]!.name]: metadata[first.name]! },
        version,
      ),
    ).toThrow(/immutable/);
  });

  it("requires public integrity, channel, repository and provenance before announcing", () => {
    const name = "lineage-viewer",
      version = "1.3.0",
      integrity = integrityForBytes(Buffer.from("test"));
    const manifest = {
      repository: { url: "git+https://github.com/0verme/lineage-viewer.git" },
      dist: {
        integrity,
        attestations: {
          url: "https://registry.npmjs.org/-/npm/v1/attestations/lineage-viewer@1.3.0",
          provenance: { predicateType: "https://slsa.dev/provenance/v1" },
        },
      },
    };
    const verify = (item: unknown, latest = version) =>
      verifyPublishedPackage(name, version, integrity, {
        "dist-tags": { latest },
        versions: { [version]: item },
      });
    expect(() => verify(manifest)).not.toThrow();
    expect(() => verify(null)).toThrow(/integrity/);
    expect(() => verify(manifest, "0.1.0-alpha.2")).toThrow(/dist-tag/);
    expect(() => verify({ ...manifest, repository: {} })).toThrow(/repository/);
    expect(() => verify({ ...manifest, dist: { integrity } })).toThrow(/provenance/);
    expect(() =>
      verify({ ...manifest, dist: { ...manifest.dist, integrity: "different" } }),
    ).toThrow(/integrity/);
  });

  it("matches the signed provenance statement to the tarball, tag workflow and commit", () => {
    const repo = "https://github.com/0verme/lineage-viewer",
      ref = "refs/tags/v1.3.0";
    const integrity = integrityForBytes(Buffer.from("candidate"));
    const payload = {
      predicateType: "https://slsa.dev/provenance/v1",
      subject: [{ digest: { sha512: Buffer.from(integrity.slice(7), "base64").toString("hex") } }],
      predicate: {
        buildDefinition: {
          externalParameters: {
            workflow: { repository: repo, ref, path: ".github/workflows/release.yml" },
          },
          resolvedDependencies: [{ uri: `git+${repo}@${ref}`, digest: { gitCommit: "commit" } }],
        },
      },
    };
    const bundle = {
      dsseEnvelope: { payload: Buffer.from(JSON.stringify(payload)).toString("base64") },
    };
    expect(() => verifyProvenanceSource(bundle, "v1.3.0", "commit", integrity)).not.toThrow();
    expect(() => verifyProvenanceSource(bundle, "v1.3.0", "other", integrity)).toThrow(
      /Provenance/,
    );
    expect(() => verifyProvenanceSource(bundle, "v1.3.1", "commit", integrity)).toThrow(
      /Provenance/,
    );
    expect(() =>
      verifyProvenanceSource(
        bundle,
        "v1.3.0",
        "commit",
        integrityForBytes(Buffer.from("different")),
      ),
    ).toThrow(/Provenance/);
  });

  it("accepts an identical GitHub Release on retry and rejects divergent metadata", () => {
    const release = { tag_name: "v1.3.0", draft: false, prerelease: false, body: "Notes\r\n" };
    expect(() => checkExistingRelease(release, "v1.3.0", "Notes\n")).not.toThrow();
    for (const difference of [
      { draft: true },
      { prerelease: true },
      { tag_name: "v1.2.0" },
      { body: "Other" },
    ])
      expect(() => checkExistingRelease({ ...release, ...difference }, "v1.3.0", "Notes")).toThrow(
        /does not match/,
      );
  });

  it("requires a remote annotated tag on the checked-out main history", () => {
    const cwd = mkdtempSync(join(tmpdir(), "lineage-tags-"));
    const git = (...args: string[]) =>
      execFileSync(
        "git",
        [
          "-c",
          "user.name=Release Test",
          "-c",
          "user.email=test@example.invalid",
          "-c",
          "commit.gpgsign=false",
          "-c",
          "tag.gpgsign=false",
          ...args,
        ],
        { cwd, stdio: "pipe" },
      );
    try {
      git("init", "-b", "main");
      git("commit", "--allow-empty", "-m", "reviewed");
      git("remote", "add", "origin", ".");
      git("update-ref", "refs/remotes/origin/main", "HEAD");
      git("tag", "-a", "v1.3.0", "-m", "release");
      expect(() => checkTag("v1.3.0", cwd)).not.toThrow();
      git("tag", "v1.3.1");
      expect(() => checkTag("v1.3.1", cwd)).toThrow();
      expect(() => checkTag("v1.3.2", cwd)).toThrow();
      git("commit", "--allow-empty", "-m", "unmerged");
      expect(() => checkTag("v1.3.0", cwd)).toThrow();
      git("tag", "-a", "v1.3.2", "-m", "unmerged");
      expect(() => checkTag("v1.3.2", cwd)).toThrow();
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
});
