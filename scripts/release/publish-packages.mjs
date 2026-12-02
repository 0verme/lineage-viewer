import { createHash } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  readWorkspacePackageVersions,
  resolveDistTag,
  validateVersionTag,
  validateWorkspaceVersions,
} from "./release-utils.mjs";

export const publicPackages = [
  { name: "lineage-viewer", workspace: null },
  { name: "@lineage-viewer/domain-adapter", workspace: "@lineage-viewer/domain-adapter" },
  { name: "@lineage-viewer/react", workspace: "@lineage-viewer/react" },
];

const root = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const registry = (process.env.NPM_REGISTRY_URL || "https://registry.npmjs.org").replace(/\/$/u, "");

export function integrityForBytes(bytes) {
  return `sha512-${createHash("sha512").update(bytes).digest("base64")}`;
}

export function classifyPublishedVersion({ name, version, expectedIntegrity, metadata }) {
  const published = metadata?.versions?.[version];
  if (!published) return { name, version, action: "publish" };

  const actualIntegrity = published.dist?.integrity;
  if (actualIntegrity !== expectedIntegrity) {
    throw new Error(
      `${name}@${version} already exists on npm with integrity ${actualIntegrity ?? "<missing>"}; ` +
        `refusing to publish a different tarball with an immutable version.`,
    );
  }
  return { name, version, action: "skip", integrity: expectedIntegrity };
}

export function createPublishPlan(
  packages,
  metadataByName,
  version,
  requireExistingPackages = false,
) {
  if (requireExistingPackages) {
    const missing = packages.filter(({ name }) => !metadataByName[name]);
    if (missing.length)
      throw new Error(
        `Complete first-package setup and confirm trust before publishing: ${missing.map((p) => p.name).join(", ")}.`,
      );
  }
  return packages.map((pkg) =>
    classifyPublishedVersion({
      name: pkg.name,
      version,
      expectedIntegrity: pkg.integrity,
      metadata: metadataByName[pkg.name],
    }),
  );
}

function npmInvocation(args) {
  const npmExecPath = process.env.npm_execpath;
  if (npmExecPath) return [process.execPath, [npmExecPath, ...args]];
  return [process.platform === "win32" ? "npm.cmd" : "npm", args];
}

function runNpm(args) {
  const [command, commandArgs] = npmInvocation(args);
  const result = spawnSync(command, commandArgs, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || `npm ${args.join(" ")} failed.`);
  }
  return result.stdout;
}

export async function viewMetadata(name) {
  // npm view --json returns the latest manifest, whose versions field is only a list of strings.
  // The registry packument also contains the immutable integrity of every historical version.
  const response = await fetch(registry + "/" + encodeURIComponent(name), {
    headers: { accept: "application/json" },
  });
  if (response.status === 404) return null;
  if (!response.ok)
    throw new Error(`Registry preflight for ${name} failed (HTTP ${response.status}).`);
  const metadata = await response.json();
  if (
    metadata.name !== name ||
    !metadata.versions ||
    typeof metadata.versions !== "object" ||
    Array.isArray(metadata.versions)
  )
    throw new Error(`Invalid registry version metadata for ${name}.`);
  return metadata;
}

export function verifyPublishedPackage(name, version, integrity, metadata) {
  const manifest = metadata?.versions?.[version];
  if (!integrity?.startsWith("sha512-") || !manifest || manifest.dist?.integrity !== integrity)
    throw new Error(`Missing version or incorrect integrity for ${name}@${version}.`);
  if (metadata["dist-tags"]?.[resolveDistTag(version)] !== version)
    throw new Error(`Incorrect dist-tag for ${name}@${version}.`);
  if (manifest.repository?.url !== "git+https://github.com/0verme/lineage-viewer.git")
    throw new Error(`Unexpected repository for ${name}.`);
  const attestations = manifest.dist.attestations;
  if (
    !attestations?.url?.startsWith(registry + "/-/npm/v1/attestations/") ||
    !attestations.provenance?.predicateType?.startsWith("https://slsa.dev/provenance/")
  )
    throw new Error(`Missing npm provenance for ${name}@${version}.`);
}

export function verifyProvenanceSource(bundle, tag, sha, integrity) {
  const statement = JSON.parse(Buffer.from(bundle.dsseEnvelope.payload, "base64").toString("utf8"));
  const build = statement.predicate?.buildDefinition;
  const workflow = build?.externalParameters?.workflow;
  const repo = "https://github.com/0verme/lineage-viewer";
  const ref = "refs/tags/" + tag;
  const digest = Buffer.from(integrity.slice("sha512-".length), "base64").toString("hex");
  if (
    statement.predicateType !== "https://slsa.dev/provenance/v1" ||
    !statement.subject?.some((s) => s.digest?.sha512 === digest) ||
    workflow?.repository !== repo ||
    workflow?.ref !== ref ||
    workflow?.path !== ".github/workflows/release.yml" ||
    !build.resolvedDependencies?.some(
      (d) => d.uri === `git+${repo}@${ref}` && d.digest?.gitCommit === sha,
    )
  )
    throw new Error(`Provenance does not identify the release workflow at ${tag} (${sha}).`);
}

async function verifyRegistry(version, integrities, commit) {
  for (const { name } of publicPackages) {
    // The public read endpoint can lag a successful write.
    for (let attempt = 1; ; attempt++) {
      try {
        const metadata = await viewMetadata(name);
        verifyPublishedPackage(name, version, integrities[name], metadata);
        if (commit) {
          const { url, provenance } = metadata.versions[version].dist.attestations;
          const response = await fetch(url);
          if (!response.ok) throw new Error(`Attestation lookup failed (HTTP ${response.status}).`);
          const { attestations } = await response.json();
          const record = attestations.find((a) => a.predicateType === provenance.predicateType);
          if (!record?.bundle) throw new Error(`No provenance bundle for ${name}@${version}.`);
          verifyProvenanceSource(record.bundle, `v${version}`, commit, integrities[name]);
        }
        break;
      } catch (error) {
        if (attempt >= 6) throw error;
        await new Promise((resolve) => setTimeout(resolve, 5000));
      }
    }
    process.stdout.write(`Verified ${name}@${version} ${integrities[name]}\n`);
  }
}

function packPackage(pkg, destination) {
  const args = ["pack", "--json", "--pack-destination", destination];
  if (pkg.workspace) args.push("--workspace", pkg.workspace);
  const report = JSON.parse(runNpm(args))[0];
  if (!report?.filename) throw new Error(`npm pack returned no tarball for ${pkg.name}.`);
  const tarball = join(destination, report.filename);
  return { ...pkg, tarball, integrity: integrityForBytes(readFileSync(tarball)) };
}

async function main() {
  const tag = process.argv[2];
  const dryRun = process.argv.includes("--dry-run");
  const version = validateVersionTag(
    tag,
    validateWorkspaceVersions(readWorkspacePackageVersions()),
  );
  const distTag = resolveDistTag(version);
  if (process.argv.includes("--verify-only")) {
    if (!process.env.GITHUB_SHA)
      throw new Error("Expected a release commit for provenance verification.");
    await verifyRegistry(
      version,
      JSON.parse(process.env.RELEASE_INTEGRITIES),
      process.env.GITHUB_SHA,
    );
    return;
  }
  const destination = await mkdtemp(join(tmpdir(), "lineage-viewer-release-"));

  try {
    const packages = publicPackages.map((pkg) => packPackage(pkg, destination));
    const metadataEntries = await Promise.all(
      packages.map(async (pkg) => [pkg.name, await viewMetadata(pkg.name)]),
    );
    const metadata = Object.fromEntries(metadataEntries);
    const plan = createPublishPlan(packages, metadata, version, !dryRun);
    for (const item of plan) {
      if (item.action === "skip")
        verifyPublishedPackage(item.name, version, item.integrity, metadata[item.name]);
    }
    for (const item of plan) process.stdout.write(`${item.action}: ${item.name}@${item.version}\n`);
    if (dryRun) return;

    for (const pkg of packages) {
      const item = plan.find((candidate) => candidate.name === pkg.name);
      if (item.action === "skip") continue;
      runNpm([
        "publish",
        pkg.tarball,
        "--provenance",
        "--access",
        "public",
        "--tag",
        distTag,
        "--registry",
        registry,
      ]);
    }
    const integrities = Object.fromEntries(packages.map((pkg) => [pkg.name, pkg.integrity]));
    await verifyRegistry(version, integrities);
    if (process.env.GITHUB_OUTPUT)
      appendFileSync(process.env.GITHUB_OUTPUT, `integrities=${JSON.stringify(integrities)}\n`);
  } finally {
    await rm(destination, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
