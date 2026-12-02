import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { versionFromTag } from "./release-utils.mjs";

export function checkTag(tag, cwd = process.cwd()) {
  versionFromTag(tag);
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  const ref = `refs/tags/${tag}`;
  const refs = git("ls-remote", "--exit-code", "origin", ref, ref + "^{}")
    .split("\n")
    .map((line) => line.split("\t"));
  const remote = new Map(refs.map(([sha, name]) => [name, sha]));
  if (
    remote.get(ref) !== git("rev-parse", ref) ||
    remote.get(ref + "^{}") !== git("rev-parse", "HEAD")
  )
    throw new Error("The remote annotated tag must point to this checkout.");
  git("merge-base", "--is-ancestor", "HEAD", "origin/main");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) checkTag(process.argv[2]);
