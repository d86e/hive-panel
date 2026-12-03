# Changelog

## [0.3.2] - 2026-12-04

### Added

- `GET /api/actions` returns the writable flag and the callable action names, so the
  inventory can be read from a running server instead of the source.
- Tests for the 403 gate, the catalog, one action's exact argv and unknown actions.

### Changed

- SPEC.md rewritten for 0.3.2: the action table, the binary env vars, and a gaps
  section naming the surfaces still to wire (memory panel, commit panel, init/doctor,
  drawer abort/steer).
- An unknown action path now answers with the same `{ ok, code, stdout, stderr }`
  shape as a real one.
- `--help` mentions `--write`; the READMEs no longer claim there are no write actions.

## [0.3.1] - 2026-12-04

### Added

- `new card` and `run round` in the header, backed by the `add` and `run` actions.

## [0.3.0] - 2026-12-04

### Added

- `src/actions.js`: one fixed argv builder per CLI verb (init, add, plan, claim, done,
  fail, retry, block, renew, mode, learn, recall, verdict, run, commit).
- `POST /api/actions/<name>`, `POST /api/mode`, `POST /api/retry`.
- `--write` opts into the action API; without it every POST answers 403.

## [0.2.0] - 2026-12-04

### Added

- A fifth `failed` lane, and `retry` on failed / blocked cards.
- Click any card or agent for a drawer with the raw record.
- The snapshot now carries `writable`.

## [0.1.0] - 2026-12-04

### Added

- Read-only board served from the CLIs: agents (hive board --json), task lanes
  (hive-tasks list --json), the event tail (.hive/events.jsonl), and the header stats.
- GET /api/snapshot returns everything in one request; the page polls every 3 seconds.
- Zero dependencies; binds 127.0.0.1 only.
- HIVE_BIN / HIVE_TASKS_BIN overrides; a missing CLI degrades to empty data.
