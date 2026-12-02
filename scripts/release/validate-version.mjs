import { readFileSync } from "node:fs";
import {
  extractChangelogEntry,
  readWorkspacePackageVersions,
  validateVersionTag,
  validateWorkspaceVersions,
} from "./release-utils.mjs";

const tag = process.argv[2];
const version = validateVersionTag(tag, validateWorkspaceVersions(readWorkspacePackageVersions()));
const changelog = readFileSync(new URL("../../CHANGELOG.md", import.meta.url), "utf8");
if (!extractChangelogEntry(changelog, version))
  throw new Error(`Empty CHANGELOG entry for ${version}.`);
process.stdout.write(`${version}\n`);
