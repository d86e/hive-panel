import fs from "node:fs";
import path from "node:path";

function eventFile(repo) {
  return path.join(String(repo), ".hive", "events.jsonl");
}

function readLines(file) {
  try {
    return fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
  } catch {
    return [];
  }
}

function eventKey(event) {
  const raw = event && typeof event === "object" ? event : {};
  return JSON.stringify([String(raw.ts ?? ""), String(raw.kind ?? ""), String(raw.actor ?? ""), String(raw.task ?? "")]);
}

/** Delete exact event keys, returning one result per key. Best effort, never throws. */
export function deleteEvents(repo, keys) {
  const wanted = new Set((Array.isArray(keys) ? keys : []).map(String));
  const file = eventFile(repo);
  const lines = readLines(file);
  const kept = [];
  const removed = new Set();
  let parseErrors = 0;
  for (const line of lines) {
    try {
      const event = JSON.parse(line);
      const key = eventKey(event);
      if (wanted.has(key)) removed.add(key);
      else kept.push(line);
    } catch {
      parseErrors += 1;
      kept.push(line);
    }
  }
  if (removed.size > 0) fs.writeFileSync(file, kept.length > 0 ? kept.join("\n") + "\n" : "");
  return [...wanted].map((key) => ({
    key,
    ok: removed.has(key),
    error: removed.has(key) ? "" : "event not found",
  }));
}

/** Delete every event older than the ISO timestamp. */
export function pruneEventsBefore(repo, before) {
  const cutoff = Date.parse(before);
  if (!Number.isFinite(cutoff)) return [{ key: "before", ok: false, error: "invalid timestamp" }];
  const file = eventFile(repo);
  const lines = readLines(file);
  const kept = [];
  let deleted = 0;
  for (const line of lines) {
    try {
      const event = JSON.parse(line);
      const ts = Date.parse(event.ts);
      if (Number.isFinite(ts) && ts < cutoff) deleted += 1;
      else kept.push(line);
    } catch {
      kept.push(line);
    }
  }
  if (deleted > 0) fs.writeFileSync(file, kept.length > 0 ? kept.join("\n") + "\n" : "");
  return [{ key: "before", ok: true, error: "", deleted }];
}
