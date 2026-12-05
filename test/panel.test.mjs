import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { findTaskById, readEventKinds, readEventPage, snapshot, snapshotTasksPage } from "../src/data.js";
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

  const next = snapshotTasksPage(dir, { state: "pending", cursor: 200, limit: 200 }, env);
  assert.equal(next.items.length, 200);
  assert.equal(next.items[0].id, "t-300");
  assert.equal(next.total, 500);
  assert.equal(next.hasMore, true);

  const deep = findTaskById(dir, "t-1", env);
  assert.equal(deep.title, "Task 1");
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
