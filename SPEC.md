# hive-panel contract

Status: 0.5.0. Read-only by default; writes are opt-in with `--write`.

## 1. Process

```
hive-panel [--port 7717] [--repo PATH] [--write]
```

Binds 127.0.0.1 only. No auth: it is a local board. Without `--write` every POST
answers 403 and the page shows no buttons. One process serves one repository.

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
  "tasks": [ "<card as written by hive-tasks>" ],
  "stats": { "total": 0, "byState": {}, "byRole": {}, "oldestPending": null },
  "events": [ "<last 80 lines of .hive/events.jsonl, newest first>" ],
  "writable": false
}
```

A missing CLI yields an empty array or null; the page degrades, it never fails.

`initialised` is true once git has a ref under `refs/hive/v1` (the ref itself or a
sub-ref such as `refs/hive/v1/mode`). While it is false the server does not spawn
the CLIs: `board` and `tasks` are `[]`, `stats` is `null`, and the response is
still `200` — never `404` — so a launcher can poll until `hive init` lands.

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
| `run` | HIVE_RUN_BIN | `run --once --agent A --concurrency N [--budget N] [--timeout 15m]` |
| `commit` | MOC_BIN | `commit -m MSG [--set PATH]...` |
| `doctor` | HIVE_BIN | `doctor` |

Defaults applied when the body omits a field: agent `panel`, ttl `5m`, plan max-cards `50`,
concurrency `3`, timeout `15m`, message `panel commit`. Plan max-cards `0` means no limit
and is forwarded to `--max-cards` unchanged; any whole number of 0 or more is accepted.

Aliases kept for the page:

```
POST /api/mode    { "mode": "free|freeze", "reason": "..." }   -> mode
POST /api/retry   { "id": "<card>" }                            -> retry
```

## 5. Binaries

| Variable | Default | Used for |
| --- | --- | --- |
| HIVE_BIN | hive | board, init, mode, learn, recall, verdict |
| HIVE_TASKS_BIN | hive-tasks | list, stats, add, claim, done, fail, retry, renew, remove |
| HIVE_RUN_BIN | hive-run | plan, run |
| MOC_BIN | moc | commit |

## 6. Refresh

The page polls every 3 seconds. The server caches nothing.

## 7. Non-goals

- No history database; events are read from the file each time.
- No multi-repo, no streaming, no auth.
- No page-rendered editing forms: writes go through `/api/actions/*` and then a poll.

## 8. Gaps — what the next session picks up

The action layer is complete; the UI for it is not. Two panels and two drawer
buttons are missing, and two of them need CLI verbs that do not exist yet.

| Surface | Endpoint that already exists | Still missing |
| --- | --- | --- |
| Memory panel (learn / recall) | `learn`, `recall` | any UI: a scope input, a lesson list, a recall box |
| Commit panel | `commit` | a message field + path set; today nothing calls `commit` |
| init / doctor | `init` only | a `doctor` action (hive doctor), and buttons for both |
| Drawer abort / steer | — | `abort` and `steer` verbs in hive-runner / hive-tasks, then two actions |

Two integration traps found while writing this:

1. `learn` builds `hive lesson add ...`. That works when HIVE_BIN points at
   hive-consensus, but the `@d86e/hive` router only forwards `learn` (not `lesson`)
   and hive-consensus has no `learn` verb, so the pair fails end to end. Pick one
   vocabulary before the memory panel ships.
2. The page's `run round` button posts `{ concurrency: 3, timeout: "15m" }` and the
   `run` action always runs `--once`; there is no watch toggle in the API.
