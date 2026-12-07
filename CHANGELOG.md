# Changelog

## Unreleased

### Documentation

- README (en + zh): the write-mode section now documents the Settings → Other **Archive completed tasks** action (90-day default, event log compacted to the latest 4 MB, claimed/running tasks untouched, delegates to `hive gc`), with a link to the hive-tasks archiving section.

## [2.0.9] - 2026-12-08

### Fixed

- The events list reserves 56px at the bottom so the last row is fully visible, and
  loading more does not jump the scroll position.

### Tests

- 163 tests pass, including the bottom clearance and the no-jump load.
### Published

- npm: `@d86e/hive-panel@2.0.9` on 2026-12-08.

## [2.0.8] - 2026-12-08

### Changed

- The events list shows the task name only (no task id), marks unknown tasks and
  archived tasks explicitly instead of printing a raw identifier.

### Tests

- 162 tests pass, including the title-only labels and the unknown/archived markers.
### Published

- npm: `@d86e/hive-panel@2.0.8` on 2026-12-08.

## [2.0.7] - 2026-12-08

### Changed

- Cross-repo watch copy now uses branch (not ref) and task wording, and explains that
  `--create-tasks` only creates follow-up tasks in the local repository while the
  watched repository stays read-only.

### Tests

- All panel tests pass, including the updated watch copy.
### Published

- npm: `@d86e/hive-panel@2.0.7` on 2026-12-08.

## [2.0.6] - 2026-12-08

### Added

- Cross-repository subscriptions: the settings "Other" tab lists the read-only
  repositories the board watches, with add/remove and the last sync state, so a board
  can follow work in several repositories at once.
- The view stays read-only for watched repositories; no writes or claims are sent to
  them.

### Tests

- All panel tests pass (161), including the subscription list and add/remove flow.
### Published

- npm: `@d86e/hive-panel@2.0.6` on 2026-12-08.

## [2.0.5] - 2026-12-08

### Added

- Settings "Other" tab can archive completed tasks (one click, with a confirmation
  that states the archive target and cleanup).
- The board keeps the distributed peer view and node mode, the stealth install copy
  (only `.git/info/exclude`, never `.gitignore`) and the 50-row lanes with a fixed
  viewport.

### Tests

- All panel tests pass, including the archive action and the settings copy.
### Published

- npm: `@d86e/hive-panel@2.0.5` on 2026-12-08.

## [2.0.4] - 2026-12-07

### Documentation

- Clarified the stealth copy: only `.git/info/exclude` is written and the upstream
  `.gitignore` is never modified; the distributed peer view and node mode are described
  as capabilities.
- Removed meta narration from the panel docs; no code or behavior change in this
  release.
### Published

- npm: `@d86e/hive-panel@2.0.4` on 2026-12-07.

## [2.0.3] - 2026-12-07

### Added

- **Distributed supervisor peers** are shown on the board: node name, role, online
  state, current task, last activity and running count.
- **Settings "Other" tab with one-click stealth mode**, mapped to `hive init
  --stealth`; the copy states that only `.git/info/exclude` is written and the
  upstream `.gitignore` is never touched.
- Concurrency settings edit only the persisted cap and show the supervisor runtime next
  to it ("上限 N · 当前 M"); retry and paging stay scoped to the failed lane, with
  50-row pages and a fixed lane viewport.

### Tests

- All panel tests pass, including the peers view, stealth copy, cap/runtime display
  and lane paging.
### Published

- npm: `@d86e/hive-panel@2.0.3` on 2026-12-07.

## [2.0.1] - 2026-12-07

### Fixed

- Clarified the stealth mode copy: the "Other" tab explains that stealth installs
  everything locally for a repository you do not own, and the action is shown with its
  exact scope (local-only, nothing upstream).
## [2.0.0] - 2026-12-07

### Added

- **Distributed supervisor peers.** The board shows the peers reported by the node
  sync: node name, role, online state, current task, last activity and running count.
- **Settings third tab "Other" with one-click stealth mode**, which initialises a
  repository you do not own via `hive init --stealth` (local-only, nothing upstream).
- Concurrency settings edit only the persisted cap and show the supervisor runtime next
  to it ("上限 N · 当前 M"); retry/paging actions stay scoped to the failed lane.

### Tests

- All panel tests pass, including the peers view, the Other tab, stealth argv and the
  cap/runtime display.
### Published

- npm: `@d86e/hive-panel@2.0.0` on 2026-12-07.

## [1.0.40] - 2026-12-07

### Added

- The settings dialog has a third "Other" tab with a one-click stealth mode, which
  sends `init --stealth` so a repository you do not own is initialised locally only.

### Tests

- 154 tests pass, including the Other tab and the stealth action argv.
### Published

- npm: `@d86e/hive-panel@1.0.40` on 2026-12-07.

## [1.0.39] - 2026-12-06

### Fixed

- The events strip no longer covers the lane board: the board and the strip are laid
  out as vertical flex sections with a 12px bottom gap, verified not to overlap at
  1440x900.

### Tests

- 151 tests pass, including the 1440x900 layout check.
### Published

- npm: `@d86e/hive-panel@1.0.39` on 2026-12-06.

## [1.0.38] - 2026-12-06

### Fixed

- The fixed lane viewport no longer collapses to a single visible row when its flex
  parent shrinks: the board body takes 100% height, each lane keeps a minimum height
  of 420px, and the virtual window falls back to at least 8 rows.

### Tests

- 150 tests pass, including the collapsed-parent fallback and the 8-row floor.
### Published

- npm: `@d86e/hive-panel@1.0.38` on 2026-12-06.

## [1.0.37] - 2026-12-06

### Changed

- Lanes page by 50 rows; "load more" appends exactly one page instead of reloading
  the lane, and the lane keeps a fixed viewport that scrolls inside.
- The lane title has no "load more" control; loading/paging states stay at the list
  bottom.

### Tests

- All panel tests pass, including the 50-row page, single-page append and fixed
  viewport.
### Published

- npm: `@d86e/hive-panel@1.0.37` on 2026-12-06.

## [1.0.36] - 2026-12-06

### Fixed

- The lane title no longer carries a "load more" control; loading more and a paging
  failure now live at the bottom of the list, with the retry next to the failed page.

### Tests

- 147 tests pass, including the bottom load/retry placement.
### Published

- npm: `@d86e/hive-panel@1.0.36` on 2026-12-06.

## [1.0.35] - 2026-12-06

### Changed

- Concurrency settings edit only the persisted cap; the row shows the current
  supervisor runtime next to it ("上限 N · 当前 M"), so lowering the cap and changing
  the running concurrency are no longer confused.

### Tests

- 146 tests pass, including the cap-only edit and the cap/runtime display.
### Published

- npm: `@d86e/hive-panel@1.0.35` on 2026-12-06.

## [1.0.34] - 2026-12-06

### Fixed

- The retry-selected entry only appears in the failed lane, and a mixed selection
  (failed + non-failed tasks) greys the action out instead of silently retrying part of
  it.

### Tests

- All panel tests pass, including the failed-lane-only entry and the mixed-selection
  disabled state.
### Published

- npm: `@d86e/hive-panel@1.0.34` on 2026-12-06.

## [1.0.33] - 2026-12-06

### Changed

- Retry honours the selection: select-all retries every failed task, a partial
  selection retries exactly those, an empty selection keeps the action disabled, and
  only failed tasks are retried. The per-item result summary is unchanged.

### Tests

- 145 tests pass, including select-all/partial/empty retry selection.
### Published

- npm: `@d86e/hive-panel@1.0.33` on 2026-12-06.

## [1.0.32] - 2026-12-06

### Added

- Retry every failed task from the failed-lane menu: the dialog confirms the count,
  retries one by one and summarises partial failures (retried N, failed M) instead of
  stopping at the first error.

### Tests

- 143 tests pass, including the per-item retry and the partial-failure summary.
### Published

- npm: `@d86e/hive-panel@1.0.32` on 2026-12-06.

## [1.0.31] - 2026-12-06

### Fixed

- When the supervisor is auto-paused (status `paused` with `pausedBy`), the toolbar
  toggle shows "Resume" and can resume the repository instead of appearing stuck on
  "Pause".

### Tests

- 142 tests pass, including the auto-paused resume path.
### Published

- npm: `@d86e/hive-panel@1.0.31` on 2026-12-06.

## [1.0.30] - 2026-12-06

### Fixed

- P0: a malformed batch response or a malformed URL no longer crashes the board;
  batch reads treat 204/205 as an empty success (idempotent prune/delete).
- Event paging uses a stable cursor and unique event keys, reloads on a dropped
  response, and reads the prune preview count from the server instead of guessing it
  client-side. The lanes render synchronously on the first frame.

### Tests

- 139 tests pass, covering the crash paths, cursor/key stability and the prune count.
### Published

- npm: `@d86e/hive-panel@1.0.30` on 2026-12-06.

## [1.0.29] - 2026-12-06

### Removed

- The agent count chip and its dialog are gone, together with their styles and tests,
  and the unused task search was removed as well. The snapshot no longer carries the
  chip-only fields.

### Tests

- 130 tests pass after the removals.
### Published

- npm: `@d86e/hive-panel@1.0.29` on 2026-12-06.

## [1.0.28] - 2026-12-06

### Tests

- Added the settings regression: editing a role limit never autosaves and only the
  explicit save submits the changed rows.
### Published

- npm: `@d86e/hive-panel@1.0.28` on 2026-12-06.

## [1.0.27] - 2026-12-06

### Fixed

- The concurrency settings dialog initialises each role limit from the limits the
  board actually reports (not from defaults), submits only the rows the user changed
  and merges the save into the existing limits so untouched roles keep their caps.

### Tests

- 138 tests pass, including the changed-row-only submit and the merged save.
### Published

- npm: `@d86e/hive-panel@1.0.27` on 2026-12-06.

## [1.0.26] - 2026-12-06

### Added

- The panel reports a queen exit (`queen.exited`) so the board announces when queen
  mode is switched off.

### Fixed

- Removed the duplicate supervisor pause action next to the status text: the single
  toggle is the only control, so the host emits no extra button definitions.

### Tests

- 138 tests pass, including the queen-exit announcement and the single-toggle
  assertion.
### Published

- npm: `@d86e/hive-panel@1.0.26` on 2026-12-06.

## [1.0.25] - 2026-12-06

### Fixed

- The event list keeps its rows when loading a page fails, exposes a retry at the
  bottom, normalises the cursor and decides `hasMore` from it (no empty tail).
- Batch delete skips in-progress (claimed) tasks and reports how many were skipped
  instead of failing the whole batch, and the agent chip shows only the supervisor
  worker count.

### Tests

- All panel tests pass, including the paging-failure/retry path and the claimed-task
  skip.
### Published

- npm: `@d86e/hive-panel@1.0.25` on 2026-12-06.

## [1.0.24] - 2026-12-06

### Added

- Server-side snapshot cache: tasks ref + `events.jsonl` size/mtime form the version
  key; repeated `/api/snapshot`, `/api/status`, `/api/tasks` and `/api/events` requests
  are served from memory until the version changes (CLI calls run in parallel only on a
  task-ref change, events are tailed by byte cursor, and 5000 events are retained).
- Lane pages are sliced from the cached task list (`limit`/`cursor`, max 200); the
  snapshot payload carries at most one page per lane even for 100k-task boards.
- Concurrent first-screen requests share one in-flight build instead of duplicating
  the CLI work.

### Tests

- Cache hit/ref invalidation, 100k tasks with a 200-item lane page, and byte-cursor
  event append; relevant server/panel tests pass.

### Published

- npm: `@d86e/hive-panel@1.0.24` on 2026-12-06.

## [1.0.23] - 2026-12-05

### Fixed

- Lane virtual windows are sized from the real viewport instead of a fixed row
  count: 56 rows scroll all the way to the bottom, the inner scroll height is exact
  (no phantom space), and the window recomputes when the data changes.

### Tests

- 122 tests pass, including the viewport-sized window, the bottom-of-list reach and
  the recompute-on-data-change path.
### Published

- npm: `@d86e/hive-panel@1.0.23` on 2026-12-05.

## [1.0.22] - 2026-12-05

### Added

- The concurrency settings merge in every role present on the board (not only the
  configured defaults) and show where each limit comes from (file, config or default).

### Fixed

- Expanded event details are indented under their row, and unknown payload keys never
  leak as a raw value.

### Tests

- All panel tests pass, including the merged role list, the source labels and the
  unknown-payload-key guard.
### Published

- npm: `@d86e/hive-panel@1.0.22` on 2026-12-05.

## [1.0.21] - 2026-12-05

### Changed

- Event details render as human fields (kind, task, actor, time and the relevant
  payload entries) instead of a raw JSON block; unknown payload keys still appear as
  labelled rows.

### Tests

- All panel tests pass, including the human event-detail fields.
### Published

- npm: `@d86e/hive-panel@1.0.21` on 2026-12-05.

## [1.0.20] - 2026-12-05

### Fixed

- An expanded event row stays in the normal document flow: the detail no longer
  disappears or overlaps the next row, rows keep a variable height, and the scroll
  position is preserved when the list refreshes.

### Tests

- All panel tests pass, including expanded-row flow, variable heights and the
  preserved scroll anchor.
### Published

- npm: `@d86e/hive-panel@1.0.20` on 2026-12-05.

## [1.0.19] - 2026-12-05

### Fixed

- Event role names are shown verbatim again: a worker role is displayed exactly as
  the board stores it instead of being rewritten; only the two built-ins are
  localised (queen -> 女王, supervisor -> 监督器).

### Tests

- All panel tests pass, including verbatim role rendering and the built-in
  localisation.
### Published

- npm: `@d86e/hive-panel@1.0.19` on 2026-12-05.

## [1.0.18] - 2026-12-05

### Changed

- The events drawer is a taller fixed-height strip (400px / 45vh) so at least twelve
  rows stay visible, and a refresh preserves the scroll anchor and expanded rows
  instead of jumping to the top.

### Tests

- 118 tests pass; the event-strip CSS assertion parses the stylesheet instead of
  matching one exact formatting string.
### Published

- npm: `@d86e/hive-panel@1.0.18` on 2026-12-05.

## [1.0.17] - 2026-12-05

### Changed

- Event rows read as human sentences: the actor is rendered from the event instead of
  raw JSON, actor roles are localised (English/Chinese), and an unknown role collapses
  to a generic agent (智能体) instead of showing a raw identifier. Event details are
  static (no accidental edits) and the event strip scrolls infinitely with wheel
  bubbling to the page; lanes render on the first frame.

### Tests

- The full panel suite passes, including actor humanising/localisation, the unknown
  role fallback, static details and the first-frame render.
### Published

- npm: `@d86e/hive-panel@1.0.17` on 2026-12-05.

## [1.0.16] - 2026-12-05

### Reverted

- Removed the manual "reinitialise" entry from the board header: a repository is
  initialised once (hive init), and the button only invited accidental re-runs.

### Tests

- The full panel suite passes, including the absence of the reinitialise entry.
### Published

- npm: `@d86e/hive-panel@1.0.16` on 2026-12-05.

## [1.0.15] - 2026-12-05

### Changed

- Lanes render once on the real viewport (no second frame after the first paint), and the
  events strip drops its collapse: it paginates with infinite scroll, caps at 5000 events
  and filters by event kind.
- Wheel scrolling chains at lane edges (scrolling past the end of one lane moves the page
  instead of sticking), and the task dialog is a single instance that animates once.

### Tests

- The full panel suite passes, covering first-frame lanes, the paged/filtered events
  strip, wheel chaining and the single dialog instance.

### Published

- npm: `@d86e/hive-panel@1.0.15` on 2026-12-05.

## [1.0.14] - 2026-12-05

### Changed

- Tasks are paged inside independently scrolling lanes: each lane keeps its own scroll
  position, appending new data never moves it, and the dialog scrolls rather than nesting
  scroll containers.
- Each lane caps its data at 5000 records, renders a 20-row virtual window and shows a
  recycle hint past the limit; task search and task details are served by the backend so
  large boards stay responsive.

### Tests

- 106 tests pass, including the lane-local scroll, the bounded data and virtual window,
  the append-without-move behaviour and the server-side search/detail routes.

### Published

- npm: `@d86e/hive-panel@1.0.14` on 2026-12-05.

## [1.0.13] - 2026-12-05

### Added

- Shared experience (lessons) gets its own flattened section in the task dialog instead
  of living inside the last-run block, and the dependency section is named distinctly.

### Changed

- Execution cards are state-aware: the running/done/failed states drive the row, and the
  dialog itself scrolls (no nested scroll container inside it).

### Tests

- The full panel suite passes, covering the flattened experience section, the renamed
  dependency section and the state-aware execution view.

### Published

- npm: `@d86e/hive-panel@1.0.13` on 2026-12-05.

## [1.0.12] - 2026-12-05

### Changed

- The task dialog's three sections (result, run history, dependencies) are rendered by one
  shared `createSection` helper: 14px section title, 12px grey description, one container,
  one spacing rhythm and one collapse behaviour, so future sections cannot drift apart.

### Tests

- 97 tests pass, including the unified section rendering.

### Published

- npm: `@d86e/hive-panel@1.0.12` on 2026-12-05.

## [1.0.11] - 2026-12-05

### Added

- The task dialog shows "Depends on" / "Blocks" (dependency and dependent) blocks: each
  entry is clickable and jumps to that task, and a block is hidden entirely when empty.
  The dialog sections are unified so the new blocks match the existing ones.

### Tests

- 96 tests pass, including the dependency blocks, the empty-hidden case and the jump
  behaviour.

### Published

- npm: `@d86e/hive-panel@1.0.11` on 2026-12-05.

## [1.0.10] - 2026-12-05

### Changed

- The detail subtitle no longer repeats the repository path; the work-scope block is
  described as "the directories/files this task changes" and is collapsible.
- The first paint shows a loading skeleton and disables the card actions while data is
  loading, and the last-run output is rendered as markdown instead of raw text.

### Tests

- 94 tests pass, including the skeleton state, the collapsed scope block and the
  markdown last-run render.

### Published

- npm: `@d86e/hive-panel@1.0.10` on 2026-12-05.

## [1.0.9] - 2026-12-05

### Reverted

- Reverted the task-row title prefix stripping from 1.0.8: task rows render the title
  exactly as stored again (the details view was never changed).

### Tests

- 89 tests pass.

### Published

- npm: `@d86e/hive-panel@1.0.9` on 2026-12-05.

## [1.0.8] - 2026-12-05

### Fixed

- Task rows strip the workflow prefix from the displayed title and show only the task
  name; the task details keep the full original title.

### Tests

- 90 tests pass, including the prefix stripping and the full-title detail.

### Published

- npm: `@d86e/hive-panel@1.0.8` on 2026-12-05.

## [1.0.7] - 2026-12-05

### Fixed

- Supervisor health prefers the top-level `lastTickAt` (the last successful supervisor
  tick) over a per-repository heartbeat, so a long-running drain no longer flips the
  strip to grey/unresponsive. The per-repository age is still available in the tooltip,
  and the repository scope meta is shown alongside the state.

### Tests

- 89 tests pass, including the long-task heartbeat and the scope meta.

### Published

- npm: `@d86e/hive-panel@1.0.7` on 2026-12-05.

## [1.0.6] - 2026-12-05

### Changed

- The supervisor strip derives a semantic state from the heartbeat instead of raw data:
  green = normal (recent heartbeat), amber = paused (explicit pause), grey =
  unresponsive (stale heartbeat or no data). Each state carries a tooltip with the
  explanation and the last-seen time.

### Tests

- 88 tests pass, including the three heartbeat states and their tooltips.

### Published

- npm: `@d86e/hive-panel@1.0.6` on 2026-12-05.

## [1.0.5] - 2026-12-05

### Fixed

- The top row no longer repeats the task id next to each lane count, and the failed
  count is hidden when it is 0, so the header stays readable on small boards.

### Tests

- 87 tests pass.

### Published

- npm: `@d86e/hive-panel@1.0.5` on 2026-12-05.

## [1.0.4] - 2026-12-05

### Fixed

- Card actions are single-flight: while one action is in flight its buttons are
  disabled, a failure keeps the card dialog open with the error instead of closing it,
  and "not failed" results are mapped to readable copy instead of raw JSON.

### Tests

- 87 tests pass, including the in-flight disabled state, the failure-keeps-dialog path
  and the readable result mapping.

### Published

- npm: `@d86e/hive-panel@1.0.4` on 2026-12-05.

## [1.0.3] - 2026-12-05

### Fixed

- When no worker is live (`workers = 0`) but claimed tasks remain — the supervisor has
  not reclaimed them yet — the header count now shows "等待回收 N / waiting to reclaim N"
  instead of implying that nothing is happening, with a tooltip explaining that the
  supervisor reclaims them when capacity allows.

### Tests

- 85 tests pass, including the zero-workers-with-claims chip and its tooltip copy.

### Published

- npm: `@d86e/hive-panel@1.0.3` on 2026-12-05.

## [1.0.2] - 2026-12-05

### Changed

- Agent details open in a centered dialog (matching the card dialog) with a readable
  two-column list instead of a narrow side panel.
- The board header count prioritises live workers, and the technical detail block (run
  record JSON, ids) is collapsed behind a "Technical details" disclosure.

### Tests

- 84 tests pass, covering the agents dialog rendering, the worker-first count and the
  collapsed technical details.

### Published

- npm: `@d86e/hive-panel@1.0.2` on 2026-12-05.

## [1.0.1] - 2026-12-05

### Fixed

- `initialised` no longer depends only on `refs/hive/v1`: `hive init` writes
  `.hive/roles.yaml` (or `.hive/config.json` in some versions) and no git refs, so a
  freshly initialised repository and the page stayed on the "Initialise Hive" pane
  until the first board/mode/task write created a ref. The snapshot now treats either
  marker file, or a ref, as initialised; the behaviour is covered by
  `test/initialised.test.mjs` for the snapshot function and the HTTP endpoint.

### Published

- npm: `@d86e/hive-panel@1.0.1` on 2026-12-05.

## [1.0.0] - 2026-12-04

### Stable

- The standalone board's public surface is frozen for the 1.x line: the `hive-panel`
  executable and its flags (`--repo`, `--port`, `--write`, `--host`), the HTTP JSON
  shapes used by the page and by `dsh-hive-panel`, and the on-disk inputs (the Hive refs
  and `.hive/` files) no longer change in a breaking way during 1.x; new fields may be
  added, removals wait for a future major.
- The four-lane board (pending / claimed / done / failed), the card modal with the last-run
  block, virtual scrolling, the settings tabs and the localized English/Chinese copy are
  the 1.x user surface.

### Compatibility

- Node >=20, no runtime dependencies beyond the Hive CLIs on PATH (`@d86e/hive`,
  `hive-tasks`, `hive-consensus`; `hive-runner` / `merge-on-commit` optional).
- The page is served over HTTP on 127.0.0.1 only; `--write` stays opt-in. `dsh-hive-panel`
  1.x reads the same refs, so both boards can run side by side.

### Published

- npm: `@d86e/hive-panel@1.0.0` on 2026-12-04.

## [0.5.0] - 2026-12-04

### Changed

- The Queen goal dialog's **Max tasks** field defaults to 50 (was 8) and accepts 0,
  which means no limit. The UI minimum is 0, the field hint reads "0 = no limit"
  (「0 = 不限」), and validation accepts any whole number of 0 or more.
- The `plan` action forwards `maxCards: 0` to `--max-cards` unchanged (no truthiness
  default) and falls back to 50 when the field is omitted.

### Tests

- The usability suite covers the 50 default, the 0 = unlimited preview/write, and
  rejection of negative, fractional or empty Max tasks values.
- A plan argv test proves the action builder emits `--max-cards 50` by default and
  `--max-cards 0` for an unlimited plan.

### Docs

- SPEC, README and README.zh-CN describe the 50 default and the 0 = unlimited
  contract.
- README, README.zh-CN and SPEC now match the current board: the virtualized
  four-lane task board, newest-first state order, title-only lane rows, the task
  dialog's last-run block (overlaps, lessons recall, host-only agent chat), the
  real write-mode action set and host-only settings.

### Published

- npm: `@d86e/hive-panel@0.5.0` on 2026-12-04.

## [0.4.3] - 2026-12-04

### Fixed

- The card drawer keeps its run actions (open agent chat, retry) in a fixed footer, so a
  long last-run block can no longer push them out of reach.

### Published

- npm: `@d86e/hive-panel@0.4.3` on 2026-12-04.

## [0.4.2] - 2026-12-04

### Added

- The card drawer's "Last run" block shows hive-consensus announcements: when the
  run record carries `overlaps`, one "Also writing" (同时写入) row lists the other
  agents that announced the same paths, each agent once and joined with ", ".
- The same block reports the worker's memory recall from the run record's
  `lessons` summary: "Read N lessons" (读取了 N 条经验) when the count is positive,
  otherwise "No lessons to read" (没有可读取的经验).

### Tests

- The dictionary test asserts all new en/zh copy; the usability suite covers an
  overlapping record (duplicate agent collapsed, quiet record adds no row) and the
  recall count/empty cases, including the zh row copy.

## [0.4.1] - 2026-12-04

### Fixed

- The card drawer's "Open agent chat" button is status-agnostic: a running last-run
  record that has a worker `sessionId` renders it as soon as the host navigation
  callback exists, instead of waiting for a done/failed record.
- A snapshot `boardError` (emitted by the DSH panel host when `hive board --json`
  fails, times out or returns malformed JSON) is shown in the agents strip as a
  monospace diagnostic; the strip no longer claims "No agents yet" when the board
  read itself failed.

## [0.4.0] - 2026-12-04

### Changed

- The board has four lanes: pending (待办), claimed (已认领), done (已完成) and
  failed (失败), matching hive-tasks 1.6.0. The blocked lane, its filter chip, its
  styles and its copy are gone.
- Wide boards lay the four lanes out from 820px of container width, each lane at least
  200px; narrower boards keep the state chips and the single card list.
- A lane card keeps 12px horizontal padding, a 14px title and a 12px meta line, so the
  wider lanes no longer squeeze a card into one row.
- Failed cards keep the retry action.

### Removed

- The `block` action (`hive-tasks block`). Mark a failure with `fail` and requeue it
  with `retry`.

### Tests

- The state-chip test expects the four state chips plus "all"; the i18n dictionary
  test no longer asserts a blocked lane label.

### Published

- npm: `@d86e/hive-panel@0.4.0` on 2026-12-04.

## [0.3.11] - 2026-12-04

### Fixed

- Settings no longer repeat the repository path line.
- The queen notice only documents `/queen off` as the exit; the "dismissing does not
  change state" clarification moved into the close button's title/aria-label.

### Published

- npm: `@d86e/hive-panel@0.3.11` on 2026-12-04.

## [0.3.9] - 2026-12-04

### Changed

- Settings now open as two independent tabs, "Concurrency" (并发上限) and "Add role"
  (新增角色), each with its own bottom-right actions instead of a shared footer; the
  forms stay right-aligned on narrow screens.

### Published

- npm: `@d86e/hive-panel@0.3.9` on 2026-12-04.

## [0.3.8] - 2026-12-04

### Added

- The card drawer gains a red "Delete task" button with a second confirmation. It calls
  the host's `remove` action (`hive tasks rm <id>`) and closes the drawer on success,
  with the stderr summary shown when the CLI refuses. A claimed card's button renders
  disabled with a "release or reopen it first" hint, because the panel never sends
  `--force`; a read-only panel hides the button entirely.
- Card delete action with a confirmation step, and role descriptions in the roles editor.
- Card details open in a centered modal instead of a side drawer; the new-task form is
  fixed (values survive validation errors) and the task cap is labelled "Max tasks".
- Settings moved to a gear in the toolbar: pause is a toolbar action, the supervisor is
  inline, and the menu is simplified with unified icons and concurrency wording.

### Fixed

- Settings action buttons are aligned with the rest of the toolbar.

### Published

- npm: `@d86e/hive-panel@0.3.8` on 2026-12-04.

## [0.3.7] - 2026-12-04

### Added

- The queen notice is dismissible permanently per repository (localStorage). The banner
  no longer carries the `/queen off` button; the exit instructions moved into the
  `...` menu.

### Published

- npm: `@d86e/hive-panel@0.3.7` on 2026-12-04.

## [0.3.6] - 2026-12-04

### Fixed

- Final terminology: 智能体 / Agent labels with the queen kept as 女王, synced with the
  DSH Hive view.

### Published

- npm: `@d86e/hive-panel@0.3.6` on 2026-12-04.

## [0.3.5] - 2026-12-04

### Fixed

- Chinese terminology: the queen is labelled 女王 again after the 0.3.4 rename pass;
  worker labels keep 工蜂 / Workers, and the labels match the DSH Hive view.

### Published

- npm: `@d86e/hive-panel@0.3.5` on 2026-12-04.

## [0.3.4] - 2026-12-04

### Added

- The oldest pending task in the stats strip now renders as `<elapsed> · <task id>`;
  the elapsed label (just now / N min / N hr / N day, singular and plural) follows the UI
  language and updates with the snapshot.

### Changed

- First public release. The npm package is published as `@d86e/hive-panel`; the
  unscoped name `hive-panel` is rejected by npm as too similar to `hivepanel`. The
  binary stays `hive-panel` and the GitHub repository keeps its name.
- Queen status takeover is reflected in the board banner and the worker legend, and the
  role terminology is aligned with the DSH Hive view.

## [0.3.3] - 2026-12-04

### Added

- `initialised` in the snapshot: true once git has a ref under `refs/hive/v1`.
  While it is false the server skips the CLIs, returns empty `board`/`tasks` and
  `null` `stats`, and still answers 200 — so a per-repo launcher can watch a repo
  from "not initialised" to ready without treating it as an error.
- `GET /api/health` -> `{ ok, repo, port, pid }`; `port` is the port that is
  actually listening.
- Tests for the refs/hive/v1 transition (git update-ref), the empty snapshot, the
  health payload, and the printed port.

### Changed

- `--port 0` now reports the real listening port in the startup output (the URL
  line plus a `port <n>` line) instead of echoing 0, so a launcher can parse it.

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