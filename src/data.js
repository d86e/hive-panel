import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

function run(file, args, cwd) {
  const result = spawnSync(file, args, { cwd, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  return { code: result.status, stdout: result.stdout || "", stderr: result.stderr || "" };
}

function json(file, args, cwd, fallback) {
  const result = run(file, args, cwd);
  if (result.code !== 0) return fallback;
  try { return JSON.parse(result.stdout); } catch { return fallback; }
}

export function readMode(repo) {
  const result = run("git", ["cat-file", "-p", "refs/hive/v1/mode"], repo);
  if (result.code !== 0) return { mode: "free" };
  try { return JSON.parse(result.stdout); } catch { return { mode: "free" }; }
}

export function readEvents(repo, limit = 80) {
  const file = path.join(repo, ".hive", "events.jsonl");
  if (!fs.existsSync(file)) return [];
  const lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean).slice(-limit);
  return lines.map((line) => {
    try { return JSON.parse(line); } catch { return null; }
  }).filter(Boolean).reverse();
}

/**
 * Files `hive init` writes before any git ref exists. Either one is enough to
 * call the repository initialised: the refs under refs/hive/v1 only appear on
 * the first board/mode/task write, which can be much later.
 */
export const INIT_MARKERS = [
  path.join(".hive", "roles.yaml"),
  path.join(".hive", "config.json"),
];

/**
 * True once `hive init` has written its `.hive/` marker files, or git has a ref
 * under refs/hive/v1 (the ref itself or a sub-ref such as refs/hive/v1/mode).
 * Checking only the refs kept a just-initialised repository (and the page) on
 * the "Initialise Hive" pane until something else wrote a ref.
 *
 * @param {string} repo - repository root.
 * @returns {boolean} whether the repository counts as Hive-initialised.
 */
export function isInitialised(repo) {
  const result = run("git", ["for-each-ref", "--format=%(refname)", "refs/hive/v1"], repo);
  if (result.code === 0 && result.stdout.trim() !== "") return true;
  return INIT_MARKERS.some((marker) => fs.existsSync(path.join(repo, marker)));
}

export function snapshot(repo, env = process.env) {
  const initialised = isInitialised(repo);
  const data = {
    at: new Date().toISOString(),
    repo,
    initialised,
    mode: readMode(repo),
    board: [],
    tasks: [],
    stats: null,
    events: readEvents(repo),
  };
  if (!initialised) return data;
  const hive = env.HIVE_BIN || "hive";
  const tasks = env.HIVE_TASKS_BIN || "hive-tasks";
  return {
    ...data,
    board: json(hive, ["board", "--json"], repo, []),
    tasks: json(tasks, ["list", "--json"], repo, []),
    stats: json(tasks, ["stats", "--json"], repo, null),
  };
}
