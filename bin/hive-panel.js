#!/usr/bin/env node
import path from "node:path";
import { createServer } from "../src/server.js";

const args = process.argv.slice(2);
let repo = process.cwd();
let port = 7717;
let writable = false;

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--port") port = Number(args[++i]);
  else if (args[i] === "--repo") repo = path.resolve(args[++i]);
  else if (args[i] === "--write") writable = true;
  else if (args[i] === "-h" || args[i] === "--help") {
    process.stdout.write("hive-panel [--port 7717] [--repo PATH] [--write]\n");
    process.exit(0);
  }
}

const publicDir = path.resolve(import.meta.dirname, "..", "public");
const server = createServer({ repo: path.resolve(repo), publicDir, writable });
server.listen(port, "127.0.0.1", () => {
  const address = server.address();
  const actualPort = address && typeof address === "object" ? address.port : port;
  process.stdout.write("hive-panel  http://127.0.0.1:" + actualPort + "\n");
  process.stdout.write("port        " + actualPort + "\n");
  process.stdout.write("repo        " + path.resolve(repo) + "\n");
});
