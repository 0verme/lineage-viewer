import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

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
    expect(packageJson.version).toBe("1.1.0");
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
    expect(validateWorkspaceVersions(readWorkspacePackageVersions())).toBe("1.1.0");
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
