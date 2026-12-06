import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { encodeTaskCursor, decodeTaskCursor, isTaskAfterCursor, isInitialised } from "./data.js";
import { eventLineKey, parseEventLineKey } from "./event-store.js";

export const SNAPSHOT_TTL_MS = 2_000;
export const EVENT_TAIL_MAX = 5_000;
export const LANE_PAGE_LIMIT = 200;
/** Default number of tasks loaded per lane page. */
export const LANE_PAGE_SIZE = 50;
const TASK_STATES = ["pending", "claimed", "done", "failed"];

function runCommand(file, args, cwd) {
  return new Promise((resolve) => {
    execFile(file, args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      resolve({ code: error ? (error.code ?? 1) : 0, stdout: stdout || "", stderr: stderr || "" });
    });
  });
}

function parseJson(text, fallback) {
  try { return JSON.parse(text); } catch { return fallback; }
}

const sortTimeCache = new WeakMap();
function sortTime(task) {
  if (task !== null && typeof task === "object" && sortTimeCache.has(task)) return sortTimeCache.get(task);
  const time = Date.parse(task?.stateChangedAt || task?.updatedAt || task?.createdAt || "");
  const value = Number.isFinite(time)
    ? time
    : (String(task?.id || "").match(/(\d+)$/) ? Number(String(task.id).match(/(\d+)$/)[1]) : Number.NaN);
  if (task !== null && typeof task === "object") sortTimeCache.set(task, value);
  return value;
}

function compareTasks(left, right) {
  const a = sortTime(left);
  const b = sortTime(right);
  if (Number.isFinite(a) && Number.isFinite(b) && a !== b) return b - a;
  if (Number.isFinite(a) !== Number.isFinite(b)) return Number.isFinite(a) ? -1 : 1;
  return String(right?.id || "").localeCompare(String(left?.id || ""));
}

function lanePage(rows, stats, state, cursor, limit) {
  const lane = rows.filter((task) => (task.state || "pending") === state);
  lane.sort(compareTasks);
  const total = Number(stats?.byState?.[state]);
  const totalRows = Number.isFinite(total) && total >= 0 ? total : lane.length;
  const parsed = decodeTaskCursor(cursor);
  const remaining = parsed && parsed.legacyOffset !== undefined
    ? lane.slice(parsed.legacyOffset)
    : lane.filter((task) => isTaskAfterCursor(task, parsed));
  const size = Math.max(1, Math.min(LANE_PAGE_LIMIT, Math.floor(Number(limit) || LANE_PAGE_LIMIT)));
  const items = remaining.slice(0, size);
  return {
    items,
    total: totalRows,
    cursor: items.length > 0 ? encodeTaskCursor(items[items.length - 1]) : "",
    hasMore: remaining.length > items.length,
    state,
  };
}

/**
 * Version-keyed snapshot cache. The expensive task CLI/stats/board calls run in
 * parallel only on a version change; while the tasks ref and events file
 * version stay unchanged, repeated requests are served from memory.
 */
export class SnapshotCache {
  constructor({ repo, env = process.env, run = runCommand, now = () => Date.now(), statSync = fs.statSync } = {}) {
    this.repo = repo;
    this.env = env;
    this.run = run;
    this.now = now;
    this.statSync = statSync;
    this.versionKey = null;
    this.taskData = null;
    this.cache = null;
    this.building = null;
    this.lastBuildAt = 0;
    this.metrics = { builds: 0, versionChecks: 0, eventBytesRead: 0, eventLinesParsed: 0, cliCalls: 0 };
    this.events = { offset: 0, size: 0, mtimeMs: null, tail: [], total: 0, lineIndex: 0, kinds: new Map() };
  }

  eventsPath() { return path.join(this.repo, ".hive", "events.jsonl"); }

  async version() {
    this.metrics.versionChecks += 1;
    const [ref, stat] = await Promise.all([
      this.run("git", ["rev-parse", "refs/hive/v1/tasks"], this.repo).catch(() => ({ code: 1, stdout: "" })),
      Promise.resolve().then(() => {
        try { return this.statSync(this.eventsPath()); } catch { return null; }
      }),
    ]);
    const taskVersion = ref.code === 0 ? String(ref.stdout).trim() : "";
    const eventsVersion = stat ? String(stat.size) + ":" + String(stat.mtimeMs) : "0:0";
    return { taskVersion, eventsVersion, key: taskVersion + "|" + eventsVersion };
  }

  async #readEvents() {
    const file = this.eventsPath();
    let stat = null;
    try { stat = this.statSync(file); } catch { stat = null; }
    if (stat === null) {
      this.events = { offset: 0, size: 0, mtimeMs: null, tail: [], total: 0, lineIndex: 0, kinds: new Map() };
      return;
    }
    const size = Number(stat.size) || 0;
    if (size < this.events.offset || (this.events.mtimeMs !== null && stat.mtimeMs < this.events.mtimeMs)) {
      // Truncated/rewritten log: restart the byte cursor.
      this.events = { offset: 0, size: 0, mtimeMs: null, tail: [], total: 0, lineIndex: 0, kinds: new Map() };
    }
    if (size === this.events.offset && stat.mtimeMs === this.events.mtimeMs) return;
    let bytes = "";
    if (size > this.events.offset) {
      const handle = await fs.promises.open(file, "r");
      try {
        const length = size - this.events.offset;
        const buffer = Buffer.alloc(length);
        const read = await handle.read(buffer, 0, length, this.events.offset);
        bytes = buffer.subarray(0, read.bytesRead).toString("utf8");
        this.metrics.eventBytesRead += read.bytesRead;
      } finally {
        await handle.close();
      }
    }
    const lines = bytes.split("\n");
    lines.pop(); // an incomplete trailing line is left for the next read
    for (const line of lines) {
      if (line === "") continue;
      const lineIndex = this.events.lineIndex;
      this.events.lineIndex += 1;
      if (!line.trim()) continue;
      this.metrics.eventLinesParsed += 1;
      const event = parseJson(line, null);
      if (event === null || typeof event !== "object") continue;
      event.key = eventLineKey(lineIndex, line);
      this.events.total += 1;
      const kind = String(event.kind || "");
      if (kind) this.events.kinds.set(kind, (this.events.kinds.get(kind) || 0) + 1);
      this.events.tail.push(event);
      if (this.events.tail.length > EVENT_TAIL_MAX) this.events.tail.splice(0, this.events.tail.length - EVENT_TAIL_MAX);
    }
    this.events.offset = size;
    this.events.size = size;
    this.events.mtimeMs = stat.mtimeMs;
  }
  async #build(versions) {
    let taskData = this.taskData;
    if (taskData === null || taskData.taskVersion !== versions.taskVersion) {
      const tasksBin = this.env.HIVE_TASKS_BIN || "hive-tasks";
      const hiveBin = this.env.HIVE_BIN || "hive";
      this.metrics.cliCalls += 4;
      const [tasksResult, statsResult, boardResult, modeResult] = await Promise.all([
        this.run(tasksBin, ["list", "--json"], this.repo).catch(() => ({ code: 1, stdout: "" })),
        this.run(tasksBin, ["stats", "--json"], this.repo).catch(() => ({ code: 1, stdout: "" })),
        this.run(hiveBin, ["board", "--json"], this.repo).catch(() => ({ code: 1, stdout: "" })),
        this.run("git", ["cat-file", "-p", "refs/hive/v1/mode"], this.repo).catch(() => ({ code: 1, stdout: "" })),
      ]);
      const tasks = tasksResult.code === 0 ? parseJson(tasksResult.stdout, []) : [];
      const rows = Array.isArray(tasks) ? tasks.filter((task) => task && typeof task === "object") : [];
      const stats = statsResult.code === 0 ? parseJson(statsResult.stdout, null) : null;
      const board = boardResult.code === 0 ? parseJson(boardResult.stdout, []) : [];
      const mode = modeResult.code === 0 ? parseJson(modeResult.stdout, { mode: "free" }) : { mode: "free" };
      const lanePages = {};
      for (const state of TASK_STATES) lanePages[state] = lanePage(rows, stats, state, 0, LANE_PAGE_SIZE, "");
      taskData = {
        taskVersion: versions.taskVersion,
        allTasks: rows,
        tasks: Object.values(lanePages).flatMap((page) => page.items),
        stats,
        board: Array.isArray(board) ? board : [],
        mode,
        lanePages,
      };
      this.taskData = taskData;
      this.metrics.builds += 1;
    }
    await this.#readEvents();
    const eventKinds = [...this.events.kinds.entries()]
      .map(([kind, count]) => ({ kind, count }))
      .sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind))
      .slice(0, 30);
    this.cache = {
      initialised: true,
      version: versions.key,
      taskVersion: versions.taskVersion,
      eventsVersion: versions.eventsVersion,
      at: new Date(this.now()).toISOString(),
      ...taskData,
      events: this.events.tail.slice().reverse(),
      eventTotal: this.events.total,
      eventKinds,
    };
    this.versionKey = versions.key;
    this.lastBuildAt = this.now();
    return this.cache;
  }

  async #load() {
    if (!isInitialised(this.repo)) {
      const emptyPages = {};
      for (const state of TASK_STATES) emptyPages[state] = { items: [], total: 0, cursor: 0, hasMore: false };
      this.cache = {
        initialised: false,
        repo: this.repo,
        at: new Date(this.now()).toISOString(),
        version: "uninitialised",
        allTasks: [],
        tasks: [],
        stats: null,
        board: [],
        mode: { mode: "free" },
        lanePages: emptyPages,
        events: [],
        eventTotal: 0,
        eventKinds: [],
      };
      this.versionKey = "uninitialised";
      return this.cache;
    }
    const versions = await this.version();
    if (this.cache !== null && versions.key === this.versionKey) return this.cache;
    return this.#build(versions);
  }

  async snapshot() {
    if (this.building !== null) return this.building;
    this.building = this.#load().finally(() => { this.building = null; });
    return this.building;
  }

  async newEvents({ after = 0, limit = 50, kind = "" } = {}) {
    const data = await this.snapshot();
    const total = data.eventTotal;
    const tailCount = Math.min(EVENT_TAIL_MAX, total);
    const firstIndex = total - tailCount;
    const parsedKey = parseEventLineKey(after);
    const start = parsedKey !== null
      ? parsedKey.index + 1
      : Math.max(0, Math.min(total, Math.floor(Number(after) || 0)));
    const wanted = String(kind || "");
    const fresh = [];
    for (let index = Math.max(start, firstIndex); index < total; index += 1) {
      const event = data.events[total - 1 - index];
      if (event && (!wanted || String(event.kind || "") === wanted)) fresh.push(event);
    }
    const size = Math.max(1, Math.min(200, Math.floor(Number(limit) || 50)));
    const items = fresh.slice(Math.max(0, fresh.length - size)).reverse();
    const latest = data.events[0];
    const cursor = latest && latest.key ? latest.key : String(after || "");
    return {
      items,
      total,
      cursor,
      hasMore: fresh.length > size,
      kind: wanted,
      dropped: parsedKey !== null ? parsedKey.index < firstIndex : start < firstIndex,
    };
  }
  async tasksPage({ state = "", cursor = "", limit = LANE_PAGE_SIZE } = {}) {
    const data = await this.snapshot();
    const all = Array.isArray(data.allTasks) ? data.allTasks : data.tasks;
    if (!state) {
      const sorted = [...all].sort(compareTasks);
      const parsed = decodeTaskCursor(cursor);
      const remaining = parsed && parsed.legacyOffset !== undefined
        ? sorted.slice(parsed.legacyOffset)
        : sorted.filter((task) => isTaskAfterCursor(task, parsed));
      const size = Math.max(1, Math.min(LANE_PAGE_LIMIT, Number(limit) || LANE_PAGE_LIMIT));
      const items = remaining.slice(0, size);
      return {
        items,
        total: sorted.length,
        cursor: items.length > 0 ? encodeTaskCursor(items[items.length - 1]) : "",
        hasMore: remaining.length > items.length,
        state: "",
      };
    }
    return lanePage(all, data.stats, String(state), cursor, limit);
  }

  async eventsPage({ cursor = 0, limit = 80, kind = "" } = {}) {
    const data = await this.snapshot();
    const wanted = String(kind || "");
    const rows = data.events.filter((event) => !wanted || String(event.kind || "") === wanted);
    const offset = Math.max(0, Math.floor(Number(cursor) || 0));
    const size = Math.max(1, Math.min(200, Math.floor(Number(limit) || 80)));
    const items = rows.slice(offset, offset + size);
    const next = offset + items.length;
    return { items, total: rows.length, eventTotal: data.eventTotal, cursor: next, hasMore: next < rows.length, kind: wanted };
  }
}

export function createSnapshotCache(options) { return new SnapshotCache(options); }
