# hive-panel contract

Status: 0.5.0. Read-only by default; writes are opt-in with `--write`.

## 1. Process

```
hive-panel [--port 7717] [--repo PATH] [--write]
```

Binds 127.0.0.1 only. No auth: it is a local board. Without `--write` every POST
answers 403 and the page hides the write-action buttons and the action menu; the
settings gear stays visible but read-only. One process serves one repository.

`--port 0` asks the OS for a free port. The startup output then carries the port
that is actually listening — both in the URL line and on a `port <n>` line — so a
launcher can parse it and call `GET /api/health`.

## 2. Snapshot

```
GET /api/snapshot
```

```json
{
  "at": "ISO-8601",
  "repo": "/abs/path",
  "initialised": true,
  "mode": { "mode": "free" },
  "board": [ { "agent": "w1", "state": "working", "task": "auth-1a2b" } ],
  "tasks": [ "<task as written by hive-tasks>" ],
  "stats": { "total": 0, "byState": {}, "byRole": {}, "oldestPending": null },
  "events": [ "<last 80 lines of .hive/events.jsonl, newest first>" ],
  "writable": false
}
```

A missing CLI yields an empty array or null; the page degrades, it never fails.

`initialised` is true when **either** signal is present:

- git has a ref under `refs/hive/v1` (the ref itself or a sub-ref such as
  `refs/hive/v1/mode`), or
- `hive init` has written its marker file: `.hive/roles.yaml` or `.hive/config.json`.

`hive init` writes only `.hive/` files and git hooks — refs appear on the first
board/mode/task write — so the markers are checked as well; otherwise a freshly
initialised repository stayed "uninitialised" until something else wrote a ref.
While `initialised` is false the server does not spawn the CLIs: `board` and
`tasks` are `[]`, `stats` is `null`, and the response is still `200` — never
`404` — so a launcher can poll until `hive init` lands.

## 3. Health

```
GET /api/health   ->   { "ok": true, "repo": "/abs/path", "port": 7717, "pid": 12345 }
```

`port` is the port the server is actually listening on (the resolved port when it
was started with `--port 0`); `pid` is the server process. Health is always `200`
and is not gated by `--write`.

## 4. Action inventory

```
GET /api/actions   -> { "writable": false, "actions": ["init", "add", ...] }
```

```
POST /api/actions/<name>   body: JSON   ->   { "ok": true, "code": 0, "stdout": "", "stderr": "" }
```

Only the names below are callable; anything else is `400 unknown action`. Each row is
one shell-out with a fixed argv builder — the panel never imports the core.

| Action | Binary (env) | argv |
| --- | --- | --- |
| `init` | HIVE_BIN | `init [--force]` |
| `add` | HIVE_TASKS_BIN | `add --title T [--role R] [--scope P]... [--after ID]... [--acceptance CMD] [--priority N]` |
| `plan` | HIVE_RUN_BIN | `plan --goal G --max-cards N [--apply]` |
| `claim` | HIVE_TASKS_BIN | `claim <id> --agent A --ttl 5m` |
| `done` | HIVE_TASKS_BIN | `done <id> [--sha S] [--verdict pass\|fail]` |
| `fail` | HIVE_TASKS_BIN | `fail <id> --reason R` |
| `retry` | HIVE_TASKS_BIN | `retry <id>` |
| `remove` | HIVE_TASKS_BIN | `rm <id>` |
| `renew` | HIVE_TASKS_BIN | `renew <id> --ttl 5m [--agent A]` |
| `mode` | HIVE_BIN | `mode free\|freeze --reason R` |
| `learn` | HIVE_BIN | `lesson add --scope G TEXT` |
| `recall` | HIVE_BIN | `recall <scope> [--limit N]` |
| `verdict` | HIVE_BIN | `verdict <sha\|HEAD> --result pass\|fail [--note N]` |
| `run` | HIVE_RUN_BIN | `run --once --agent A --concurrency N [--budget N] [--timeout DUR]` |
| `commit` | MOC_BIN | `commit -m MSG [--set PATH]...` |
| `doctor` | HIVE_BIN | `doctor` |

Defaults applied when the body omits a field: claim agent `panel` and ttl `5m`,
renew ttl `5m`, plan max-cards `50`, run agent `panel` and concurrency `3`, fail
reason `failed from panel`, mode reason `panel`, verdict result `pass`, and commit
message `panel commit`. `run` passes `--budget` / `--timeout` only when the body
sets them. Plan max-cards `0` means no limit and is forwarded to `--max-cards`
unchanged; any whole number of 0 or more is accepted.

Aliases kept for the page:

```
POST /api/mode    { "mode": "free|freeze" }   -> mode
POST /api/retry   { "id": "<task>" }          -> retry
```

`/api/mode` forwards `mode` only; the action's `--reason` keeps its `panel`
default.

## 5. Binaries

| Variable | Default | Used for |
| --- | --- | --- |
| HIVE_BIN | hive | board, init, mode, learn, recall, verdict, doctor |
| HIVE_TASKS_BIN | hive-tasks | list, stats, add, claim, done, fail, retry, renew, remove |
| HIVE_RUN_BIN | hive-run | plan, run |
| MOC_BIN | moc | commit |

## 6. Refresh

The page polls `/api/snapshot` every 3 seconds and pauses while the document is
hidden. The server keeps one version-keyed snapshot cache: the key is
`git rev-parse refs/hive/v1/tasks` plus the `events.jsonl` size/mtime. While the key is
unchanged all `/api/snapshot`, `/api/status`, `/api/tasks` and `/api/events` requests are
served from memory; a ref change rebuilds tasks/stats/board with parallel CLI calls and
counts, while events are appended through a byte cursor (last 5000 kept). Concurrent
first-screen requests share one in-flight build; lane pages slice the cached tasks and
never return more than 200 items per lane.

## 7. Page

`public/app.js` is a thin host: it mounts `public/panel.js` with the two API URLs
and the snapshot polling. The renderer is host-agnostic; a host may supply its
own `snapshotUrl`, `supervisorUrl`, `actionsUrl` and an `openSession(sessionId)`
callback.

- The task board has four lanes — pending, claimed, done, failed. From an 820px
  container width the lanes render side by side (each at least 200px); narrower
  boards swap to state chips plus one list.
- Each lane is newest first by `stateChangedAt`, falling back to `updatedAt` and
  then `createdAt`. Only a virtual window of rows is in the DOM.
- A lane row renders the title only. Clicking it opens the task dialog with the
  file scopes, the last run and the actions for the state.
- The last-run block shows status, agent, timestamps, short commit and the agent
  output, plus one "Also writing" row for `overlaps` (hive-consensus
  announcements) and one `lessons` recall row. It adds "Open agent chat" only
  when the host supplies `openSession`.
- The header's agents chip counts `hive board --json` entries and opens the
  first agent's raw record; a host-supplied `boardError` becomes its tooltip.
  The supervisor strip, Queen badge/notice and settings dialog read host
  snapshot fields (`queen`, `roles`) and the host supervisor bridge
  (`GET ?op=status`, `POST ?op=resume`, `POST ?op=limits`). This server provides
  none of them: the standalone page hides the supervisor strip and the Queen
  notice, and the settings dialog can list roles from the task data but cannot
  save limits or add a role (`queen-on`, `roles-add` and `roles-remove` are host
  actions, not in this server's action table).

## 8. Non-goals

- No history database; events are read from the file each time.
- No multi-repo in the server: one process reads one repository. The host bridge
  can report supervisor rows for other repositories, but the page only renders
  the current one.
- No streaming, no auth.
- No direct file writes: every mutation is one fixed CLI argv (or, in a host,
  the host's action route), followed by a snapshot poll.

## 9. Gaps — what the next session picks up

The write API is complete for the CLI verbs above; several surfaces still have
no UI.

| Surface | Action(s) that already exist | Still missing |
| --- | --- | --- |
| Memory panel (learn / recall) | `learn`, `recall` | any UI: a scope input, a lesson list, a recall box |
| Commit panel | `commit` | any UI: a message field and a path set; nothing calls `commit` |
| Run round | `run` (always `--once`) | any button; no watch toggle in the API |
| Verdict | `verdict` | any UI |
| Renew | `renew` | any UI; claims are created with `--ttl 5m` and cannot be extended from the page |
| doctor | `doctor` | any button |
| Abort / steer | — | `abort` and `steer` verbs in hive-runner / hive-tasks, then two actions |
| Host-only surfaces | — | `queen-on`, `roles-add`, `roles-remove` and the supervisor bridge live in the DSH host, not in this action table |

Two integration notes:

1. `learn` builds `lesson add`, unlike every other action's verb shape. Confirm the
   CLI pair before wiring the memory panel.
2. The `run` action always passes `--once`; there is no watch/loop toggle in the
   API or the page.
