import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolveDistTag, versionFromTag } from "./release-utils.mjs";

export function checkExistingRelease(release, tag, notes) {
  if (
    release.tag_name !== tag ||
    release.draft ||
    release.prerelease !== (resolveDistTag(versionFromTag(tag)) !== "latest") ||
    release.body?.replaceAll("\r\n", "\n").trim() !== notes.trim()
  )
    throw new Error(`Existing GitHub Release does not match ${tag} and its reviewed notes.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [tag, notesFile] = process.argv.slice(2);
  const prerelease = resolveDistTag(versionFromTag(tag)) !== "latest";
  const notes = readFileSync(notesFile, "utf8");
  const lookup = () =>
    fetch(
      `${process.env.GITHUB_API_URL}/repos/${process.env.GITHUB_REPOSITORY}/releases/tags/${encodeURIComponent(tag)}`,
      {
        headers: {
          authorization: `Bearer ${process.env.GH_TOKEN}`,
          accept: "application/vnd.github+json",
        },
      },
    );
  let response = await lookup();
  if (response.status === 404) {
    execFileSync(
      "gh",
      [
        "release",
        "create",
        tag,
        "--verify-tag",
        "--title",
        tag,
        "--notes-file",
        notesFile,
        ...(prerelease ? ["--prerelease"] : []),
      ],
      { stdio: "inherit" },
    );
    response = await lookup();
  }
  if (!response.ok) throw new Error(`GitHub Release lookup failed (HTTP ${response.status}).`);
  checkExistingRelease(await response.json(), tag, notes);
}
