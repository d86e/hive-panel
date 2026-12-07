import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { execFile } from "node:child_process";
import { isInitialised, status } from "./data.js";
import { createSnapshotCache } from "./cache.js";
import { listActions, runAction } from "./actions.js";
import { deleteEvents, pruneEventsBefore, countEventsBefore } from "./event-store.js";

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
  const snapshotCache = createSnapshotCache({ repo, env });
  const server = http.createServer(async (request, response) => {
    try {
    const url = new URL(request.url, "http://localhost");

    if (url.pathname === "/api/health") {
      const address = server.address();
      const data = { ok: true, repo, port: address && typeof address === "object" ? address.port : null, pid: process.pid };
      response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      return response.end(JSON.stringify(data));
    }

    if (url.pathname === "/api/status") {
      if (!isInitialised(repo)) {
        const data = { ...status(repo, env), writable };
        response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
        return response.end(JSON.stringify(data));
      }
      const data = await snapshotCache.snapshot();
      const lanePages = {};
      for (const state of ["pending", "claimed", "done", "failed"]) {
        const page = data.lanePages?.[state] ?? { total: 0 };
        lanePages[state] = { items: [], total: page.total, cursor: 0, hasMore: page.total > 0 };
      }
      const payload = {
        at: data.at,
        repo,
        initialised: true,
        mode: data.mode,
        partial: false,
        board: data.board,
        tasks: [],
        stats: data.stats,
        events: [],
        eventTotal: data.eventTotal,
        eventKinds: data.eventKinds,
        lanePages,
        writable,
      };
      response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      return response.end(JSON.stringify(payload));
    }

    if (url.pathname === "/api/snapshot") {
      const data = { ...(await snapshotCache.snapshot()), writable };
      response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      return response.end(JSON.stringify(data));
    }

    if (request.method === "GET" && url.pathname === "/api/events" && url.searchParams.get("after") !== null) {
      const page = await snapshotCache.newEvents({
        after: url.searchParams.get("after") || "0",
        limit: url.searchParams.get("limit") || "50",
        kind: url.searchParams.get("kind") || "",
      });
      response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      return response.end(JSON.stringify(page));
    }

    if (request.method === "GET" && url.pathname === "/api/events" && url.searchParams.get("before") !== null) {
      const counted = countEventsBefore(repo, url.searchParams.get("before") || "");
      response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      return response.end(JSON.stringify(counted));
    }

    if (request.method === "GET" && url.pathname === "/api/events") {
      const page = await snapshotCache.eventsPage({
        cursor: url.searchParams.get("cursor") || "0",
        limit: url.searchParams.get("limit") || "80",
        kind: url.searchParams.get("kind") || "",
      });
      response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      return response.end(JSON.stringify(page));
    }

    if (request.method === "GET" && url.pathname === "/api/tasks") {
      const page = await snapshotCache.tasksPage({
        state: url.searchParams.get("state") || "",
        cursor: url.searchParams.get("cursor") || "0",
        limit: url.searchParams.get("limit") || "50",
      });
      response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      return response.end(JSON.stringify(page));
    }

    if (request.method === "GET" && url.pathname.startsWith("/api/tasks/")) {
      let id;
      try {
        id = decodeURIComponent(url.pathname.slice("/api/tasks/".length));
      } catch {
        response.writeHead(400, { "content-type": "application/json; charset=utf-8" });
        return response.end(JSON.stringify({ ok: false, error: "invalid task id encoding" }));
      }
      const cached = await snapshotCache.snapshot();
      const allTasks = Array.isArray(cached.allTasks) ? cached.allTasks : cached.tasks;
      const task = allTasks.find((entry) => String(entry.id) === String(id)) ?? null;
      response.writeHead(task ? 200 : 404, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      return response.end(JSON.stringify(task ? { ok: true, task } : { ok: false, error: "task not found" }));
    }

    if (url.pathname === "/api/actions") {
      response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      return response.end(JSON.stringify({ writable, actions: listActions() }));
    }

    if (request.method === "POST" && url.pathname === "/api/action") {
      if (!writable) {
        response.writeHead(403, { "content-type": "application/json" });
        return response.end(JSON.stringify({ error: "read-only: start with --write" }));
      }
      const payload = await body(request);
      const op = String(payload.op || "");
      let results = [];
      if (op === "tasks-rm" || op === "task-delete") {
        const ids = Array.isArray(payload.ids) ? payload.ids.map(String) : [];
        for (const id of ids) {
          const result = await runAction("remove", { id }, { cwd: repo, env });
          results.push({ id, ok: result.ok === true, error: result.ok ? "" : String(result.stderr || result.stdout || "failed").trim() });
        }
      } else if (op === "events-delete" || op === "event-delete") {
        results = deleteEvents(repo, payload.keys || payload.ids);
      } else if (op === "events-prune" || op === "event-prune") {
        results = pruneEventsBefore(repo, payload.before);
      } else {
        response.writeHead(400, { "content-type": "application/json" });
        return response.end(JSON.stringify({ ok: false, error: "unknown batch op: " + op }));
      }
      response.writeHead(200, { "content-type": "application/json" });
      return response.end(JSON.stringify({ ok: true, results }));
    }

    if (request.method === "POST" && url.pathname.startsWith("/api/")) {
      if (!writable) {
        response.writeHead(403, { "content-type": "application/json" });
        return response.end(JSON.stringify({ error: "read-only: start with --write" }));
      }
      const payload = await body(request);
      let result = { ok: false, code: 2, stdout: "", stderr: "unknown action" };
      const match = url.pathname.match(/^\/api\/actions\/([a-z-]+)$/);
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
    } catch (error) {
      if (response.headersSent) {
        response.destroy();
        return;
      }
      response.writeHead(500, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      response.end(JSON.stringify({ ok: false, error: "internal server error" }));
    }
  });

  return server;
}
