# hive-panel contract

Status: 0.1.0. Read-only.

## 1. Process

```
hive-panel [--port 7717] [--repo PATH]
```

Binds 127.0.0.1 only. No auth: it is a local board.

## 2. Snapshot

```
GET /api/snapshot
```

```json
{
  "at": "ISO-8601",
  "repo": "/abs/path",
  "mode": { "mode": "free" },
  "board": [ { "agent": "w1", "state": "working", "task": "auth-1a2b" } ],
  "tasks": [ "<card as written by hive-tasks>" ],
  "stats": { "total": 0, "byState": {}, "byRole": {}, "oldestPending": null },
  "events": [ "<last 80 lines of .hive/events.jsonl, newest first>" ]
}
```

A missing CLI yields an empty array or null; the page degrades, it never fails.

## 3. Binaries

| Variable | Default | Used for |
| --- | --- | --- |
| HIVE_BIN | hive | board |
| HIVE_TASKS_BIN | hive-tasks | list, stats |

## 4. Refresh

The page polls every 3 seconds. The server caches nothing.

## 5. Non-goals

- No write actions, no claim/done buttons.
- No history database; events are read from the file each time.
- No multi-repo.