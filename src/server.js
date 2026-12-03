import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { execFile } from "node:child_process";
import { snapshot } from "./data.js";

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml" };

function run(file, args, cwd) {
  return new Promise((resolve) => {
    execFile(file, args, { cwd, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
      resolve({ ok: !error, code: error && error.code, stdout: stdout || "", stderr: stderr || "" });
    });
  });
}

function body(request) {
  return new Promise((resolve) => {
    let raw = "";
    request.on("data", (chunk) => { raw += chunk; if (raw.length > 1e6) request.destroy(); });
    request.on("end", () => {
      try { resolve(JSON.parse(raw || "{}")); } catch { resolve({}); }
    });
  });
}

export function createServer({ repo, publicDir, env = process.env, writable = false }) {
  const hive = env.HIVE_BIN || "hive";
  const tasks = env.HIVE_TASKS_BIN || "hive-tasks";

  return http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");

    if (url.pathname === "/api/snapshot") {
      const data = { ...snapshot(repo, env), writable };
      response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      return response.end(JSON.stringify(data));
    }

    if (request.method === "POST" && url.pathname.startsWith("/api/")) {
      if (!writable) {
        response.writeHead(403, { "content-type": "application/json" });
        return response.end(JSON.stringify({ error: "read-only: start with --write" }));
      }
      const payload = await body(request);
      let result = { error: "unknown action" };
      if (url.pathname === "/api/mode") {
        const mode = payload.mode === "freeze" ? "freeze" : "free";
        result = await run(hive, ["mode", mode, "--reason", "panel"], repo);
      } else if (url.pathname === "/api/retry") {
        if (!payload.id) result = { error: "id required" };
        else result = await run(tasks, ["retry", payload.id], repo);
      }
      response.writeHead(result.ok ? 200 : 400, { "content-type": "application/json" });
      return response.end(JSON.stringify(result));
    }

    const relative = url.pathname === "/" ? "/index.html" : url.pathname;
    const file = path.join(publicDir, path.normalize(relative).replace(/^(\.\.[/\\])+/, ""));
    if (!file.startsWith(publicDir) || !fs.existsSync(file)) {
      response.writeHead(404, { "content-type": "text/plain" });
      return response.end("not found");
    }
    response.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" });
    fs.createReadStream(file).pipe(response);
  });
}
