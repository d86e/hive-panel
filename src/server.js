import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { execFile } from "node:child_process";
import { findTaskById, readEventPage, snapshot, snapshotTasksPage } from "./data.js";
import { listActions, runAction } from "./actions.js";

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
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");

    if (url.pathname === "/api/health") {
      const address = server.address();
      const data = { ok: true, repo, port: address && typeof address === "object" ? address.port : null, pid: process.pid };
      response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      return response.end(JSON.stringify(data));
    }

    if (url.pathname === "/api/snapshot") {
      const data = { ...snapshot(repo, env), writable };
      response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      return response.end(JSON.stringify(data));
    }

    if (request.method === "GET" && url.pathname === "/api/events") {
      const page = readEventPage(repo, {
        cursor: url.searchParams.get("cursor") || "0",
        limit: url.searchParams.get("limit") || "80",
        kind: url.searchParams.get("kind") || "",
      });
      response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      return response.end(JSON.stringify(page));
    }

    if (request.method === "GET" && url.pathname === "/api/tasks") {
      const page = snapshotTasksPage(repo, {
        state: url.searchParams.get("state") || "",
        cursor: url.searchParams.get("cursor") || "0",
        limit: url.searchParams.get("limit") || "200",
        search: url.searchParams.get("search") || url.searchParams.get("q") || "",
      }, env);
      response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      return response.end(JSON.stringify(page));
    }

    if (request.method === "GET" && url.pathname.startsWith("/api/tasks/")) {
      const id = decodeURIComponent(url.pathname.slice("/api/tasks/".length));
      const task = findTaskById(repo, id, env);
      response.writeHead(task ? 200 : 404, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      return response.end(JSON.stringify(task ? { ok: true, task } : { ok: false, error: "task not found" }));
    }

    if (url.pathname === "/api/actions") {
      response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      return response.end(JSON.stringify({ writable, actions: listActions() }));
    }

    if (request.method === "POST" && url.pathname.startsWith("/api/")) {
      if (!writable) {
        response.writeHead(403, { "content-type": "application/json" });
        return response.end(JSON.stringify({ error: "read-only: start with --write" }));
      }
      const payload = await body(request);
      let result = { ok: false, code: 2, stdout: "", stderr: "unknown action" };
      const match = url.pathname.match(/^\/api\/actions\/([a-z]+)$/);
      if (match) result = await runAction(match[1], payload, { cwd: repo, env });
      else if (url.pathname === "/api/mode") {
        result = await runAction("mode", { mode: payload.mode }, { cwd: repo, env });
      } else if (url.pathname === "/api/retry") {
        result = payload.id ? await runAction("retry", { id: payload.id }, { cwd: repo, env }) : { error: "id required" };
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

  return server;
}
