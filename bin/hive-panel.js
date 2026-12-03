#!/usr/bin/env node
import path from "node:path";
import { createServer } from "../src/server.js";

const args = process.argv.slice(2);
let repo = process.cwd();
let port = 7717;
let writable = false;

function fail(message) {
  process.stderr.write("hive-panel: " + message + "\n");
  process.exit(2);
}

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--port") {
    const raw = args[++i];
    port = Number(raw);
    if (!Number.isInteger(port) || port < 0 || port > 65535) fail("--port must be an integer in 0..65535 (got " + JSON.stringify(raw) + ")");
  } else if (args[i] === "--repo") {
    const raw = args[++i];
    if (raw === undefined || raw === "") fail("--repo needs a directory");
    repo = path.resolve(raw);
  } else if (args[i] === "--write") writable = true;
  else if (args[i] === "-h" || args[i] === "--help") {
    process.stdout.write("hive-panel [--port 7717] [--repo PATH] [--write]\n");
    process.exit(0);
  }
}

const publicDir = path.resolve(import.meta.dirname, "..", "public");
const server = createServer({ repo: path.resolve(repo), publicDir, writable });
server.on("error", (error) => {
  if (error && error.code === "EADDRINUSE") {
    process.stderr.write("hive-panel: port " + port + " is already in use; retry with --port 0 to pick a free one, or --port <n> for a specific one\n");
    process.exit(1);
  }
  process.stderr.write("hive-panel: " + (error && error.message ? error.message : String(error)) + "\n");
  process.exit(1);
});
server.listen(port, "127.0.0.1", () => {
  const address = server.address();
  const actualPort = address && typeof address === "object" ? address.port : port;
  process.stdout.write("hive-panel  http://127.0.0.1:" + actualPort + "\n");
  process.stdout.write("port        " + actualPort + "\n");
  process.stdout.write("repo        " + path.resolve(repo) + "\n");
});
