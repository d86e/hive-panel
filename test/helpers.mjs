import { spawnSync } from "node:child_process";

/** Run git in dir and return trimmed stdout; throw on failure. */
export function git(dir, args) {
  const result = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
  if (result.status !== 0) throw new Error("git " + args.join(" ") + " failed: " + (result.stderr || "").trim());
  return result.stdout.trim();
}

/** Write refs/hive/v1 -> a real blob. update-ref refuses objects that do not exist. */
export function writeHiveRef(dir) {
  const blob = spawnSync("git", ["hash-object", "-w", "--stdin"], { cwd: dir, encoding: "utf8", input: "hive\n" });
  if (blob.status !== 0) throw new Error("git hash-object failed: " + (blob.stderr || "").trim());
  git(dir, ["update-ref", "refs/hive/v1", blob.stdout.trim()]);
}

/** A fresh git repository with the Hive ref namespace present. */
export function initialisedRepo(dir) {
  git(dir, ["init", "-q"]);
  writeHiveRef(dir);
}
