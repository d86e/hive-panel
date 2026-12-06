import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { SnapshotCache, SNAPSHOT_TTL_MS } from "../src/cache.js";
import { initialisedRepo } from "./helpers.mjs";

function fixture({ tasks = [], events = [] } = {}) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "hp-cache-"));
  initialisedRepo(repo);
  fs.mkdirSync(path.join(repo, ".hive"), { recursive: true });
  fs.writeFileSync(path.join(repo, ".hive", "events.jsonl"), events.map((event) => JSON.stringify(event)).join("\n") + (events.length > 0 ? "\n" : ""));
  const calls = [];
  let ref = "ref-a";
  const run = async (file, args) => {
    calls.push([file, ...args]);
    if (file === "git" && args[0] === "rev-parse") return { code: 0, stdout: ref + "\n" };
    if (file === "git" && args[0] === "cat-file") return { code: 0, stdout: JSON.stringify({ mode: "free" }) };
    if (args[0] === "list") return { code: 0, stdout: JSON.stringify(tasks) };
    if (args[0] === "stats") return { code: 0, stdout: JSON.stringify({ total: tasks.length, byState: {} }) };
    if (args[0] === "board") return { code: 0, stdout: "[]" };
    return { code: 1, stdout: "" };
  };
  const cache = new SnapshotCache({ repo, env: { ...process.env, HIVE_TASKS_BIN: "hive-tasks", HIVE_BIN: "hive" }, run });
  return {
    repo,
    cache,
    calls,
    setRef: (value) => { ref = value; },
    listCalls: () => calls.filter((call) => call.includes("list")).length,
  };
}

test("cache hits until the tasks ref changes", async () => {
  const f = fixture({ tasks: [{ id: "a-1", state: "pending", title: "A" }], events: [{ kind: "task_run" }] });
  try {
    assert.equal(SNAPSHOT_TTL_MS, 2000);
    const first = await f.cache.snapshot();
    assert.equal(first.initialised, true);
    assert.equal(first.allTasks.length, 1);
    assert.equal(f.cache.metrics.builds, 1);
    assert.equal(f.listCalls(), 1);

    const second = await f.cache.snapshot();
    assert.equal(second, first);
    assert.equal(f.cache.metrics.builds, 1);
    assert.equal(f.listCalls(), 1, "hit does not invoke the task CLI");

    f.setRef("ref-b");
    const third = await f.cache.snapshot();
    assert.notEqual(third, first);
    assert.equal(f.cache.metrics.builds, 2);
    assert.equal(f.listCalls(), 2, "ref change rebuilds");
  } finally {
    fs.rmSync(f.repo, { recursive: true, force: true });
  }
});

test("100k tasks are stored once and a lane page only returns 50", async () => {
  const tasks = Array.from({ length: 100_000 }, (_, index) => ({
    id: "task-" + String(index),
    state: "pending",
    title: "Task " + String(index),
    createdAt: new Date(2026, 0, 1, 0, 0, index % 60).toISOString(),
  }));
  const f = fixture({ tasks, events: [] });
  try {
    const snapshot = await f.cache.snapshot();
    assert.equal(snapshot.allTasks.length, 100_000);
    assert.equal(snapshot.tasks.length, 50, "snapshot payload is bounded to one page per lane");
    const defaultPage = await f.cache.tasksPage({ state: "pending" });
    assert.equal(defaultPage.items.length, 50, "the default lane page is 50 rows");
    const page = await f.cache.tasksPage({ state: "pending", limit: 200 });
    assert.equal(page.items.length, 200);
    assert.equal(page.total, 100_000);
    assert.equal(page.hasMore, true);
    assert.equal(f.listCalls(), 1);
  } finally {
    fs.rmSync(f.repo, { recursive: true, force: true });
  }
});

test("event reading is a byte-cursor append, not a full reread", async () => {
  const f = fixture({ tasks: [], events: [{ kind: "a" }, { kind: "b" }] });
  try {
    await f.cache.snapshot();
    const before = f.cache.metrics.eventBytesRead;
    const readBefore = f.cache.metrics.eventLinesParsed;
    const appended = { kind: "c" };
    fs.appendFileSync(path.join(f.repo, ".hive", "events.jsonl"), JSON.stringify(appended) + "\n");
    const data = await f.cache.snapshot();
    assert.equal(data.eventTotal, 3);
    assert.equal(data.events[0].kind, "c");
    assert.equal(f.cache.metrics.eventLinesParsed, readBefore + 1, "only the appended line was parsed");
    assert.equal(f.cache.metrics.eventBytesRead - before, Buffer.byteLength(JSON.stringify(appended) + "\n"));
    const polled = await f.cache.newEvents({ after: 2, limit: 10 });
    assert.deepEqual(polled.items.map((event) => event.kind), ["c"]);
    assert.equal(polled.total, 3);
    assert.match(String(polled.cursor), /^2:[0-9a-f]{16}$/, "the poll cursor is the latest event key, not a line count");
    const afterKey = await f.cache.newEvents({ after: polled.cursor, limit: 10 });
    assert.deepEqual(afterKey.items, [], "the key cursor does not replay the latest event");
    assert.equal(f.listCalls(), 1, "event append does not rerun the task CLI");
  } finally {
    fs.rmSync(f.repo, { recursive: true, force: true });
  }
});
