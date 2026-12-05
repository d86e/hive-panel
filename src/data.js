import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { eventLineKey, parseEventLineKey } from "./event-store.js";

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

export const EVENT_PAGE_LIMIT = 80;

export function readEventRows(repo) {
  const file = path.join(repo, ".hive", "events.jsonl");
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((line, index) => {
    try {
      const event = JSON.parse(line);
      event.key = eventLineKey(index, line);
      return event;
    } catch { return null; }
  }).filter(Boolean).reverse();
}

export function readEventPage(repo, { cursor = 0, limit = EVENT_PAGE_LIMIT, kind = "" } = {}) {
  const wantedKind = String(kind || "");
  const rows = readEventRows(repo).filter((event) => !wantedKind || String(event.kind || "") === wantedKind);
  const total = rows.length;
  const offset = Math.max(0, Math.floor(Number(cursor) || 0));
  const size = Math.max(1, Math.min(200, Math.floor(Number(limit) || EVENT_PAGE_LIMIT)));
  const items = rows.slice(offset, offset + size);
  const next = offset + items.length;
  return { items, total, cursor: next, hasMore: next < total, kind: wantedKind };
}

export function readEventKinds(repo) {
  const counts = new Map();
  for (const event of readEventRows(repo)) {
    const kind = String(event.kind || "");
    if (!kind) continue;
    counts.set(kind, (counts.get(kind) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([kind, count]) => ({ kind, count }))
    .sort((left, right) => right.count - left.count || left.kind.localeCompare(right.kind))
    .slice(0, 30);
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

export const TASK_PAGE_LIMIT = 200;

function taskSortTime(task) {
  const value = task && (task.stateChangedAt || task.updatedAt || task.createdAt);
  const time = Date.parse(value || "");
  if (Number.isFinite(time)) return time;
  const id = String((task && task.id) || "");
  const numeric = id.match(/(\d+)$/);
  return numeric ? Number(numeric[1]) : Number.NaN;
}

export function compareTasksNewestFirst(left, right) {
  const leftTime = taskSortTime(left);
  const rightTime = taskSortTime(right);
  if (Number.isFinite(leftTime) && Number.isFinite(rightTime) && leftTime !== rightTime) {
    return rightTime - leftTime;
  }
  if (Number.isFinite(leftTime) !== Number.isFinite(rightTime)) return Number.isFinite(leftTime) ? -1 : 1;
  return String((right && right.id) || "").localeCompare(String((left && left.id) || ""));
}

export function readTasks(repo, env = process.env) {
  const tasks = env.HIVE_TASKS_BIN || "hive-tasks";
  const rows = json(tasks, ["list", "--json"], repo, []);
  return Array.isArray(rows) ? rows.filter((row) => row && typeof row === "object") : [];
}

export function readStats(repo, env = process.env) {
  const tasks = env.HIVE_TASKS_BIN || "hive-tasks";
  return json(tasks, ["stats", "--json"], repo, null);
}

function laneTotal(stats, state, rows) {
  const byState = stats && stats.byState && typeof stats.byState === "object" ? stats.byState : null;
  const value = byState ? Number(byState[state]) : Number.NaN;
  return Number.isFinite(value) && value >= 0 ? value : rows.length;
}

/** Stable pagination cursor: sort timestamp plus task id, base64url encoded. */
export function encodeTaskCursor(task) {
  const time = taskSortTime(task);
  return Buffer.from(JSON.stringify([Number.isFinite(time) ? time : null, String(task && task.id || "")]), "utf8").toString("base64url");
}

/** Decode a cursor; numeric values are accepted for backwards compatibility. */
export function decodeTaskCursor(value) {
  const text = String(value === undefined || value === null ? "" : value).trim();
  if (text === "" || text === "0") return null;
  if (/^\d+$/.test(text)) return { legacyOffset: Number(text) };
  try {
    const parsed = JSON.parse(Buffer.from(text, "base64url").toString("utf8"));
    if (!Array.isArray(parsed) || parsed.length !== 2) return null;
    const time = parsed[0] === null ? null : Number(parsed[0]);
    if (time !== null && !Number.isFinite(time)) return null;
    return { time, id: String(parsed[1] ?? "") };
  } catch { return null; }
}

/** True when the task sorts after the cursor in newest-first order. */
export function isTaskAfterCursor(task, cursor) {
  if (!cursor || cursor.legacyOffset !== undefined) return true;
  const time = taskSortTime(task);
  const id = String(task && task.id || "");
  if (cursor.time === null) return !Number.isFinite(time) && id.localeCompare(cursor.id) < 0;
  if (!Number.isFinite(time)) return true;
  if (time < cursor.time) return true;
  if (time > cursor.time) return false;
  return id.localeCompare(cursor.id) < 0;
}

export function paginateTasks(tasks, stats, limit = TASK_PAGE_LIMIT) {
  const size = Number.isFinite(limit) && limit > 0 ? Math.min(200, Math.floor(limit)) : TASK_PAGE_LIMIT;
  const lanePages = {};
  for (const state of ["pending", "claimed", "done", "failed"]) {
    const rows = (Array.isArray(tasks) ? tasks : [])
      .filter((task) => task && (task.state || "pending") === state)
      .sort(compareTasksNewestFirst);
    const items = rows.slice(0, size);
    const total = laneTotal(stats, state, rows);
    lanePages[state] = {
      items,
      total,
      cursor: items.length > 0 ? encodeTaskCursor(items[items.length - 1]) : "",
      hasMore: items.length < total,
    };
  }
  return lanePages;
}

export function snapshotTasksPage(repo, { state = "", cursor = "", limit = TASK_PAGE_LIMIT } = {}, env = process.env) {
  let rows = readTasks(repo, env);
  if (state) rows = rows.filter((task) => (task.state || "pending") === state);
  rows.sort(compareTasksNewestFirst);
  const total = rows.length;
  const parsed = decodeTaskCursor(cursor);
  const remaining = parsed && parsed.legacyOffset !== undefined
    ? rows.slice(parsed.legacyOffset)
    : rows.filter((task) => isTaskAfterCursor(task, parsed));
  const size = Math.max(1, Math.min(200, Math.floor(Number(limit) || TASK_PAGE_LIMIT)));
  const items = remaining.slice(0, size);
  return {
    items,
    total,
    cursor: items.length > 0 ? encodeTaskCursor(items[items.length - 1]) : "",
    hasMore: remaining.length > items.length,
    state: String(state || ""),
  };
}

export function findTaskById(repo, id, env = process.env) {
  const wanted = String(id || "");
  if (!wanted) return null;
  return readTasks(repo, env).find((task) => String(task.id || "") === wanted) || null;
}

/**
 * Lightweight panel status: counts/metadata only, no task or event pages.
 * @param {string} repo
 * @param {NodeJS.ProcessEnv} [env]
 */
export function status(repo, env = process.env) {
  const initialised = isInitialised(repo);
  const data = {
    at: new Date().toISOString(),
    repo,
    initialised,
    mode: readMode(repo),
    partial: true,
    board: [],
    tasks: [],
    stats: null,
    events: [],
    eventTotal: 0,
    eventKinds: [],
    lanePages: paginateTasks([], null),
  };
  if (!initialised) return data;
  const hive = env.HIVE_BIN || "hive";
  const stats = readStats(repo, env);
  const lanePages = {};
  for (const state of ["pending", "claimed", "done", "failed"]) {
    const total = Number(stats && stats.byState && stats.byState[state]);
    lanePages[state] = { items: [], total: Number.isFinite(total) ? total : 0, cursor: 0, hasMore: total > 0 };
  }
  const eventRows = readEventRows(repo);
  return {
    ...data,
    board: json(hive, ["board", "--json"], repo, []),
    stats,
    lanePages,
    eventTotal: eventRows.length,
    eventKinds: readEventKinds(repo),
  };
}

/**
 * New events appended after a raw event-log cursor (line count), newest first.
 */
export function readNewEvents(repo, { after = 0, limit = 50, kind = "" } = {}) {
  const file = path.join(repo, ".hive", "events.jsonl");
  let lines = [];
  try {
    lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
  } catch {
    lines = [];
  }
  const parsedKey = parseEventLineKey(after);
  const start = parsedKey !== null
    ? parsedKey.index + 1
    : Math.max(0, Math.floor(Number(after) || 0));
  const wanted = String(kind || "");
  const size = Math.max(1, Math.min(200, Math.floor(Number(limit) || 50)));
  const fresh = [];
  let latestKey = "";
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const key = eventLineKey(index, line);
    latestKey = key;
    if (index < start) continue;
    try {
      const event = JSON.parse(line);
      event.key = key;
      if (wanted && String(event.kind || "") !== wanted) continue;
      fresh.push(event);
    } catch {
      // Invalid lines never block the cursor.
    }
  }
  return {
    items: fresh.slice(-size).reverse(),
    total: lines.length,
    cursor: latestKey || String(after || ""),
    hasMore: fresh.length > size,
    kind: wanted,
    dropped: false,
  };
}

export function snapshot(repo, env = process.env) {
  const initialised = isInitialised(repo);
  const eventPage = readEventPage(repo, { limit: EVENT_PAGE_LIMIT });
  const data = {
    at: new Date().toISOString(),
    repo,
    initialised,
    mode: readMode(repo),
    board: [],
    tasks: [],
    stats: null,
    events: eventPage.items,
    eventTotal: eventPage.total,
    eventKinds: readEventKinds(repo),
  };
  if (!initialised) {
    data.lanePages = paginateTasks([], null);
    return data;
  }
  const hive = env.HIVE_BIN || "hive";
  const tasks = readTasks(repo, env);
  const stats = readStats(repo, env);
  const lanePages = paginateTasks(tasks, stats);
  return {
    ...data,
    board: json(hive, ["board", "--json"], repo, []),
    tasks: Object.values(lanePages).flatMap((page) => page.items),
    lanePages,
    stats,
  };
}
