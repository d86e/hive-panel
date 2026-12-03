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

The page polls /api/snapshot every 3 seconds. There are no write actions.

## API

```
GET /api/snapshot   -> { at, repo, mode, board, tasks, stats, events }
GET /                -> the page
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