import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const bin = path.resolve(import.meta.dirname, "..", "bin", "hive-panel.js");
const repo = fs.mkdtempSync(path.join(os.tmpdir(), "hp-port-"));

function runPanel(args, { onStdout } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [bin, ...args], { cwd: repo, env: { ...process.env, HIVE_BIN: "true", HIVE_TASKS_BIN: "true" } });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
      if (onStdout) onStdout(String(chunk), child);
    });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

test("a busy default port fails with an actionable message instead of a stack trace", async () => {
  const occupied = net.createServer();
  await new Promise((resolve) => occupied.listen(0, "127.0.0.1", resolve));
  const port = occupied.address().port;
  try {
    const result = await runPanel(["--repo", repo, "--port", String(port)]);
    assert.equal(result.code, 1);
    assert.match(result.stderr, new RegExp("port " + port + " is already in use"));
    assert.match(result.stderr, /--port 0/);
    assert.equal(result.stderr.includes("Error:"), false, "no raw stack trace");
  } finally {
    await new Promise((resolve) => occupied.close(resolve));
  }
});

test("--port 0 picks a free port and prints the real one", async () => {
  const result = await new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    const child = spawn(process.execPath, [bin, "--repo", repo, "--port", "0"], { cwd: repo, env: { ...process.env, HIVE_BIN: "true", HIVE_TASKS_BIN: "true" } });
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
      if (stdout.includes("port        ")) {
        child.kill("SIGTERM");
        resolve({ code: 0, stdout, stderr });
      }
    });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("close", (code) => resolve({ code, stdout, stderr }));
    setTimeout(() => { child.kill("SIGTERM"); resolve({ code: null, stdout, stderr }); }, 5000);
  });
  const match = result.stdout.match(/port\s+(\d+)/);
  assert.ok(match, "startup output must carry the resolved port: " + JSON.stringify(result.stdout));
  assert.ok(Number(match[1]) > 0);
});

test("an invalid port is refused before listening", async () => {
  const result = await runPanel(["--repo", repo, "--port", "abc"]);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /--port must be an integer/);
});
