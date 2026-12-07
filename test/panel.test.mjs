import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { findTaskById, readEventKinds, readEventPage, snapshot, snapshotTasksPage } from "../src/data.js";
import { countEventsBefore, deleteEvents } from "../src/event-store.js";
import { initialisedRepo } from "./helpers.mjs";

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hp-test-"));
  initialisedRepo(dir);
  fs.mkdirSync(path.join(dir, ".hive"), { recursive: true });
  fs.writeFileSync(path.join(dir, ".hive", "events.jsonl"), JSON.stringify({ ts: new Date().toISOString(), kind: "task_run", task: "a-1", state: "done" }) + "\n");

  const shim = path.join(dir, "tasks.sh");
  fs.writeFileSync(shim, [
    "#!/bin/sh",
    "if [ \"$2\" = \"--json\" ] && [ \"$1\" = \"list\" ]; then",
    "  echo '[{\"id\":\"a-1\",\"title\":\"one\",\"state\":\"done\",\"role\":\"coder\"}]'",
    "  exit 0",
    "fi",
    "if [ \"$1\" = \"stats\" ]; then echo '{\"total\":1}'; exit 0; fi",
    "echo '[]'",
  ].join("\n"));
  fs.chmodSync(shim, 0o755);

  const hive = path.join(dir, "hive.sh");
  fs.writeFileSync(hive, "#!/bin/sh\necho '[]'\n");
  fs.chmodSync(hive, 0o755);

  return { dir, env: { ...process.env, HIVE_TASKS_BIN: shim, HIVE_BIN: hive } };
}

test("snapshot reads tasks, stats and events", () => {
  const { dir, env } = fixture();
  const data = snapshot(dir, env);
  assert.equal(data.tasks.length, 1);
  assert.equal(data.tasks[0].id, "a-1");
  assert.equal(data.stats.total, 1);
  assert.equal(data.events.length, 1);
  assert.equal(data.mode.mode, "free");
});

test("a missing CLI degrades to empty data", () => {
  const { dir } = fixture();
  const data = snapshot(dir, { ...process.env, HIVE_TASKS_BIN: "definitely-not-a-binary", HIVE_BIN: "nope" });
  assert.deepEqual(data.tasks, []);
  assert.deepEqual(data.board, []);
});

test("the server answers /api/snapshot and the page", async () => {
  const { dir, env } = fixture();
  const { createServer } = await import("../src/server.js");
  const server = createServer({ repo: dir, publicDir: path.resolve(import.meta.dirname, "..", "public"), env });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const api = await fetch("http://127.0.0.1:" + port + "/api/snapshot");
    const data = await api.json();
    assert.equal(api.status, 200);
    assert.equal(data.tasks.length, 1);

    const page = await fetch("http://127.0.0.1:" + port + "/");
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Hive panel/);
  } finally {
    server.close();
  }
});
test("the tasks API truncates a lane page to the requested limit", async () => {
  const { dir, env } = fixture();
  const rows = Array.from({ length: 120 }, (_, index) => ({
    id: "p-" + String(index + 1), title: "Paged " + String(index + 1), state: "pending", role: "coder",
  }));
  const shim = path.join(dir, "many.sh");
  fs.writeFileSync(shim, [
    "#!/bin/sh",
    "if [ \"$2\" = \"--json\" ] && [ \"$1\" = \"list\" ]; then",
    "  printf '%s\\n' '" + JSON.stringify(rows).replace(/'/g, "'\\''") + "'",
    "  exit 0",
    "fi",
    "if [ \"$1\" = \"stats\" ]; then echo '{\"total\":120,\"byState\":{\"pending\":120}}'; exit 0; fi",
    "echo '[]'",
  ].join("\n"));
  fs.chmodSync(shim, 0o755);
  const { createServer } = await import("../src/server.js");
  const server = createServer({ repo: dir, publicDir: path.resolve(import.meta.dirname, "..", "public"), env: { ...env, HIVE_TASKS_BIN: shim } });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const fifty = await (await fetch("http://127.0.0.1:" + port + "/api/tasks?state=pending&limit=50")).json();
    assert.equal(fifty.items.length, 50);
    assert.equal(fifty.total, 120);
    assert.equal(fifty.hasMore, true);
    const ten = await (await fetch("http://127.0.0.1:" + port + "/api/tasks?state=pending&limit=10")).json();
    assert.equal(ten.items.length, 10);
    const defaultPage = await (await fetch("http://127.0.0.1:" + port + "/api/tasks?state=pending")).json();
    assert.equal(defaultPage.items.length, 50, "the default page is 50 rows");
  } finally {
    server.close();
  }
});

test("the init action forwards stealth as the --stealth option", async () => {
  const { dir, env } = fixture();
  const log = path.join(dir, "init-args.txt");
  const shim = path.join(dir, "init.sh");
  fs.writeFileSync(shim, "#!/bin/sh\nprintf '%s ' \"$@\" > " + JSON.stringify(log) + "\necho '{\"excluded\":[],\"skipped\":[]}'\n");
  fs.chmodSync(shim, 0o755);
  const { runAction } = await import("../src/actions.js");
  const result = await runAction("init", { mode: "stealth" }, { cwd: dir, env: { ...env, HIVE_BIN: shim } });
  assert.equal(result.ok, true);
  assert.equal(fs.readFileSync(log, "utf8").trim(), "init --stealth");
  const forced = await runAction("init", { mode: "stealth", force: true }, { cwd: dir, env: { ...env, HIVE_BIN: shim } });
  assert.equal(forced.ok, true);
  assert.equal(fs.readFileSync(log, "utf8").trim(), "init --stealth --force");
  const gcResult = await runAction("gc", { beforeDays: 45 }, { cwd: dir, env: { ...env, HIVE_BIN: shim } });
  assert.equal(gcResult.ok, true);
  assert.equal(fs.readFileSync(log, "utf8").trim(), "gc --before-days 45");
  const addWatch = await runAction("watch-add", { name: "upstream", repo: "/repo/up", ref: "main", paths: ["src/**", "docs/**"], createTasks: true }, { cwd: dir, env: { ...env, HIVE_BIN: shim } });
  assert.equal(addWatch.ok, true);
  assert.equal(fs.readFileSync(log, "utf8").trim(), "watch add --name upstream --repo /repo/up --ref main --path src/** --path docs/** --create-tasks");
  const removeWatch = await runAction("watch-rm", { name: "upstream" }, { cwd: dir, env: { ...env, HIVE_BIN: shim } });
  assert.equal(removeWatch.ok, true);
  assert.equal(fs.readFileSync(log, "utf8").trim(), "watch rm upstream");
});

test("the action API is closed until --write", async () => {
  const { dir, env } = fixture();
  const { createServer } = await import("../src/server.js");
  const server = createServer({ repo: dir, publicDir: path.resolve(import.meta.dirname, "..", "public"), env });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const catalog = await (await fetch("http://127.0.0.1:" + port + "/api/actions")).json();
    assert.equal(catalog.writable, false);
    assert.ok(catalog.actions.includes("add"));

    const refused = await fetch("http://127.0.0.1:" + port + "/api/actions/add", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "x" }),
    });
    assert.equal(refused.status, 403);
  } finally {
    server.close();
  }
});

test("the remove action shells out to the tasks rm argv", async () => {
  const { dir, env } = fixture();
  const log = path.join(dir, "called.txt");
  const shim = path.join(dir, "tasks.sh");
  fs.writeFileSync(shim, "#!/bin/sh\nprintf '%s ' \"$@\" >> " + log + "\necho ok\n");
  fs.chmodSync(shim, 0o755);

  const { createServer } = await import("../src/server.js");
  const server = createServer({
    repo: dir,
    publicDir: path.resolve(import.meta.dirname, "..", "public"),
    env: { ...env, HIVE_TASKS_BIN: shim },
    writable: true,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const removed = await fetch("http://127.0.0.1:" + port + "/api/actions/remove", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: "t-1" }),
    });
    assert.equal(removed.status, 200);
    assert.equal((await removed.json()).ok, true);
    assert.equal(fs.readFileSync(log, "utf8").trim(), "rm t-1");
  } finally {
    server.close();
  }
});

test("a write action shells out with a fixed argv", async () => {
  const { dir, env } = fixture();
  const log = path.join(dir, "called.txt");
  const shim = path.join(dir, "tasks.sh");
  fs.writeFileSync(shim, "#!/bin/sh\nprintf '%s ' \"$@\" >> " + log + "\necho ok\n");
  fs.chmodSync(shim, 0o755);

  const { createServer } = await import("../src/server.js");
  const server = createServer({
    repo: dir,
    publicDir: path.resolve(import.meta.dirname, "..", "public"),
    env: { ...env, HIVE_TASKS_BIN: shim },
    writable: true,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const ok = await fetch("http://127.0.0.1:" + port + "/api/actions/add", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "wire the memory panel", role: "coder", scope: ["src/ui.js"], after: ["a-1"] }),
    });
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).ok, true);

    const unknown = await fetch("http://127.0.0.1:" + port + "/api/actions/rm-rf", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    assert.equal(unknown.status, 400);
    assert.match((await unknown.json()).stderr, /unknown action/);

    const argv = fs.readFileSync(log, "utf8").trim();
    assert.equal(argv, "add --title wire the memory panel --role coder --scope src/ui.js --after a-1");
  } finally {
    server.close();
  }
});

test("the plan action forwards maxCards and defaults to 50", async () => {
  const { dir, env } = fixture();
  const log = path.join(dir, "called.txt");
  const shim = path.join(dir, "run.sh");
  fs.writeFileSync(shim, "#!/bin/sh\nprintf '%s ' \"$@\" >> " + log + "\nprintf '\\n' >> " + log + "\necho ok\n");
  fs.chmodSync(shim, 0o755);

  const { createServer } = await import("../src/server.js");
  const server = createServer({
    repo: dir,
    publicDir: path.resolve(import.meta.dirname, "..", "public"),
    env: { ...env, HIVE_RUN_BIN: shim },
    writable: true,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const post = (body) => fetch("http://127.0.0.1:" + port + "/api/actions/plan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const calls = () => fs.readFileSync(log, "utf8").trim().split("\n").map((line) => line.trimEnd());
  try {
    const blank = await post({ goal: "ship it" });
    assert.equal(blank.status, 200);
    const unlimited = await post({ goal: "ship it", maxCards: 0 });
    assert.equal(unlimited.status, 200);
    const eight = await post({ goal: "ship it", maxCards: 8 });
    assert.equal(eight.status, 200);
    assert.deepEqual(calls(), [
      "plan --goal ship it --max-cards 50",
      "plan --goal ship it --max-cards 0",
      "plan --goal ship it --max-cards 8",
    ]);
  } finally {
    server.close();
  }
});

test("snapshot pages each lane and serves later pages and one task by id", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hp-page-"));
  initialisedRepo(dir);
  const rows = Array.from({ length: 500 }, (_, index) => ({
    id: "t-" + String(index + 1),
    title: "Task " + String(index + 1),
    state: "pending",
    role: "coder",
    stateChangedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
  }));
  const jsonFile = path.join(dir, "tasks.json");
  fs.writeFileSync(jsonFile, JSON.stringify(rows));
  const shim = path.join(dir, "tasks.sh");
  fs.writeFileSync(shim, [
    "#!/bin/sh",
    'if [ "$1" = "list" ]; then cat "' + jsonFile + '"; exit 0; fi',
    'if [ "$1" = "stats" ]; then echo \'{"total":500,"byState":{"pending":500}}\'; exit 0; fi',
    "echo '[]'",
  ].join("\n"));
  fs.chmodSync(shim, 0o755);
  const hive = path.join(dir, "hive.sh");
  fs.writeFileSync(hive, "#!/bin/sh\necho '[]'\n");
  fs.chmodSync(hive, 0o755);
  const env = { ...process.env, HIVE_TASKS_BIN: shim, HIVE_BIN: hive };

  const data = snapshot(dir, env);
  assert.equal(data.tasks.length, 200, "the snapshot returns at most one page per lane");
  assert.equal(data.lanePages.pending.total, 500);
  assert.equal(data.lanePages.pending.items.length, 200);
  assert.equal(data.lanePages.pending.hasMore, true);
  assert.equal(data.tasks[0].id, "t-500", "the page is newest first");

  const cursor = data.lanePages.pending.cursor;
  assert.match(String(cursor), /^[A-Za-z0-9_-]+$/, "a lane cursor is an opaque stable token");
  const next = snapshotTasksPage(dir, { state: "pending", cursor, limit: 200 }, env);
  assert.equal(next.items.length, 200);
  assert.equal(next.items[0].id, "t-300");
  assert.equal(next.total, 500);
  assert.equal(next.hasMore, true);
  assert.equal(next.items.some((task) => task.id === data.lanePages.pending.items.at(-1).id), false, "pages do not overlap");

  const deep = findTaskById(dir, "t-1", env);
  assert.equal(deep.title, "Task 1");
});

test("task pagination keeps a stable cursor when newer tasks arrive", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hp-cursor-"));
  initialisedRepo(dir);
  fs.mkdirSync(path.join(dir, ".hive"), { recursive: true });
  const file = path.join(dir, "tasks.json");
  const writeTasks = (tasks) => fs.writeFileSync(file, JSON.stringify(tasks));
  const task = (id, time) => ({ id, title: id, state: "pending", role: "coder", stateChangedAt: time });
  writeTasks([task("c", "2026-12-04T02:00:03.000Z"), task("b", "2026-12-04T02:00:02.000Z"), task("a", "2026-12-04T02:00:01.000Z")]);
  const shim = path.join(dir, "tasks.sh");
  fs.writeFileSync(shim, "#!/bin/sh\nif [ \"$1\" = \"list\" ]; then cat \"" + file + "\"; exit 0; fi\necho '{}'\n");
  fs.chmodSync(shim, 0o755);
  const hive = path.join(dir, "hive.sh");
  fs.writeFileSync(hive, "#!/bin/sh\necho '[]'\n");
  fs.chmodSync(hive, 0o755);
  const env = { ...process.env, HIVE_TASKS_BIN: shim, HIVE_BIN: hive };
  try {
    const first = snapshotTasksPage(dir, { state: "pending", limit: 2 }, env);
    assert.deepEqual(first.items.map((entry) => entry.id), ["c", "b"]);
    writeTasks([task("d", "2026-12-04T02:00:04.000Z"), task("c", "2026-12-04T02:00:03.000Z"), task("b", "2026-12-04T02:00:02.000Z"), task("a", "2026-12-04T02:00:01.000Z")]);
    const second = snapshotTasksPage(dir, { state: "pending", cursor: first.cursor, limit: 2 }, env);
    assert.deepEqual(second.items.map((entry) => entry.id), ["a"], "the inserted newest task does not shift the next page or skip the oldest");
    assert.equal(second.total, 4);
    assert.equal(second.hasMore, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("incremental event polling accepts the last event key", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hp-after-key-"));
  initialisedRepo(dir);
  fs.mkdirSync(path.join(dir, ".hive"), { recursive: true });
  const file = path.join(dir, ".hive", "events.jsonl");
  const event = (kind) => JSON.stringify({ ts: "2026-12-04T02:00:00.000Z", kind, actor: "dsh", task: "t-1" });
  fs.writeFileSync(file, event("a") + "\n" + event("b") + "\n");
  const { createServer } = await import("../src/server.js");
  const server = createServer({ repo: dir, publicDir: path.resolve(import.meta.dirname, "..", "public"), env: process.env });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const initial = await (await fetch("http://127.0.0.1:" + port + "/api/events?cursor=0&limit=10")).json();
    const lastKey = initial.items[0].key;
    assert.match(lastKey, /^1:[0-9a-f]{16}$/);
    fs.appendFileSync(file, event("c") + "\n");
    const polled = await (await fetch("http://127.0.0.1:" + port + "/api/events?after=" + encodeURIComponent(lastKey) + "&limit=10")).json();
    assert.deepEqual(polled.items.map((entry) => entry.kind), ["c"]);
    assert.match(polled.cursor, /^2:[0-9a-f]{16}$/);
    assert.equal(polled.dropped, false);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the write server keeps batch events alive and rejects malformed task ids", async () => {
  const { dir, env } = fixture();
  fs.writeFileSync(path.join(dir, ".hive", "events.jsonl"), JSON.stringify({ ts: "2026-12-04T02:00:00.000Z", kind: "task_add", actor: "dsh", task: "a-1" }) + "\n");
  const key = readEventPage(dir, { limit: 10 }).items[0].key;
  const { createServer } = await import("../src/server.js");
  const server = createServer({
    repo: dir,
    publicDir: path.resolve(import.meta.dirname, "..", "public"),
    env,
    writable: true,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const count = await fetch("http://127.0.0.1:" + port + "/api/events?before=" + encodeURIComponent("2026-12-05T00:00:00.000Z"));
    assert.equal(count.status, 200);
    assert.equal((await count.json()).count, 1);

    const deleted = await fetch("http://127.0.0.1:" + port + "/api/action", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ op: "events-delete", keys: [key] }),
    });
    assert.equal(deleted.status, 200);
    assert.deepEqual(await deleted.json(), { ok: true, results: [{ key, ok: true, error: "" }] });
    assert.equal(fs.readFileSync(path.join(dir, ".hive", "events.jsonl"), "utf8"), "");

    fs.writeFileSync(path.join(dir, ".hive", "events.jsonl"), JSON.stringify({ ts: "2026-12-04T02:00:00.000Z", kind: "task_add", actor: "dsh", task: "a-1" }) + "\n");
    const pruned = await fetch("http://127.0.0.1:" + port + "/api/action", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ op: "events-prune", before: "2026-12-05T00:00:00.000Z" }),
    });
    assert.equal(pruned.status, 200);
    assert.deepEqual((await pruned.json()).results, [{ key: "before", ok: true, error: "", deleted: 1 }]);

    const malformed = await fetch("http://127.0.0.1:" + port + "/api/tasks/%E0%A4%A");
    assert.equal(malformed.status, 400);
    assert.match((await malformed.json()).error, /invalid task id/);
    const health = await fetch("http://127.0.0.1:" + port + "/api/health");
    assert.equal(health.status, 200, "the server survives malformed input and event batch writes");
  } finally {
    server.close();
  }
});

test("an action exception becomes a 500 JSON response and does not kill the server", async () => {
  const { dir, env } = fixture();
  const file = path.join(dir, ".hive", "events.jsonl");
  fs.writeFileSync(file, JSON.stringify({ ts: "2026-12-04T02:00:00.000Z", kind: "task_add", actor: "dsh", task: "a-1" }) + "\n");
  const key = readEventPage(dir, { limit: 10 }).items[0].key;
  const { createServer } = await import("../src/server.js");
  const server = createServer({ repo: dir, publicDir: path.resolve(import.meta.dirname, "..", "public"), env, writable: true });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    fs.chmodSync(file, 0o444);
    const failed = await fetch("http://127.0.0.1:" + port + "/api/action", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ op: "events-delete", keys: [key] }),
    });
    assert.equal(failed.status, 500);
    assert.deepEqual(await failed.json(), { ok: false, error: "internal server error" });
    const health = await fetch("http://127.0.0.1:" + port + "/api/health");
    assert.equal(health.status, 200, "the global handler keeps the server alive");
  } finally {
    try { fs.chmodSync(file, 0o644); } catch {}
    server.close();
  }
});

test("event batch deletion targets one identical row by line key", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hp-event-keys-"));
  fs.mkdirSync(path.join(dir, ".hive"), { recursive: true });
  const line = JSON.stringify({ ts: "2026-12-04T02:00:00.000Z", kind: "task_add", actor: "dsh", task: "t-1" });
  fs.writeFileSync(path.join(dir, ".hive", "events.jsonl"), line + "\n" + line + "\n");
  try {
    const rows = readEventPage(dir, { limit: 10 }).items;
    assert.equal(rows.length, 2);
    assert.notEqual(rows[0].key, rows[1].key, "identical event objects still have distinct line keys");
    const result = deleteEvents(dir, [rows[1].key]);
    assert.deepEqual(result, [{ key: rows[1].key, ok: true, error: "" }]);
    assert.equal((fs.readFileSync(path.join(dir, ".hive", "events.jsonl"), "utf8").match(/task_add/g) || []).length, 1, "only the selected row is deleted");
    assert.equal(countEventsBefore(dir, "2026-12-05T00:00:00.000Z").count, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("snapshot pages events and exposes total and kinds", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hp-events-"));
  fs.mkdirSync(path.join(dir, ".hive"), { recursive: true });
  const lines = Array.from({ length: 200 }, (_, index) => JSON.stringify({
    ts: new Date(Date.UTC(2026, 11, 4, 2, 0, index)).toISOString(),
    kind: index % 2 === 0 ? "task_run" : "board",
    task: "t-" + index,
  }));
  fs.writeFileSync(path.join(dir, ".hive", "events.jsonl"), lines.join("\n") + "\n");
  const data = snapshot(dir, { ...process.env, HIVE_TASKS_BIN: "nope", HIVE_BIN: "nope" });
  assert.equal(data.events.length, 80);
  assert.equal(data.eventTotal, 200);
  assert.equal(data.eventKinds.find((entry) => entry.kind === "task_run").count, 100);
  const page = readEventPage(dir, { cursor: 80, limit: 80 });
  assert.equal(page.items.length, 80);
  assert.equal(page.total, 200);
  const filtered = readEventPage(dir, { cursor: 0, limit: 80, kind: "board" });
  assert.equal(filtered.total, 100);
  assert.ok(filtered.items.every((event) => event.kind === "board"));
  assert.equal(readEventKinds(dir)[0].count, 100);
});
