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

/** True once Hive has written anything under refs/hive/v1 (the ref itself or a sub-ref). */
export function isInitialised(repo) {
  const result = run("git", ["for-each-ref", "--format=%(refname)", "refs/hive/v1"], repo);
  return result.code === 0 && result.stdout.trim() !== "";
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
