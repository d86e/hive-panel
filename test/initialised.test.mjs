import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createServer } from "../src/server.js";
import { INIT_MARKERS, snapshot } from "../src/data.js";
import { git, writeHiveRef } from "./helpers.mjs";

const publicDir = path.resolve(import.meta.dirname, "..", "public");
const bin = path.resolve(import.meta.dirname, "..", "bin", "hive-panel.js");

function fixtureRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hp-init-"));
  git(dir, ["init", "-q"]);
  return dir;
}

function marker(dir, name = "roles.yaml") {
  fs.mkdirSync(path.join(dir, ".hive"), { recursive: true });
  fs.writeFileSync(path.join(dir, ".hive", name), name === "roles.yaml" ? "roles: {}\n" : "{}\n");
  return dir;
}

function shims(dir) {
  const tasks = path.join(dir, "tasks.sh");
  fs.writeFileSync(tasks, [
    "#!/bin/sh",
    "if [ \"$2\" = \"--json\" ] && [ \"$1\" = \"list\" ]; then",
    "  echo '[{\"id\":\"a-1\",\"title\":\"one\"}]'",
    "  exit 0",
    "fi",
    "if [ \"$1\" = \"stats\" ]; then echo '{\"total\":1}'; exit 0; fi",
    "echo '[]'",
  ].join("\n"));
  fs.chmodSync(tasks, 0o755);
  const hive = path.join(dir, "hive.sh");
  fs.writeFileSync(hive, "#!/bin/sh\necho '[]'\n");
  fs.chmodSync(hive, 0o755);
  return { ...process.env, HIVE_TASKS_BIN: tasks, HIVE_BIN: hive };
}

async function listen(server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server.address().port;
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

test("a snapshot stays uninitialised until hive init markers or refs/hive/v1 exist", () => {
  const dir = fixtureRepo();
  const env = shims(dir);

  assert.deepEqual(INIT_MARKERS, [".hive/roles.yaml", ".hive/config.json"]);
  const before = snapshot(dir, env);
  assert.equal(before.initialised, false);
  assert.deepEqual(before.board, []);
  assert.deepEqual(before.tasks, []);
  assert.equal(before.stats, null);
  assert.equal(before.repo, dir);

  const plain = fs.mkdtempSync(path.join(os.tmpdir(), "hp-plain-"));
  const notARepo = snapshot(plain, env);
  assert.equal(notARepo.initialised, false);

  // hive init writes .hive/roles.yaml and no refs yet: that alone is initialised.
  marker(dir);
  const afterInit = snapshot(dir, env);
  assert.equal(afterInit.initialised, true);
  assert.equal(afterInit.tasks.length, 1);
  assert.equal(afterInit.stats.total, 1);

  // .hive/config.json is the other marker (hive versions that write it).
  const configDir = marker(fixtureRepo(), "config.json");
  assert.equal(snapshot(configDir, env).initialised, true);

  // A marker works even outside git: the page only reads the directory.
  const plainMarker = marker(fs.mkdtempSync(path.join(os.tmpdir(), "hp-plain-marker-")));
  assert.equal(snapshot(plainMarker, env).initialised, true);

  // The refs path still works for repositories that wrote a ref first.
  const refsDir = fixtureRepo();
  writeHiveRef(refsDir);
  const afterRef = snapshot(refsDir, env);
  assert.equal(afterRef.initialised, true);
  assert.equal(afterRef.tasks.length, 1);
  assert.equal(afterRef.stats.total, 1);
});

test("the snapshot endpoint answers 200 for a repo that Hive has not initialised", async () => {
  const dir = fixtureRepo();
  fs.mkdirSync(path.join(dir, ".hive"), { recursive: true });
  const server = createServer({
    repo: dir,
    publicDir,
    env: { ...process.env, HIVE_BIN: "definitely-not-a-binary", HIVE_TASKS_BIN: "definitely-not-a-binary" },
  });
  const port = await listen(server);
  try {
    const response = await fetch("http://127.0.0.1:" + port + "/api/snapshot");
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.repo, dir);
    assert.equal(data.initialised, false);
    assert.deepEqual(data.tasks, []);
    assert.deepEqual(data.board, []);
    assert.equal(data.stats, null);
    assert.equal(data.writable, false);

    // hive init finished: .hive/roles.yaml landed, no git ref exists yet.
    marker(dir);
    const initialised = await fetch("http://127.0.0.1:" + port + "/api/snapshot");
    const next = await initialised.json();
    assert.equal(next.initialised, true);

    writeHiveRef(dir);
    const afterRef = await (await fetch("http://127.0.0.1:" + port + "/api/snapshot")).json();
    assert.equal(afterRef.initialised, true);
  } finally {
    await close(server);
  }
});

test("the health endpoint reports ok, repo, the listening port and pid", async () => {
  const dir = fixtureRepo();
  const server = createServer({ repo: dir, publicDir, env: process.env });
  const port = await listen(server);
  try {
    const response = await fetch("http://127.0.0.1:" + port + "/api/health");
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /application\/json/);
    const health = await response.json();
    assert.deepEqual(health, { ok: true, repo: dir, port, pid: process.pid });
  } finally {
    await close(server);
  }
});

test("--port 0 prints the port that is actually listening", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hp-port-"));
  const child = spawn(process.execPath, [bin, "--port", "0", "--repo", dir], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  try {
    const port = await new Promise((resolve, reject) => {
      let settled = false;
      const settle = (fn, value) => {
        if (settled) return;
        settled = true;
        fn(value);
      };
      const timer = setTimeout(() => settle(reject, new Error("no listening port in: " + stdout + stderr)), 10000);
      child.stdout.on("data", (chunk) => {
        stdout += chunk;
        const match = stdout.match(/127\.0\.0\.1:(\d+)/);
        if (match) {
          clearTimeout(timer);
          settle(resolve, Number(match[1]));
        }
      });
      child.once("error", (error) => { clearTimeout(timer); settle(reject, error); });
      child.once("exit", (code) => {
        if (!settled) {
          clearTimeout(timer);
          settle(reject, new Error("exited " + code + ": " + stderr));
        }
      });
    });
    assert.ok(port > 0, "a real port was printed");
    const health = await (await fetch("http://127.0.0.1:" + port + "/api/health")).json();
    assert.deepEqual(health, { ok: true, repo: dir, port, pid: health.pid });
    assert.match(stdout, new RegExp("port\\s+" + port));
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.once("exit", resolve));
  }
});
