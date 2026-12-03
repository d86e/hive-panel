import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { snapshot } from "./data.js";

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml" };

export function createServer({ repo, publicDir, env = process.env }) {
  return http.createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");

    if (url.pathname === "/api/snapshot") {
      const body = JSON.stringify(snapshot(repo, env));
      response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      return response.end(body);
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
