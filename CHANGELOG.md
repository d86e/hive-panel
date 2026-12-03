# Changelog

## [0.1.0] - 2026-12-04

### Added

- Read-only board served from the CLIs: agents (hive board --json), task lanes
  (hive-tasks list --json), the event tail (.hive/events.jsonl), and the header stats.
- GET /api/snapshot returns everything in one request; the page polls every 3 seconds.
- Zero dependencies; binds 127.0.0.1 only.
- HIVE_BIN / HIVE_TASKS_BIN overrides; a missing CLI degrades to empty data.