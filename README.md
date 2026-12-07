# hive-panel

**English** · [简体中文](README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![npm](https://img.shields.io/npm/v/@d86e/hive-panel?style=flat-square&logo=npm&color=cb3837)](https://www.npmjs.com/package/@d86e/hive-panel)

**A standalone browser board for a Hive swarm: who is online, what each agent is doing, the four task lanes, and the event tail — served from the refs and files the tools already write.**

> zero dependencies · one local HTTP server, bound to 127.0.0.1 · no database

## Quick start

```bash
npx @d86e/hive-panel --repo /path/to/repo
# → http://127.0.0.1:7717
```

`--repo` defaults to the current directory and `--port` defaults to `7717`. The
server binds `127.0.0.1` only and is read-only without `--write`. Node.js 22.19 or
newer is required.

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
needs editing; `git` is resolved from PATH and the port bind is IPv4 loopback
only). `HIVE_RUN_BIN` backs the plan/run actions and `MOC_BIN` backs commit:

```bash
HIVE_TASKS_BIN=/path/to/hive-tasks/bin/hive-tasks.js \
HIVE_BIN=/path/to/hive-consensus/bin/hive.js \
HIVE_RUN_BIN=/path/to/hive-run/bin/hive-run.js \
MOC_BIN=/path/to/moc/bin/moc.js \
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
| Agents | `hive board --json`; the header's agents chip shows the count and opens the first agent's raw record |
| Tasks | `hive-tasks list --json`, split into four lanes: pending / claimed / done / failed |
| Events | the newest 80 lines of `.hive/events.jsonl` (three shown until expanded) |
| Header | repository path, the task/agent counters and `hive-tasks stats --json`; the toolbar's `Pause` / `Resume` reflects free / freeze |

Wide boards lay the four lanes out side by side; narrower boards switch to state
chips plus a single list. Each lane is newest first by the time the task entered
that state (`stateChangedAt`, falling back to `updatedAt` and then `createdAt`),
and only a virtualized window of rows is in the DOM, so thousands of tasks stay
responsive. A lane row shows just the task title.

Click a task for its dialog: id, role, state and file scopes, the last run
(status, agent, timestamps, short commit, the agent output with a copy button,
"Also writing" overlaps from hive-consensus announcements, and the "Read N
lessons" memory-recall line), and the actions for its state. A host that can
navigate agent sessions also gets "Open agent chat" in the last-run block; the
standalone page does not.

The page polls `/api/snapshot` every 3 seconds and pauses while the tab is
hidden. One process serves one repository.

## When the repository is not initialised

`GET /api/snapshot` always answers `200`. Its `initialised` field turns `true`
when either `hive init` has written its marker file (`.hive/roles.yaml` or
`.hive/config.json`) or git has a ref under `refs/hive/v1` (the ref itself or a
sub-ref such as `refs/hive/v1/mode`). `hive init` itself writes no refs, so the
marker files are what flip the page right after initialising. While it is
`false` the server does not run the Hive CLIs: `board` and `tasks` are `[]`,
`stats` is `null` and the page shows the "Initialise Hive" pane. That lets a
launcher watch a repository from "not initialised" to ready without treating it
as an error.

## Write mode

```bash
npx @d86e/hive-panel --repo /path/to/repo --write
```

Adds a `Pause` / `Resume` toggle, `New task` (add), `Give the Queen a goal`
(plan), and task actions in the detail dialog (claim / done / fail / retry /
delete), backed by `/api/actions/*` for every CLI verb the panel knows. Each
action is a fixed argv builder — nothing else is callable. The page still only
reads: it posts, then polls. The goal dialog previews the plan before writing it.
Delete is a red button in the dialog footer behind a confirmation; a claimed
task keeps it disabled until the task is done or failed.

The goal dialog's **Max tasks** field defaults to `50`; set it to `0` for no limit
(the value is passed to `--max-cards` unchanged).

The Settings dialog's **Other** section also has **Archive completed tasks**: after a
confirmation it archives tasks finished more than 90 days ago (the threshold is editable)
and compacts `.hive/events.jsonl`, keeping the latest 4 MB; claimed and running tasks are
untouched. It delegates to the `hive gc` CLI — see the
[hive-tasks archiving section](https://github.com/d86e/hive-tasks#archiving-old-tasks).

## API

```
GET  /api/snapshot   -> { at, repo, initialised, mode, board, tasks, stats, events, writable }
GET  /api/health     -> { ok, repo, port, pid }
GET  /api/actions    -> { writable, actions: [...] }
POST /api/actions/<name>   the table in SPEC.md
POST /api/mode       { mode }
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

- Read-only by default: the page never claims, completes or edits a task; writes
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
- Virtualization bounds the DOM only: every snapshot still runs the Hive CLIs and
  parses the whole `hive-tasks list --json` payload.
- The agents chip counts `hive board --json` entries (`HIVE_BIN`); without that
  CLI it shows 0.
- Host-only surfaces: the settings gear (agent concurrency, add role), the
  supervisor strip, the Queen badge/notice and "Open agent chat" need the DSH
  host bridge (`/api/hive-runner` plus host actions). The standalone server does
  not implement them.
- Polling, not streaming; 3 seconds is fine for a swarm.

## License

MIT
