import crypto from "node:crypto";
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

/**
 * Stable identity of one event log row: 0-based line index plus a short hash of
 * the raw line. Identical event objects on different lines therefore stay
 * distinct, and a stale key can never delete a different row.
 * @param {number} index
 * @param {string} line
 * @returns {string}
 */
export function eventLineKey(index, line) {
  const hash = crypto.createHash("sha1").update(String(line)).digest("hex").slice(0, 16);
  return String(Math.max(0, Math.floor(Number(index) || 0))) + ":" + hash;
}

/** @param {unknown} key */
export function parseEventLineKey(key) {
  const match = /^(\d+):([0-9a-f]{16})$/.exec(String(key || ""));
  if (!match) return null;
  return { index: Number(match[1]), hash: match[2] };
}

/** Delete exact event rows, returning one result per key. Best effort, never throws. */
export function deleteEvents(repo, keys) {
  const wanted = new Set((Array.isArray(keys) ? keys : []).map(String));
  const file = eventFile(repo);
  const lines = readLines(file);
  const kept = [];
  const removed = new Set();
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const key = eventLineKey(index, line);
    if (wanted.has(key)) removed.add(key);
    else kept.push(line);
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

/** Count events strictly older than the cutoff, for the UI confirmation. */
export function countEventsBefore(repo, before) {
  const cutoff = Date.parse(before);
  if (!Number.isFinite(cutoff)) return { ok: false, error: "invalid timestamp", count: 0 };
  let count = 0;
  for (const line of readLines(eventFile(repo))) {
    try {
      const ts = Date.parse(JSON.parse(line).ts);
      if (Number.isFinite(ts) && ts < cutoff) count += 1;
    } catch {
      // Invalid lines are preserved by prune; they are not counted as prunable.
    }
  }
  return { ok: true, count };
}
