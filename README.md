# hive-panel

**English** · [简体中文](README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**A read-only board for a Hive swarm: who is online, what each agent is doing, every task lane, and the event tail — served from the refs and files the tools already write.**

> zero dependencies, one HTTP server, no database

## Quick start

```bash
npx hive-panel --repo ~/Codes/project --port 7717
# open http://127.0.0.1:7717
```

If the CLIs are not on PATH:

```bash
HIVE_TASKS_BIN=/path/to/hive-tasks/bin/hive-tasks.js \
HIVE_BIN=/path/to/hive-consensus/bin/hive.js hive-panel --repo .
```

## What it shows

| Column | Source |
| --- | --- |
| Agents | hive board --json (state, current card, files, last seen) |
| Tasks | hive-tasks list --json, split into pending / claimed / done / blocked |
| Events | the last 80 lines of .hive/events.jsonl |
| Header | mode (free / freeze) and hive-tasks stats --json |

The page polls /api/snapshot every 3 seconds. Without `--write` it is read-only.

## Write mode

```bash
hive-panel --repo ~/Codes/project --write
```

Adds a freeze toggle, a `new card` button, a `run round` button, retry on
failed / blocked cards, and `/api/actions/*` for every CLI verb the panel knows.
Each action is a fixed argv builder — nothing else is callable. The page still
only reads: it posts, then polls.

## API

```
GET  /api/snapshot   -> { at, repo, initialised, mode, board, tasks, stats, events, writable }
GET  /api/health     -> { ok, repo, port, pid }
GET  /api/actions    -> { writable, actions: [...] }
POST /api/actions/<name>   the table in SPEC.md
POST /api/mode       { mode, reason }
POST /api/retry      { id }
GET  /                -> the page
```

## Design

- Read-only: the panel never claims, completes or edits a card.
- Contract-only: it shells out to the documented CLIs; no imports from the core.
- DSH later: the same snapshot endpoint is what a DSH client plugin would render.

## Limits

- Polling, not streaming; 3 seconds is fine for a swarm.
- One repository per process.
- The agents column needs hive-consensus installed.

## License

MIT