# hive-panel

**English** · [简体中文](README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![npm](https://img.shields.io/npm/v/@d86e/hive-panel?style=flat-square&logo=npm&color=cb3837)](https://www.npmjs.com/package/@d86e/hive-panel)

**A standalone browser board for a Hive swarm: who is online, what each agent is doing, every task lane, and the event tail — served from the refs and files the tools already write.**

> zero dependencies · one local HTTP server, bound to 127.0.0.1 · no database

## Quick start

```bash
npx @d86e/hive-panel --repo /path/to/repo
# → http://127.0.0.1:7717
```

`--repo` defaults to the current directory and `--port` defaults to `7717`. The
server binds `127.0.0.1` only and is read-only without `--write`.

If `7717` is already taken the server exits with a one-line message instead of a
stack trace. Ask the OS for a free port and read the real one from the startup
output (`--port 0`):

```bash
npx @d86e/hive-panel --repo /path/to/repo --port 0
# hive-panel  http://127.0.0.1:52341
# port        52341
```

From a checkout of this repository (the same entry point the npm package ships):

```bash
node bin/hive-panel.js --repo .
```

If the Hive CLIs are not on PATH, point at them with the env vars (no file
needs editing; `git` is resolved from PATH and the port bind is IPv4 loopback only):

```bash
HIVE_TASKS_BIN=/path/to/hive-tasks/bin/hive-tasks.js \
HIVE_BIN=/path/to/hive-consensus/bin/hive.js \
npx @d86e/hive-panel --repo .
```

## DSH does not need this panel

DSH's Web UI has its own **Hive / 蜂群** tab, provided by the separate
`dsh-hive-panel` plugin. That plugin registers a same-origin route over DSH's
`connection.fetch` and runs the Hive CLIs through DSH's command layer
(`ctx.shell`) in the Session's working directory. It never calls this server,
never uses port `7717`, and does not expect `hive-panel` to be running.

Use this standalone panel when you are outside DSH: a terminal, another editor,
CI, or a second browser tab. The two share only the repository — the refs and
`.hive/` — not a process, a port or a database.

## What it shows

| Column | Source |
| --- | --- |
| Agents | `hive board --json` (state, current card, files, last seen) |
| Tasks | `hive-tasks list --json`, split into pending / claimed / done / failed |
| Events | the last 80 lines of `.hive/events.jsonl` |
| Header | mode (free / freeze) and `hive-tasks stats --json` |

The page polls `/api/snapshot` every 3 seconds. One process serves one repository.

## When the repository is not initialised

`GET /api/snapshot` always answers `200`. Its `initialised` field turns `true`
once git has a ref under `refs/hive/v1` (the ref itself or a sub-ref such as
`refs/hive/v1/mode`). While it is `false` the server does not run the Hive
CLIs: `board` and `tasks` are `[]`, `stats` is `null` and the page shows the
"Initialise Hive" pane. That lets a launcher watch a repository from "not
initialised" to ready without treating it as an error.

## Write mode

```bash
npx @d86e/hive-panel --repo /path/to/repo --write
```

Adds a freeze toggle, `New task` (add), `Give the Queen a goal` (plan),
`Commit`, and per-card actions (claim / done / fail / retry / delete), backed by
`/api/actions/*` for every CLI verb the panel knows. Each action is a fixed argv
builder — nothing else is callable. The page still only reads: it posts, then
polls. Deleting is a red button in the card drawer behind a second confirmation;
a claimed card keeps the button disabled (release or reopen it first).

The goal dialog's **Max tasks** field defaults to `50`; set it to `0` for no limit
(the value is passed to `--max-cards` unchanged).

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

- `GET /api/snapshot` is the whole board in one response. `initialised` is
  described above; `writable` mirrors `--write`.
- `GET /api/health` reports the port the server is actually listening on — the
  resolved port when started with `--port 0` — plus the repository path and
  `pid`. It always answers `200` and is not gated by `--write`.
- `GET /api/actions` lists the callable action names and the current write flag.
- `POST /api/actions/<name>` returns `{ ok, code, stdout, stderr }`; without
  `--write` every POST answers `403`.
- `POST /api/mode` and `POST /api/retry` are aliases for the matching actions.
- `--port 0` picks a free port; the startup output then prints the real port on
  both the URL line and a `port <n>` line, so a launcher can parse it and call
  `/api/health` to confirm.

## Design

- Read-only by default: the page never claims, completes or edits a card; writes
  are opt-in with `--write` and go through the fixed action table.
- Contract-only: it shells out to the documented CLIs and never imports the
  core. A missing CLI degrades to empty data instead of failing the page.
- Standalone: it needs only the repository. DSH uses its own plugin instead (see
  above), so this board is for use outside DSH.

## Limits

- Local only: binds `127.0.0.1` and has no authentication. Do not expose it to a
  network; put an authenticating reverse proxy in front if you really need
  remote access.
- One repository per process and one port per process.
- The agents column needs `hive-consensus` installed.
- Polling, not streaming; 3 seconds is fine for a swarm.

## License

MIT
