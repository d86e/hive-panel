// Hive panel — zero-dependency ESM renderer for hive-panel 0.5.0 snapshots.
// User-provided values are always written with textContent; no raw HTML is assigned.
//
// Visible copy is translated through the built-in \`messages\` dictionaries
// (en / zh) and, when a host provides one, a \`t(key)\` translate function.
// Hosts can hot-swap languages by calling \`subscribeLocale\` and re-rendering.

const LANE_ORDER = Object.freeze(["pending", "claimed", "done", "failed"]);
const MAX_EVENTS = 80;
const DEFAULT_SNAPSHOT_URL = "/api/snapshot";
const DEFAULT_STATUS_URL = "/api/status";
const DEFAULT_ACTIONS_URL = "/api/actions";
const DEFAULT_SUPERVISOR_URL = "/api/hive-runner";
const DEFAULT_TASKS_URL = "/api/tasks";
const DEFAULT_TASK_URL = "/api/tasks/{id}";
const DEFAULT_EVENTS_URL = "/api/events";
const QUEEN_DISMISS_KEY = "hive.queenNoticeDismissed";
const DEFAULT_INTERVAL_MS = 5000;

const CARD_ACTIONS = Object.freeze({
  // remove is available in every stored state; the drawer renders it as a
  // danger button, disabled with an explanation while the card is claimed
  // (the panel never sends --force, so the CLI would refuse).
  pending: Object.freeze(["claim", "remove"]),
  claimed: Object.freeze(["done", "fail", "remove"]),
  done: Object.freeze(["remove"]),
  failed: Object.freeze(["retry", "remove"]),
});

const ACTION_META = Object.freeze({
  freeze: { labelKey: "action.freeze", helpKey: "help.action.freeze" },
  unfreeze: { labelKey: "action.unfreeze", helpKey: "help.action.unfreeze" },
  add: { labelKey: "action.add", helpKey: "help.action.add" },
  plan: { labelKey: "action.plan", helpKey: "help.action.plan" },
  claim: { labelKey: "action.claim", helpKey: "help.action.claim" },
  done: { labelKey: "action.done", helpKey: "help.action.done" },
  fail: { labelKey: "action.fail", helpKey: "help.action.fail" },
  retry: { labelKey: "action.retry", helpKey: "help.action.retry" },
  remove: { labelKey: "action.remove", helpKey: "help.action.remove" },
});

const MIN_PLAN_CARDS = 0;
const DEFAULT_PLAN_CARDS = 50;

const PANEL_STYLES = `.hive { position: relative; }

.hive-action-group {
  display: flex;
  flex: 1 1 auto;
  flex-wrap: nowrap;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
  margin-left: auto;
}

.hive-actions {
  display: flex;
  flex: 0 1 auto;
  flex-wrap: nowrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
  margin-left: 0;
  overflow-x: auto;
  overflow-y: hidden;
  overscroll-behavior-x: contain;
  scrollbar-color: var(--hive-line) transparent;
  scrollbar-width: thin;
}

.hive-actions > .hive-btn {
  flex: 0 0 auto;
  white-space: nowrap;
}

.hive-freeze-slot:empty { display: none; }

.hive-freeze-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  padding: 6px 12px;
  border-bottom: 1px solid color-mix(in srgb, var(--hive-warn) 45%, var(--hive-line));
  background: color-mix(in srgb, var(--hive-warn) 10%, transparent);
  color: var(--hive-warn);
  font-size: 12px;
  line-height: 1.5;
}

.hive-freeze-text { flex: 1 1 160px; min-width: 0; }

.hive-freeze-banner .hive-btn {
  flex: 0 0 auto;
  padding: 3px 8px;
  border-color: color-mix(in srgb, var(--hive-warn) 45%, var(--hive-line));
  background: color-mix(in srgb, var(--hive-warn) 12%, transparent);
  color: var(--hive-warn);
  font-size: 12px;
}

.hive-help-trigger {
  flex: 0 0 auto;
  min-width: 28px;
  padding-inline: 8px;
  font-weight: 700;
}

/* Destructive card action: the drawer's delete control. */
.hive-btn-danger {
  border-color: color-mix(in srgb, var(--hive-danger) 55%, var(--hive-line));
  background: color-mix(in srgb, var(--hive-danger) 12%, transparent);
  color: color-mix(in srgb, var(--hive-danger) 88%, var(--hive-fg));
}

.hive-btn-danger:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--hive-danger) 75%, var(--hive-line));
  background: color-mix(in srgb, var(--hive-danger) 22%, transparent);
}

.hive-btn-danger:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.hive-overlay { position: absolute; inset: 0; z-index: 2147483000; }
.hive-help-scrim { background: transparent; }
.hive-dialog-scrim {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  background: transparent;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}

.hive-help {
  position: absolute;
  z-index: 2147483001;
  top: 58px;
  right: 12px;
  width: min(360px, calc(100% - 24px));
  max-height: min(70vh, 560px);
  overflow: auto;
  padding: 12px;
  border: 1px solid var(--hive-line);
  border-radius: var(--hive-radius-lg);
  background: color-mix(in srgb, var(--hive-bg) 97%, var(--hive-fg) 3%);
  color: var(--hive-fg);
  box-shadow: none;
  scrollbar-color: var(--hive-line) transparent;
  scrollbar-width: thin;
  color-scheme: light dark;
}

.hive-help-head, .hive-dialog-head, .hive-toast-head { display: flex; align-items: flex-start; gap: 8px; }
.hive-help-title, .hive-dialog-title { margin: 0; overflow-wrap: anywhere; font-size: 14px; font-weight: 650; line-height: 1.5; }
.hive-help-title { padding-top: 3px; }
.hive-help-head .hive-btn-ghost, .hive-dialog-head .hive-btn-ghost, .hive-toast-head .hive-btn-ghost { flex: 0 0 auto; margin-left: auto; }

.hive-help-section { margin-top: 12px; color: var(--hive-fg-faint); font-size: 12px; font-weight: 650; letter-spacing: 0.1em; text-transform: uppercase; }
.hive-help-action { padding: 7px 0; border-bottom: 1px solid color-mix(in srgb, var(--hive-line) 70%, transparent); }
.hive-help-action:last-of-type { border-bottom: 0; }
.hive-help-name { color: var(--hive-fg); font-size: 12px; font-weight: 600; }
.hive-help-desc { margin-top: 2px; color: var(--hive-fg-soft); font-size: 12px; line-height: 1.5; }
.hive-help-params { margin-top: 3px; overflow-wrap: anywhere; color: var(--hive-fg-faint); font-family: var(--hive-mono); font-size: 12px; line-height: 1.5; }
.hive-help-actionrow { margin-top: 7px; }
.hive-help-note {
  margin-top: 10px;
  padding: 7px 8px;
  border: 1px solid color-mix(in srgb, var(--hive-warn) 40%, transparent);
  border-radius: var(--hive-radius-sm);
  background: color-mix(in srgb, var(--hive-warn) 10%, transparent);
  color: var(--hive-warn);
  font-size: 12px;
  line-height: 1.5;
}
.hive-help-hint { margin-top: 10px; color: var(--hive-fg-faint); font-size: 12px; line-height: 1.5; }

.hive-dialog {
  position: relative;
}

.hive-dialog-head-title { padding-right: 36px; }

.hive-dialog-close {
  position: absolute;
  top: 12px;
  right: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  min-width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--hive-radius-md);
  background: transparent;
  color: var(--hive-fg-soft);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  z-index: 1;
}

.hive-dialog-close:hover {
  border: 0;
  background: var(--hive-surface-hover);
  color: var(--hive-fg);
}

.hive-dialog-close:focus-visible {
  outline: 2px solid var(--hive-accent);
  outline-offset: 1px;
}

.hive-dialog {
  display: flex;
  flex-direction: column;
  width: min(560px, 100%);
  max-height: 100%;
  overflow: hidden;
  border: 1px solid var(--hive-line);
  border-radius: var(--hive-radius-lg);
  background: color-mix(in srgb, var(--hive-bg) 97%, var(--hive-fg) 3%);
  color: var(--hive-fg);
  box-shadow: none;
  color-scheme: light dark;
}
.hive-dialog-head { flex: 0 0 auto; padding: 12px 14px; border-bottom: 1px solid var(--hive-line); }
.hive-dialog-head-title { min-width: 0; }
.hive-dialog-eyebrow { margin-bottom: 2px; color: var(--hive-fg-faint); font-family: var(--hive-mono); font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; }
.hive-dialog-body { display: flex; flex: 1 1 auto; flex-direction: column; gap: 10px; min-height: 0; padding: 14px; overflow: auto; scrollbar-color: var(--hive-line) transparent; scrollbar-width: thin; }
.hive-dialog-foot { display: flex; flex: 0 0 auto; flex-wrap: wrap; justify-content: flex-end; gap: 6px; padding: 10px 14px; border-top: 1px solid var(--hive-line); }

.hive-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.hive-field-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-end; }
.hive-field-row .hive-field { flex: 1 1 220px; }
.hive-field-row .hive-field.is-narrow { flex: 0 0 110px; }
.hive-field-label { color: var(--hive-fg-soft); font-size: 12px; font-weight: 600; letter-spacing: 0.04em; }
.hive-field-hint { color: var(--hive-fg-faint); font-size: 12px; line-height: 1.5; }
.hive-input, .hive-textarea {
  width: 100%;
  padding: 6px 8px;
  border: 1px solid var(--hive-line);
  border-radius: var(--hive-radius-md);
  background: var(--hive-bg);
  color: var(--hive-fg);
  font: inherit;
  font-size: 12px;
  line-height: 1.5;
}
.hive-textarea { min-height: 76px; resize: vertical; }
.hive-input:focus-visible, .hive-textarea:focus-visible { outline: 2px solid var(--hive-accent); outline-offset: 1px; }

.hive-plan-preview-head { display: flex; align-items: baseline; gap: 6px; color: var(--hive-fg-soft); font-size: 12px; font-weight: 650; letter-spacing: 0.08em; text-transform: uppercase; }
.hive-plan-count { color: var(--hive-fg-faint); font-family: var(--hive-mono); font-weight: 400; letter-spacing: 0; }
.hive-plan-list { display: flex; flex-direction: column; gap: 6px; }
.hive-plan-item { padding: 8px 9px; border: 1px solid var(--hive-line); border-radius: var(--hive-radius-md); background: var(--hive-surface); }
.hive-plan-item-title { overflow-wrap: anywhere; font-size: 12px; font-weight: 600; line-height: 1.5; }
.hive-plan-key { margin-left: 6px; color: var(--hive-fg-faint); font-family: var(--hive-mono); font-size: 12px; font-weight: 400; }
.hive-plan-meta { margin-top: 3px; overflow-wrap: anywhere; color: var(--hive-fg-soft); font-size: 12px; line-height: 1.5; }
.hive-plan-chips { display: flex; flex-wrap: wrap; gap: 3px; margin-top: 5px; }
.hive-plan-chip { max-width: 100%; overflow: hidden; padding: 1px 5px; border: 1px solid var(--hive-line); border-radius: var(--hive-radius-sm); background: var(--hive-surface-strong); color: var(--hive-fg-soft); font-family: var(--hive-mono); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.hive-plan-empty, .hive-plan-hint { color: var(--hive-fg-faint); font-size: 12px; line-height: 1.5; }
.hive-plan-error { padding: 8px 9px; border-left: 1px solid var(--hive-danger); border-radius: 0 var(--hive-radius-sm) var(--hive-radius-sm) 0; background: color-mix(in srgb, var(--hive-danger) 10%, transparent); color: color-mix(in srgb, var(--hive-danger) 82%, var(--hive-fg)); font-family: var(--hive-mono); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; white-space: pre-wrap; }
.hive-plan-error:empty { display: none; }
.hive-plan-raw { max-height: 180px; margin: 0; padding: 8px; overflow: auto; border: 1px solid var(--hive-line); border-radius: var(--hive-radius-sm); background: var(--hive-surface); color: var(--hive-fg-soft); font-family: var(--hive-mono); font-size: 12px; line-height: 1.5; white-space: pre-wrap; }

.hive-toast {
  position: absolute;
  z-index: 2147483002;
  right: 12px;
  bottom: 12px;
  width: min(380px, calc(100% - 24px));
  max-height: min(42vh, 340px);
  overflow: auto;
  padding: 9px 11px;
  border: 1px solid color-mix(in srgb, var(--hive-danger) 45%, var(--hive-line));
  border-left: 3px solid var(--hive-danger);
  border-radius: var(--hive-radius-md);
  background: color-mix(in srgb, var(--hive-bg) 96%, var(--hive-fg) 4%);
  color: var(--hive-fg);
  box-shadow: none;
  scrollbar-color: var(--hive-line) transparent;
  scrollbar-width: thin;
  color-scheme: light dark;
}
.hive-toast.is-success { border-color: color-mix(in srgb, var(--hive-ok) 45%, var(--hive-line)); border-left-color: var(--hive-ok); }
.hive-toast-title { padding-top: 1px; font-size: 12px; font-weight: 650; }
.hive-toast-title.is-error { color: var(--hive-danger); }
.hive-toast-title.is-success { color: var(--hive-ok); }
.hive-toast-detail { margin-top: 3px; overflow-wrap: anywhere; color: var(--hive-fg-soft); font-family: var(--hive-mono); font-size: 12px; line-height: 1.5; white-space: pre-wrap; }

.hive-main {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.hive-viewport {
  min-width: 0;
  container: hiveboard / inline-size;
}

.hive-board {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
}

.hive-stage {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 7px 12px;
  border-bottom: 1px solid var(--hive-line);
  background: color-mix(in srgb, var(--hive-fg) 1.5%, transparent);
}

.hive-strip-label {
  color: var(--hive-fg-soft);
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}


  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  gap: 5px;
  min-width: 0;
}

  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 2px 8px;
  border: 1px solid var(--hive-line);
  border-radius: 999px;
  background: var(--hive-surface);
  color: var(--hive-fg);
  font: inherit;
  font-size: 12px;
  line-height: 1.5;
  cursor: pointer;
}

  border-color: color-mix(in srgb, var(--hive-accent) 50%, var(--hive-line));
  background: var(--hive-surface-hover);
}

  outline: 2px solid var(--hive-accent);
  outline-offset: 1px;
}

  max-width: 150px;
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

  width: 6px;
  height: 6px;
}

  max-width: 160px;
  overflow: hidden;
  color: var(--hive-fg-soft);
  font-family: var(--hive-mono);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

  color: var(--hive-fg-faint);
  font-size: 12px;
}

  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--hive-danger);
  font-family: var(--hive-mono);
  font-size: 12px;
}

.hive-stage-chips {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  gap: 5px;
  padding: 8px 10px 0;
}

.hive-stage-chip {
  appearance: none;
  padding: 2px 8px;
  border: 1px solid var(--hive-line);
  border-radius: 999px;
  background: var(--hive-surface);
  color: var(--hive-fg-soft);
  font: inherit;
  font-size: 12px;
  line-height: 1.5;
  cursor: pointer;
  white-space: nowrap;
}

.hive-stage-chip:hover {
  border-color: color-mix(in srgb, var(--hive-accent) 50%, var(--hive-line));
}

.hive-stage-chip.is-active {
  border-color: color-mix(in srgb, var(--hive-accent) 55%, transparent);
  background: var(--hive-accent-soft);
  color: var(--hive-accent);
}

.hive-stage-chip:focus-visible {
  outline: 2px solid var(--hive-accent);
  outline-offset: 1px;
}

.hive-lanes {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  min-height: 0;
  padding: 10px;
  overflow-x: hidden;
  overflow-y: auto;
}

.hive-lane {
  display: contents;
}

.hive-lane-head {
  display: none;
}

.hive-lane-cards {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
  min-height: 0;
  padding: 0;
  overflow: visible;
}

.hive-card {
  width: 100%;
  min-width: 0;
}

.hive-filter-empty {
  display: none;
  flex: 0 0 auto;
  padding: 16px 10px;
  color: var(--hive-fg-faint);
  font-size: 12px;
  text-align: center;
}

.hive-filter-empty.is-visible { display: block; }

.hive-events-drawer {
  flex: 0 0 auto;
  min-width: 0;
  border-top: 1px solid var(--hive-line);
  background: color-mix(in srgb, var(--hive-fg) 1.5%, transparent);
}

.hive-events-toggle {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  padding: 6px 12px;
  border: 0;
  background: transparent;
  color: var(--hive-fg-soft);
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.12em;
  line-height: 1.5;
  text-align: left;
  text-transform: uppercase;
  cursor: pointer;
}

.hive-events-toggle:hover { background: var(--hive-surface); }

.hive-events-toggle:focus-visible {
  outline: 2px solid var(--hive-accent);
  outline-offset: -2px;
}

.hive-events-title { min-width: 0; }

.hive-events-count {
  margin-left: auto;
  color: var(--hive-fg-faint);
  font-family: var(--hive-mono);
  font-size: 12px;
  font-weight: 400;
  letter-spacing: 0;
}

.hive-events-caret {
  color: var(--hive-fg-faint);
  font-size: 12px;
}

.hive-event-list {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 4px;
  max-height: none;
  min-height: 0;
  padding: 0 10px 9px;
  overflow: visible;
}

.hive-events-drawer.is-open .hive-event-list {
  max-height: 38vh;
  overflow-x: hidden;
  overflow-y: auto;
}

.hive-events-drawer.is-open .hive-events-toggle {
  color: var(--hive-fg);
}

@container hiveboard (max-width: 819px) {
  .hive-lane.is-empty,
  .hive-lane.is-filtered-out { display: none; }

  .hive-hint { display: none; }
}

@container hiveboard (min-width: 820px) {
  .hive-stage-chips { display: none; }
  .hive-filter-empty,
  .hive-filter-empty.is-visible { display: none; }
  .hive-lanes {
    display: grid;
    grid-template-columns: repeat(4, minmax(200px, 1fr));
    align-items: stretch;
    gap: 9px;
    overflow: hidden;
  }
  .hive-lane {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .hive-lane-head { display: flex; }
  .hive-lane-cards {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 7px;
    padding: 7px;
    overflow-x: hidden;
    overflow-y: auto;
  }
  .hive-hint { display: inline; }
}

.hive-init-pane {
  display: none;
  flex: 1 1 auto;
  align-items: center;
  justify-content: center;
  min-width: 0;
  min-height: 0;
  padding: 20px;
  overflow: auto;
}

.hive.is-uninitialised .hive-init-pane { display: flex; }

.hive.is-uninitialised .hive-board,
.hive.is-uninitialised .hive-events-drawer,
.hive.is-uninitialised .hive-freeze-slot,
.hive.is-uninitialised .hive-queen-hint { display: none; }

.hive-init-card {
  width: min(520px, 100%);
  padding: 20px;
  border: 1px solid var(--hive-line);
  border-radius: var(--hive-radius-lg);
  background: color-mix(in srgb, var(--hive-bg) 96%, var(--hive-fg) 4%);
  color: var(--hive-fg);
  box-shadow: none;
}

.hive-init-repo-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  color: var(--hive-fg-soft);
}

.hive-init-repo-label {
  flex: 0 0 auto;
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.hive-init-repo {
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--hive-fg);
  font-family: var(--hive-mono);
  font-size: 12px;
}

.hive-init-title {
  margin: 10px 0 0;
  font-size: 16px;
  font-weight: 650;
  line-height: 1.5;
}

.hive-init-description {
  margin: 6px 0 0;
  color: var(--hive-fg-soft);
  font-size: 12px;
  line-height: 1.5;
}

.hive-init-button { margin-top: 14px; }

.hive-init-button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.hive-init-readonly {
  margin-top: 8px;
  color: var(--hive-warn);
  font-size: 12px;
  line-height: 1.5;
}

.hive-init-progress {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-top: 10px;
  color: var(--hive-accent);
  font-size: 12px;
  line-height: 1.5;
}

.hive-spinner {
  width: 12px;
  height: 12px;
  flex: 0 0 auto;
  border: 2px solid color-mix(in srgb, var(--hive-accent) 25%, transparent);
  border-top-color: var(--hive-accent);
  border-radius: 50%;
  animation: hive-spin 0.8s linear infinite;
}

@keyframes hive-spin {
  to { transform: rotate(360deg); }
}

.hive-init-error {
  margin-top: 10px;
  padding: 8px 9px;
  border-left: 1px solid var(--hive-danger);
  border-radius: 0 var(--hive-radius-sm) var(--hive-radius-sm) 0;
  background: color-mix(in srgb, var(--hive-danger) 10%, transparent);
  color: color-mix(in srgb, var(--hive-danger) 82%, var(--hive-fg));
  font-family: var(--hive-mono);
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.hive-init-output {
  margin-top: 10px;
  border: 1px solid var(--hive-line);
  border-radius: var(--hive-radius-md);
  background: var(--hive-surface);
}

.hive-output-summary {
  padding: 6px 8px;
  color: var(--hive-fg-soft);
  font-size: 12px;
  line-height: 1.5;
  cursor: pointer;
  user-select: none;
}

.hive-output-pre {
  max-height: 160px;
  margin: 0;
  padding: 8px;
  overflow: auto;
  color: var(--hive-fg-soft);
  font-family: var(--hive-mono);
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.hive-init-output.is-hidden,
.hive-init-readonly.is-hidden,
.hive-init-progress.is-hidden,
.hive-init-error.is-hidden { display: none; }

.hive-queen-hint {
  display: none;
  flex: 0 0 auto;
  align-items: flex-start;
  flex-direction: row;
  gap: 8px;
  padding: 10px 16px;
  border-bottom: 1px solid color-mix(in srgb, var(--hive-accent) 32%, var(--hive-line));
  background: var(--hive-accent-soft);
  color: var(--hive-accent);
  font-size: 12px;
  line-height: 1.5;
}

.hive-queen-hint.is-visible { display: flex; }
.hive-queen-badge {
  padding: 2px 8px;
  border: 1px solid var(--hive-line);
  border-radius: 999px;
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.09em;
  line-height: 1.5;
  text-transform: uppercase;
  white-space: nowrap;
}

.hive-queen-badge.is-hidden { display: none; }

.hive-queen-badge.is-active {
  border-color: color-mix(in srgb, var(--hive-accent) 45%, transparent);
  background: var(--hive-accent-soft);
  color: var(--hive-accent);
}

.hive-queen-badge.is-inactive {
  border-color: var(--hive-line);
  background: var(--hive-surface);
  color: var(--hive-fg-soft);
}

.hive-queen-hint.is-offer {
  border-bottom-color: var(--hive-line);
  background: var(--hive-surface);
  color: var(--hive-fg-soft);
}

.hive-queen-body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.hive-queen-offer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  max-width: 76ch;
}

.hive-queen-offer.is-hidden { display: none; }

.hive-queen-dismiss {
  flex: 0 0 auto;
  min-width: 24px;
  padding: 0 6px;
  color: var(--hive-fg-soft);
  font-size: 16px;
  line-height: 1.5;
}

.hive-queen-dismiss.is-hidden { display: none; }

.hive-queen-takeover {
  border-color: color-mix(in srgb, var(--hive-accent) 45%, var(--hive-line));
  background: var(--hive-accent-soft);
  color: var(--hive-accent);
}

.hive-queen-takeover:disabled {
  opacity: 0.6;
  cursor: wait;
}



.hive-queen-text {
  max-width: 76ch;
  overflow-wrap: anywhere;
}

.hive-queen-output {
  margin-top: 6px;
  border-color: color-mix(in srgb, var(--hive-accent) 32%, var(--hive-line));
  background: color-mix(in srgb, var(--hive-bg) 80%, transparent);
}

.hive-queen-output .hive-output-summary { color: var(--hive-accent); }
.hive-queen-output .hive-output-pre { max-height: 120px; }

.hive-supervisor {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px 8px;
  min-width: 0;
  padding: 6px 12px;
  border-bottom: 1px solid var(--hive-line);
  background: color-mix(in srgb, var(--hive-fg) 2%, transparent);
  font-size: 12px;
}

.hive-supervisor.is-hidden { display: none; }

.hive-supervisor-label {
  color: var(--hive-fg-soft);
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.hive-supervisor-repos {
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  gap: 5px;
  min-width: 0;
}

.hive-supervisor-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  padding: 1px 7px;
  border: 1px solid var(--hive-line);
  border-radius: 999px;
  background: var(--hive-surface);
}

.hive-supervisor-path {
  max-width: 170px;
  overflow: hidden;
  color: var(--hive-fg-soft);
  font-family: var(--hive-mono);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hive-supervisor-state {
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

.hive-supervisor-state.is-running { color: var(--hive-ok); }
.hive-supervisor-state.is-idle { color: var(--hive-fg-soft); }
.hive-supervisor-state.is-backoff { color: var(--hive-warn); }
.hive-supervisor-state.is-paused { color: var(--hive-danger); }

.hive-supervisor-resume {
  margin-left: 2px;
  padding: 2px 6px;
  font-size: 12px;
  line-height: 1.5;
}

.hive-supervisor-limits {
  flex: 0 0 auto;
  margin-left: auto;
  padding: 2px 7px;
  font-size: 12px;
  line-height: 1.5;
}

.hive-supervisor-limits.is-hidden { display: none; }

.hive-limits-repo {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}

.hive-limits-repo-label {
  color: var(--hive-fg-faint);
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.hive-limits-repo-path {
  overflow-wrap: anywhere;
  color: var(--hive-fg);
  font-family: var(--hive-mono);
  font-size: 12px;
}

.hive-limits-description {
  color: var(--hive-fg-soft);
  font-size: 12px;
  line-height: 1.5;
}

.hive-limits-table {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.hive-limits-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 88px 68px 44px 44px 28px;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 3px 0;
  border-top: 1px solid color-mix(in srgb, var(--hive-line) 70%, transparent);
}

.hive-limits-cell.is-action { min-width: 28px; }

.hive-role-remove {
  width: 28px;
  min-width: 28px;
  height: 24px;
  padding: 0;
  border-color: transparent;
  background: transparent;
  color: var(--hive-danger);
  font-size: 14px;
  line-height: 1;
}

.hive-role-remove:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--hive-danger) 55%, var(--hive-line));
  background: color-mix(in srgb, var(--hive-danger) 12%, transparent);
}

.hive-limits-row.is-head {
  padding: 0 0 2px;
  border-top: 0;
  color: var(--hive-fg-faint);
  font-size: 12px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.hive-limits-cell { min-width: 0; }
.hive-limits-cell.is-number { text-align: right; color: var(--hive-fg-soft); font-family: var(--hive-mono); font-size: 12px; }

.hive-limits-role {
  overflow: hidden;
  color: var(--hive-fg);
  font-family: var(--hive-mono);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hive-limits-input {
  width: 100%;
  padding: 4px 5px;
  font-family: var(--hive-mono);
  font-size: 12px;
  text-align: right;
}

.hive-limits-hint {
  color: var(--hive-fg-faint);
  font-size: 12px;
  line-height: 1.5;
}

.hive-limits-runtime {
  margin-left: 4px;
  color: var(--hive-fg-faint);
  white-space: nowrap;
}


.hive-limits-empty {
  color: var(--hive-fg-faint);
  font-size: 12px;
  line-height: 1.5;
}

.hive-limits-error {
  padding: 8px 9px;
  border-left: 1px solid var(--hive-danger);
  border-radius: 0 var(--hive-radius-sm) var(--hive-radius-sm) 0;
  background: color-mix(in srgb, var(--hive-danger) 10%, transparent);
  color: color-mix(in srgb, var(--hive-danger) 82%, var(--hive-fg));
  font-family: var(--hive-mono);
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.hive-limits-error.is-hidden { display: none; }

.hive-status {
  padding: 2px 8px;
  border: 1px solid color-mix(in srgb, var(--hive-danger) 40%, var(--hive-line));
  border-radius: 999px;
  background: color-mix(in srgb, var(--hive-danger) 9%, transparent);
}

.hive-field-hint {
  padding: 4px 7px;
  border: 1px solid color-mix(in srgb, var(--hive-line) 70%, transparent);
  border-radius: var(--hive-radius-sm);
  background: var(--hive-surface);
  line-height: 1.5;
}

.hive-oldest {
  max-width: 100%;
  overflow-wrap: anywhere;
  white-space: normal;
}

.hive-oldest-label { min-width: 0; }

.hive-oldest-sep { opacity: 0.65; }

.hive-oldest-id {
  font-family: var(--hive-mono);
  font-size: 12px;
  font-weight: 400;
  overflow-wrap: anywhere;
}

.hive-supervisor-inline {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  min-width: 0;
  padding: 1px 8px;
  border: 1px solid var(--hive-line);
  border-radius: 999px;
  background: var(--hive-surface);
  color: var(--hive-fg-soft);
  font-size: 12px;
  line-height: 1.5;
}

.hive-supervisor-inline.is-hidden { display: none; }

.hive-supervisor-inline-label {
  color: var(--hive-fg-faint);
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.hive-supervisor-inline-state {
  color: var(--hive-fg-soft);
  font-weight: 600;
  white-space: nowrap;
}

.hive-supervisor-inline-state.is-running { color: var(--hive-ok); }
.hive-supervisor-nodes { display: inline-flex; align-items: center; gap: 4px; color: var(--hive-fg-soft); font-size: 11px; white-space: nowrap; }
.hive-supervisor-nodes.is-hidden { display: none; }
.hive-supervisor-node-dot { width: 6px; height: 6px; flex: 0 0 6px; border-radius: 50%; background: var(--hive-fg-faint); }
.hive-supervisor-node-dot.is-online { background: var(--hive-ok); }
.hive-supervisor-node-dot.is-offline { background: var(--hive-fg-faint); }
.hive-supervisor-nodes-count { line-height: 1; }

.hive-supervisor-inline-state.is-idle { color: var(--hive-fg-soft); }
.hive-supervisor-inline-state.is-backoff { color: var(--hive-warn); }
.hive-supervisor-inline-state.is-paused { color: var(--hive-danger); }

.hive-supervisor-inline-resume {
  padding: 1px 6px;
  font-size: 12px;
  line-height: 1.5;
}

.hive-supervisor-inline-resume.is-hidden { display: none; }

.hive-settings-trigger {
  flex: 0 0 auto;
  min-width: 28px;
  padding-inline: 8px;
  font-size: 14px;
  line-height: 1.5;
}

.hive-settings-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding-top: 12px;
  border-top: 1px solid color-mix(in srgb, var(--hive-line) 70%, transparent);
}

.hive-settings-section:first-of-type { padding-top: 0; border-top: 0; }

.hive-settings-section-title {
  color: var(--hive-fg);
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.hive-settings-role-form { align-items: flex-end; }

.hive-settings-role-description { width: 100%; }

.hive-settings-role-description .hive-textarea { width: 100%; }

.hive-settings-role-form .hive-field:first-child { flex: 1 1 200px; }

.hive-settings-note {
  padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--hive-warn) 38%, var(--hive-line));
  border-radius: var(--hive-radius-sm);
  background: color-mix(in srgb, var(--hive-warn) 9%, transparent);
  color: var(--hive-warn);
  font-size: 12px;
  line-height: 1.5;
}

/* -------------------------------------------------------------------- spacing */
.hive {
  gap: 8px;
  padding: 16px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.hive-bar { padding: 12px 16px; }
.hive-main { gap: 8px; }
.hive-supervisor { padding: 10px 16px; }
.hive-freeze-banner { padding: 10px 16px; }
.hive-stage-chips { padding: 10px 16px 0; }
.hive-lanes { gap: 10px; padding: 12px 16px; }
.hive-lane-cards { gap: 9px; }
.hive-card { padding: 10px 12px; }
.hive-events-toggle { padding: 10px 16px; }
.hive-event-list { gap: 6px; padding: 0 16px 12px; }
.hive-event { padding: 8px 10px; }
.hive-dialog-head { padding: 16px; }
.hive-dialog-body { gap: 12px; padding: 16px; }
.hive-dialog-foot { padding: 12px 16px; }
.hive-help { padding: 16px; }
.hive-drawer-head, .hive-drawer-body { padding: 16px; }
.hive-plan-list { gap: 8px; }
.hive-plan-item { padding: 10px 12px; }
.hive-init-pane { padding: 20px; }
.hive-init-card { padding: 20px; }
.hive-init-description,
.hive-help-desc,
.hive-help-hint,
.hive-plan-meta,
.hive-plan-hint,
.hive-limits-description,
.hive-limits-hint,
.hive-queen-text { max-width: 76ch; line-height: 1.5; }

.hive-empty,
.hive-filter-empty,
  padding: 12px 14px;
  border: 1px solid var(--hive-line);
  border-radius: var(--hive-radius-md);
  background: var(--hive-surface);
  color: var(--hive-fg-soft);
  font-size: 12px;
  line-height: 1.5;
  text-align: left;
}

.hive-plan-empty,
.hive-help-hint,
.hive-plan-hint,
.hive-limits-hint,
.hive-note {
  padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--hive-line) 80%, transparent);
  border-radius: var(--hive-radius-sm);
  background: var(--hive-surface);
  color: var(--hive-fg-soft);
  font-size: 12px;
  line-height: 1.5;
}

.hive-init-readonly {
  padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--hive-warn) 38%, var(--hive-line));
  border-radius: var(--hive-radius-sm);
  background: color-mix(in srgb, var(--hive-warn) 9%, transparent);
  line-height: 1.5;
}

.hive-icon-button {
  display: inline-flex;
  flex: 0 0 28px;
  align-items: center;
  justify-content: center;
  width: 28px;
  min-width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-color: transparent;
  background: transparent;
  color: color-mix(in srgb, var(--hive-fg) 80%, transparent);
  font-size: 0;
  line-height: 1;
  box-shadow: none;
  cursor: pointer;
}

.hive-icon-button:hover {
  border: 0;
  border-color: transparent;
  background: transparent;
  color: var(--hive-fg);
}

.hive-icon-button:active { transform: none; }

.hive-icon-button:focus-visible {
  outline: 2px solid var(--hive-accent);
  outline-offset: 1px;
}

.hive-icon-button svg {
  display: block;
  width: 16px;
  height: 16px;
  pointer-events: none;
}

@media (max-width: 520px) {
  .hive { gap: 6px; padding: 12px; }
  .hive-bar,
  .hive-supervisor,
  .hive-freeze-banner,
  .hive-queen-hint,
  .hive-events-toggle,
  .hive-dialog-head,
  .hive-dialog-body,
  .hive-help,
  .hive-drawer-head,
  .hive-drawer-body { padding-left: 12px; padding-right: 12px; }
  .hive-dialog-foot { padding-left: 12px; padding-right: 12px; }
  .hive-stage-chips { padding: 10px 12px 0; }
  .hive-lanes { padding: 12px; }
  .hive-event-list { padding: 0 12px 10px; }
  .hive-init-pane { padding: 12px; }
  .hive-init-card { padding: 16px; }
  .hive-dialog-scrim { padding: 8px; }
  .hive-dialog-foot { justify-content: stretch; }
  .hive-dialog-foot .hive-btn { flex: 1 1 auto; }
  .hive-help { right: 8px; width: calc(100% - 16px); max-height: 66vh; }
  .hive-toast { right: 8px; bottom: 8px; width: calc(100% - 16px); }
}


.hive-settings-dialog { max-height: 80vh; }

.hive-settings-dialog .hive-dialog-body { overflow: auto; }

.hive-settings-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  border-bottom: 1px solid var(--hive-line);
}

.hive-settings-tab {
  flex: 0 0 auto;
  padding: 7px 10px 8px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--hive-fg-soft);
  font-size: 12px;
  line-height: 1.5;
  cursor: pointer;
}

.hive-settings-tab:hover { color: var(--hive-fg); }

.hive-settings-tab[aria-selected="true"] {
  border-bottom-color: var(--hive-accent);
  color: var(--hive-fg);
}

.hive-settings-tab:focus-visible {
  outline: 2px solid var(--hive-accent);
  outline-offset: -2px;
}

.hive-settings-tabpanel[hidden] { display: none; }

.hive-settings-tabpanel .hive-settings-section {
  padding-top: 0;
  border-top: 0;
}

.hive-help-queen code,
.hive-queen-command {
  padding: 1px 4px;
  border: 1px solid var(--hive-line);
  border-radius: var(--hive-radius-sm);
  background: var(--hive-surface);
  font-family: var(--hive-mono);
  font-size: 12px;
  white-space: nowrap;
}

.hive-settings-form-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  width: 100%;
  margin-top: 2px;
}

.hive-settings-form-actions .hive-btn {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  height: 28px;
  min-height: 28px;
  padding: 0 14px;
  border-radius: var(--hive-radius-md);
  font-size: 12px;
  line-height: 1;
}

.hive-settings-form-actions .hive-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.hive-settings-primary {
  border-color: color-mix(in srgb, var(--hive-accent) 70%, var(--hive-line));
  background: var(--hive-accent);
  color: var(--hive-bg);
}

.hive-settings-primary:hover {
  border-color: var(--hive-accent);
  background: color-mix(in srgb, var(--hive-accent) 86%, white);
  color: var(--hive-bg);
}

.hive-settings-secondary {
  border-color: var(--hive-line);
  background: var(--hive-surface-strong);
  color: var(--hive-fg);
}

.hive-settings-secondary:hover {
  border-color: color-mix(in srgb, var(--hive-accent) 40%, var(--hive-line));
  background: var(--hive-surface-hover);
  color: var(--hive-fg);
}

.hive-settings-form-actions .hive-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.hive-card-scrim { padding: 12px; }

.hive-card-dialog {
  position: relative;
  inset: auto;
  width: min(720px, 92vw);
  max-width: 92vw;
  height: auto;
  max-height: 80vh;
  border: 1px solid var(--hive-line);
  border-radius: var(--hive-radius-lg);
  background: color-mix(in srgb, var(--hive-bg) 97%, var(--hive-fg) 3%);
  box-shadow: none;
  overflow: hidden;
}

.hive-card-dialog .hive-dialog-head { align-items: flex-start; }

.hive-card-subline {
  margin-top: 3px;
  overflow-wrap: anywhere;
  color: var(--hive-fg-soft);
  font-family: var(--hive-mono);
  font-size: 12px;
  line-height: 1.5;
}

.hive-card-close {
  min-width: 28px;
  height: 28px;
  padding: 0 6px;
  color: var(--hive-fg-soft);
  font-size: 18px;
  line-height: 1;
}

.hive-card-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  overflow: auto;
}



.hive-card-actions {
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}

.hive-add-dialog {
  width: min(560px, 92vw);
  max-width: 92vw;
  max-height: 80vh;
}

.hive-add-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  overflow: auto;
}

.hive-add-body .hive-field { width: 100%; }

.hive-add-body .hive-input,
.hive-add-body .hive-textarea { width: 100%; }

.hive-add-acceptance { min-height: 70px; }

.hive-add-submit {
  border-color: color-mix(in srgb, var(--hive-accent) 70%, var(--hive-line));
  background: var(--hive-accent);
  color: var(--hive-bg);
}

.hive-add-submit:hover:not(:disabled) {
  border-color: var(--hive-accent);
  background: color-mix(in srgb, var(--hive-accent) 86%, white);
  color: var(--hive-bg);
}

/* Unified type scale: 12 / 14 / 16 / 18 only. */
.hive { font-size: 14px; line-height: 1.5; }
.hive * { font-size: 14px; line-height: 1.5; }
.hive-dialog-title,
.hive-help-title { font-size: 16px; line-height: 1.5; }
.hive-settings-section-title,
.hive-section-label,
.hive-plan-preview-head,
.hive-events-title,
.hive-lane-head { font-size: 14px; font-weight: 700; line-height: 1.5; }
.hive-card-title { font-size: 14px; font-weight: 600; line-height: 1.35; }
.hive-btn,
.hive-settings-form-actions .hive-btn,
.hive-settings-tab,
.hive-stage-chip,
.hive-events-toggle,
.hive-supervisor-resume,
.hive-queen-takeover,
.hive-queen-dismiss { font-size: 14px; line-height: 1.5; }
.hive-input,
.hive-textarea,
.hive-limits-input { font-size: 14px; line-height: 1.5; }
.hive-help-desc,
.hive-help-note,
.hive-help-hint,
.hive-field-label,
.hive-field-hint,
.hive-limits-description,
.hive-limits-hint,
.hive-limits-empty,
.hive-settings-note,
.hive-empty,
.hive-filter-empty,
.hive-plan-empty,
.hive-plan-hint,
.hive-plan-meta,
.hive-plan-error,
.hive-init-description,
.hive-queen-text,
.hive-card-meta,
.hive-card-reason,
.hive-card-scope,
.hive-toast-detail,
.hive-limits-row.is-head,
.hive-queen-badge { font-size: 12px; line-height: 1.5; }
.hive-repo,
.hive-card-subline,
.hive-card-id,
.hive-json,
.hive-plan-raw,
.hive-plan-key,
.hive-plan-chip,
.hive-help-params,
.hive-toast-detail,
.hive-oldest-id,
.hive-scope,
.hive-supervisor-path,
.hive-queen-command,
.hive-dialog-eyebrow,
.hive-limits-cell.is-number { font-size: 12px; line-height: 1.5; }
.hive-dialog-close { font-size: 16px; line-height: 1; }
.hive-role-remove { font-size: 16px; line-height: 1; }
.hive-icon-button { font-size: 0; line-height: 1; }
/* DSH design-token bridge. Neutral grayscale fallbacks keep standalone pages readable. */
.hive, .hive-portal, .hive-dialog {
  --hive-bg: var(--dsw-alias-bg-base, #fff);
  --hive-bg-layer-1: var(--dsw-alias-bg-layer-1, #fff);
  --hive-bg-layer-2: var(--dsw-alias-bg-layer-2, #fff);
  --hive-bg-layer-3: var(--dsw-alias-bg-layer-3, #f5f5f5);
  --hive-line: var(--dsw-alias-border-l1, #d9d9d9);
  --hive-line-2: var(--dsw-alias-border-l2, #e8e8e8);
  --hive-fg: var(--dsw-alias-label-primary, #000);
  --hive-fg-soft: var(--dsw-alias-label-secondary, #4d4d4d);
  --hive-fg-faint: var(--dsw-alias-label-tertiary, #808080);
  --hive-accent: var(--dsw-alias-brand-primary, #000);
  --hive-hover: var(--dsw-alias-interactive-bg-hover, #f2f2f2);
  --hive-selected: var(--dsw-alias-border-selected, #000);
  --hive-danger: var(--dsw-alias-state-error-primary, #000);
  --hive-ok: var(--dsw-alias-state-success-primary, #000);
  --hive-warn: var(--dsw-alias-state-warn-primary, #000);
  --hive-info: var(--dsw-alias-brand-primary, #000);
  --hive-radius-sm: var(--dsw-radius-sm, 4px);
  --hive-radius-md: var(--dsw-radius-md, 8px);
  --hive-radius-lg: var(--dsw-radius-lg, 12px);
  --hive-elevation: var(--dsw-elevation-panel, 0 12px 32px rgba(0, 0, 0, 0.18));
  --hive-surface: var(--hive-bg-layer-1);
  --hive-surface-strong: var(--hive-bg-layer-2);
  --hive-surface-hover: var(--hive-hover);
  --hive-accent-soft: color-mix(in srgb, var(--hive-accent) 14%, transparent);
  --hive-label-on-brand: var(--hive-bg);
  --hive-mono: ui-monospace, "SFMono-Regular", "JetBrains Mono", Menlo, Consolas, monospace;
}
/* Tokenized component treatment. */
.hive { background: var(--hive-bg); color: var(--hive-fg); border-color: var(--hive-line); border-radius: var(--hive-radius-lg); }
.hive-bar { background: var(--hive-bg-layer-1); border-bottom-color: var(--hive-line); gap: 8px; }
.hive-main,
.hive-board { background: var(--hive-bg); }
.hive-events { background: var(--hive-bg-layer-1); border-color: var(--hive-line); }
.hive-lane { background: var(--hive-bg-layer-1); border-color: var(--hive-line); border-radius: var(--hive-radius-md); }
.hive-card { background: var(--hive-bg-layer-1); border: 1px solid var(--hive-line); border-radius: var(--hive-radius-md); box-shadow: none; }
.hive-card:hover { background: var(--hive-hover); border-color: var(--hive-line); }
.hive-btn { background: transparent; border: 1px solid var(--hive-line); color: var(--hive-fg); border-radius: var(--hive-radius-md); }
.hive-btn:hover { background: var(--hive-hover); border-color: var(--hive-line); color: var(--hive-fg); }
.hive-btn-ghost { background: transparent; border-color: transparent; color: var(--hive-fg-soft); }
.hive-btn-ghost:hover { background: var(--hive-hover); border-color: transparent; color: var(--hive-fg); }
.hive-btn-danger { background: transparent; border-color: var(--hive-danger); color: var(--hive-danger); }
.hive-btn-danger:hover:not(:disabled) { background: var(--hive-hover); border-color: var(--hive-danger); color: var(--hive-danger); }
.hive-settings-primary,
.hive-add-submit { background: var(--hive-accent); border-color: var(--hive-accent); color: var(--hive-label-on-brand); }
.hive-settings-primary:hover:not(:disabled),
.hive-add-submit:hover:not(:disabled) { background: var(--hive-accent); border-color: var(--hive-accent); color: var(--hive-label-on-brand); }
.hive-settings-secondary { background: transparent; border-color: var(--hive-line); color: var(--hive-fg); }
.hive-settings-secondary:hover { background: var(--hive-hover); border-color: var(--hive-line); color: var(--hive-fg); }
.hive-input,
.hive-textarea,
.hive-limits-input { background: var(--hive-bg-layer-1); border: 1px solid var(--hive-line); color: var(--hive-fg); border-radius: var(--hive-radius-sm); }
.hive-input:focus,
.hive-textarea:focus,
.hive-limits-input:focus { outline: 1px solid var(--hive-selected); outline-offset: 0; }
.hive-dialog,
.hive-add-dialog,
.hive-settings-dialog,
.hive-card-dialog { background: var(--hive-bg-layer-2); border: 1px solid var(--hive-line); border-radius: var(--hive-radius-lg); box-shadow: var(--hive-elevation); color: var(--hive-fg); }
.hive-toast { background: var(--hive-bg-layer-2); border: 1px solid var(--hive-line); border-radius: var(--hive-radius-lg); box-shadow: none; color: var(--hive-fg); }
.hive-drawer { background: var(--hive-bg-layer-2); border-left: 1px solid var(--hive-line); box-shadow: none; }
.hive-json,
.hive-plan-raw,
.hive-plan-item,
.hive-scope,
.hive-init-card,
.hive-limits-error,
.hive-settings-note { background: var(--hive-bg-layer-1); border-color: var(--hive-line); border-radius: var(--hive-radius-sm); }
.hive-limits-row { border-top-color: var(--hive-line-2); }
.hive-limits-row:not(.is-head):hover { background: var(--hive-hover); }
.hive-settings-tab[aria-selected="true"] { border-bottom-color: var(--hive-selected); }
.hive-lane-head,
.hive-dialog-head,
.hive-dialog-foot,
.hive-drawer-head,
.hive-settings-tabs { border-color: var(--hive-line-2); }
.hive-freeze-banner { background: transparent; border-bottom-color: var(--hive-warn); color: var(--hive-warn); }
.hive-freeze-banner .hive-btn { background: transparent; border-color: var(--hive-line); color: var(--hive-fg); }
.hive-queen-hint { background: var(--hive-bg-layer-1); border-color: var(--hive-line); }
.hive-supervisor-inline,
.hive-stat,
.hive-status,
.hive-queen-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 22px;
  padding: 0 8px;
  border: 1px solid var(--hive-line);
  border-radius: 999px;
  background: transparent;
  color: var(--hive-fg-soft);
  font-size: 12px;
  font-weight: 400;
  line-height: 1;
  white-space: nowrap;
}
.hive-supervisor-inline { gap: 6px; }
.hive-supervisor-inline-label { color: var(--hive-fg-soft); font-weight: 400; }
.hive-supervisor-inline-state { display: inline-flex; align-items: center; gap: 6px; color: var(--hive-fg-soft); font-size: 12px; font-weight: 400; }
.hive-supervisor-inline-state::before { width: 6px; height: 6px; flex: 0 0 6px; border-radius: 50%; background: var(--hive-fg-faint); content: ""; }
.hive-supervisor-inline-state.is-running::before { background: var(--hive-accent); }
.hive-supervisor-inline-state.is-backoff::before { background: var(--hive-warn); }
.hive-supervisor-inline-state.is-paused::before { background: var(--hive-fg-faint); }
.hive-supervisor-inline-resume { height: auto; min-height: 0; padding: 0; border: 0; background: transparent; color: var(--hive-fg-soft); font-size: 12px; line-height: 1; }
.hive-supervisor-inline-resume:hover { background: transparent; color: var(--hive-fg); }
.hive-stats { flex-wrap: wrap; gap: 8px; }
.hive-stat.is-warn { color: var(--hive-fg-soft); background: transparent; }
.hive-stat strong { color: var(--hive-fg-soft); font-weight: 400; }
.hive-status { color: var(--hive-fg-soft); }
.hive-status::before { width: 6px; height: 6px; flex: 0 0 6px; border-radius: 50%; background: var(--hive-danger); content: ""; font-size: 0; }
.hive-status.is-info::before { background: var(--hive-accent); }
.hive-queen-badge { color: var(--hive-fg-soft); }

.hive-portal {
  position: fixed;
  inset: 0;
  z-index: 2147483600;
  pointer-events: none;
}

.hive-portal > .hive-overlay { pointer-events: auto; }

/* Buttons: two explicit tiers. */
.hive-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 28px;
  padding: 0 12px;
  border: 1px solid var(--hive-line-2);
  border-radius: var(--hive-radius-md);
  background: transparent;
  color: var(--hive-fg);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
}

.hive-btn:hover {
  border-color: var(--hive-line-2);
  background: var(--hive-hover);
  color: var(--hive-fg);
}

.hive-btn-ghost {
  border-color: transparent;
  background: transparent;
  color: var(--hive-fg-soft);
}

.hive-btn-ghost:hover {
  border-color: transparent;
  background: var(--hive-hover);
  color: var(--hive-fg);
}

.hive-btn-danger {
  border-color: var(--hive-danger);
  background: transparent;
  color: var(--hive-danger);
}

.hive-btn-danger:hover:not(:disabled) {
  border-color: var(--hive-danger);
  background: var(--hive-hover);
  color: var(--hive-danger);
}

.hive-settings-primary,
.hive-add-submit {
  border-color: var(--hive-accent);
  background: var(--hive-accent);
  color: var(--hive-label-on-brand);
  font-weight: 600;
}

.hive-settings-primary:hover:not(:disabled),
.hive-add-submit:hover:not(:disabled) {
  border-color: var(--hive-accent);
  background: color-mix(in srgb, var(--hive-accent) 92%, #000);
  color: var(--hive-label-on-brand);
}

.hive-settings-primary:active:not(:disabled),
.hive-add-submit:active:not(:disabled) {
  border-color: var(--hive-accent);
  background: color-mix(in srgb, var(--hive-accent) 84%, #000);
  color: var(--hive-label-on-brand);
}

.hive-settings-primary:focus-visible,
.hive-add-submit:focus-visible {
  outline: 2px solid var(--hive-accent);
  outline-offset: 2px;
}

.hive-settings-secondary {
  border-color: var(--hive-line-2);
  background: transparent;
  color: var(--hive-fg);
}

.hive-settings-secondary:hover {
  border-color: var(--hive-line-2);
  background: var(--hive-hover);
  color: var(--hive-fg);
}

.hive-icon-button,
.hive-dialog-close {
  height: 28px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--hive-fg-soft);
}

.hive-icon-button:hover,
.hive-dialog-close:hover {
  border: 0;
  background: var(--hive-hover);
  color: var(--hive-fg);
}

.hive-role-remove {
  height: 28px;
  min-height: 28px;
  padding: 0;
  border-color: transparent;
  background: transparent;
  color: var(--hive-danger);
}

/* Dialogs are portaled to the document body; keep them above the panel. */
.hive-dialog,
.hive-add-dialog,
.hive-settings-dialog,
.hive-card-dialog {
  border: 1px solid var(--hive-line);
  background: var(--hive-bg-layer-2);
  box-shadow: var(--dsw-elevation-panel, 0 12px 32px rgba(0, 0, 0, 0.18));
}
/* toolbar action rhythm */
.hive-actions { gap: 8px; }
.hive-actions > .hive-btn { display: inline-flex; align-items: center; gap: 6px; flex: 0 0 auto; }
/* Dialog form containment: portal content must not create horizontal scroll. */
.hive-portal,
.hive-portal *,
.hive-portal *::before,
.hive-portal *::after { box-sizing: border-box; }

.hive-portal .hive-dialog { max-width: 92vw; overflow-x: hidden; }
.hive-portal .hive-dialog-head,
.hive-portal .hive-dialog-body,
.hive-portal .hive-dialog-foot { padding-left: 16px; padding-right: 16px; }
.hive-portal .hive-dialog-body { width: auto; min-width: 0; max-width: 100%; }
.hive-portal .hive-dialog-body > * { margin-left: 0; margin-right: 0; max-width: 100%; min-width: 0; }
.hive-portal .hive-field,
.hive-portal .hive-field-row,
.hive-portal .hive-settings-section,
.hive-portal .hive-settings-tabpanel,
.hive-portal .hive-limits-table { width: 100%; max-width: 100%; min-width: 0; margin-left: 0; margin-right: 0; }
.hive-portal .hive-field-row > .hive-field { width: auto; flex: 1 1 160px; }
.hive-portal .hive-input,
.hive-portal .hive-textarea,
.hive-portal select { width: 100%; min-width: 0; max-width: 100%; }
.hive-portal .hive-limits-row {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr) 88px 68px 44px 44px 28px;
}
.hive-portal .hive-limits-cell,
.hive-portal .hive-limits-role,
.hive-portal .hive-dialog-title,
.hive-portal .hive-card-subline,
.hive-portal .hive-settings-role-name { min-width: 0; overflow-wrap: anywhere; }
.hive-portal .hive-dialog-foot { flex-wrap: wrap; }
.hive-portal .hive-dialog-body { overflow-x: hidden; }
.hive-portal .hive-settings-tabs { flex-wrap: wrap; }
.hive-portal .hive-card-actions,
.hive-portal .hive-settings-form-actions { max-width: 100%; }
/* Native <dialog>: top layer, browser-managed backdrop and focus trap. */
.hive-dialog,
.hive-dialog *,
.hive-dialog *::before,
.hive-dialog *::after { box-sizing: border-box; }

dialog.hive-dialog {
  position: fixed;
  inset: 0;
  margin: auto;
  padding: 0;
  width: min(560px, 100%);
  max-width: 92vw;
  max-height: 80vh;
  overflow: hidden;
  border: 1px solid var(--hive-line);
  border-radius: var(--hive-radius-lg);
  background: var(--hive-bg-layer-2);
  color: var(--hive-fg);
  box-shadow: var(--dsw-elevation-panel, 0 12px 32px rgba(0, 0, 0, 0.18));
  color-scheme: light dark;
}

dialog.hive-card-dialog { width: min(720px, 92vw); }

dialog.hive-dialog::backdrop {
  background: var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.24));
  backdrop-filter: var(--dsw-mask-blur, none);
}

dialog.hive-dialog .hive-dialog-head,
dialog.hive-dialog .hive-dialog-body,
dialog.hive-dialog .hive-dialog-foot { padding-left: 16px; padding-right: 16px; }
dialog.hive-dialog .hive-dialog-body { width: auto; min-width: 0; max-width: 100%; overflow-x: hidden; }
dialog.hive-dialog .hive-dialog-body > * { margin-left: 0; margin-right: 0; max-width: 100%; min-width: 0; }
dialog.hive-dialog .hive-field,
dialog.hive-dialog .hive-field-row,
dialog.hive-dialog .hive-settings-section,
dialog.hive-dialog .hive-settings-tabpanel,
dialog.hive-dialog .hive-limits-table { width: 100%; max-width: 100%; min-width: 0; margin-left: 0; margin-right: 0; }
dialog.hive-dialog .hive-field-row > .hive-field { width: auto; flex: 1 1 160px; }
dialog.hive-dialog .hive-input,
dialog.hive-dialog .hive-textarea,
dialog.hive-dialog select { width: 100%; min-width: 0; max-width: 100%; }
dialog.hive-dialog .hive-limits-row {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr) 88px 68px 44px 44px 28px;
}
dialog.hive-dialog .hive-limits-cell,
dialog.hive-dialog .hive-limits-role,
dialog.hive-dialog .hive-dialog-title,
dialog.hive-dialog .hive-card-subline,
dialog.hive-dialog .hive-settings-role-name { min-width: 0; overflow-wrap: anywhere; }
dialog.hive-dialog .hive-dialog-foot { flex-wrap: wrap; }
dialog.hive-dialog {
  display: flex;
  flex-direction: column;
  max-height: 80vh;
}
dialog.hive-dialog .hive-dialog-head,
dialog.hive-dialog .hive-dialog-foot { flex: 0 0 auto; }
dialog.hive-dialog .hive-dialog-body { flex: 1 1 auto; min-height: 0; overflow: auto; }
.hive-card-run-output { overflow: visible; overflow-wrap: anywhere; word-break: break-word; }
.hive-card-actions { flex-wrap: wrap; justify-content: flex-end; }
/* Virtual lanes: fixed 26px cards, 2px gaps, 28px stride. */
.hive-lane-cards {
  display: block;
  flex: 1 1 auto;
  min-height: 0;
  padding: 7px;
  overflow-x: hidden;
  overflow-y: auto;
}
.hive-lane-virtual { position: relative; width: 100%; min-width: 0; }
.hive-lane-virtual .hive-card {
  position: absolute;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  height: 26px;
  min-height: 26px;
  padding: 2px 8px;
  overflow: hidden;
  border-radius: var(--hive-radius-sm);
}
.hive-lane-virtual .hive-card-title {
  width: 100%;
  overflow: hidden;
  font-size: 12px;
  line-height: 16px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* Agents dialog */
.hive-supervisor-inline-sep { color: var(--hive-fg-faint); }
.hive-supervisor-inline-state.is-normal::before { background: var(--hive-ok); }
.hive-supervisor-inline-state.is-paused::before { background: var(--hive-warn); }
.hive-supervisor-inline-state.is-unresponsive::before { background: var(--hive-fg-faint); }
/* Lightweight markdown in the last-run output. */
.hive-markdown { color: var(--hive-fg-soft); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
.hive-markdown p { margin: 0 0 8px; white-space: pre-wrap; }
.hive-markdown p:last-child { margin-bottom: 0; }
.hive-markdown .hive-md-heading { margin: 8px 0 6px; color: var(--hive-fg); font-size: 14px; font-weight: 700; line-height: 1.4; }
.hive-markdown h1.hive-md-heading { font-size: 16px; }
.hive-markdown h2.hive-md-heading { font-size: 15px; }
.hive-markdown .hive-md-list { margin: 0 0 8px; padding-left: 20px; }
.hive-markdown .hive-md-list li { margin: 2px 0; }
.hive-markdown .hive-md-code-inline { padding: 1px 4px; border: 1px solid var(--hive-line-2); border-radius: var(--hive-radius-sm); background: var(--hive-bg-layer-1); color: var(--hive-fg); font-family: var(--hive-mono); font-size: 11px; }
.hive-markdown .hive-md-code-block { max-width: 100%; margin: 8px 0; padding: 10px; overflow-x: auto; overflow-y: hidden; border: 1px solid var(--hive-line); border-radius: var(--hive-radius-md); background: var(--hive-bg-layer-1); color: var(--hive-fg); font-family: var(--hive-mono); font-size: 11px; line-height: 1.55; white-space: pre; scrollbar-color: var(--hive-line) transparent; scrollbar-width: thin; }
.hive-markdown .hive-md-code-block code { padding: 0; border: 0; background: transparent; color: inherit; font: inherit; white-space: pre; }
.hive-markdown .hive-md-quote { margin: 8px 0; padding: 2px 0 2px 10px; border-left: 2px solid var(--hive-line); color: var(--hive-fg-soft); }
.hive-markdown .hive-md-link { color: var(--hive-accent); text-decoration: underline; text-underline-offset: 2px; }
.hive-markdown .hive-markdown-empty { color: var(--hive-fg-faint); font-size: 12px; }
/* Initial loading skeleton and progress. */
.hive-skeleton { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; flex: 1 1 auto; padding: 8px; min-height: 200px; }
.hive-skeleton.is-hidden { display: none; }
.hive-skeleton-lane { display: flex; flex-direction: column; gap: 6px; min-width: 0; padding: 8px; border: 1px solid var(--hive-line-2); border-radius: var(--hive-radius-md); background: var(--hive-bg-layer-1); }
.hive-skeleton-head { color: var(--hive-fg-faint); font-size: 11px; font-weight: 600; line-height: 1.5; }
.hive-skeleton-row { height: 26px; border-radius: var(--hive-radius-sm); background: var(--hive-line-2); opacity: 0.65; }
.hive-skeleton-pill { width: 44px; height: 22px; border-radius: var(--hive-radius-sm); background: var(--hive-line-2); opacity: 0.65; }
.hive-loading { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; padding: 10px 8px; color: var(--hive-fg-soft); font-size: 12px; line-height: 1.5; }
.hive-loading.is-hidden { display: none; }
.hive-loading-badge { padding: 2px 7px; border: 1px solid var(--hive-line-2); border-radius: var(--hive-radius-sm); color: var(--hive-fg-soft); font-size: 11px; line-height: 1.4; }
.hive-loading-badge.is-hidden { display: none; }
/* Card scope block in the task dialog. */
.hive-scope-block { display: flex; flex-direction: column; gap: 4px; margin-bottom: 10px; }
.hive-scope-title { color: var(--hive-fg); font-size: 12px; font-weight: 700; line-height: 1.5; }
.hive-scope-hint { color: var(--hive-fg-faint); font-size: 11px; line-height: 1.5; }
.hive-scope-list { display: flex; flex-wrap: wrap; gap: 4px; min-width: 0; }
.hive-scope-path { max-width: 100%; padding: 2px 6px; border: 1px solid var(--hive-line-2); border-radius: var(--hive-radius-sm); background: var(--hive-bg-layer-1); color: var(--hive-fg-soft); font-family: var(--hive-mono); font-size: 10.5px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
.hive-scope-more { padding: 2px 6px; font-size: 10.5px; }
/* Dependency rows in the task dialog. */
.hive-deps { display: flex; flex-direction: column; gap: 6px; margin-bottom: 10px; }
.hive-dep-row { display: flex; align-items: flex-start; gap: 8px; min-width: 0; }
.hive-dep-label { flex: 0 0 48px; padding-top: 2px; color: var(--hive-fg-faint); font-size: 11px; font-weight: 600; line-height: 1.5; }
.hive-dep-items { display: flex; flex-wrap: wrap; gap: 4px; min-width: 0; }
.hive-dep-item { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; padding: 2px 6px; border: 1px solid var(--hive-line-2); border-radius: var(--hive-radius-sm); background: transparent; color: var(--hive-fg-soft); font-size: 11px; line-height: 1.5; text-align: left; cursor: pointer; }
.hive-dep-item:hover { background: var(--hive-hover); color: var(--hive-fg); }
.hive-dep-status { flex: 0 0 auto; font-size: 10px; line-height: 1; }
.hive-dep-status.is-done { color: var(--hive-ok); }
.hive-dep-status.is-failed { color: var(--hive-danger); }
.hive-dep-status.is-pending { color: var(--hive-fg-faint); }
.hive-dep-status.is-claimed { color: var(--hive-accent); }
.hive-dep-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Reusable dialog sections: one heading, optional hint, and one inset surface. */
.hive-section { display: block; margin: 0 0 12px; }
.hive-section:last-child { margin-bottom: 0; }
.hive-card-run,
.hive-scope-block,
.hive-deps { display: block; margin: 0 0 12px; }
.hive-section-head { display: flex; align-items: flex-start; gap: 8px; width: 100%; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.hive-section-heading { flex: 1 1 auto; min-width: 0; }
.hive-section-title { margin: 0; color: var(--hive-fg); font-size: 14px; font-weight: 650; line-height: 1.5; }
.hive-section-hint { margin-top: 2px; color: var(--hive-fg-faint); font-size: 12px; line-height: 1.5; }
.hive-section-caret { flex: 0 0 auto; padding-top: 2px; color: var(--hive-fg-faint); font-size: 11px; line-height: 1.5; }
.hive-section-body { margin-top: 7px; }
.hive-section-body.is-hidden { display: none; }
.hive-section-content { padding: 10px; border: 1px solid var(--hive-line); border-radius: var(--hive-radius-md); background: var(--hive-bg-layer-1); }
.hive-section-content > :first-child { margin-top: 0; }
.hive-section-content > :last-child { margin-bottom: 0; }
/* Shared-experience block in the task dialog. */
.hive-exp-count { color: var(--hive-fg-soft); font-size: 12px; line-height: 1.6; }
.hive-exp-list { display: flex; flex-direction: column; gap: 4px; margin-top: 6px; min-width: 0; }
.hive-exp-item { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; min-width: 0; font-size: 11px; line-height: 1.5; }
.hive-exp-scope { max-width: 100%; padding: 1px 5px; border: 1px solid var(--hive-line-2); border-radius: var(--hive-radius-sm); background: var(--hive-bg-layer-1); color: var(--hive-fg); font-family: var(--hive-mono); font-size: 10.5px; white-space: pre-wrap; overflow-wrap: anywhere; }
.hive-exp-text { color: var(--hive-fg-soft); overflow-wrap: anywhere; }
.hive-exp-more { align-self: flex-start; padding: 2px 6px; font-size: 10.5px; }
/* The run section uses the same outer structure as every other section; the
   content surface comes from .hive-section-content, so the legacy run box is
   intentionally transparent. */
.hive-card-run { display: block; margin: 0 0 12px; padding: 0; border: 0; border-radius: 0; background: transparent; overflow: visible; }
.hive-section-meta { margin: 0 0 6px; padding: 0; overflow-wrap: anywhere; color: var(--hive-fg-soft); font-family: var(--hive-mono); font-size: 11px; line-height: 1.5; }
.hive-card-run-empty { margin: 0; }
.hive-card-run-output { margin: 0; padding: 0; overflow: visible; border: 0; background: transparent; font-family: var(--hive-mono); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; word-break: break-word; }
.hive-card-run-foot { display: flex; justify-content: flex-end; gap: 8px; padding: 0; border: 0; }
.hive-run-files { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin: 0 0 8px; min-width: 0; }
.hive-run-field-label { flex: 0 0 auto; color: var(--hive-fg-faint); font-size: 11px; font-weight: 600; line-height: 1.5; }
.hive-run-failure { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--hive-line-2); }
.hive-run-failure-text { margin-top: 2px; color: var(--hive-fg-soft); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; white-space: pre-wrap; }
/* The panel fills the host; each lane owns its height and scrollbar. */
.hive-viewport { height: 100%; max-height: 100dvh; min-height: 0; overflow: hidden; }
.hive { height: 100%; max-height: 100dvh; min-height: 0; overflow: hidden; }
.hive-main { display: flex; flex: 1 1 0; flex-direction: column; min-height: 420px; overflow: hidden; }
.hive-board { display: flex; flex: 1 1 auto; flex-direction: column; height: 100%; min-height: 0; overflow: hidden; }
.hive-stage { display: flex; flex: 1 1 auto; flex-direction: column; height: 100%; min-height: 0; overflow: hidden; }
.hive-lanes { flex: 1 1 auto; align-items: stretch; height: 100%; min-height: 420px; overflow: hidden; }
.hive-lane { display: flex; flex-direction: column; min-height: 420px; max-height: 100%; overflow: hidden; }
.hive-lane-head { flex: 0 0 auto; }
.hive-lane-cards { flex: 1 1 auto; height: auto; min-height: 224px; max-height: 100%; padding: 7px 7px 12px; overflow-x: hidden; overflow-y: auto; }
.hive-skeleton { flex: 1 1 auto; min-height: 0; }
@media (max-width: 920px) {
  .hive-viewport { height: auto; min-height: 100dvh; overflow: auto; }
  .hive { height: auto; min-height: 100dvh; overflow: visible; }
  .hive-main { display: flex; flex-direction: column; min-height: 0; }
  .hive-board { flex: 0 0 auto; min-height: 600px; }
  .hive-stage { min-height: 560px; }
  .hive-lanes { flex-direction: column; min-height: 0; overflow-x: visible; overflow-y: visible; }
  .hive-lane { flex: 0 0 520px; width: 100%; min-height: 520px; }
  .hive-lane-cards { min-height: 480px; max-height: none; }
  .hive-skeleton { grid-template-columns: 1fr; min-height: 0; }
}
.hive-lane-paging { flex: 0 0 auto; padding: 0 7px 7px; }
.hive-lane-more { width: 100%; padding: 3px 6px; font-size: 11px; }
.hive-lane-page-error { margin-top: 4px; color: var(--hive-danger); font-size: 10.5px; line-height: 1.4; overflow-wrap: anywhere; }
.hive-lane-page-error.is-hidden, .hive-lane-more.is-hidden { display: none; }
.hive-lane-loading { padding: 6px 8px; color: var(--hive-fg-faint); font-size: 11px; line-height: 1.5; text-align: center; }
.hive-lane-loading.is-hidden { display: none; }
.hive-lane-head-actions { display: inline-flex; align-items: center; gap: 3px; margin-left: auto; }
.hive-lane-recycle { display: flex; flex: 0 0 auto; align-items: center; gap: 4px; padding: 4px 7px; border-bottom: 1px solid var(--hive-line-2); background: var(--hive-bg-layer-2); color: var(--hive-fg-soft); font-size: 10px; line-height: 1.4; }
.hive-lane-recycle.is-hidden { display: none; }
.hive-lane-recycle-text { min-width: 0; overflow-wrap: anywhere; }
.hive-lane-recycle-reload { flex: 0 0 auto; padding: 1px 5px; font-size: 10px; }
/* Native card dialog: centered, animated once on open, never on content refresh. */
.hive-card-dialog { animation: none; }
.hive-card-dialog.is-entering { animation: hive-card-dialog-in 150ms ease-out; }
@keyframes hive-card-dialog-in {
  from { opacity: 0.4; transform: translateY(4px) scale(0.99); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@media (prefers-reduced-motion: reduce) {
  .hive-card-dialog.is-entering { animation: none; }
}
/* Bottom events strip: fixed height, header fixed, list owns the scrollbar. */
.hive-events-drawer { display: flex; flex: 0 0 auto; flex-direction: column; height: max(400px, 45vh); min-height: 400px; overflow: hidden; }
.hive-events-head { display: flex; flex: 0 0 auto; align-items: center; gap: 8px; padding: 7px 12px; border-bottom: 1px solid var(--hive-line); }
.hive-events-title { min-width: 0; color: var(--hive-fg-soft); font-size: 12px; font-weight: 650; letter-spacing: 0.08em; text-transform: uppercase; }
.hive-events-count { color: var(--hive-fg-faint); font-family: var(--hive-mono); font-size: 11px; white-space: nowrap; }
.hive-events-filter { max-width: 180px; margin-left: auto; padding: 2px 4px; border: 1px solid var(--hive-line-2); border-radius: var(--hive-radius-sm); background: var(--hive-bg-layer-1); color: var(--hive-fg-soft); font: inherit; font-size: 11px; }
.hive-events-recycle { color: var(--hive-warn); font-size: 10.5px; line-height: 1.4; overflow-wrap: anywhere; }
.hive-events-recycle.is-hidden { display: none; }
.hive-event-list { flex: 1 1 auto; min-height: 0; max-height: none; padding: 8px 10px 56px; overflow-x: hidden; overflow-y: auto; overscroll-behavior: auto; }
.hive-event-error { color: var(--hive-danger); font-size: 11px; line-height: 1.5; }
/* Human-readable event rows with collapsed raw details. */
.hive-event { display: flex; flex: 0 0 auto; flex-direction: row; align-items: center; gap: 8px; height: 28px; min-height: 28px; padding: 0 7px; overflow: hidden; font-size: 11px; line-height: 1.5; }
.hive-event-sentence { flex: 1 1 auto; min-width: 0; overflow: hidden; color: var(--hive-fg-soft); text-overflow: ellipsis; white-space: nowrap; }

.hive-event-raw { position: static; flex: 0 0 auto; }
.hive-event-summary { width: fit-content; color: var(--hive-fg-faint); font-size: 10px; line-height: 1.5; cursor: pointer; white-space: nowrap; }
.hive-event-details { display: flex; flex-direction: column; gap: 3px; width: 100%; margin: 6px 0 2px; padding: 7px 10px 7px 20px; border-left: 3px solid color-mix(in srgb, var(--hive-accent) 68%, transparent); border-radius: 0 var(--hive-radius-sm) var(--hive-radius-sm) 0; background: var(--hive-bg-layer-1); font-size: 10px; }
.hive-event-detail { display: flex; align-items: flex-start; gap: 6px; }
.hive-event-label { flex: 0 0 auto; color: var(--hive-fg-faint); }
.hive-event-value { min-width: 0; color: var(--hive-fg-soft); overflow-wrap: anywhere; }
.hive-event.is-expanded { flex-wrap: wrap; align-items: flex-start; height: auto; min-height: 28px; padding: 5px 7px; overflow: visible; }
.hive-event.is-expanded .hive-event-sentence { flex-basis: 100%; white-space: normal; }
.hive-event.is-expanded .hive-event-raw { flex-basis: 100%; }
.hive-limits-source { color: var(--hive-fg-faint); font-size: 11px; line-height: 1.4; overflow-wrap: anywhere; }
.hive-settings-stealth { margin-top: 8px; }
.hive-settings-gc { margin-top: 12px; }
.hive-watches { margin-top: 16px; border-top: 1px solid var(--hive-line-2); padding-top: 12px; }
.hive-watches-empty { margin: 4px 0 8px; }
.hive-watch-list { display: flex; flex-direction: column; min-width: 0; }
.hive-watch-row { display: grid; grid-template-columns: minmax(70px, .8fr) minmax(120px, 1.4fr) minmax(100px, 1.2fr) 64px minmax(110px, 1fr) minmax(110px, 1fr) minmax(90px, 1fr) 58px; align-items: center; gap: 6px; padding: 5px 7px; border-top: 1px solid var(--hive-line-2); font-size: 11px; line-height: 1.4; }
.hive-watch-row.is-head { border-top: 0; color: var(--hive-fg-faint); font-size: 10px; letter-spacing: .04em; }
.hive-watch-cell { min-width: 0; overflow-wrap: anywhere; }
.hive-watch-cell.is-action { text-align: right; }
.hive-watch-error { color: var(--hive-danger); }
.hive-watch-form { flex-wrap: wrap; margin-top: 8px; }
.hive-watch-create-field { display: inline-flex; align-items: center; gap: 5px; }
.hive-watch-create-input { flex: 0 0 auto; }

.hive-gc-result { margin-top: 8px; }
.hive-gc-result.is-hidden { display: none; }
.hive-gc-result.is-error { color: var(--hive-danger); }
.hive-gc-row { overflow-wrap: anywhere; }

.hive-stealth-result { margin-top: 8px; }
.hive-stealth-result.is-hidden { display: none; }
.hive-stealth-result.is-error { color: var(--hive-danger); }
.hive-stealth-row { overflow-wrap: anywhere; }

/* First-paint list skeletons: real chrome, grey rows only inside lists. */
.hive-lane-initial { display: flex; flex-direction: column; gap: 6px; padding: 0; }
.hive-lane-initial.is-hidden { display: none; }
.hive-lane-initial-row { height: 26px; border-radius: var(--hive-radius-sm); background: var(--hive-line-2); opacity: 0.65; }
.hive-events-initial { display: flex; flex-direction: column; gap: 6px; padding: 4px 0; }
.hive-events-initial-row { height: 28px; border-radius: var(--hive-radius-sm); background: var(--hive-line-2); opacity: 0.65; }
.hive-events-retry { margin: 6px 0 0; }
.hive-lane-head .hive-count { min-width: 0; margin-left: 4px; padding: 0; border-radius: 0; background: none; color: var(--hive-fg-faint); font-family: var(--hive-font, inherit); font-size: 10px; font-weight: 500; line-height: 1.4; }
.hive-card-check { flex: 0 0 auto; width: 14px; height: 14px; margin: 0 2px 0 0; accent-color: var(--hive-accent); }
.hive-lane { position: relative; }
.hive-menu { position: absolute; z-index: 30; top: 34px; right: 8px; display: flex; flex-direction: column; min-width: 150px; padding: 4px; border: 1px solid var(--hive-line-2); border-radius: var(--hive-radius-md); background: var(--hive-bg-layer-2); box-shadow: var(--dsw-elevation-panel, 0 8px 22px rgba(0, 0, 0, 0.18)); }
.hive-menu.is-hidden { display: none; }
.hive-menu-item { padding: 6px 9px; border: 0; border-radius: var(--hive-radius-sm); background: transparent; color: var(--hive-fg-soft); font: inherit; font-size: 11px; text-align: left; cursor: pointer; }
.hive-menu-item:hover { background: var(--hive-hover); color: var(--hive-fg); }
.hive-menu-item.is-danger { color: var(--hive-danger); }
.hive-lane-menu-button { padding: 0 5px; font-size: 14px; line-height: 1.2; }
.hive-events-head { position: relative; }
.hive-event-check { flex: 0 0 auto; width: 13px; height: 13px; margin: 0 2px 0 0; accent-color: var(--hive-accent); }
.hive-event.is-selected { background: var(--hive-selected); }
.hive-events-menu { right: 8px; top: 30px; }
.hive-events-menu-button { padding: 0 5px; font-size: 14px; line-height: 1.2; }
.hive-event-prune { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 6px 10px; border-bottom: 1px solid var(--hive-line-2); background: var(--hive-bg-layer-1); }
.hive-event-prune.is-hidden { display: none; }
.hive-event-prune-label { display: inline-flex; align-items: center; gap: 5px; color: var(--hive-fg-soft); font-size: 10px; }
.hive-event-prune-input { width: auto; min-width: 160px; padding: 2px 5px; font-size: 10px; }
.hive-event-prune-count { color: var(--hive-fg-faint); font-size: 10px; }
.hive-event-prune-confirm { padding: 2px 7px; font-size: 10px; }
.hive-card-check, .hive-event-check { position: relative; z-index: 2; pointer-events: auto; cursor: pointer; }
.hive-menu-selection { padding: 4px 9px 5px; border-bottom: 1px solid var(--hive-line-2); color: var(--hive-fg-faint); font-size: 10px; letter-spacing: 0; }
.hive-events-page-error { display: flex; align-items: center; gap: 6px; padding: 6px 2px; color: var(--hive-danger); font-size: 10px; }
.hive-events-page-error-reason { color: var(--hive-fg-faint); }
.hive-events-page-retry { padding: 1px 6px; font-size: 10px; }
`;

const LANE_LABEL_KEYS = Object.freeze({
  pending: "lane.pending",
  claimed: "lane.claimed",
  done: "lane.done",
  failed: "lane.failed",
});

/**
 * Built-in dictionaries. The panel defaults to English; hosts that own a
 * locale service should reuse these (or pass a \`t\` bound to their own copy).
 * Both dictionaries carry the same key set.
 */
export const messages = Object.freeze({
  en: Object.freeze({
    "view.label": "Hive",
    "actions.aria": "board actions",
    "action.add": "New task",
    "action.claim": "claim",
    "action.done": "done",
    "action.fail": "fail",
    "action.freeze": "Pause",
    "action.modeTitle": "Toggle board mode",
    "action.remove": "Delete task",
    "action.retry": "retry",
    "action.unfreeze": "Resume",
    "pane.board": "Task board",
    "pane.events": "events",
    "board.filtersAria": "Filter by state",
    "board.more": "More actions",
    "board.selectTask": "Select task",
    "retrySelected.mixed": "Only failed tasks can be retried.",
    "retrySelected.menu": "Retry selected",
    "retrySelected.confirm": "Retry {count} selected failed tasks?",
    "retrySelected.empty": "No failed tasks selected.",
    "retrySelected.done": "Retried {count} selected failed tasks.",
    "retrySelected.partial": "Retried {ok} selected failed tasks; {fail} could not be retried.",
    "board.selectAll": "Select all",
    "board.clearSelection": "Clear selection",
    "board.deleteSelected": "Delete selected",
    "board.deleteConfirm": "Delete {count} selected tasks? This cannot be undone.",
    "board.claimedNoDelete": "In-progress tasks cannot be deleted; abort or wait for them to finish.",
    "batch.skippedClaimed": "{count} in-progress tasks skipped",
    "events.selectAll": "Select all",
    "events.clearSelection": "Clear selection",
    "events.selectionCount": "Selected {count}",
    "events.deleteSelected": "Delete selected events",
    "events.deleteConfirm": "Delete {count} selected events? This cannot be undone.",
    "events.pruneBefore": "Delete events before",
    "events.pruneCount": "Will delete {count} events before {time}",
    "events.pruneConfirm": "Delete {count} events before {time}? This cannot be undone.",
    "batch.running": "Applying...",
    "batch.summary": "Succeeded {ok}, failed {fail}",
    "batch.failed": "Batch failed",
    "batch.unavailable": "API unavailable ({status})",
    "board.loadMore": "Load more",
    "board.recycled": "Recycled {count} older tasks",
    "board.reloadLatest": "Reload latest",
    "board.loading": "Loading…",
    "board.loadFailed": "Could not load more",
    "board.retry": "Retry",
    "board.all": "all",
    "board.showAll": "Show all tasks",
    "board.filterChip": "Show {lane} tasks ({count})",
    "board.emptyFilter": "No tasks in this state.",
    "lane.pending": "pending",
    "lane.claimed": "In progress",
    "lane.done": "done",
    "lane.failed": "failed",
    "mode.free": "free",
    "mode.freeze": "freeze",
    "mode.free.help": "Free: anyone can claim tasks.",
    "mode.freeze.help": "Freeze: only tasks tagged fix can be claimed; use this while the pipeline is red.",
    "mode.freeze.banner": "Paused: only tasks tagged fix can be claimed.",
    "mode.title": "mode:",
    "stats.cards": "tasks",
    "stats.oldest": "oldest",
    "stats.duration.justNow": "just now",
    "stats.duration.minute": "{count} min",
    "stats.duration.minutes": "{count} min",
    "stats.duration.hour": "{count} hr",
    "stats.duration.hours": "{count} hr",
    "stats.duration.day": "{count} day",
    "stats.duration.days": "{count} days",
    "stats.byRoleTitle": "by role: ",
    "status.actionFailed": "action failed",
    "status.disconnected": "disconnected",
    "loading.updating": "Updating",
    "loading.label": "Loading",
    "loading.slow": "Loading · waited {seconds}s",
    "loading.failed": "Could not load",
    "loading.retry": "Retry",
    "loading.tasks": "Loading…",
    "loading.events": "Loading…",
    "loading.retryAria": "Retry loading the board",
    "loading.aria": "Loading the board",
    "card.untitled": "(untitled)",
    "card.noId": "no id",
    "card.openAria": "Open task",
    "card.role": "role",
    "card.owner": "owner",
    "drawer.close": "close",
    "drawer.closeAria": "Close details",
    "drawer.cardAria": "Task",
    "drawer.cardActions": "task actions",
    "drawer.noActions": "No actions for this state.",
    "drawer.readOnly": "Read-only: writable=false.",
    "drawer.removeClaimed": "A claimed task must be released or reopened before it can be deleted.",
    "drawer.rawJson": "raw json",
    "drawer.lastRun": "Last run",
    "drawer.runningTitle": "Running",
    "drawer.resultTitle": "Execution result",
    "drawer.claimedWaiting": "Claimed; waiting for the first heartbeat",
    "drawer.agent": "Agent {agent}",
    "drawer.startedAt": "Started {time}",
    "drawer.elapsed": "Elapsed {duration}",
    "drawer.lastHeartbeat": "Last heartbeat {time}",
    "drawer.status": "Status {status}",
    "drawer.duration": "Duration {duration}",
    "drawer.commit": "Commit {commit}",
    "drawer.files": "Files",
    "drawer.failureReason": "Failure reason",
    "drawer.outputTail": "Output tail",
    "drawer.noOutput": "(no output)",
    "drawer.scopeTitle": "Work scope",
    "drawer.dependenciesTitle": "Dependency relationships",
    "drawer.dependenciesHint": "What this task depends on, and what depends on it.",
    "drawer.experienceTitle": "Experience",
    "drawer.experienceHint": "Shared experience this task read and wrote.",
    "drawer.experienceRead": "Read {count}",
    "drawer.experienceWritten": "Wrote {count}",
    "drawer.experienceMore": "+{count} more",
    "drawer.dependsOn": "Depends on",
    "drawer.requiredBy": "Required by",
    "drawer.scopeHint": "Directories/files this task changes.",
    "drawer.scopeMore": "+{count} items",
    "drawer.runOverlaps": "Also writing",
    "drawer.runLessons": "Read {count} lessons",
    "drawer.runNoLessons": "No lessons to read",
    "drawer.noRuns": "No runs yet",
    "drawer.copyOutput": "Copy output",
    "drawer.openChat": "Open agent chat",
    "events.empty": "No events yet.",
    "events.showAll": "Show all events",
    "events.loaded": "Loaded {loaded} / {total}",
    "events.filterAria": "Filter events by kind",
    "events.filterAll": "All kinds",
    "events.filterOther": "Other",
    "events.actor.legacy": "Agent",
    "events.recycled": "Recycled {count} older events",
    "events.loadFailed": "Could not load events",
    "events.missed": "Event stream gap",
    "events.missedReloaded": "Reloaded the latest events.",
    "events.pageFailed": "Older events failed to load",
    "events.retry": "Retry",
    "events.details": "Details",
    "events.field.time": "Time",
    "events.field.actor": "Who",
    "events.field.action": "What",
    "events.field.task": "Task",
    "events.field.files": "Files",
    "events.field.resultReason": "Result or reason",
    "events.result.pass": "passed",
    "events.result.reject": "rejected",
    "events.actor.queen": "Queen",
    "events.actor.supervisor": "Supervisor",
    "events.unknown": "Other event: {kind}",
    "events.taskUnknown": "Unknown task",
    "events.taskArchived": "Archived task",
    "events.say.task_add": "created task \"{title}\"",
    "events.say.task_claim": "claimed task \"{title}\"",
    "events.say.task_done": "completed task \"{title}\"",
    "events.say.task_fail": "task failed \"{title}\"",
    "events.say.task_edit": "edited task \"{title}\"",
    "events.say.task_split": "split task \"{title}\"",
    "events.say.task_supersede": "superseded task \"{title}\"",
    "events.say.reopen": "reopened task \"{title}\"",
    "events.say.task_delete": "deleted task \"{title}\"",
    "events.say.task_plan": "planned {count} tasks",
    "events.say.commit": "committed {count} files ({path})",
    "events.say.guard": "guarded {count} paths",
    "events.say.lesson": "recorded a lesson ({scope})",
    "events.say.arch_pass": "approved the review of \"{title}\"",
    "events.say.arch_reject": "rejected the review of \"{title}\"",
    "events.say.arch_detail": "required changes: {detail}",
    "events.say.intervention": "intervened on \"{title}\": {action}",
    "events.say.boundary": "blocked a cross-repository call: {tool}",
    "events.say.service_down": "service down: {service}",
    "events.say.service_started": "service started: {service}",
    "events.say.mode": "switched mode: {mode}",
    "events.say.checkpoint": "progress checkpoint",
    "events.say.renew": "renewed a claim",
    "events.say.overlap": "announced overlapping paths",
    "events.collapse": "Collapse events",
    "supervisor.aria": "Supervisor status",
    "supervisor.label": "supervisor",
    "supervisor.running": "running",
    "supervisor.runningCount": "running {count}",
    "supervisor.idle": "idle",
    "supervisor.backoff": "backoff",
    "supervisor.pause": "Pause",
    "supervisor.resume": "Resume",
    "supervisor.pauseAria": "Pause the supervisor for {repo}",
    "supervisor.resumeAria": "Resume the supervisor for {repo}",
    "supervisor.pauseFailed": "Could not pause the supervisor",
    "supervisor.resumeFailed": "Could not resume the supervisor",
    "supervisor.paused": "Paused",
    "supervisor.normal": "Normal",
    "supervisor.unresponsive": "Unresponsive",
    "supervisor.noData": "No supervisor data",
    "supervisor.lastCheck": "Last check {seconds}s ago",
    "supervisor.lastTick": "Last tick {seconds}s ago",
    "supervisor.tooltipRunning": "Running {count}",
    "supervisor.tooltipQueued": "Queued {count}",
    "supervisor.nodes": "{count} nodes",
    "supervisor.nodeOnline": "online",
    "supervisor.nodeOffline": "offline",
    "supervisor.nodeNoHeartbeat": "no heartbeat",
    "supervisor.nodeHeartbeat": "last heartbeat {time}",
    "supervisor.nodeTasks": "tasks {count}",
    "supervisor.tooltipError": "Last error: {error}",
    "supervisor.scopeBlockedTitle": "Cross-repository call blocked",
    "supervisor.scopeBlocked": "{tool} asked for repository {repo}, but this Session only controls {cwd}. The call was rejected.",
    "limits.open": "Settings",
    "limits.openAria": "Open agent concurrency settings",
    "limits.title": "Agent concurrency cap",
    "limits.aria": "Agent concurrency for this repository",
    "limits.description": "Per-role cap on concurrent agents; the Queen schedules actual concurrency within this cap. 0 pauses the role.",
    "limits.runtime": "Cap {cap} · Current {runtime}",
    "limits.role": "Role",
    "limits.limit": "Cap",
    "limits.source": "Source",
    "limits.source.config": "Config",
    "limits.source.limits": "limits.json",
    "limits.source.default": "Default",
    "limits.inFlight": "Running",
    "limits.queued": "Waiting",
    "limits.defaultHint": "0-999, default 5",
    "limits.limitAria": "Concurrency limit for {role}",
    "limits.save": "Save",
    "limits.saveAria": "Save agent concurrency for {repo}",
    "limits.saving": "Saving...",
    "limits.saved": "Agent concurrency saved.",
    "limits.noChanges": "No limit changes to save.",
    "limits.failed": "Could not save agent concurrency",
    "limits.invalid": "Every limit must be an integer from 0 to 999.",
    "limits.none": "No role data for this repository.",
    "limits.close": "Close",
    "limits.closeAria": "Close agent concurrency settings",
    "limits.removeRoleAria": "Delete role {name}",
    "limits.removeRoleConfirm": "Delete role {name}? Tasks already created will not be deleted.",
    "settings.openAria": "Open settings for this repository",
    "dialog.closeAria": "Close",
    "settings.title": "Settings",
    "settings.tabOther": "Other",
    "settings.otherTitle": "Other",
    "settings.stealthDesc": "Use Hive locally in someone else's repository without polluting upstream: .git/info/exclude keeps .hive/, AGENTS.md and .claude/settings.local.json out of commits, without touching the upstream .gitignore; tracked files are never modified.",
    "settings.stealthButton": "One-click stealth mode",
    "settings.stealthConfirm": "Enable stealth mode for this repository? This writes .git/info/exclude and skips tracked files.",
    "settings.stealthRunning": "Enabling…",
    "settings.stealthDone": "Stealth mode enabled.",
    "settings.stealthFailed": "Could not enable stealth mode.",
    "settings.stealthExcluded": "Excluded ({count}): {items}",
    "settings.stealthSkipped": "Skipped tracked ({count}): {items}",
    "settings.stealthEmpty": "No excluded or skipped files.",
    "settings.gcButton": "Archive completed tasks",
    "settings.gcConfirm": "Archive tasks finished more than {days} days ago and compact old events, keeping the latest 4 MB; running and claimed tasks are untouched.",
    "settings.gcRunning": "Archiving…",
    "settings.gcDone": "Archive complete.",
    "settings.gcFailed": "Could not archive completed tasks.",
    "settings.gcClaimed": "Running or claimed tasks cannot be archived; wait for them to finish and try again.",
    "settings.gcArchivedTasks": "Archived tasks: {count}",
    "settings.gcArchivedEvents": "Compacted event bytes: {count}",
    "settings.gcEmpty": "No completed tasks needed archiving.",
    "settings.watchesTitle": "Cross-repo subscriptions",
    "settings.watchesEmpty": "No cross-repo subscriptions.",
    "settings.watchesName": "Name",
    "settings.watchesRepo": "Repository",
    "settings.watchesRef": "Ref",
    "settings.watchesPaths": "Paths",
    "settings.watchesCreateTasks": "Create tasks",
    "settings.watchesAdd": "Subscribe",
    "settings.watchesRemove": "Delete",
    "settings.watchesLastCheck": "Checked",
    "settings.watchesLastChange": "Changed",
    "settings.watchesError": "Error",
    "settings.watchesRemoveConfirm": "Delete the subscription {name}?",
    "settings.watchesInvalid": "A name and repository are required.",
    "settings.watchesAddFailed": "Could not add the subscription.",
    "settings.watchesRemoveFailed": "Could not delete the subscription.",
    "settings.watchesAdded": "Subscription added.",
    "settings.watchesRemoved": "Subscription deleted.",
    "settings.watchesCreateYes": "yes",
    "settings.watchesCreateNo": "no",
    "settings.gcResultAria": "Archive result",
    "settings.stealthResultAria": "Stealth mode result",
    "settings.tabLimits": "Concurrency limit",
    "settings.tabRole": "Add role",
    "settings.tabsAria": "Settings sections",
    "settings.aria": "Settings for this repository",
    "settings.addRole": "Add role",
    "settings.roleName": "Role name",
    "settings.roleNameHint": "start with a lowercase letter; 2-32 characters; lowercase letters, digits and hyphens only",
    "settings.roleNameAria": "New role name",
    "settings.roleNameExample": "e.g. reviewer",
    "settings.roleDescription": "Responsibilities",
    "settings.roleDescriptionAria": "Responsibilities for the new role (optional)",
    "settings.roleDescriptionHint": "Written to .hive/roles/<name>.md; the agent reads it when it starts.",
    "settings.roleDescriptionMax": "optional, up to 2000 characters",
    "settings.descriptionTooLong": "Responsibilities must be at most 2000 characters.",
    "settings.adapter": "Adapter",
    "settings.adapterAria": "Adapter for the new role",
    "settings.model": "Model",
    "settings.modelOptional": "optional",
    "settings.modelAria": "Optional model for the new role",
    "settings.addRoleButton": "Add role",
    "settings.addRoleAria": "Add this role",
    "settings.addingRole": "Adding...",
    "settings.roleInvalid": "Role name must start with a lowercase letter, be 2-32 characters, and use lowercase letters, digits and hyphens only.",
    "settings.modelInvalid": "Model may use letters, digits, dot, underscore, colon and hyphen (max 64).",
    "settings.roleExists": "Role already exists.",
    "settings.roleAdded": "Role added.",
    "settings.roleFailed": "Could not add role",
    "settings.readOnly": "Read-only: roles and limits cannot be changed.",
    "settings.supervisorUnavailable": "Supervisor unavailable; role limits cannot load.",
    "settings.saveLimits": "Save limits",
    "settings.close": "Close",
    "settings.closeAria": "Close settings",
    "event.unknown": "event",
    "add.dialogTitle": "New task",
    "add.title": "Title",
    "add.titleAria": "New task title",
    "add.role": "Role",
    "add.roleAria": "Role for the new task",
    "add.scope": "File scope",
    "add.scopeAria": "File scope for the new task",
    "add.after": "After task ids (comma separated, optional)",
    "add.afterAria": "Tasks that must finish first",
    "add.acceptance": "Acceptance criteria (optional)",
    "add.acceptanceAria": "Acceptance criteria for the new task",
    "add.cancel": "Cancel",
    "add.submit": "Add task",
    "add.submitting": "Adding…",
    "add.required": "A title is required.",
    "prompt.newTitle": "New task title",
    "prompt.role": "Role",
    "prompt.scope": "Scope (comma separated, optional)",
    "prompt.after": "After task ids (comma separated, optional)",
    "prompt.claimAgent": "Claim as agent",
    "prompt.commitSha": "Commit sha (optional)",
    "prompt.failReason": "Failure reason",
    "action.plan": "Set the Queen a goal",
    "menu.open": "More actions and help",
    "help.title": "Menu",
    "help.aria": "Menu",
    "help.close": "close",
    "help.closeAria": "Close the menu",
    "help.readOnly": "The panel started read-only; add --write to show the write-action buttons.",
    "help.uninitialised": "Initialise Hive with the button in the main area before using board actions.",
    "init.repo": "repository",
    "init.title": "This repo hasn't been initialised for Hive.",
    "init.description": "Initialising writes the role files, hooks and task refs this board reads, and turns this session into the swarm: the Queen splits the goal, and the swarm keeps taking tasks until they are done — as long as the DSH process stays up.",
    "init.button": "Initialise Hive",
    "init.buttonAria": "Initialise Hive in this repository",
    "init.busy": "Initialising Hive…",
    "init.readOnly": "Read-only mode cannot initialise; enable writes on the host first.",
    "init.readOnlyAria": "Initialisation is disabled in read-only mode",
    "init.failed": "Initialisation failed",
    "init.output": "stdout",
    "init.noOutput": "(no output)",
    "init.queen": "This session's input now routes to the Queen (it splits tasks, it does not do the work).",
    "init.queenOutput": "Initialisation output",
    "queen.dismiss": "Dismiss",
    "queen.dismissAria": "Close this notice; it does not change Queen mode",
    "help.queen": "Queen mode",
    "help.queenDesc": "Type /queen off in the chat box to leave Queen mode; this session then returns to normal coding mode.",
    "queen.exited": "Queen mode is off",
    "queen.exitSupervisor": "Supervisor queen: {state}",
    "queen.exitSupervisorCleared": "cleared",
    "queen.exitSupervisorStopped": "stopped",
    "queen.exitSupervisorNotCleared": "not cleared",
    "queen.exitInterrupted": "Current turn: {state}",
    "queen.exitInterruptedYes": "interrupted",
    "queen.exitInterruptedNo": "not interrupted",
    "queen.exitInterruptUnsupported": "interrupt not supported",
    "queen.exitMessage": "Stop message: {state}",
    "queen.exitMessageYes": "delivered",
    "queen.exitMessageNo": "not delivered",
    "queen.exitNotices": "Notices: {notices}",
    "queen.status.active": "Queen active",
    "queen.status.inactive": "Queen not active",
    "queen.source.auto": "auto",
    "queen.source.manual": "manual",
    "queen.activeTitle": "Queen mode is active ({source})",
    "queen.inactiveTitle": "The Queen has not taken over this session",
    "queen.offer": "The Queen has not taken over this session.",
    "queen.takeover": "Let the Queen take over",
    "queen.takeoverAria": "Let the Queen take over this session",
    "queen.takeoverBusy": "Taking over...",
    "help.action.freeze": "Pause: only tasks tagged fix can be claimed.",
    "help.action.unfreeze": "Resume: agents can claim pending tasks again.",
    "help.action.add": "New task: create a pending task with a role and file scope.",
    "help.action.plan": "Set the Queen a goal: split a goal into tasks, preview the plan, then write it to the board.",
    "help.action.claim": "Claim: take a pending task for an agent; the claim lasts 5 minutes.",
    "help.action.done": "Done: mark a claimed task complete, optionally with a commit sha.",
    "help.action.fail": "Fail: mark a claimed task failed and record the reason.",
    "help.action.retry": "Retry: put a failed task back in the queue.",
    "help.action.remove": "Delete this task permanently. A claimed task has to be released or reopened first.",
    "plan.dialogTitle": "Set the Queen a goal",
    "plan.dialogAria": "Plan tasks from a goal",
    "plan.goal": "Goal",
    "plan.goalHint": "Describe the outcome; the Queen will split it into tasks.",
    "plan.maxCards": "Max tasks",
    "plan.maxCardsHint": "0 = no limit",
    "plan.preview": "Preview plan",
    "plan.previewAria": "Ask the Queen to draft a task plan without writing it",
    "plan.previewing": "Planning…",
    "plan.write": "Write tasks",
    "plan.writing": "Writing…",
    "plan.writeAria": "Create the previewed tasks on the board",
    "plan.cancel": "Cancel",
    "plan.cancelAria": "Close without writing tasks",
    "plan.close": "close",
    "plan.closeAria": "Close the goal dialog",
    "plan.previewTitle": "Task preview",
    "plan.empty": "Describe a goal, then preview the plan.",
    "plan.emptyResult": "The planner returned no tasks.",
    "plan.raw": "Raw output",
    "plan.role": "role",
    "plan.scope": "scope",
    "plan.deps": "deps",
    "plan.none": "—",
    "plan.goalRequired": "Enter a goal first.",
    "plan.maxInvalid": "Max tasks must be a whole number of 0 or more (0 = no limit).",
    "plan.previewFirst": "Preview the plan before writing tasks.",
    "plan.previewFailed": "Could not read the plan.",
    "plan.applyHint": "The preview is read-only; writing calls plan again with apply=true.",
    "plan.stale": "The goal or max tasks changed; preview the plan again.",
    "plan.error": "Plan failed",
    "confirm.remove": "Delete task \"{title}\" permanently? This cannot be undone.",
    "toast.dismiss": "Dismiss",
    "toast.planWritten": "Tasks written",
    "toast.taskRemoved": "Task deleted",
    "action.busy": "Working…",
    "action.retryNotFailed": "The task is no longer failed; it may have been requeued.",
    "toast.retryQueued": "Task requeued",
    "toast.pickupHint": "The supervisor will pick them up automatically.",
  }),
  zh: Object.freeze({
    "view.label": "蜂群",
    "actions.aria": "看板操作",
    "action.add": "新建任务",
    "action.claim": "认领",
    "action.done": "完成",
    "action.fail": "标记失败",
    "action.freeze": "暂停",
    "action.modeTitle": "切换看板模式",
    "action.remove": "删除任务",
    "action.retry": "重试",
    "action.unfreeze": "恢复",
    "pane.board": "任务看板",
    "pane.events": "事件",
    "board.filtersAria": "按状态筛选",
    "board.more": "更多操作",
    "board.selectTask": "选择任务",
    "retrySelected.mixed": "只能重试失败任务",
    "retrySelected.menu": "重试选中",
    "retrySelected.confirm": "重试选中的 {count} 条失败任务？",
    "retrySelected.empty": "没有选中失败任务。",
    "retrySelected.done": "已重试选中的 {count} 条失败任务。",
    "retrySelected.partial": "已重试 {ok} 条选中的失败任务；{fail} 条重试失败。",
    "board.selectAll": "全选",
    "board.clearSelection": "清除选择",
    "board.deleteSelected": "删除所选",
    "board.deleteConfirm": "删除所选的 {count} 个任务？不可撤销。",
    "board.claimedNoDelete": "进行中的任务不能删除，请先中止或等它完成",
    "batch.skippedClaimed": "{count} 条进行中被跳过",
    "events.selectAll": "全选",
    "events.clearSelection": "清除选择",
    "events.selectionCount": "已选 {count}",
    "events.deleteSelected": "删除所选事件",
    "events.deleteConfirm": "删除所选的 {count} 条事件？不可撤销。",
    "events.pruneBefore": "删除此时间之前的事件",
    "events.pruneCount": "将删除 {time} 之前的 {count} 条事件",
    "events.pruneConfirm": "删除 {time} 之前的 {count} 条事件？不可撤销。",
    "batch.running": "处理中…",
    "batch.summary": "成功 {ok}，失败 {fail}",
    "batch.failed": "批量操作失败",
    "batch.unavailable": "接口不可用({status})",
    "board.loadMore": "加载更多",
    "board.recycled": "已回收更早的 {count} 条",
    "board.reloadLatest": "重新加载",
    "board.loading": "加载中…",
    "board.loadFailed": "加载失败",
    "board.retry": "重试",
    "board.all": "全部",
    "board.showAll": "显示全部任务",
    "board.filterChip": "只看{lane}任务（{count}）",
    "board.emptyFilter": "该状态没有任务。",
    "lane.pending": "待办",
    "lane.claimed": "进行中",
    "lane.done": "已完成",
    "lane.failed": "失败",
    "mode.free": "正常",
    "mode.freeze": "冻结",
    "mode.free.help": "正常：任何人都可以认领任务。",
    "mode.freeze.help": "冻结：只有带 fix 标签的任务能被认领；流水线红时使用。",
    "mode.freeze.banner": "已暂停：只有带 fix 标签的任务能被认领",
    "mode.title": "模式：",
    "stats.cards": "个任务",
    "stats.oldest": "最久待办",
    "stats.duration.justNow": "刚刚",
    "stats.duration.minute": "{count} 分钟",
    "stats.duration.minutes": "{count} 分钟",
    "stats.duration.hour": "{count} 小时",
    "stats.duration.hours": "{count} 小时",
    "stats.duration.day": "{count} 天",
    "stats.duration.days": "{count} 天",
    "stats.byRoleTitle": "按角色：",
    "status.actionFailed": "操作失败",
    "status.disconnected": "连接断开",
    "loading.updating": "更新中",
    "loading.label": "加载中",
    "loading.slow": "正在读取 · 已等 {seconds}s",
    "loading.failed": "读取失败",
    "loading.retry": "重试",
    "loading.tasks": "加载中…",
    "loading.events": "加载中…",
    "loading.retryAria": "重试读取看板",
    "loading.aria": "正在读取看板",
    "card.untitled": "（无标题）",
    "card.noId": "无 ID",
    "card.openAria": "打开任务",
    "card.role": "角色",
    "card.owner": "负责人",
    "drawer.close": "关闭",
    "drawer.closeAria": "关闭详情",
    "drawer.cardAria": "任务",
    "drawer.cardActions": "任务操作",
    "drawer.noActions": "该状态没有可用操作。",
    "drawer.readOnly": "只读：writable=false。",
    "drawer.removeClaimed": "已认领的任务必须先释放或重开才能删除。",
    "drawer.rawJson": "原始 JSON",
    "drawer.lastRun": "最近一次执行",
    "drawer.runningTitle": "正在执行",
    "drawer.resultTitle": "执行结果",
    "drawer.claimedWaiting": "已认领，等待首次心跳",
    "drawer.agent": "智能体 {agent}",
    "drawer.startedAt": "开始 {time}",
    "drawer.elapsed": "已运行 {duration}",
    "drawer.lastHeartbeat": "最后心跳 {time}",
    "drawer.status": "状态 {status}",
    "drawer.duration": "耗时 {duration}",
    "drawer.commit": "提交 {commit}",
    "drawer.files": "涉及文件",
    "drawer.failureReason": "失败原因",
    "drawer.outputTail": "输出尾部",
    "drawer.noOutput": "（无输出）",
    "drawer.scopeTitle": "工作范围",
    "drawer.dependenciesTitle": "依赖关系",
    "drawer.dependenciesHint": "这个任务依赖谁、谁依赖它",
    "drawer.experienceTitle": "经验",
    "drawer.experienceHint": "这个任务读取与写入的共享经验",
    "drawer.experienceRead": "读取 {count} 条",
    "drawer.experienceWritten": "写入 {count} 条",
    "drawer.experienceMore": "+{count} 条",
    "drawer.dependsOn": "依赖",
    "drawer.requiredBy": "被依赖",
    "drawer.scopeHint": "这个任务改动的目录/文件",
    "drawer.scopeMore": "+{count} 项",
    "drawer.runOverlaps": "同时写入",
    "drawer.runLessons": "读取了 {count} 条经验",
    "drawer.runNoLessons": "没有可读取的经验",
    "drawer.noRuns": "还没有执行记录",
    "drawer.copyOutput": "复制输出",
    "drawer.openChat": "打开智能体对话",
    "events.empty": "暂无事件。",
    "events.showAll": "展开全部事件",
    "events.loaded": "已加载 {loaded} / {total}",
    "events.filterAria": "按事件类型筛选",
    "events.filterAll": "全部事件",
    "events.filterOther": "其它",
    "events.actor.legacy": "智能体",
    "events.recycled": "已回收更早的 {count} 条",
    "events.loadFailed": "事件加载失败",
    "events.missed": "事件流存在缺口",
    "events.missedReloaded": "已重新加载最新事件。",
    "events.pageFailed": "更早的事件加载失败",
    "events.retry": "重试",
    "events.details": "详情",
    "events.field.time": "时间",
    "events.field.actor": "谁",
    "events.field.action": "做了什么",
    "events.field.task": "任务",
    "events.field.files": "涉及文件",
    "events.field.resultReason": "结果或原因",
    "events.result.pass": "通过",
    "events.result.reject": "驳回",
    "events.actor.queen": "女王",
    "events.actor.supervisor": "监督器",
    "events.unknown": "其它事件：{kind}",
    "events.taskUnknown": "未知任务",
    "events.taskArchived": "已归档任务",
    "events.say.task_add": "创建了任务《{title}》",
    "events.say.task_claim": "认领了任务《{title}》",
    "events.say.task_done": "完成了任务《{title}》",
    "events.say.task_fail": "任务失败《{title}》",
    "events.say.task_edit": "修改了任务《{title}》",
    "events.say.task_split": "拆分了任务《{title}》",
    "events.say.task_supersede": "废弃了任务《{title}》",
    "events.say.reopen": "重新打开了任务《{title}》",
    "events.say.task_delete": "删除了任务《{title}》",
    "events.say.task_plan": "规划了 {count} 个任务",
    "events.say.commit": "提交了 {count} 个文件（{path}）",
    "events.say.guard": "申报了 {count} 个路径",
    "events.say.lesson": "记录了经验（{scope}）",
    "events.say.arch_pass": "通过了任务《{title}》的评审",
    "events.say.arch_reject": "驳回了任务《{title}》的评审",
    "events.say.arch_detail": "要求修改 {detail}",
    "events.say.intervention": "介入任务《{title}》：{action}",
    "events.say.boundary": "触发了跨仓库边界限制：{tool}",
    "events.say.service_down": "服务停止：{service}",
    "events.say.service_started": "服务启动：{service}",
    "events.say.mode": "切换模式：{mode}",
    "events.say.checkpoint": "进度检查点",
    "events.say.renew": "续期了认领",
    "events.say.overlap": "申报了重叠路径",
    "events.collapse": "收起事件",
    "supervisor.aria": "Supervisor 状态",
    "supervisor.label": "监督器",
    "supervisor.running": "运行中",
    "supervisor.runningCount": "运行中 {count}",
    "supervisor.idle": "空闲",
    "supervisor.backoff": "退避",
    "supervisor.pause": "暂停",
    "supervisor.resume": "恢复",
    "supervisor.pauseAria": "暂停 {repo} 的监督器",
    "supervisor.resumeAria": "恢复 {repo} 的监督器",
    "supervisor.pauseFailed": "暂停监督器失败",
    "supervisor.resumeFailed": "恢复监督器失败",
    "supervisor.paused": "已暂停",
    "supervisor.normal": "正常",
    "supervisor.unresponsive": "未响应",
    "supervisor.noData": "无监督器数据",
    "supervisor.lastCheck": "最近一次检查 {seconds} 秒前",
    "supervisor.lastTick": "最后 tick {seconds} 秒前",
    "supervisor.tooltipRunning": "运行中 {count} 个",
    "supervisor.tooltipQueued": "待办 {count} 个",
    "supervisor.nodes": "{count} 节点",
    "supervisor.nodeOnline": "在线",
    "supervisor.nodeOffline": "离线",
    "supervisor.nodeNoHeartbeat": "无心跳",
    "supervisor.nodeHeartbeat": "最后心跳 {time}",
    "supervisor.nodeTasks": "任务 {count}",
    "supervisor.tooltipError": "最近错误：{error}",
    "supervisor.scopeBlockedTitle": "跨仓库调用被拒绝",
    "supervisor.scopeBlocked": "{tool} 发起跨仓库请求：仓库 {repo}，但本会话只允许操作 {cwd}；该调用已被拒绝。",
    "limits.open": "设置",
    "limits.openAria": "打开智能体并发上限设置",
    "limits.title": "智能体的并发上限",
    "limits.aria": "这个仓库的智能体并发上限",
    "limits.description": "按角色设置并发上限；女王会在这个上限内调度实际运行并发。0 表示暂停该角色。",
    "limits.runtime": "上限 {cap} · 当前 {runtime}",
    "limits.role": "角色",
    "limits.limit": "并发上限",
    "limits.source": "来源",
    "limits.source.config": "配置",
    "limits.source.limits": "limits.json",
    "limits.source.default": "默认",
    "limits.inFlight": "运行",
    "limits.queued": "等待",
    "limits.defaultHint": "0–999，默认 5",
    "limits.limitAria": "{role} 的并发上限",
    "limits.save": "保存",
    "limits.saveAria": "保存 {repo} 的智能体并发上限",
    "limits.saving": "正在保存…",
    "limits.saved": "智能体的并发上限已保存。",
    "limits.noChanges": "没有需要保存的限额改动。",
    "limits.failed": "保存智能体的并发上限失败",
    "limits.invalid": "每个上限都必须是 0–999 的整数。",
    "limits.none": "这个仓库没有角色数据。",
    "limits.close": "关闭",
    "limits.closeAria": "关闭智能体的并发上限设置",
    "limits.removeRoleAria": "删除角色 {name}",
    "limits.removeRoleConfirm": "确定删除角色 {name}？已创建的任务不会删除。",
    "settings.openAria": "打开这个仓库的设置",
    "dialog.closeAria": "关闭",
    "settings.title": "设置",
    "settings.tabOther": "其他",
    "settings.otherTitle": "其他",
    "settings.stealthDesc": "参与别人的仓库时，在本地启用 Hive，不污染上游：用 .git/info/exclude 让 .hive/、AGENTS.md、.claude/settings.local.json 等本地文件不被提交，不修改上游 .gitignore，已跟踪的文件也不做修改。",
    "settings.stealthButton": "一键无痕模式",
    "settings.stealthConfirm": "在当前仓库启用一键无痕模式？将写入 .git/info/exclude，并跳过已跟踪文件。",
    "settings.stealthRunning": "启用中…",
    "settings.stealthDone": "无痕模式已启用。",
    "settings.stealthFailed": "无痕模式启用失败。",
    "settings.stealthExcluded": "已排除（{count}）：{items}",
    "settings.stealthSkipped": "已跳过已跟踪文件（{count}）：{items}",
    "settings.stealthEmpty": "没有需要排除或跳过的文件。",
    "settings.gcButton": "归档已完结任务",
    "settings.gcConfirm": "将归档 {days} 天前已完结的任务并压缩旧事件，保留最近 4MB；运行中/已认领的任务不会被动。",
    "settings.gcRunning": "归档中…",
    "settings.gcDone": "归档完成。",
    "settings.gcFailed": "归档已完结任务失败。",
    "settings.gcClaimed": "运行中或已认领的任务不能归档，请等待它们完成后再试。",
    "settings.gcArchivedTasks": "已归档任务：{count}",
    "settings.gcArchivedEvents": "已压缩事件：{count} 字节",
    "settings.gcEmpty": "没有需要归档的已完结任务。",
    "settings.watchesTitle": "跨仓订阅",
    "settings.watchesEmpty": "暂无跨仓订阅。",
    "settings.watchesName": "名称",
    "settings.watchesRepo": "仓库",
    "settings.watchesRef": "分支",
    "settings.watchesPaths": "路径",
    "settings.watchesCreateTasks": "自动建任务",
    "settings.watchesAdd": "添加订阅",
    "settings.watchesRemove": "删除",
    "settings.watchesLastCheck": "最近检查",
    "settings.watchesLastChange": "最近变更",
    "settings.watchesError": "错误",
    "settings.watchesRemoveConfirm": "删除订阅 {name}？",
    "settings.watchesInvalid": "名称和仓库不能为空。",
    "settings.watchesAddFailed": "添加订阅失败。",
    "settings.watchesRemoveFailed": "删除订阅失败。",
    "settings.watchesAdded": "订阅已添加。",
    "settings.watchesRemoved": "订阅已删除。",
    "settings.watchesCreateYes": "是",
    "settings.watchesCreateNo": "否",
    "settings.gcResultAria": "归档结果",
    "settings.stealthResultAria": "无痕模式结果",
    "settings.tabLimits": "并发上限",
    "settings.tabRole": "添加角色",
    "settings.tabsAria": "设置分区",
    "settings.aria": "这个仓库的设置",
    "settings.addRole": "新增角色",
    "settings.roleName": "角色名",
    "settings.roleNameHint": "以小写字母开头，2–32 个字符，只能包含小写字母、数字和连字符",
    "settings.roleNameAria": "新角色名",
    "settings.roleNameExample": "例如 reviewer",
    "settings.roleDescription": "职责描述",
    "settings.roleDescriptionAria": "新角色的职责描述（可空）",
    "settings.roleDescriptionHint": "会写进 .hive/roles/<name>.md，agent 开工时读它",
    "settings.roleDescriptionMax": "可空，最多 2000 字",
    "settings.descriptionTooLong": "职责描述不能超过 2000 字。",
    "settings.adapter": "适配器",
    "settings.adapterAria": "新角色的适配器",
    "settings.model": "模型",
    "settings.modelOptional": "可空",
    "settings.modelAria": "新角色的可选模型",
    "settings.addRoleButton": "新增角色",
    "settings.addRoleAria": "新增这个角色",
    "settings.addingRole": "正在新增…",
    "settings.roleInvalid": "角色名必须以小写字母开头，2–32 个字符，只能包含小写字母、数字和连字符。",
    "settings.modelInvalid": "模型只能包含字母、数字、点、下划线、冒号和连字符，最长 64 位。",
    "settings.roleExists": "角色已存在。",
    "settings.roleAdded": "角色已新增。",
    "settings.roleFailed": "新增角色失败",
    "settings.readOnly": "只读模式：无法修改角色和限额。",
    "settings.supervisorUnavailable": "取不到 supervisor，无法读取角色限额。",
    "settings.saveLimits": "保存限额",
    "settings.close": "关闭",
    "settings.closeAria": "关闭设置",
    "event.unknown": "事件",
    "add.dialogTitle": "新建任务",
    "add.title": "标题",
    "add.titleAria": "新任务标题",
    "add.role": "角色",
    "add.roleAria": "新任务角色",
    "add.scope": "文件范围",
    "add.scopeAria": "新任务的文件范围",
    "add.after": "依赖任务（任务 ID，逗号分隔，可选）",
    "add.afterAria": "需要先完成的任务",
    "add.acceptance": "验收标准（可选）",
    "add.acceptanceAria": "新任务的验收标准",
    "add.cancel": "取消",
    "add.submit": "新建任务",
    "add.submitting": "正在新建…",
    "add.required": "标题不能为空。",
    "prompt.newTitle": "新任务标题",
    "prompt.role": "角色",
    "prompt.scope": "范围（逗号分隔，可选）",
    "prompt.after": "排在哪些任务之后（任务 ID，逗号分隔，可选）",
    "prompt.claimAgent": "以哪个智能体认领",
    "prompt.commitSha": "提交 SHA（可选）",
    "prompt.failReason": "失败原因",
    "action.plan": "给女王设目标",
    "menu.open": "更多操作与说明",
    "help.title": "菜单",
    "help.aria": "菜单",
    "help.close": "关闭",
    "help.closeAria": "关闭菜单",
    "help.readOnly": "面板以只读启动，加 --write 才有写操作按钮。",
    "help.uninitialised": "请先用主区的按钮初始化 Hive，再使用看板操作。",
    "init.repo": "仓库",
    "init.title": "这个仓库还没初始化 Hive。",
    "init.description": "初始化后，这块看板才能读数据，同时进入蜂群模式：Hive 会写入角色文件、hooks 和任务引用，女王分解任务；只要 DSH 进程不退出，蜂群会一直执行任务直到完成。",
    "init.button": "初始化 Hive",
    "init.buttonAria": "在这个仓库初始化 Hive",
    "init.busy": "正在初始化 Hive…",
    "init.readOnly": "只读模式无法初始化；请先在宿主开启写权限。",
    "init.readOnlyAria": "只读模式下不能初始化",
    "init.failed": "初始化失败",
    "init.output": "标准输出",
    "init.noOutput": "（无输出）",
    "init.queen": "本会话输入框已接入女王模式（女王只拆解任务，不亲自干活）。",
    "init.queenOutput": "初始化输出",
    "queen.dismiss": "关闭提示",
    "queen.dismissAria": "关闭提示，不影响女王状态",
    "help.queen": "女王模式",
    "help.queenDesc": "在对话框输入 /queen off 退出女王模式，退出后本会话恢复普通编码模式。",
    "queen.exited": "女王模式已关闭",
    "queen.exitSupervisor": "监督器女王：{state}",
    "queen.exitSupervisorCleared": "已注销",
    "queen.exitSupervisorStopped": "已停止投递",
    "queen.exitSupervisorNotCleared": "未注销",
    "queen.exitInterrupted": "当前回合：{state}",
    "queen.exitInterruptedYes": "已中断",
    "queen.exitInterruptedNo": "未中断",
    "queen.exitInterruptUnsupported": "宿主不支持中断",
    "queen.exitMessage": "停止消息：{state}",
    "queen.exitMessageYes": "已送达",
    "queen.exitMessageNo": "未送达",
    "queen.exitNotices": "提示：{notices}",
    "queen.status.active": "女王已接管",
    "queen.status.inactive": "女王未接管",
    "queen.source.auto": "自动",
    "queen.source.manual": "手动",
    "queen.activeTitle": "女王模式已接管（{source}）",
    "queen.inactiveTitle": "女王尚未接管本会话",
    "queen.offer": "女王尚未接管本会话。",
    "queen.takeover": "让女王接管",
    "queen.takeoverAria": "让女王接管本会话",
    "queen.takeoverBusy": "正在接管…",
    "help.action.freeze": "暂停：只有带 fix 标签的任务能被认领。",
    "help.action.unfreeze": "恢复：恢复认领，智能体可以继续接取待办任务。",
    "help.action.add": "新建任务：添加一条带角色和文件范围的待办任务。",
    "help.action.plan": "给女王设目标：让女王把目标拆成任务计划，预览后再写入看板。",
    "help.action.claim": "认领：以某个智能体的名义接取一条待办任务，认领有效期 5 分钟。",
    "help.action.done": "完成：把已认领的任务标为完成，可选填写提交 SHA。",
    "help.action.fail": "标记失败：把已认领的任务标为失败，并写明原因。",
    "help.action.retry": "重试：把失败或受阻的任务放回队列。",
    "help.action.remove": "永久删除这张任务；已认领的任务需要先释放或重开。",
    "plan.dialogTitle": "给女王设目标",
    "plan.dialogAria": "按目标规划任务",
    "plan.goal": "目标",
    "plan.goalHint": "描述想达成的结果，女王会把它拆成任务。",
    "plan.maxCards": "最大任务数",
    "plan.maxCardsHint": "0 = 不限",
    "plan.preview": "预览计划",
    "plan.previewAria": "让女王先给出任务计划，不写入看板",
    "plan.previewing": "规划中…",
    "plan.write": "写入任务",
    "plan.writing": "写入中…",
    "plan.writeAria": "把预览中的任务写入看板",
    "plan.cancel": "取消",
    "plan.cancelAria": "关闭对话框，不写入任务",
    "plan.close": "关闭",
    "plan.closeAria": "关闭目标对话框",
    "plan.previewTitle": "任务预览",
    "plan.empty": "先填写目标，再预览计划。",
    "plan.emptyResult": "规划器没有返回任务。",
    "plan.raw": "原始输出",
    "plan.role": "角色",
    "plan.scope": "范围",
    "plan.deps": "依赖",
    "plan.none": "—",
    "plan.goalRequired": "请先填写目标。",
    "plan.maxInvalid": "最大任务数必须是 0 或更大的整数。",
    "plan.previewFirst": "请先预览计划，再写入任务。",
    "plan.previewFailed": "无法解析计划。",
    "plan.applyHint": "预览不会写入；写入时会带 apply=true 再调用一次 plan。",
    "plan.stale": "目标或最大任务数已修改，请重新预览计划。",
    "plan.error": "计划失败",
    "confirm.remove": "确定永久删除任务「{title}」？此操作不可撤销。",
    "toast.dismiss": "关闭",
    "toast.planWritten": "任务已写入",
    "toast.taskRemoved": "任务已删除",
    "action.busy": "处理中…",
    "action.retryNotFailed": "任务已不在失败状态，可能已被重新派发",
    "toast.retryQueued": "已重新入队",
    "toast.pickupHint": "supervisor 会自动接任务。",
  }),
});

/** Alias kept for hosts that expect the plural name. */
export const locales = messages;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function asString(value) {
  if (value === null || value === undefined) return "";
  return typeof value === "string" ? value : String(value);
}

function asCount(value, fallback = 0) {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function normalizeScope(scope) {
  if (Array.isArray(scope)) {
    return scope
      .filter((item) => item !== null && item !== undefined && String(item).trim() !== "")
      .map((item) => String(item).trim());
  }
  if (typeof scope === "string") {
    return scope.split(",").map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

/**
 * Normalize the optional `overlaps` announcements of a run record: other agents
 * have declared they are writing the same paths too. An entry without a
 * non-empty agent is dropped; a missing or malformed list is empty, so the
 * drawer renders no overlap row.
 * @param {unknown} value
 * @returns {Array<{key:string,agent:string,task:string,expiresAt:string}>}
 */
function normalizeOverlaps(value) {
  const overlaps = [];
  for (const entry of asArray(value)) {
    if (!isRecord(entry)) continue;
    const agent = asString(entry.agent);
    if (agent.trim() === "") continue;
    overlaps.push({
      key: asString(entry.key),
      agent,
      task: asString(entry.task),
      expiresAt: asString(entry.expiresAt),
    });
  }
  return overlaps;
}

/**
 * Normalize the optional `lessons` recall summary of a run record. A missing
 * or malformed record is null; a count-only, scopes-only or error-only record
 * survives so the drawer can still render its "no lessons" line.
 * @param {unknown} value
 * @returns {null|{count:number,scopes:string[],error?:string}}
 */
function normalizeLessons(value) {
  if (!isRecord(value)) return null;
  const lessons = {
    count: asCount(value.count, 0),
    scopes: asArray(value.scopes)
      .map((scope) => asString(scope))
      .filter((scope) => scope.trim() !== ""),
  };
  const error = asString(value.error);
  if (error !== "") lessons.error = error;
  return lessons;
}

/**
 * Normalize `lastRun` (written by hive-runner to .hive/runs/<cardId>.json).
 * A missing record is null; a malformed one is dropped instead of leaking
 * half-parsed values into the drawer.
 * @param {unknown} value
 * @returns {null|{agent:string,startedAt:string,endedAt:string,status:string,commit:string,exitCode:number|null,sessionId:string,output:string,overlaps:Array<{key:string,agent:string,task:string,expiresAt:string}>,lessons:null|{count:number,scopes:string[],error?:string}}}
 */
function normalizeLastRun(value) {
  if (!isRecord(value)) return null;
  const status = asString(value.status);
  if (status !== "done" && status !== "failed" && status !== "running") return null;
  return {
    agent: asString(value.agent),
    startedAt: asString(value.startedAt),
    endedAt: asString(value.endedAt),
    status,
    commit: asString(value.commit),
    lastHeartbeat: asString(value.lastHeartbeat || value.heartbeat || value.lastOutputAt || value.updatedAt),
    reason: asString(value.reason || value.failureReason || value.error),
    exitCode: typeof value.exitCode === "number" && Number.isFinite(value.exitCode) ? value.exitCode : null,
    // Hive-runner records the worker activation's Session id; a host that can
    // navigate can open that conversation, an older record simply has none.
    sessionId: asString(value.sessionId),
    output: asString(value.output),
    // Consensus announcements from the other writers of these paths.
    overlaps: normalizeOverlaps(value.overlaps),
    // Memory recall summary: how many lessons the worker read before its run.
    lessons: normalizeLessons(value.lessons),
  };
}

function normalizeExperienceItem(value) {
  if (typeof value === "string") {
    const scope = value.trim();
    return scope ? { scope, text: "" } : null;
  }
  if (!isRecord(value)) return null;
  const scope = asString(value.scope || value.path || value.key || value.file);
  const text = asString(value.text || value.summary || value.lesson || value.title);
  if (!scope && !text) return null;
  return { scope, text };
}

function normalizeExperienceSide(value, fallbackCount, fallbackItems) {
  let count = asCount(fallbackCount, 0);
  let items = Array.isArray(fallbackItems) ? fallbackItems : [];
  if (typeof value === "number" && Number.isFinite(value)) count = value;
  else if (Array.isArray(value)) {
    items = value;
    count = value.length;
  } else if (isRecord(value)) {
    count = asCount(value.count, count);
    const rawItems = value.items || value.list || value.lessons || value.entries;
    if (Array.isArray(rawItems)) items = rawItems;
  }
  const normalized = items
    .map(normalizeExperienceItem)
    .filter(Boolean);
  if (count === 0 && normalized.length > 0) count = normalized.length;
  return { count, items: normalized };
}

function normalizeExperience(task) {
  const source = isRecord(task && task.experience) ? task.experience : {};
  const lessons = isRecord(task && task.lessons) ? task.lessons : {};
  const runLessons =
    isRecord(task) && isRecord(task.lastRun) && isRecord(task.lastRun.lessons)
      ? task.lastRun.lessons
      : {};
  const readSource = source.read !== undefined ? source.read : lessons.read !== undefined ? lessons.read : undefined;
  const writeSource =
    source.written !== undefined
      ? source.written
      : source.write !== undefined
        ? source.write
        : lessons.written !== undefined
          ? lessons.written
          : lessons.write !== undefined
            ? lessons.write
            : undefined;
  const read = normalizeExperienceSide(
    readSource,
    asCount(source.readCount, asCount(lessons.readCount, asCount(lessons.count, asCount(runLessons.count, 0)))),
    Array.isArray(lessons.items) ? lessons.items : [],
  );
  const written = normalizeExperienceSide(
    writeSource,
    asCount(
      source.writtenCount,
      asCount(source.writeCount, asCount(lessons.writtenCount, asCount(lessons.writeCount, 0))),
    ),
    Array.isArray(lessons.writtenItems) ? lessons.writtenItems : [],
  );
  return { read, written };
}

function normalizeCard(task) {
  return {
    id: asString(task.id),
    title: asString(task.title),
    state: asString(task.state),
    role: asString(task.role),
    owner: asString(task.owner),
    scope: normalizeScope(task.scope),
    after: Array.isArray(task.after) ? task.after.map((id) => asString(id)).filter(Boolean) : [],
    reason: asString(task.reason),
    stateChangedAt: asString(task.stateChangedAt),
    createdAt: asString(task.createdAt),
    updatedAt: asString(task.updatedAt),
    experience: normalizeExperience(task),
    lastRun: normalizeLastRun(task.lastRun),
  };
}

function eventTime(event) {
  const value = event ? event.ts : null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return 0;
    const parsed = Date.parse(text);
    if (Number.isFinite(parsed)) return parsed;
    const numeric = Number(text);
    if (Number.isFinite(numeric)) return numeric;
  }
  return 0;
}

function normalizeStats(stats, tasks) {
  const source = isRecord(stats) ? stats : {};

  let total = asCount(source.total, Number.NaN);
  if (!Number.isFinite(total)) total = tasks.length;

  let byState;
  if (isRecord(source.byState)) {
    byState = {};
    for (const [key, value] of Object.entries(source.byState)) {
      byState[key] = asCount(value, 0);
    }
  } else {
    byState = {};
    for (const state of LANE_ORDER) byState[state] = 0;
    for (const task of tasks) {
      const state = asString(task.state);
      if (!state) continue;
      byState[state] = (byState[state] || 0) + 1;
    }
  }

  let byRole;
  if (isRecord(source.byRole)) {
    byRole = {};
    for (const [key, value] of Object.entries(source.byRole)) {
      byRole[key] = asCount(value, 0);
    }
  } else {
    byRole = {};
    for (const task of tasks) {
      const role = asString(task.role);
      if (!role) continue;
      byRole[role] = (byRole[role] || 0) + 1;
    }
  }

  let oldestPending = null;
  const rawOldest = source.oldestPending;
  if (isRecord(rawOldest)) {
    const id =
      typeof rawOldest.id === "string" || typeof rawOldest.id === "number" ? String(rawOldest.id) : "";
    const createdValue =
      rawOldest.createdAt !== undefined && rawOldest.createdAt !== null
        ? rawOldest.createdAt
        : rawOldest.created !== undefined && rawOldest.created !== null
          ? rawOldest.created
          : rawOldest.at;
    const createdAt =
      typeof createdValue === "string" || typeof createdValue === "number" ? String(createdValue) : "";
    if (id || createdAt) oldestPending = { id, createdAt };
  } else if (typeof rawOldest === "string" || typeof rawOldest === "number") {
    const text = String(rawOldest);
    if (text) {
      oldestPending = parseDate(text) ? { id: "", createdAt: text } : { id: text, createdAt: "" };
    }
  }

  return { total, byState, byRole, oldestPending };
}

function normalizeEventKinds(value) {
  const rows = [];
  for (const entry of asArray(value)) {
    if (!isRecord(entry)) continue;
    const kind = asString(entry.kind);
    if (!kind) continue;
    rows.push({ kind, count: asCount(entry.count, 0) });
  }
  return rows;
}

function normalizeEvents(events) {
  const decorated = [];
  const list = asArray(events);
  for (let index = 0; index < list.length; index += 1) {
    const event = list[index];
    if (!isRecord(event)) continue;
    decorated.push({ event, index, time: eventTime(event) });
  }
  decorated.sort((left, right) => right.time - left.time || left.index - right.index);
  return decorated.slice(0, MAX_EVENTS).map(({ event }) => ({
    ts: asString(event.ts),
    kind: asString(event.kind),
    task: asString(event.task),
    actor: asString(event.actor),
    key: asString(event.key),
    raw: event,
  }));
}

function actionsForState(state, writable) {
  if (!writable) return [];
  const names = CARD_ACTIONS[asString(state)] || [];
  return names.map((name) => ({ name, ...ACTION_META[name] }));
}

function modeAction(mode) {
  const nextMode = mode === "freeze" ? "free" : "freeze";
  const meta = mode === "freeze" ? ACTION_META.unfreeze : ACTION_META.freeze;
  return { name: "mode", ...meta, body: { mode: nextMode, reason: "panel" } };
}

function toolbarActions(writable, mode) {
  if (!writable) return [];
  return [
    { name: "add", ...ACTION_META.add },
    { name: "plan", ...ACTION_META.plan },
    modeAction(mode),
  ];
}

/**
 * Build a plain, testable view model from a hive-panel snapshot.
 *
 * @param {object} snapshot
 * @returns {{
 *   at: string, repo: string, mode: string, initialised: boolean, writable: boolean,
 *   queen: {active:boolean, source:"auto"|"manual"|null, repo:string}|null,
 *   roles: {list:Array<{name:string,adapter:string|null,model:string|null,prompt:string|null,promptExists:boolean,limit:number|null}>, limits:Record<string,number>, error:string|null},
 *   lanes: Record<string, Array<{id:string,title:string,role:string,owner:string,scope:string[],reason:string}>>,
 *   laneOrder: string[],
 *   stats: {total:number, byState:Record<string,number>, byRole:Record<string,number>, oldestPending:{id:string,createdAt:string}|null},
 *   events: Array<{ts:string,kind:string,task:string,actor:string}>,
 *   actions: Array<{name:string,labelKey:string,body?:object}>
 * }}
 */
export function renderModel(snapshot) {
  const source = isRecord(snapshot) ? snapshot : {};
  const tasks = asArray(source.tasks).filter(isRecord);

  const lanes = {};
  for (const state of LANE_ORDER) lanes[state] = [];
  for (const task of tasks) {
    const state = asString(task.state);
    if (Object.prototype.hasOwnProperty.call(lanes, state)) {
      lanes[state].push(normalizeCard(task));
    }
  }

  const rawMode = source.mode;
  const mode =
    typeof rawMode === "string"
      ? rawMode
      : isRecord(rawMode) && typeof rawMode.mode === "string"
        ? rawMode.mode
        : "free";
  const writable = source.writable === true;
  const initialised = source.initialised !== false;
  const rawQueen = isRecord(source.queen) ? source.queen : null;
  const queenActive = rawQueen !== null && rawQueen.active === true;
  const rawExit = rawQueen && !queenActive && isRecord(rawQueen.exit) ? rawQueen.exit : null;
  const queenExit = rawExit === null
    ? null
    : {
        at: asString(rawExit.at),
        supervisor: isRecord(rawExit.supervisor)
          ? {
              cleared: rawExit.supervisor.cleared === true,
              method: asString(rawExit.supervisor.method),
              stoppedDelivery: rawExit.supervisor.stoppedDelivery === true,
              error: asString(rawExit.supervisor.error) || null,
            }
          : null,
        interrupted: rawExit.interrupted === true,
        interruptSupported: rawExit.interruptSupported !== false,
        messageDelivered: rawExit.messageDelivered === true,
        notices: Array.isArray(rawExit.notices) ? rawExit.notices.map(asString).filter(Boolean) : [],
      };
  const queen =
    rawQueen === null
      ? null
      : {
          active: queenActive,
          source:
            queenActive && (rawQueen.source === "auto" || rawQueen.source === "manual")
              ? rawQueen.source
              : null,
          repo: typeof rawQueen.repo === "string" ? rawQueen.repo : "",
          exit: queenExit,
        };
  const rawRoles = isRecord(source.roles) ? source.roles : null;
  const rolesLimits = {};
  if (rawRoles && isRecord(rawRoles.limits)) {
    for (const [name, value] of Object.entries(rawRoles.limits)) {
      const number = Number(value);
      if (name && Number.isFinite(number)) rolesLimits[name] = number;
    }
  }
  const roles = {
    list:
      rawRoles && Array.isArray(rawRoles.list)
        ? rawRoles.list
            .filter(isRecord)
            .map((entry) => ({
              name: asString(entry.name),
              adapter: typeof entry.adapter === "string" ? entry.adapter : null,
              model: typeof entry.model === "string" ? entry.model : null,
              prompt: typeof entry.prompt === "string" ? entry.prompt : null,
              promptExists: entry.promptExists === true,
              limit: typeof entry.limit === "number" && Number.isFinite(entry.limit) ? entry.limit : null,
              source: normalizeLimitSource(entry.source || entry.limitSource || entry.limit_source),
            }))
            .filter((entry) => entry.name)
        : [],
    limits: rolesLimits,
    error: rawRoles ? asString(rawRoles.error) || null : null,
  };

  const rawLanePages = isRecord(source.lanePages) ? source.lanePages : null;
  const lanePages = {};
  for (const state of LANE_ORDER) {
    const rows = lanes[state];
    const raw = rawLanePages && isRecord(rawLanePages[state]) ? rawLanePages[state] : null;
    const total = raw ? asCount(raw.total, rows.length) : rows.length;
    const cursor = raw && raw.cursor !== undefined && raw.cursor !== null ? String(raw.cursor) : "";
    lanePages[state] = {
      loaded: rows.length,
      total,
      cursor,
      hasMore: raw ? raw.hasMore === true || rows.length < total : false,
    };
  }

  return {
    at: asString(source.at),
    repo: asString(source.repo),
    mode,
    initialised,
    queen,
    roles,
    writable,
    lanes,
    laneOrder: [...LANE_ORDER],
    lanePages,
    taskList: tasks.map(normalizeCard),
    stats: normalizeStats(source.stats, tasks),
    // A board read that failed is not the same as an idle swarm: keep the
    // diagnostic so the agents strip can show it instead of "no agents".
    events: normalizeEvents(source.events),
    eventTotal: asCount(source.eventTotal, normalizeEvents(source.events).length),
    eventKinds: normalizeEventKinds(source.eventKinds),
    actions: initialised ? toolbarActions(writable, mode) : [],
  };
}

function supervisorCount(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (Array.isArray(value)) return value.length;
  if (typeof value === "boolean") return value ? null : 0;
  return null;
}

function supervisorNumber(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  if (Array.isArray(value)) return value.length;
  if (typeof value === "boolean") return value ? null : 0;
  return null;
}

function normalizeLimitSource(value) {
  const text = asString(value).trim().toLowerCase();
  if (text === "limits" || text === "limits.json") return "limits";
  if (text === "config") return "config";
  if (text === "default") return "default";
  return null;
}

function normalizeSupervisorRoles(source) {
  if (!isRecord(source)) return [];
  const rows = new Map();
  const ensure = (role) => {
    const name = asString(role).trim();
    if (!name) return null;
    if (!rows.has(name)) rows.set(name, { role: name, limit: null, runtime: null, live: null, inFlight: null, queued: null, source: null });
    return rows.get(name);
  };
  const setLimit = (role, value) => {
    const row = ensure(role);
    const number = supervisorNumber(value);
    if (row && number !== null) row.limit = number;
  };
  const setCount = (role, field, value) => {
    const row = ensure(role);
    const number = supervisorNumber(value);
    if (row && number !== null) row[field] = number;
  };
  const applyEntry = (raw, fallbackRole) => {
    if (typeof raw === "number" || typeof raw === "string") {
      setLimit(fallbackRole, raw);
      return;
    }
    if (!isRecord(raw)) return;
    const role = asString(raw.role || raw.name || raw.key || raw.id || fallbackRole);
    const row = ensure(role);
    if (!row) return;
    const declaredSource = normalizeLimitSource(raw.source || raw.limitSource || raw.limit_source);
    if (declaredSource !== null) row.source = declaredSource;
    const runtime = supervisorNumber(raw.runtime ?? raw.runtimeConcurrency ?? raw.currentConcurrency);
    if (runtime !== null) row.runtime = runtime;
    for (const field of ["limit", "max", "concurrency", "concurrencyLimit", "maxConcurrency", "max_concurrency", "concurrency_limit", "maxInFlight", "max_in_flight", "cap", "capacity", "value", "n"]) {
      if (supervisorNumber(raw[field]) !== null) {
        row.limit = supervisorNumber(raw[field]);
        break;
      }
    }
    for (const field of ["inFlight", "inflight", "in_flight", "inFlightCount", "running", "running_count", "active", "active_count", "current", "now", "inProgress", "busy"]) {
      if (supervisorNumber(raw[field]) !== null) {
        row.inFlight = supervisorNumber(raw[field]);
        break;
      }
    }
    for (const field of ["live", "liveCount", "live_count", "workers", "workerCount"]) {
      if (supervisorNumber(raw[field]) !== null) {
        row.live = supervisorNumber(raw[field]);
        break;
      }
    }
    for (const field of ["queued", "queue", "queued_count", "pending", "pending_count", "waiting", "waiting_count", "backlog"]) {
      if (supervisorNumber(raw[field]) !== null) {
        row.queued = supervisorNumber(raw[field]);
        break;
      }
    }
    if (row.inFlight === null && supervisorNumber(raw.count) !== null) row.inFlight = supervisorNumber(raw.count);
  };
  const applyMap = (value, mode) => {
    if (!isRecord(value)) return;
    for (const [role, raw] of Object.entries(value)) {
      if (mode === "limit") {
        if (supervisorNumber(raw) !== null) setLimit(role, raw);
        else if (isRecord(raw)) applyEntry({ role, ...raw }, role);
      } else if (mode === "entry") {
        if (typeof raw === "number" || typeof raw === "string") setLimit(role, raw);
        else if (isRecord(raw)) applyEntry({ role, ...raw }, role);
      } else {
        if (supervisorNumber(raw) !== null) setCount(role, mode, raw);
        else if (isRecord(raw)) {
          const number = supervisorNumber(raw.count ?? raw.n ?? raw.value ?? raw.running ?? raw.active ?? raw.inFlight ?? raw.queued);
          if (number !== null) setCount(role, mode, number);
          else applyEntry({ role, ...raw }, role);
        }
      }
    }
  };

  const structuredLimits = isRecord(source.limits)
    && (isRecord(source.limits.base) || isRecord(source.limits.effective) || isRecord(source.limits.override))
    ? source.limits
    : null;
  if (structuredLimits) {
    applyMap(structuredLimits.effective ?? structuredLimits.base, "limit");
  } else {
    for (const key of ["roleLimits", "limits", "caps", "roleCaps", "concurrencyLimits"]) {
      if (Array.isArray(source[key])) for (const raw of source[key]) applyEntry(raw);
      else applyMap(source[key], "limit");
    }
  }
  if (Array.isArray(source.roles)) for (const raw of source.roles) applyEntry(raw);
  else applyMap(source.roles, "entry");
  for (const key of ["runtime", "runtimes", "runtimeConcurrency", "currentConcurrency"]) {
    if (Array.isArray(source[key])) for (const raw of source[key]) applyEntry(raw);
    else applyMap(source[key], "runtime");
  }
  if (structuredLimits && isRecord(structuredLimits.runtime)) applyMap(structuredLimits.runtime, "runtime");
  if (Array.isArray(source.bees)) for (const raw of source.bees) applyEntry(raw);
  else applyMap(source.bees, "entry");
  for (const key of ["roleStats", "roleDetails", "rolesStats", "byRole", "roleCounts"]) {
    if (Array.isArray(source[key])) for (const raw of source[key]) applyEntry(raw);
    else applyMap(source[key], "entry");
  }
  for (const key of ["inFlight", "inflight", "active", "running", "inFlightByRole", "runningByRole", "activeByRole"]) {
    applyMap(source[key], "inFlight");
  }
  for (const key of ["queued", "queue", "pending", "queuedByRole", "pendingByRole", "roleQueues", "backlog"]) {
    applyMap(source[key], "queued");
  }
  if (isRecord(source.concurrency)) applyMap(source.concurrency, "limit");

  return [...rows.values()].sort((left, right) => left.role.localeCompare(right.role));
}

function supervisorMapEntries(value) {
  if (!isRecord(value)) return [];
  const entries = Object.entries(value);
  if (entries.length === 0) return [];
  const allValues = entries.every(([, entry]) => typeof entry === "string" || isRecord(entry));
  const pathKeys = entries.some(([key]) => key.includes("/") || key.includes("\\") || key.includes(":"));
  if (!allValues || !pathKeys) return [];
  return entries.map(([repo, entry]) => (isRecord(entry) ? { repo, ...entry } : { repo, state: entry }));
}

function supervisorEntriesFrom(payload, depth = 0) {
  if (Array.isArray(payload)) return payload;
  if (!isRecord(payload)) return [];
  if (payload.repo || payload.path || payload.cwd || payload.directory) return [payload];
  for (const key of ["repos", "repositories", "supervisors", "workers", "items", "list", "data", "result", "status"]) {
    if (!Object.prototype.hasOwnProperty.call(payload, key)) continue;
    const value = payload[key];
    if (Array.isArray(value)) return value;
    if (isRecord(value)) {
      if (value.repo || value.path || value.cwd) return [value];
      const mapped = supervisorMapEntries(value);
      if (mapped.length > 0) return mapped;
      if (depth < 3) {
        const nested = supervisorEntriesFrom(value, depth + 1);
        if (nested.length > 0) return nested;
      }
    }
  }
  const mapped = supervisorMapEntries(payload);
  if (mapped.length > 0) return mapped;
  if (payload.state || payload.status || payload.mode || payload.paused || payload.running) return [payload];
  return [];
}

/** Normalize the supervisor status endpoint into per-repository rows. */
function normalizeSupervisorWorkers(source) {
  const raw = source && Array.isArray(source.workers) ? source.workers : [];
  const rows = [];
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const cardId = asString(entry.cardId || entry.card || entry.task || entry.id);
    if (!cardId) continue;
    rows.push({
      cardId,
      role: asString(entry.role),
      agent: asString(entry.agent || entry.adapter),
      agentName: asString(entry.agentName || entry.agent_name || entry.name),
      sessionId: asString(entry.sessionId || entry.session_id),
      startedAt: asString(entry.startedAt || entry.started_at),
      lastOutputAt: asString(entry.lastOutputAt || entry.last_output_at),
    });
  }
  return rows;
}

function supervisorTopTick(payload) {
  const candidates = [payload];
  for (const key of ["data", "result", "status", "supervisor"]) {
    if (isRecord(payload) && isRecord(payload[key])) candidates.push(payload[key]);
  }
  for (const source of candidates) {
    if (!isRecord(source)) continue;
    const tick = asString(source.lastTickAt || source.last_tick_at);
    if (tick) return tick;
  }
  return "";
}

function supervisorHeartbeatAt(rows) {
  if (!Array.isArray(rows)) return null;
  const top = parseDate(rows.lastTickAt);
  if (top) return top;
  let latest = null;
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const check = parseDate(row.lastCheckAt);
    if (check && (latest === null || check.getTime() > latest.getTime())) latest = check;
  }
  return latest;
}

function normalizeSupervisorPeer(raw, fallbackName = "") {
  if (typeof raw === "string") {
    return { name: raw || fallbackName, online: false, lastHeartbeat: "", tasks: null };
  }
  if (!isRecord(raw)) return null;
  const name = asString(raw.name || raw.id || raw.node || raw.host || raw.address || fallbackName);
  if (!name) return null;
  const explicit = raw.online ?? raw.connected ?? raw.healthy ?? raw.alive;
  const rawStatus = asString(raw.status || raw.state).toLowerCase();
  let online;
  if (explicit === true) online = true;
  else if (explicit === false) online = false;
  else if (/offline|down|unreach|disconnect|dead|fail/.test(rawStatus)) online = false;
  else online = /online|up|alive|healthy|connected|ok|ready/.test(rawStatus);
  const lastHeartbeat = asString(
    raw.lastHeartbeat || raw.last_heartbeat || raw.heartbeatAt || raw.heartbeat_at ||
    raw.lastSeenAt || raw.last_seen_at || raw.heartbeat || raw.at,
  );
  const tasks = supervisorNumber(
    raw.tasks ?? raw.taskCount ?? raw.task_count ?? raw.running ?? raw.active ?? raw.inflight ?? raw.inFlight,
  );
  return { name, online, lastHeartbeat, tasks };
}

function normalizeSupervisorPeers(payload) {
  if (!isRecord(payload)) return [];
  const raw = payload.peers;
  const list = [];
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      const peer = normalizeSupervisorPeer(entry);
      if (peer) list.push(peer);
    }
  } else if (isRecord(raw)) {
    if (raw.name || raw.id || raw.online !== undefined || raw.status !== undefined) {
      const peer = normalizeSupervisorPeer(raw);
      if (peer) list.push(peer);
    } else {
      for (const [name, entry] of Object.entries(raw)) {
        const peer = normalizeSupervisorPeer(entry, name);
        if (peer) list.push(peer);
      }
    }
  }
  return list;
}

function normalizeSupervisorNode(payload) {
  if (!isRecord(payload) || !isRecord(payload.node)) return null;
  return normalizeSupervisorPeer(payload.node);
}

function normalizeSupervisorWatches(payload) {
  if (!isRecord(payload)) return [];
  const raw = payload.watches;
  const list = [];
  const add = (entry, fallbackName = "") => {
    if (typeof entry === "string") {
      if (entry) list.push({ name: entry, repo: "", ref: "", paths: [], createTasks: false, lastCheckAt: "", lastChangeAt: "", error: "" });
      return;
    }
    if (!isRecord(entry)) return;
    const name = asString(entry.name || entry.id || entry.watch || fallbackName);
    if (!name) return;
    const pathsValue = entry.paths ?? entry.path ?? entry.scope;
    const paths = Array.isArray(pathsValue)
      ? pathsValue.map((value) => String(value))
      : typeof pathsValue === "string" && pathsValue.trim() !== ""
        ? pathsValue.split(/[,，\s]+/).filter(Boolean)
        : [];
    list.push({
      name,
      repo: asString(entry.repo || entry.repository || entry.path || entry.cwd),
      ref: asString(entry.ref || entry.branch || entry.revision),
      paths,
      createTasks: entry.createTasks === true || entry.create_tasks === true || entry.autoCreate === true,
      lastCheckAt: asString(entry.lastCheckAt || entry.last_check_at || entry.lastCheck),
      lastChangeAt: asString(entry.lastChangeAt || entry.last_change_at || entry.lastChangedAt || entry.last_change),
      error: asString(entry.error || entry.lastError),
    });
  };
  if (Array.isArray(raw)) {
    for (const entry of raw) add(entry);
  } else if (isRecord(raw)) {
    if (raw.name || raw.repo || raw.repository) add(raw);
    else for (const [name, entry] of Object.entries(raw)) add(entry, name);
  }
  return list;
}

function normalizeSupervisorStatus(payload) {
  const rows = new Map();
  for (const raw of supervisorEntriesFrom(payload)) {
    if (!isRecord(raw)) continue;
    const source = isRecord(raw.supervisor) ? { ...raw, ...raw.supervisor } : raw;
    const repo = asString(source.repo || source.path || source.cwd || source.directory || source.root || source.name);
    if (!repo) continue;
    const rawState = asString(source.state || source.status || source.phase || source.mode).toLowerCase();
    const pausedBy = asString(source.pausedBy || source.paused_by);
    const paused = source.paused === true || source.suspended === true || pausedBy !== "";
    const statePaused = paused || /paus|stop|suspend/.test(rawState);
    const running =
      supervisorCount(source.running) ??
      supervisorCount(source.active) ??
      supervisorCount(source.workers) ??
      supervisorCount(source.agents) ??
      supervisorCount(source.inflight) ??
      supervisorCount(source.count);
    const roleRows = normalizeSupervisorRoles(source);
    let queued = isRecord(source.backlog) ? supervisorCount(source.backlog.queued) : null;
    if (queued === null) {
      let total = 0;
      let found = false;
      for (const role of roleRows) {
        if (supervisorNumber(role.queued) !== null) {
          total += supervisorNumber(role.queued);
          found = true;
        }
      }
      queued = found ? total : null;
    }
    const lastError = asString(
      source.lastError || source.environmentError || source.limitsError,
    );
    const lastCheckAt = asString(source.lastCheckAt || source.last_check_at);
    let state = "idle";
    if (statePaused) state = "paused";
    else if (source.backoff === true || /backoff|back-off|retry|delay|wait/.test(rawState)) state = "backoff";
    else if (/run|active|busy|working/.test(rawState)) state = "running";
    else if (/idle|ready|free/.test(rawState)) state = "idle";
    else if (running !== null && running > 0) state = "running";
    rows.set(repo, {
      repo,
      state,
      paused,
      pausedBy,
      running,
      queued,
      lastCheckAt,
      lastError,
      roles: roleRows,
      workers: normalizeSupervisorWorkers(source),
      workersKnown: Array.isArray(source.workers),
      unmanaged: source.unmanaged === true || source.waiting === "no-queen-session",
      waiting: asString(source.waiting),
      queenSessionId: asString(source.queenSessionId),
    });
  }
  const result = [...rows.values()].sort((left, right) => left.repo.localeCompare(right.repo));
  result.lastTickAt = supervisorTopTick(payload);
  result.node = normalizeSupervisorNode(payload);
  result.peers = normalizeSupervisorPeers(payload);
  result.watches = normalizeSupervisorWatches(payload);
  return result;
}

/**
 * Normalize the supervisor's queen cross-repository rejection observability:
 * \`crossRepoBlocked\` count + \`lastCrossRepoBlocked { tool, repo, cwd, at }\`.
 * Older/newer supervisors may nest it under queen-prefixed or repoScope names.
 * @param {unknown} payload - /api/hive-runner?op=status payload.
 * @returns {{ count: number, last: { tool: string, repo: string, cwd: string, at: string } | null }}
 */
export function normalizeSupervisorMeta(payload) {
  const source = isRecord(payload) ? payload : {};
  const nested = isRecord(source.repoScopeBlocked) ? source.repoScopeBlocked : {};
  const rawCount = supervisorNumber(source.crossRepoBlocked)
    ?? supervisorNumber(source.queenCrossRepoBlocked)
    ?? supervisorNumber(nested.count)
    ?? 0;
  const rawLast = source.lastCrossRepoBlocked || source.lastQueenCrossRepoBlocked || nested.last || null;
  const last = isRecord(rawLast)
    ? {
      tool: asString(rawLast.tool),
      repo: asString(rawLast.repo),
      cwd: asString(rawLast.cwd),
      at: asString(rawLast.at),
    }
    : null;
  return { count: rawCount > 0 ? rawCount : 0, last };
}

/**
 * Render the human-readable reason for a blocked cross-repository call.
 * @param {{ count: number, last: object|null }} meta - normalized supervisor meta.
 * @param {(key: string) => string} translate - dictionary lookup.
 * @returns {string} localized reason, or '' when there is no rejection.
 */
export function formatScopeBlocked(meta, translate) {
  const last = meta && meta.last;
  if (!last) return "";
  const t = typeof translate === "function" ? translate : (key) => key;
  return t("supervisor.scopeBlocked")
    .replace("{tool}", last.tool || "?")
    .replace("{repo}", last.repo || "?")
    .replace("{cwd}", last.cwd || "?");
}

function supervisorWorkerCount(row) {
  if (!row) return null;
  if (Array.isArray(row.workers) && row.workers.length > 0) return row.workers.length;
  const direct = supervisorNumber(row.running);
  if (direct !== null) return direct;
  let total = 0;
  let found = false;
  for (const role of Array.isArray(row.roles) ? row.roles : []) {
    if (!isRecord(role)) continue;
    const live = supervisorNumber(role.live);
    const inFlight = live !== null ? live : supervisorNumber(role.inFlight);
    if (inFlight !== null) {
      total += inFlight;
      found = true;
    }
  }
  return found ? total : null;
}

function element(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function svgNode(doc, tag) {
  const node =
    typeof doc.createElementNS === "function"
      ? doc.createElementNS("http://www.w3.org/2000/svg", tag)
      : doc.createElement(tag);
  return node;
}

function makeHiveIcon(doc, kind) {
  const svg = svgNode(doc, "svg");
  setAttr(svg, "viewBox", "0 0 24 24");
  setAttr(svg, "width", "16");
  setAttr(svg, "height", "16");
  setAttr(svg, "aria-hidden", "true");
  setAttr(svg, "focusable", "false");
  if (kind === "menu") {
    for (const cx of [5, 12, 19]) {
      const dot = svgNode(doc, "circle");
      setAttr(dot, "cx", String(cx));
      setAttr(dot, "cy", "12");
      setAttr(dot, "r", "1.25");
      setAttr(dot, "fill", "currentColor");
      svg.appendChild(dot);
    }
    return svg;
  }
  setAttr(svg, "fill", "none");
  setAttr(svg, "stroke", "currentColor");
  setAttr(svg, "stroke-width", "1.75");
  setAttr(svg, "stroke-linecap", "round");
  setAttr(svg, "stroke-linejoin", "round");
  const center = svgNode(doc, "circle");
  setAttr(center, "cx", "12");
  setAttr(center, "cy", "12");
  setAttr(center, "r", "3");
  svg.appendChild(center);
  const path = svgNode(doc, "path");
  setAttr(
    path,
    "d",
    "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z",
  );
  svg.appendChild(path);
  return svg;
}

function appendCodeText(node, text, token) {
  const index = String(text).indexOf(token);
  if (index < 0) {
    node.appendChild(element(node.ownerDocument || node, "span", null, text));
    return;
  }
  node.appendChild(element(node.ownerDocument || node, "span", null, String(text).slice(0, index)));
  node.appendChild(element(node.ownerDocument || node, "code", "hive-queen-command", token));
  node.appendChild(element(node.ownerDocument || node, "span", null, String(text).slice(index + token.length)));
}

function setHidden(node, hidden) {
  if (!node) return;
  if (hidden) {
    setAttr(node, "hidden", "");
    return;
  }
  if (typeof node.removeAttribute === "function") node.removeAttribute("hidden");
  else if (node.attributes) delete node.attributes.hidden;
}

function setAttr(node, name, value) {
  if (node && typeof node.setAttribute === "function") {
    node.setAttribute(name, value === null || value === undefined ? "" : String(value));
  }
}

function clearNode(node) {
  node.textContent = "";
}

function focusNode(node) {
  if (!node || typeof node.focus !== "function") return;
  try {
    node.focus();
  } catch {
    // Focus is a progressive enhancement; never break rendering over it.
  }
}

function setStyle(node, property, value) {
  if (!node || !node.style) return;
  node.style[property] = value;
}

/**
 * Inject the overlay styles once per document. They live in panel.js so the
 * standalone page and the DSH client bundle share one unchanged stylesheet.
 * @param {Document} doc
 */
function ensurePanelStyles(doc) {
  if (!doc) return;
  const host = doc.head || doc.documentElement;
  if (!host || typeof host.appendChild !== "function") return;
  try {
    // Refresh the style element on every mount by content, not by a document
    // property alone. A long-lived host page can keep an older style tag from
    // a previous bundle alive after an update, which used to leave new blocks
    // (such as the uninitialised card) unstyled.
    const existing =
      typeof doc.querySelector === "function" ? doc.querySelector("style[data-hive-panel-overlays]") : null;
    if (existing) {
      if (existing.textContent !== PANEL_STYLES) existing.textContent = PANEL_STYLES;
      doc.__hivePanelOverlayStyles = true;
      return;
    }
    const style = doc.createElement("style");
    style.setAttribute("data-hive-panel-overlays", "");
    style.textContent = PANEL_STYLES;
    host.appendChild(style);
    doc.__hivePanelOverlayStyles = true;
  } catch {
    // Styling is optional; the panel still renders without it.
  }
}

function parseDate(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    const fromNumber = new Date(value);
    return Number.isNaN(fromNumber.getTime()) ? null : fromNumber;
  }
  const text = String(value).trim();
  if (!text) return null;
  const numeric = Number(text);
  const date = new Date(/^\d+$/.test(text) ? numeric : text);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatTime(value) {
  const date = parseDate(value);
  if (!date) return asString(value);
  try {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch {
    return date.toISOString();
  }
}

/** Local `YYYY-MM-DD HH:MM:SS` for a run timestamp; the raw value on failure. */
function formatRunStamp(value) {
  const date = parseDate(value);
  if (!date) return asString(value);
  const pad = (number) => String(number).padStart(2, "0");
  try {
    return (
      date.getFullYear() +
      "-" +
      pad(date.getMonth() + 1) +
      "-" +
      pad(date.getDate()) +
      " " +
      pad(date.getHours()) +
      ":" +
      pad(date.getMinutes()) +
      ":" +
      pad(date.getSeconds())
    );
  } catch {
    return asString(value);
  }
}

/** Short display form of a commit sha; anything else is returned unchanged. */
function shortCommit(value) {
  const sha = asString(value).trim();
  return /^[0-9a-f]{7,64}$/i.test(sha) ? sha.slice(0, 7) : sha;
}

/**
 * Copy text to the clipboard. Modern async clipboard first, then the legacy
 * textarea + execCommand path; a refused permission is silent (no new copy).
 * @param {Document} doc
 * @param {string} text
 * @returns {boolean}
 */
function copyToClipboard(doc, text) {
  const value = asString(text);
  if (value === "") return false;
  const view = (doc && doc.defaultView) || globalThis;
  const clipboard = view && view.navigator ? view.navigator.clipboard : null;
  if (clipboard && typeof clipboard.writeText === "function") {
    try {
      const pending = clipboard.writeText(value);
      if (pending && typeof pending.catch === "function") pending.catch(() => {});
      return true;
    } catch {
      // Fall through to the legacy path.
    }
  }
  const body = doc && doc.body;
  if (body && typeof body.appendChild === "function" && typeof doc.execCommand === "function") {
    const area = doc.createElement("textarea");
    area.value = value;
    setAttr(area, "readonly", "");
    setStyle(area, "position", "absolute");
    setStyle(area, "left", "-9999px");
    try {
      body.appendChild(area);
      if (typeof area.select === "function") area.select();
      doc.execCommand("copy");
      return true;
    } catch {
      return false;
    } finally {
      if (area.parentNode && typeof area.parentNode.removeChild === "function") {
        area.parentNode.removeChild(area);
      }
    }
  }
  return false;
}

function safeClassToken(value) {
  const token = asString(value).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  return token || "unknown";
}

function splitList(value) {
  return asString(value)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function summarizeActionOutput(value, maxLength = 480) {
  const text = asString(value).replace(/\u001b\[[0-9;]*m/g, "").trim();
  if (!text) return "";
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter(Boolean);
  const joined = lines.slice(0, 4).join("\n");
  return joined.length > maxLength ? joined.slice(0, maxLength - 1) + "…" : joined;
}

function actionErrorDetail(error) {
  if (!error) return "";
  return summarizeActionOutput(error.stderr || error.stdout || error.message);
}

function planListFromJson(value) {
  if (Array.isArray(value)) return value;
  if (!isRecord(value)) return null;
  for (const key of ["plan", "cards", "tasks"]) {
    if (Array.isArray(value[key])) return value[key];
  }
  return null;
}

function parsePlanJson(text) {
  const raw = asString(text).trim();
  if (!raw) return null;
  const candidates = [raw];
  const firstArray = raw.indexOf("[");
  const lastArray = raw.lastIndexOf("]");
  if (firstArray >= 0 && lastArray > firstArray) candidates.push(raw.slice(firstArray, lastArray + 1));
  const firstObject = raw.indexOf("{");
  const lastObject = raw.lastIndexOf("}");
  if (firstObject >= 0 && lastObject > firstObject) candidates.push(raw.slice(firstObject, lastObject + 1));
  for (const candidate of candidates) {
    try {
      const list = planListFromJson(JSON.parse(candidate));
      if (list) return list;
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}

function normalizePlanCards(value) {
  const cards = [];
  for (const entry of asArray(value)) {
    if (!isRecord(entry)) continue;
    const afterValue = entry.after !== undefined ? entry.after : entry.deps !== undefined ? entry.deps : entry.dependsOn;
    cards.push({
      key: asString(entry.key),
      title: asString(entry.title || entry.goal || entry.summary),
      role: asString(entry.role),
      scope: normalizeScope(entry.scope),
      after: normalizeScope(afterValue),
    });
  }
  return cards;
}

function parsePlanText(text) {
  const cards = [];
  for (const line of asString(text).split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || /^plan has\b/i.test(trimmed)) continue;
    const match = /^\s*(\S+)\s+(\S+)\s+(.+)$/.exec(line);
    if (!match) continue;
    cards.push({ key: match[1], title: match[3].trim(), role: match[2], scope: [], after: [] });
  }
  return cards;
}

function extractPlan(payload) {
  const stdout = asString(payload && payload.stdout)
    .replace(/\u001b\[[0-9;]*m/g, "")
    .trim();
  const direct = payload && (Array.isArray(payload) ? payload : payload.plan || payload.cards || payload.tasks);
  const jsonList = (Array.isArray(direct) ? direct : null) || parsePlanJson(stdout);
  if (jsonList) {
    return { cards: normalizePlanCards(jsonList), raw: stdout, structured: true };
  }
  // hive-run's dry run prints a short human summary followed by key/role/title
  // lines. Keep that fallback narrow so unrelated stdout is never mistaken for a plan.
  const textCards = /^\s*plan has\b/im.test(stdout) ? parsePlanText(stdout) : [];
  return { cards: textCards, raw: stdout, structured: false };
}

/**
 * Mount the panel into a host element.
 *
 * @param {HTMLElement} root
 * @param {{
 *   snapshotUrl?: string,
 *   actionsUrl?: string,
 *   supervisorUrl?: string,
 *   intervalMs?: number,
 *   onError?: (error: Error) => void,
 *   fetch?: typeof fetch,
 *   confirm?: (message: string) => boolean,
 *   t?: (key: string) => string,
 *   subscribeLocale?: (listener: () => void) => (() => void),
 *   openSession?: (sessionId: string) => void
 * }} [options]
 * @returns {{
 *   setSnapshot: (snapshot: object) => object|null,
 *   destroy: () => void,
 *   refresh: () => Promise<void>,
 *   rerender: () => void
 * }}
 */
export function mount(root, options = {}) {
  if (!root || typeof root.appendChild !== "function") {
    throw new TypeError("hive mount: root must be a DOM element");
  }
  const doc = root.ownerDocument || globalThis.document;
  if (!doc || typeof doc.createElement !== "function") {
    throw new TypeError("hive mount: no document available");
  }
  if (root.classList && typeof root.classList.add === "function") {
    root.classList.add("hive-viewport");
  } else {
    root.className = (root.className ? root.className + " " : "") + "hive-viewport";
  }
  ensurePanelStyles(doc);

  const opts = isRecord(options) ? options : {};
  const view = doc.defaultView || globalThis;
  const snapshotUrl = asString(opts.snapshotUrl) || DEFAULT_SNAPSHOT_URL;
  const statusUrl = asString(opts.statusUrl) || DEFAULT_STATUS_URL;
  const supervisorUrl = asString(opts.supervisorUrl) || DEFAULT_SUPERVISOR_URL;
  const actionsUrl = (asString(opts.actionsUrl) || DEFAULT_ACTIONS_URL).replace(/\/+$/, "");
  const tasksUrl = asString(opts.tasksUrl) || DEFAULT_TASKS_URL;
  const taskUrl = asString(opts.taskUrl) || DEFAULT_TASK_URL;
  const eventsUrl = asString(opts.eventsUrl) || DEFAULT_EVENTS_URL;
  const batchUrl = asString(opts.batchUrl) || "/api/action";

  const requestedInterval = Number(opts.intervalMs);
  const intervalMs =
    Number.isFinite(requestedInterval) && requestedInterval > 0
      ? Math.max(1, Math.floor(requestedInterval))
      : DEFAULT_INTERVAL_MS;

  const fetchImpl =
    typeof opts.fetch === "function"
      ? opts.fetch
      : typeof view.fetch === "function"
        ? view.fetch.bind(view)
        : typeof globalThis.fetch === "function"
          ? globalThis.fetch.bind(globalThis)
          : null;

  const promptImpl =
    typeof view.prompt === "function"
      ? view.prompt.bind(view)
      : typeof globalThis.prompt === "function"
        ? globalThis.prompt.bind(globalThis)
        : null;

  // Destructive actions ask through the host's confirm when it provides one
  // (tests, embedded hosts), then the global confirm. Without either, a
  // destructive action is refused rather than run unconfirmed.
  const confirmImpl =
    typeof opts.confirm === "function"
      ? opts.confirm
      : typeof view.confirm === "function"
        ? view.confirm.bind(view)
        : typeof globalThis.confirm === "function"
          ? globalThis.confirm.bind(globalThis)
          : null;

  // Hosts that can navigate open a worker's Session for the card drawer. The
  // callback stays absent on the standalone page and on hosts without the
  // client navigation API, so the "Open agent chat" button is never rendered.
  const openSession = typeof opts.openSession === "function" ? opts.openSession : null;

  const schedule =
    typeof view.setInterval === "function" ? view.setInterval.bind(view) : globalThis.setInterval.bind(globalThis);
  const unschedule =
    typeof view.clearInterval === "function" ? view.clearInterval.bind(view) : globalThis.clearInterval.bind(globalThis);
  const scheduleTimeout =
    typeof view.setTimeout === "function" ? view.setTimeout.bind(view) : globalThis.setTimeout.bind(globalThis);
  const clearScheduledTimeout =
    typeof view.clearTimeout === "function" ? view.clearTimeout.bind(view) : globalThis.clearTimeout.bind(globalThis);

  const translator = typeof opts.t === "function" ? opts.t : null;

  /**
   * Resolve one dictionary key. The host translator wins; English and the raw
   * key are the fallbacks so a broken or partial translator cannot blank the UI.
   * @param {string} key - dictionary key.
   * @returns {string}
   */
  function translate(key) {
    if (translator) {
      try {
        const value = translator(key);
        if (typeof value === "string" && value !== "") return value;
      } catch {
        // A throwing translator must not break polling or rendering.
      }
    }
    return Object.prototype.hasOwnProperty.call(messages.en, key) ? messages.en[key] : key;
  }

  /** @param {string} lane - raw lane id. @returns {string} */
  function laneLabel(lane) {
    return translate(LANE_LABEL_KEYS[lane] || lane);
  }

  let destroyed = false;
  let timer = null;
  let refreshPromise = null;
  let dataRequestSeq = 0;
  let lastSnapshot = null;
  let lastModel = null;
  let loadingActive = false;
  let loadingTicks = 0;
  let loadingTimer = null;
  let statusData = null;
  let initialDataLoaded = false;
  let initialDataPromise = null;
  const taskSlices = { pending: [], claimed: [], done: [], failed: [] };
  const taskSlicePages = {};
  const selectedTasks = new Set();
  const selectedEvents = new Set();
  let batchBusy = false;
  let loadingPanelError = "";
  let drawerNode = null;
  let drawerState = null;
  let drawerTrigger = null;
  let drawerActionBusy = false;
  let drawerActionButtons = [];
  let unsubscribeLocale = null;
  let statusKey = null;
  let statusKind = "info";
  let helpNode = null;
  let helpScrim = null;
  let helpOpen = false;
  let helpSignature = "";
  let planOverlay = null;
  let planDialogNode = null;
  let planState = null;
  let planTriggerButton = null;
  let planFocusables = [];
  let addOverlay = null;
  let addDialogNode = null;
  let addState = null;
  let addTriggerButton = null;
  let addFocusables = [];
  let toastNode = null;
  let stageFilter = "all";
  let stageChipEntries = [];
  const laneRenderState = new Map();
  let eventState = {
    items: [],
    total: 0,
    cursor: 0,
    filter: "",
    recycled: 0,
    loading: false,
    error: "",
    repo: "",
    initialized: false,
    paged: false,
    signature: "",
    expanded: new Set(),
    rowNodes: new Map(),
    kindCounts: new Map(),
    pageError: "",
    noMore: false,
    pageFailureCount: 0,
  };
  let initBusy = false;
  let initOutput = null;
  let initErrorMessage = "";
  let initRequestSeq = 0;
  let queenNotice = false;
  let queenBusy = false;
  let queenSeen = false;
  let queenWasActive = false;
  let queenExitSignature = "";
  const queenDismissedFallback = new Set();
  let supervisorData = [];
  let supervisorPeers = [];
  let supervisorWatches = [];
  let watchSectionRefresh = null;
  let supervisorMeta = { count: 0, last: null };
  let supervisorBusy = false;
  let supervisorScopeSignature = null;
  let supervisorRequest = null;
  let limitsOverlay = null;
  let limitsDialogNode = null;
  let limitsState = null;
  let limitsTriggerButton = null;
  let limitsFocusables = [];
  let settingsActiveTab = "limits";

  function dialogCloseButton(onClose) {
    const button = element(doc, "button", "hive-dialog-close", "×");
    setAttr(button, "type", "button");
    const label = translate("dialog.closeAria");
    setAttr(button, "title", label);
    setAttr(button, "aria-label", label);
    button.addEventListener("click", onClose);
    return button;
  }

  // --- shell ---------------------------------------------------------------

  const frame = element(doc, "div", "hive");
  const bar = element(doc, "header", "hive-bar");

  const ident = element(doc, "div", "hive-ident");
  const repoNode = element(doc, "span", "hive-repo", "—");
  ident.appendChild(repoNode);
  bar.appendChild(ident);

  const supervisorInline = element(doc, "span", "hive-supervisor-inline is-hidden");
  setAttr(supervisorInline, "aria-label", translate("supervisor.aria"));
  const supervisorInlineLabel = element(doc, "span", "hive-supervisor-inline-label", translate("supervisor.label"));
  const supervisorInlineSep = element(doc, "span", "hive-supervisor-inline-sep", "·");
  const supervisorInlineState = element(doc, "span", "hive-supervisor-inline-state", "");
  const supervisorNodes = element(doc, "span", "hive-supervisor-nodes is-hidden", "");
  supervisorInline.appendChild(supervisorInlineLabel);
  supervisorInline.appendChild(supervisorInlineSep);
  supervisorInline.appendChild(supervisorInlineState);
  supervisorInline.appendChild(supervisorNodes);
  bar.appendChild(supervisorInline);

  const statsNode = element(doc, "div", "hive-stats");
  bar.appendChild(statsNode);

  const queenBadge = element(doc, "span", "hive-queen-badge is-hidden", "");
  bar.appendChild(queenBadge);

  const statusNode = element(doc, "span", "hive-status", "");
  bar.appendChild(statusNode);

  const loadingBadge = element(doc, "span", "hive-loading-badge is-hidden", translate("loading.label"));
  setAttr(loadingBadge, "role", "status");
  bar.appendChild(loadingBadge);

  const actionGroup = element(doc, "div", "hive-action-group");
  const actionsNode = element(doc, "div", "hive-actions");
  actionGroup.appendChild(actionsNode);

  const helpButton = element(doc, "button", "hive-btn hive-btn-ghost hive-icon-button hive-help-trigger hive-menu-trigger");
  setAttr(helpButton, "type", "button");
  helpButton.appendChild(makeHiveIcon(doc, "menu"));
  setAttr(helpButton, "aria-haspopup", "dialog");
  setAttr(helpButton, "aria-expanded", "false");
  setAttr(helpButton, "title", translate("menu.open"));
  setAttr(helpButton, "aria-label", translate("menu.open"));
  helpButton.addEventListener("click", () => {
    toggleHelp();
  });
  // The previous "⋯" action menu has no entries left; settings carries the Queen section.
  const settingsButton = element(doc, "button", "hive-btn hive-btn-ghost hive-icon-button hive-settings-trigger");
  setAttr(settingsButton, "type", "button");
  settingsButton.appendChild(makeHiveIcon(doc, "gear"));
  setAttr(settingsButton, "title", translate("settings.openAria"));
  setAttr(settingsButton, "aria-label", translate("settings.openAria"));
  settingsButton.addEventListener("click", () => {
    openLimitsDialog(settingsButton);
  });
  actionGroup.appendChild(settingsButton);
  bar.appendChild(actionGroup);

  const freezeSlot = element(doc, "div", "hive-freeze-slot");

  // Queen-mode notice, driven by snapshot.queen.
  const queenHint = element(doc, "section", "hive-queen-hint");
  setAttr(queenHint, "role", "status");
  const queenBody = element(doc, "div", "hive-queen-body");
  const queenHintText = element(doc, "div", "hive-queen-text", "");
  const queenOffer = element(doc, "div", "hive-queen-offer is-hidden");
  const queenTakeoverButton = element(doc, "button", "hive-btn hive-queen-takeover", translate("queen.takeover"));
  setAttr(queenTakeoverButton, "type", "button");
  setAttr(queenTakeoverButton, "title", translate("queen.takeoverAria"));
  setAttr(queenTakeoverButton, "aria-label", translate("queen.takeoverAria"));
  queenTakeoverButton.addEventListener("click", () => {
    void runQueenOn(queenTakeoverButton);
  });
  queenOffer.appendChild(queenTakeoverButton);
  const queenOutputDetails = element(doc, "details", "hive-init-output hive-queen-output is-hidden");
  const queenOutputSummary = element(doc, "summary", "hive-output-summary", "");
  const queenOutputPre = element(doc, "pre", "hive-output-pre", "");
  queenOutputDetails.appendChild(queenOutputSummary);
  queenOutputDetails.appendChild(queenOutputPre);
  queenBody.appendChild(queenHintText);
  queenBody.appendChild(queenOffer);
  queenBody.appendChild(queenOutputDetails);
  const queenDismissButton = element(doc, "button", "hive-btn hive-btn-ghost hive-queen-dismiss is-hidden", "×");
  setAttr(queenDismissButton, "type", "button");
  setAttr(queenDismissButton, "title", translate("queen.dismissAria"));
  setAttr(queenDismissButton, "aria-label", translate("queen.dismissAria"));
  queenDismissButton.addEventListener("click", () => {
    dismissQueenNotice();
  });
  queenHint.appendChild(queenBody);
  queenHint.appendChild(queenDismissButton);

  const main = element(doc, "main", "hive-main");

  // Uninitialised repository card, hidden unless snapshot.initialised === false.
  const initPane = element(doc, "section", "hive-init-pane");
  const initCard = element(doc, "div", "hive-init-card");
  const initRepoRow = element(doc, "div", "hive-init-repo-row");
  const initRepoLabel = element(doc, "span", "hive-init-repo-label", "");
  const initRepo = element(doc, "code", "hive-init-repo", "");
  initRepoRow.appendChild(initRepoLabel);
  initRepoRow.appendChild(initRepo);
  initCard.appendChild(initRepoRow);
  const initTitle = element(doc, "h2", "hive-init-title", "");
  initCard.appendChild(initTitle);
  const initDescription = element(doc, "p", "hive-init-description", "");
  initCard.appendChild(initDescription);
  const initButton = element(doc, "button", "hive-btn hive-init-button", "");
  setAttr(initButton, "type", "button");
  initButton.addEventListener("click", () => {
    void runInitialise();
  });
  initCard.appendChild(initButton);
  const initReadOnly = element(doc, "div", "hive-init-readonly", "");
  initCard.appendChild(initReadOnly);
  const initProgress = element(doc, "div", "hive-init-progress is-hidden");
  setAttr(initProgress, "role", "status");
  setAttr(initProgress, "aria-live", "polite");
  initProgress.appendChild(element(doc, "span", "hive-spinner", ""));
  const initProgressText = element(doc, "span", "hive-init-progress-text", "");
  initProgress.appendChild(initProgressText);
  initCard.appendChild(initProgress);
  const initError = element(doc, "div", "hive-init-error", "");
  initCard.appendChild(initError);
  const initOutputDetails = element(doc, "details", "hive-init-output");
  const initOutputSummary = element(doc, "summary", "hive-output-summary", "");
  const initOutputPre = element(doc, "pre", "hive-output-pre", "");
  initOutputDetails.appendChild(initOutputSummary);
  initOutputDetails.appendChild(initOutputPre);
  initCard.appendChild(initOutputDetails);
  initPane.appendChild(initCard);
  main.appendChild(initPane);

  // Board pane.
  const boardPane = element(doc, "section", "hive-pane hive-board");
  const stage = element(doc, "div", "hive-stage");
  const stageChips = element(doc, "div", "hive-stage-chips");
  setAttr(stageChips, "aria-label", translate("board.filtersAria"));

  const lanesNode = element(doc, "div", "hive-lanes");
  const filterEmpty = element(doc, "div", "hive-filter-empty", "");
  stage.appendChild(stageChips);
  stage.appendChild(filterEmpty);
  stage.appendChild(lanesNode);
  const skeletonNode = element(doc, "div", "hive-skeleton is-hidden");
  const loadingPanel = element(doc, "div", "hive-loading is-hidden");
  setAttr(loadingPanel, "role", "status");
  setAttr(loadingPanel, "aria-live", "polite");
  const loadingText = element(doc, "span", "hive-loading-text", "");
  const loadingRetry = element(doc, "button", "hive-btn hive-loading-retry", translate("loading.retry"));
  setAttr(loadingRetry, "type", "button");
  setAttr(loadingRetry, "title", translate("loading.retryAria"));
  setAttr(loadingRetry, "aria-label", translate("loading.retryAria"));
  loadingRetry.addEventListener("click", () => {
    beginLoading();
    void refresh();
  });
  loadingPanel.appendChild(loadingText);
  loadingPanel.appendChild(loadingRetry);
  stage.appendChild(skeletonNode);
  stage.appendChild(loadingPanel);
  boardPane.appendChild(stage);
  main.appendChild(boardPane);

  // Bottom events strip: fixed height, own infinite scroll, no collapse.
  const eventsDrawer = element(doc, "section", "hive-events-drawer");
  const eventsHead = element(doc, "div", "hive-events-head");
  const eventsLabel = element(doc, "span", "hive-events-title", "");
  const eventsCount = element(doc, "span", "hive-events-count", "0");
  const eventsFilter = element(doc, "select", "hive-events-filter");
  setAttr(eventsFilter, "aria-label", translate("events.filterAria"));
  const eventsRecycle = element(doc, "span", "hive-events-recycle is-hidden", "");
  eventsHead.appendChild(eventsLabel);
  eventsHead.appendChild(eventsCount);
  eventsHead.appendChild(eventsFilter);
  eventsHead.appendChild(eventsRecycle);
  const eventsMoreButton = element(doc, "button", "hive-btn hive-btn-ghost hive-events-menu-button", "…");
  setAttr(eventsMoreButton, "type", "button");
  setAttr(eventsMoreButton, "title", translate("board.more"));
  setAttr(eventsMoreButton, "aria-label", translate("board.more"));
  setAttr(eventsMoreButton, "aria-expanded", "false");
  eventsHead.appendChild(eventsMoreButton);
  const eventsMenu = element(doc, "div", "hive-menu hive-events-menu is-hidden");
  const eventsPrune = element(doc, "div", "hive-event-prune is-hidden");
  const pruneLabel = element(doc, "label", "hive-event-prune-label");
  pruneLabel.appendChild(element(doc, "span", null, translate("events.pruneBefore")));
  const pruneInput = element(doc, "input", "hive-event-prune-input");
  setAttr(pruneInput, "type", "datetime-local");
  pruneLabel.appendChild(pruneInput);
  const pruneCount = element(doc, "div", "hive-event-prune-count", "");
  const pruneConfirm = element(doc, "button", "hive-btn hive-btn-danger hive-event-prune-confirm", translate("events.pruneBefore"));
  setAttr(pruneConfirm, "type", "button");
  eventsPrune.appendChild(pruneLabel);
  eventsPrune.appendChild(pruneCount);
  eventsPrune.appendChild(pruneConfirm);
  const eventMenuAction = (labelKey, handler, danger = false) => {
    const button = element(doc, "button", "hive-menu-item" + (danger ? " is-danger" : ""), translate(labelKey));
    setAttr(button, "type", "button");
    button.addEventListener("click", () => {
      eventsMenu.className = "hive-menu hive-events-menu is-hidden";
      setAttr(eventsMoreButton, "aria-expanded", "false");
      handler();
    });
    eventsMenu.appendChild(button);
    return button;
  };
  const eventsSelectionCount = element(doc, "div", "hive-menu-selection", "");
  eventsMenu.appendChild(eventsSelectionCount);
  const eventSelectAllButton = eventMenuAction("events.selectAll", () => {
    for (const event of eventState.items) selectedEvents.add(eventKey(event));
    syncEventSelectionChecks();
    updateEventSelectionUi();
  });
  const eventClearSelectionButton = eventMenuAction("events.clearSelection", () => {
    selectedEvents.clear();
    syncEventSelectionChecks();
    updateEventSelectionUi();
  });
  const eventDeleteButton = eventMenuAction("events.deleteSelected", () => {
    const keys = [...selectedEvents];
    if (keys.length === 0) return;
    if (!confirmImpl || !confirmImpl(translate("events.deleteConfirm").replace("{count}", String(keys.length)))) return;
    selectedEvents.clear();
    updateEventSelectionUi();
    void runBatch("events-delete", { ids: keys, keys });
  }, true);
  eventMenuAction("events.pruneBefore", () => {
    eventsPrune.className = "hive-event-prune";
    pruneInput.value = "";
    pruneCount.textContent = translate("events.pruneCount").replace("{count}", "0").replace("{time}", "—");
    focusNode(pruneInput);
  });
  function updateEventSelectionUi() {
    const count = selectedEvents.size;
    eventsSelectionCount.textContent = translate("events.selectionCount").replace("{count}", String(count));
    eventDeleteButton.disabled = count === 0;
    eventSelectAllButton.disabled = eventState.items.length === 0;
    eventClearSelectionButton.disabled = count === 0;
  }
  function syncEventSelectionChecks() {
    for (const [key, entry] of eventState.rowNodes) {
      const check = (entry.row.children || []).find((child) => String(child.className).split(/\s+/).includes("hive-event-check"));
      if (!check) continue;
      const selected = selectedEvents.has(key);
      check.checked = selected;
      entry.row.className = "hive-event" + (entry.details && entry.details.open ? " is-expanded" : "") + (selected ? " is-selected" : "");
    }
  }
  eventsMoreButton.addEventListener("click", () => {
    const open = eventsMenu.className.includes("is-hidden");
    eventsMenu.className = "hive-menu hive-events-menu" + (open ? "" : " is-hidden");
    setAttr(eventsMoreButton, "aria-expanded", open ? "true" : "false");
    if (open) updateEventSelectionUi();
  });
  const pruneBefore = () => {
    const value = String(pruneInput.value || "");
    if (!value) return null;
    const time = Date.parse(value);
    return Number.isFinite(time) ? time : null;
  };
  let pruneCountSeq = 0;
  const pruneCountText = (count, time) => translate("events.pruneCount")
    .replace("{count}", String(count))
    .replace("{time}", time === null ? "—" : new Date(time).toLocaleString());
  pruneInput.addEventListener("input", () => {
    const time = pruneBefore();
    pruneCountSeq += 1;
    const seq = pruneCountSeq;
    if (time === null) {
      pruneCount.textContent = pruneCountText(0, null);
      return;
    }
    const localCount = eventState.items.filter((event) => {
      const ts = Date.parse(event.ts);
      return Number.isFinite(ts) && ts < time;
    }).length;
    pruneCount.textContent = pruneCountText(localCount, time);
    if (!fetchImpl) return;
    const before = new Date(time).toISOString();
    void (async () => {
      try {
        const url = eventsUrl + (eventsUrl.includes("?") ? "&" : "?") + "before=" + encodeURIComponent(before);
        const response = await fetchImpl(url, { cache: "no-store", headers: { accept: "application/json" } });
        if (!response || response.ok === false) return;
        const payload = await response.json();
        const count = asCount(payload && payload.count, -1);
        if (seq === pruneCountSeq && count >= 0 && !destroyed) pruneCount.textContent = pruneCountText(count, time);
      } catch {
        // The local count stays visible when the count route is unavailable.
      }
    })();
  });
  pruneConfirm.addEventListener("click", async () => {
    const time = pruneBefore();
    if (time === null) return;
    const before = new Date(time).toISOString();
    let count = eventState.items.filter((event) => {
      const ts = Date.parse(event.ts);
      return Number.isFinite(ts) && ts < time;
    }).length;
    if (fetchImpl) {
      try {
        const url = eventsUrl + (eventsUrl.includes("?") ? "&" : "?") + "before=" + encodeURIComponent(before);
        const response = await fetchImpl(url, { cache: "no-store", headers: { accept: "application/json" } });
        if (response && response.ok !== false) {
          const payload = await response.json();
          const serverCount = asCount(payload && payload.count, -1);
          if (serverCount >= 0) count = serverCount;
        }
      } catch {
        // The loaded count remains a safe fallback when the count route is unavailable.
      }
    }
    if (destroyed) return;
    const message = translate("events.pruneConfirm").replace("{count}", String(count)).replace("{time}", new Date(time).toLocaleString());
    if (!confirmImpl || !confirmImpl(message)) return;
    eventsPrune.className = "hive-event-prune is-hidden";
    void runBatch("events-prune", { before });
  });
  eventsHead.appendChild(eventsMenu);
  const eventsList = element(doc, "div", "hive-scroll hive-event-list");
  const eventsSkeleton = element(doc, "div", "hive-events-initial");
  for (let index = 0; index < 3; index += 1) {
    eventsSkeleton.appendChild(element(doc, "div", "hive-events-initial-row", ""));
  }
  eventsDrawer.appendChild(eventsHead);
  eventsDrawer.appendChild(eventsPrune);
  eventsDrawer.appendChild(eventsList);
  eventsFilter.addEventListener("change", () => {
    eventState.filter = eventsFilter.value || "";
    eventState.items = [];
    eventState.cursor = 0;
    eventState.total = 0;
    eventState.recycled = 0;
    eventState.signature = "";
    eventState.expanded.clear();
    eventState.rowNodes.clear();
    eventState.pageError = "";
    eventState.noMore = false;
    eventState.pageFailureCount = 0;
    eventsList.scrollTop = 0;
    void loadEventPage(true);
  });
  bindScrollWheel(eventsList, () => maybeLoadEventPage());
  eventsList.addEventListener("scroll", () => {
    if (eventsList.scrollTop + eventsList.clientHeight >= eventsList.scrollHeight - 24) {
      maybeLoadEventPage();
    }
  });

  frame.appendChild(bar);
  frame.appendChild(freezeSlot);
  frame.appendChild(queenHint);
  frame.appendChild(main);
  frame.appendChild(eventsDrawer);

  root.textContent = "";
  root.appendChild(frame);

  let portalHost = null;

  function showModalDialog(dialog) {
    const parent = doc.body && typeof doc.body.appendChild === "function" ? doc.body : frame;
    parent.appendChild(dialog);
    if (typeof dialog.showModal === "function") {
      try {
        dialog.showModal();
      } catch {
        setAttr(dialog, "open", "");
      }
    } else {
      setAttr(dialog, "open", "");
    }
  }

  function closeModalDialog(dialog) {
    if (!dialog) return;
    if (typeof dialog.close === "function") {
      try {
        dialog.close();
      } catch {
        // Native close can throw for a detached dialog; removal below still wins.
      }
    }
    if (dialog.parentNode) dialog.parentNode.removeChild(dialog);
  }

  function bindDialogDismiss(dialog, close) {
    dialog.addEventListener("click", (event) => {
      if (!event || !event.target || event.target === dialog) close();
    });
    dialog.addEventListener("cancel", (event) => {
      if (event && typeof event.preventDefault === "function") event.preventDefault();
      close();
    });
  }

  function ensurePortalHost() {
    const parent =
      doc.body && typeof doc.body.appendChild === "function"
        ? doc.body
        : frame;
    if (!portalHost || portalHost.parentNode !== parent) {
      portalHost = element(doc, "div", "hive-portal");
      parent.appendChild(portalHost);
    }
    return portalHost;
  }

  function appendPortalOverlay(overlay) {
    ensurePortalHost().appendChild(overlay);
  }


  // --- helpers -------------------------------------------------------------

  function reportError(error) {
    if (typeof opts.onError !== "function") return;
    try {
      opts.onError(error instanceof Error ? error : new Error(asString(error)));
    } catch {
      // A throwing error handler must not break polling.
    }
  }

  /**
   * Record one status line and resolve its copy through the active dictionary.
   * @param {string|null} key - dictionary key, or null to clear.
   * @param {string} [kind] - visual kind (info/error).
   */
  function setStatus(key, kind) {
    statusKey = key || null;
    statusKind = kind || "info";
    const text = statusKey ? translate(statusKey) : "";
    statusNode.textContent = text;
    statusNode.className = "hive-status" + (text ? " is-" + statusKind : "");
  }

  /** Re-resolve every piece of static shell copy (called on locale changes). */
  function applyChrome() {
    setAttr(actionsNode, "aria-label", translate("actions.aria"));
    setAttr(helpButton, "title", translate("menu.open"));
    setAttr(helpButton, "aria-label", translate("menu.open"));
    setAttr(stageChips, "aria-label", translate("board.filtersAria"));
    eventsLabel.textContent = translate("pane.events");
    setAttr(eventsFilter, "aria-label", translate("events.filterAria"));
    if (statusKey) statusNode.textContent = translate(statusKey);
  }

  function ask(message, initial) {
    if (!promptImpl) return null;
    const answer = promptImpl(message, initial === undefined ? "" : initial);
    return answer === null || answer === undefined ? null : String(answer);
  }

  function askConfirm(message) {
    if (!confirmImpl) return false;
    try {
      return confirmImpl(message) === true;
    } catch {
      return false;
    }
  }

  function emptyState(text) {
    return element(doc, "div", "hive-empty", text);
  }

  function helpSignatureOf(model) {
    if (!model) return "none";
    return (
      (model.writable ? "write" : "read") +
      ":" +
      model.mode +
      ":" +
      (model.initialised === false ? "uninitialised" : "ready")
    );
  }

  function onHelpKeydown(event) {
    if (event && (event.key === "Escape" || event.key === "Esc")) closeHelp();
  }

  function onHelpResize() {
    closeHelp(false);
  }

  function closeHelp(restoreFocus = true) {
    if (helpScrim && helpScrim.parentNode) helpScrim.parentNode.removeChild(helpScrim);
    if (helpNode && helpNode.parentNode) helpNode.parentNode.removeChild(helpNode);
    helpScrim = null;
    helpNode = null;
    helpOpen = false;
    helpSignature = "";
    setAttr(helpButton, "aria-expanded", "false");
    if (typeof doc.removeEventListener === "function") {
      doc.removeEventListener("keydown", onHelpKeydown);
    }
    if (typeof view.removeEventListener === "function") {
      view.removeEventListener("resize", onHelpResize);
    }
    if (restoreFocus && !destroyed) focusNode(helpButton);
  }

  function renderHelpContent(body, model) {
    if (model && model.initialised === false) {
      body.appendChild(element(doc, "div", "hive-help-note", translate("help.uninitialised")));
    }
    if (!model || !model.writable) {
      body.appendChild(element(doc, "div", "hive-help-note", translate("help.readOnly")));
    }
    if (model && model.writable && model.initialised !== false) {
      const action = modeAction(model.mode);
      const row = element(doc, "div", "hive-help-actionrow");
      const button = element(doc, "button", "hive-btn hive-help-mode-action", translate(action.labelKey));
      setAttr(button, "type", "button");
      setAttr(button, "title", translate(action.helpKey));
      setAttr(button, "aria-label", translate(action.helpKey));
      button.addEventListener("click", () => {
        closeHelp();
        void postAction("mode", action.body || { mode: "freeze", reason: "panel" });
      });
      row.appendChild(button);
      body.appendChild(row);
    }
    body.appendChild(element(doc, "div", "hive-help-section", translate("help.queen")));
    body.appendChild(element(doc, "div", "hive-help-desc hive-help-queen", translate("help.queenDesc")));
  }

  function positionHelp(panel) {
    if (
      typeof frame.getBoundingClientRect !== "function" ||
      typeof helpButton.getBoundingClientRect !== "function"
    ) {
      return;
    }
    try {
      const frameRect = frame.getBoundingClientRect();
      const buttonRect = helpButton.getBoundingClientRect();
      const panelRect = panel.getBoundingClientRect();
      const top = Math.max(8, Math.round(buttonRect.bottom - frameRect.top + 6));
      const available = Math.max(160, Math.round(frameRect.width - 16));
      const width = Math.min(panelRect.width || 360, available);
      let left = Math.round(buttonRect.left - frameRect.left);
      left = Math.max(8, Math.min(left, Math.round(frameRect.width - width - 8)));
      setStyle(panel, "top", top + "px");
      setStyle(panel, "left", left + "px");
      setStyle(panel, "right", "auto");
      if (frameRect.height > 0) {
        setStyle(panel, "maxHeight", Math.max(160, Math.min(560, Math.round(frameRect.height - top - 12))) + "px");
      }
    } catch {
      // Keep the CSS fallback position.
    }
  }

  function openHelp() {
    if (destroyed || helpOpen) return;
    closePlanDialog(false);
    closeDrawer();

    const scrim = element(doc, "div", "hive-overlay hive-help-scrim");
    scrim.addEventListener("click", () => {
      closeHelp();
    });

    const panel = element(doc, "div", "hive-help hive-menu");
    setAttr(panel, "role", "dialog");
    setAttr(panel, "aria-modal", "false");
    setAttr(panel, "aria-label", translate("help.aria"));

    const head = element(doc, "div", "hive-help-head");
    head.appendChild(element(doc, "div", "hive-help-title", translate("help.title")));
    const closeButton = element(doc, "button", "hive-btn hive-btn-ghost", translate("help.close"));
    setAttr(closeButton, "type", "button");
    setAttr(closeButton, "title", translate("help.closeAria"));
    setAttr(closeButton, "aria-label", translate("help.closeAria"));
    closeButton.addEventListener("click", () => {
      closeHelp();
    });
    head.appendChild(closeButton);
    panel.appendChild(head);

    const body = element(doc, "div", "hive-help-body");
    renderHelpContent(body, lastModel);
    panel.appendChild(body);

    frame.appendChild(scrim);
    frame.appendChild(panel);
    helpScrim = scrim;
    helpNode = panel;
    helpOpen = true;
    helpSignature = helpSignatureOf(lastModel);
    setAttr(helpButton, "aria-expanded", "true");
    positionHelp(panel);
    if (typeof doc.addEventListener === "function") {
      doc.addEventListener("keydown", onHelpKeydown);
    }
    if (typeof view.addEventListener === "function") {
      view.addEventListener("resize", onHelpResize);
    }
    focusNode(closeButton);
  }

  function toggleHelp() {
    if (helpOpen) closeHelp();
    else openHelp();
  }

  // --- toast ---------------------------------------------------------------

  function closeToast() {
    if (toastNode && toastNode.parentNode) toastNode.parentNode.removeChild(toastNode);
    toastNode = null;
  }

  function showToast(kind, title, detail) {
    closeToast();
    const node = element(doc, "div", "hive-toast " + (kind === "success" ? "is-success" : "is-error"));
    setAttr(node, "role", "alert");
    setAttr(node, "aria-live", "assertive");

    const head = element(doc, "div", "hive-toast-head");
    head.appendChild(
      element(doc, "div", "hive-toast-title " + (kind === "success" ? "is-success" : "is-error"), title),
    );
    const closeButton = element(doc, "button", "hive-btn hive-btn-ghost", "×");
    setAttr(closeButton, "type", "button");
    setAttr(closeButton, "title", translate("toast.dismiss"));
    setAttr(closeButton, "aria-label", translate("toast.dismiss"));
    closeButton.addEventListener("click", closeToast);
    head.appendChild(closeButton);
    node.appendChild(head);

    if (detail) node.appendChild(element(doc, "div", "hive-toast-detail", detail));
    frame.appendChild(node);
    toastNode = node;
  }

  // --- plan dialog ---------------------------------------------------------

  function fieldValue(node) {
    if (!node) return "";
    return node.value === null || node.value === undefined ? "" : String(node.value);
  }

  function setPlanError(state, message) {
    if (!state) return;
    state.nodes.error.textContent = message || "";
  }

  function clearPlanError(state) {
    setPlanError(state, "");
  }

  function setButtonCopy(button, label, aria) {
    if (!button) return;
    button.textContent = label;
    setAttr(button, "title", aria || label);
    setAttr(button, "aria-label", aria || label);
  }

  function updatePlanApply(state) {
    if (!state) return;
    const disabled = state.busy || !state.previewed || state.cards.length === 0;
    state.nodes.apply.disabled = disabled;
    if (!state.busy) setButtonCopy(state.nodes.apply, translate("plan.write"), translate("plan.writeAria"));
  }

  function setPlanBusy(state, busy, mode) {
    if (!state) return;
    state.busy = busy;
    state.nodes.goal.disabled = busy;
    state.nodes.maxCards.disabled = busy;
    state.nodes.preview.disabled = busy;
    if (busy && mode === "preview") {
      setButtonCopy(state.nodes.preview, translate("plan.previewing"), translate("plan.previewing"));
      state.nodes.apply.disabled = true;
    } else {
      setButtonCopy(state.nodes.preview, translate("plan.preview"), translate("plan.previewAria"));
    }
    if (busy && mode === "apply") {
      setButtonCopy(state.nodes.apply, translate("plan.writing"), translate("plan.writing"));
    } else if (!busy) {
      setButtonCopy(state.nodes.apply, translate("plan.write"), translate("plan.writeAria"));
    }
    if (!busy) updatePlanApply(state);
  }

  function renderPlanPreview(state) {
    if (!state) return;
    clearNode(state.nodes.list);
    state.nodes.count.textContent = "";
    if (!state.previewed) {
      state.nodes.list.appendChild(element(doc, "div", "hive-plan-empty", translate("plan.empty")));
      return;
    }
    if (state.cards.length === 0) {
      state.nodes.list.appendChild(element(doc, "div", "hive-plan-empty", translate("plan.emptyResult")));
      return;
    }
    state.nodes.count.textContent = String(state.cards.length);
    for (const card of state.cards) {
      const item = element(doc, "div", "hive-plan-item");
      const titleRow = element(doc, "div", "hive-plan-item-title");
      titleRow.appendChild(element(doc, "span", null, card.title || translate("card.untitled")));
      if (card.key) titleRow.appendChild(element(doc, "span", "hive-plan-key", card.key));
      item.appendChild(titleRow);
      item.appendChild(
        element(doc, "div", "hive-plan-meta", translate("plan.role") + " " + (card.role || translate("plan.none"))),
      );
      item.appendChild(
        element(
          doc,
          "div",
          "hive-plan-meta",
          translate("plan.scope") +
            " " +
            (card.scope.length ? card.scope.join(", ") : translate("plan.none")),
        ),
      );
      item.appendChild(
        element(
          doc,
          "div",
          "hive-plan-meta",
          translate("plan.deps") + " " + (card.after.length ? card.after.join(", ") : translate("plan.none")),
        ),
      );
      state.nodes.list.appendChild(item);
    }
  }

  function onPlanKeydown(event) {
    if (!event) return;
    if (event.key === "Escape" || event.key === "Esc") {
      closePlanDialog();
      return;
    }
    if (event.key !== "Tab") return;
    const items = planFocusables.filter((node) => node && !node.disabled);
    if (items.length === 0) return;
    const active = doc.activeElement;
    let index = items.indexOf(active);
    if (index < 0) {
      if (typeof event.preventDefault === "function") event.preventDefault();
      focusNode(items[event.shiftKey ? items.length - 1 : 0]);
      return;
    }
    if (!event.shiftKey && index === items.length - 1) {
      if (typeof event.preventDefault === "function") event.preventDefault();
      focusNode(items[0]);
    } else if (event.shiftKey && index === 0) {
      if (typeof event.preventDefault === "function") event.preventDefault();
      focusNode(items[items.length - 1]);
    }
  }

  function closePlanDialog(restoreFocus = true) {
    closeModalDialog(planOverlay);
    planOverlay = null;
    planDialogNode = null;
    planState = null;
    planFocusables = [];
    if (typeof doc.removeEventListener === "function") {
      doc.removeEventListener("keydown", onPlanKeydown);
    }
    if (restoreFocus && !destroyed) focusNode(planTriggerButton);
  }

  function openPlanDialog(trigger) {
    if (destroyed || !lastModel || !lastModel.writable) return;
    closeHelp(false);
    closeAddDialog(false);
    closeDrawer();
    planTriggerButton = trigger || planTriggerButton || null;

    const dialog = element(doc, "dialog", "hive-dialog");
    bindDialogDismiss(dialog, () => closePlanDialog());
    setAttr(dialog, "role", "dialog");
    setAttr(dialog, "aria-modal", "true");
    setAttr(dialog, "aria-label", translate("plan.dialogAria"));

    const head = element(doc, "div", "hive-dialog-head");
    const titleBox = element(doc, "div", "hive-dialog-head-title");
    titleBox.appendChild(element(doc, "h2", "hive-dialog-title", translate("plan.dialogTitle")));
    head.appendChild(titleBox);

    const closeButton = dialogCloseButton(() => {
      closePlanDialog();
    });
    head.appendChild(closeButton);
    dialog.appendChild(head);

    const body = element(doc, "div", "hive-dialog-body");

    const goalField = element(doc, "label", "hive-field");
    goalField.appendChild(element(doc, "span", "hive-field-label", translate("plan.goal")));
    const goalInput = element(doc, "textarea", "hive-textarea");
    goalInput.value = "";
    setAttr(goalInput, "placeholder", translate("plan.goalHint"));
    setAttr(goalInput, "aria-label", translate("plan.goal"));
    goalField.appendChild(goalInput);
    goalField.appendChild(element(doc, "span", "hive-field-hint", translate("plan.goalHint")));
    body.appendChild(goalField);

    const row = element(doc, "div", "hive-field-row");
    const maxField = element(doc, "label", "hive-field is-narrow");
    maxField.appendChild(element(doc, "span", "hive-field-label", translate("plan.maxCards")));
    const maxInput = element(doc, "input", "hive-input");
    setAttr(maxInput, "type", "number");
    setAttr(maxInput, "min", String(MIN_PLAN_CARDS));
    setAttr(maxInput, "step", "1");
    setAttr(maxInput, "aria-label", translate("plan.maxCards"));
    maxInput.value = String(DEFAULT_PLAN_CARDS);
    maxField.appendChild(maxInput);
    maxField.appendChild(element(doc, "span", "hive-field-hint", translate("plan.maxCardsHint")));
    row.appendChild(maxField);

    const previewButton = element(doc, "button", "hive-btn", translate("plan.preview"));
    setAttr(previewButton, "type", "button");
    setButtonCopy(previewButton, translate("plan.preview"), translate("plan.previewAria"));
    previewButton.addEventListener("click", () => {
      void previewPlan();
    });
    row.appendChild(previewButton);
    body.appendChild(row);

    const previewHead = element(doc, "div", "hive-plan-preview-head");
    previewHead.appendChild(element(doc, "span", null, translate("plan.previewTitle")));
    const countNode = element(doc, "span", "hive-plan-count", "");
    previewHead.appendChild(countNode);
    body.appendChild(previewHead);

    const listNode = element(doc, "div", "hive-plan-list");
    listNode.appendChild(element(doc, "div", "hive-plan-empty", translate("plan.empty")));
    body.appendChild(listNode);
    const hint = element(doc, "div", "hive-plan-hint", translate("plan.applyHint"));
    body.appendChild(hint);

    const errorNode = element(doc, "div", "hive-plan-error", "");
    body.appendChild(errorNode);
    dialog.appendChild(body);

    const foot = element(doc, "div", "hive-dialog-foot");
    const cancelButton = element(doc, "button", "hive-btn", translate("plan.cancel"));
    setAttr(cancelButton, "type", "button");
    setAttr(cancelButton, "title", translate("plan.cancelAria"));
    setAttr(cancelButton, "aria-label", translate("plan.cancelAria"));
    cancelButton.addEventListener("click", () => {
      closePlanDialog();
    });
    foot.appendChild(cancelButton);

    const applyButton = element(doc, "button", "hive-btn hive-settings-primary", translate("plan.write"));
    setAttr(applyButton, "type", "button");
    setButtonCopy(applyButton, translate("plan.write"), translate("plan.writeAria"));
    applyButton.disabled = true;
    applyButton.addEventListener("click", () => {
      void applyPlan();
    });
    foot.appendChild(applyButton);
    dialog.appendChild(foot);

    showModalDialog(dialog);
    planOverlay = dialog;
    planDialogNode = dialog;
    planFocusables = [closeButton, goalInput, maxInput, previewButton, cancelButton, applyButton];
    planState = {
      cards: [],
      previewed: false,
      goal: "",
      maxCards: DEFAULT_PLAN_CARDS,
      token: 0,
      busy: false,
      nodes: {
        goal: goalInput,
        maxCards: maxInput,
        preview: previewButton,
        apply: applyButton,
        error: errorNode,
        list: listNode,
        count: countNode,
      },
    };
    if (typeof doc.addEventListener === "function") {
      doc.addEventListener("keydown", onPlanKeydown);
    }
    focusNode(goalInput);
  }

  // --- agent concurrency settings -----------------------------------------

  function currentSupervisorRow() {
    if (!lastModel) return null;
    return supervisorData.find((row) => row.repo === lastModel.repo) || null;
  }

  function roleRowsForCurrentRepo(row) {
    const roles = new Map();
    const ensure = (name) => {
      if (!roles.has(name)) roles.set(name, { role: name, limit: null, runtime: null, inFlight: null, queued: null, source: "default", adapter: null, model: null, modelLimit: false });
      return roles.get(name);
    };

    if (row && Array.isArray(row.roles)) {
      for (const role of row.roles) {
        if (!isRecord(role)) continue;
        const name = asString(role.role);
        if (!name) continue;
        const entry = ensure(name);
        entry.inFlight = supervisorNumber(role.inFlight);
        entry.queued = supervisorNumber(role.queued);
        const supervisorSource = normalizeLimitSource(role.source || role.limitSource || role.limit_source);
        if (supervisorSource !== null) entry.supervisorSource = supervisorSource;
        const limit = supervisorNumber(role.limit);
        if (limit !== null) entry.limit = limit;
        const runtime = supervisorNumber(role.runtime);
        if (runtime !== null) entry.runtime = runtime;
      }
    }

    const baseLimits = row && isRecord(row.limits) && isRecord(row.limits.base) ? row.limits.base : null;
    if (baseLimits) {
      for (const [name, rawLimit] of Object.entries(baseLimits)) {
        const number = supervisorNumber(rawLimit);
        if (!name || number === null) continue;
        const entry = ensure(name);
        entry.limit = number;
        entry.supervisorSource = "limits";
      }
    }

    const modelRoles = lastModel && lastModel.roles && Array.isArray(lastModel.roles.list) ? lastModel.roles.list : [];
    for (const modelRole of modelRoles) {
      const name = asString(modelRole && modelRole.name);
      if (!name) continue;
      const entry = ensure(name);
      if (modelRole.adapter) entry.adapter = modelRole.adapter;
      if (modelRole.model) entry.model = modelRole.model;
      const modelSource = normalizeLimitSource(modelRole.source || modelRole.limitSource || modelRole.limit_source);
      if (modelSource !== null) entry.modelSource = modelSource;
      const limit = supervisorNumber(modelRole.limit);
      if (limit !== null) {
        entry.limit = limit;
        entry.modelLimit = true;
      }
    }

    const savedLimits = lastModel && lastModel.roles && isRecord(lastModel.roles.limits) ? lastModel.roles.limits : {};
    for (const [name, rawLimit] of Object.entries(savedLimits)) {
      if (!name) continue;
      const entry = ensure(name);
      const limit = supervisorNumber(rawLimit);
      if (limit !== null) entry.limit = limit;
    }

    const addTaskRole = (role) => {
      const name = asString(role);
      if (name) ensure(name);
    };
    if (lastModel) {
      for (const task of lastModel.taskList || []) addTaskRole(task.role);
      for (const cards of Object.values(lastModel.lanes || {})) {
        for (const card of cards || []) addTaskRole(card.role);
      }
      for (const name of Object.keys((lastModel.stats && lastModel.stats.byRole) || {})) addTaskRole(name);
    }

    for (const entry of roles.values()) {
      const persisted = lastModel && lastModel.roles && isRecord(lastModel.roles.limits)
        ? supervisorNumber(lastModel.roles.limits[entry.role])
        : null;
      const supervisorRole = row && Array.isArray(row.roles)
        ? row.roles.find((candidate) => isRecord(candidate) && asString(candidate.role) === entry.role)
        : null;
      const supervisorLimit = supervisorRole ? supervisorNumber(supervisorRole.limit) : null;
      if (persisted !== null) {
        entry.limit = persisted;
        entry.source = "limits";
      } else if (supervisorLimit !== null) {
        entry.limit = supervisorLimit;
        entry.source = entry.supervisorSource || "config";
      } else if (entry.modelLimit) {
        entry.source = entry.modelSource || "limits";
      } else {
        entry.source = "default";
      }
    }
    return [...roles.values()].sort((left, right) => left.role.localeCompare(right.role));
  }

  function limitsNumberText(value) {
    return supervisorNumber(value) === null ? "—" : String(supervisorNumber(value));
  }

  function setLimitsError(message) {
    if (!limitsState) return;
    limitsState.errorNode.textContent = message || "";
    limitsState.errorNode.className = "hive-limits-error" + (message ? "" : " is-hidden");
  }

  function limitsFocusableNodes() {
    return limitsFocusables.filter((node) => node && !node.disabled);
  }

  function onLimitsKeydown(event) {
    if (!event) return;
    if (event.key === "Escape" || event.key === "Esc") {
      closeLimitsDialog();
      return;
    }
    if (event.key !== "Tab") return;
    const items = limitsFocusableNodes();
    if (items.length === 0) return;
    const active = doc.activeElement;
    let index = items.indexOf(active);
    if (index < 0) {
      if (typeof event.preventDefault === "function") event.preventDefault();
      focusNode(items[event.shiftKey ? items.length - 1 : 0]);
      return;
    }
    if (!event.shiftKey && index === items.length - 1) {
      if (typeof event.preventDefault === "function") event.preventDefault();
      focusNode(items[0]);
    } else if (event.shiftKey && index === 0) {
      if (typeof event.preventDefault === "function") event.preventDefault();
      focusNode(items[items.length - 1]);
    }
  }

  function closeLimitsDialog(restoreFocus = true) {
    closeModalDialog(limitsOverlay);
    limitsOverlay = null;
    limitsDialogNode = null;
    watchSectionRefresh = null;
    limitsState = null;
    limitsFocusables = [];
    if (typeof doc.removeEventListener === "function") {
      doc.removeEventListener("keydown", onLimitsKeydown);
    }
    if (restoreFocus && !destroyed) focusNode(limitsTriggerButton);
  }

  function openLimitsDialog(trigger) {
    if (destroyed || !lastModel) return;
    closeHelp(false);
    closePlanDialog(false);
    closeAddDialog(false);
    closeDrawer();
    closeToast();
    if (limitsDialogNode) closeLimitsDialog(false);
    limitsTriggerButton = trigger || settingsButton;

    const repo = lastModel.repo || "";
    const writable = Boolean(lastModel.writable);
    const supervisorAvailable = supervisorData.length > 0;
    const rows = roleRowsForCurrentRepo(currentSupervisorRow());
    const dialog = element(doc, "dialog", "hive-dialog hive-settings-dialog");
    bindDialogDismiss(dialog, () => closeLimitsDialog());
    setAttr(dialog, "role", "dialog");
    setAttr(dialog, "aria-modal", "true");
    setAttr(dialog, "aria-label", translate("settings.aria"));

    const head = element(doc, "div", "hive-dialog-head");
    const titleBox = element(doc, "div", "hive-dialog-head-title");
    titleBox.appendChild(element(doc, "h2", "hive-dialog-title", translate("settings.title")));
    head.appendChild(titleBox);
    const closeButton = dialogCloseButton(() => {
      closeLimitsDialog();
    });
    head.appendChild(closeButton);
    dialog.appendChild(head);

    const body = element(doc, "div", "hive-dialog-body");
    if (!writable) {
      body.appendChild(element(doc, "div", "hive-settings-note", translate("settings.readOnly")));
    }

    const roleSection = element(doc, "section", "hive-settings-section");
    const roleForm = element(doc, "div", "hive-field-row hive-settings-role-form");
    const roleNameField = element(doc, "label", "hive-field");
    roleNameField.appendChild(element(doc, "span", "hive-field-label", translate("settings.roleName")));
    const roleNameInput = element(doc, "input", "hive-input hive-settings-role-name");
    setAttr(roleNameInput, "type", "text");
    setAttr(roleNameInput, "autocomplete", "off");
    setAttr(roleNameInput, "placeholder", translate("settings.roleNameExample"));
    setAttr(roleNameInput, "aria-label", translate("settings.roleNameAria"));
    setAttr(roleNameInput, "pattern", "[a-z0-9]+(?:-[a-z0-9]+)*");
    roleNameField.appendChild(roleNameInput);
    roleNameField.appendChild(element(doc, "span", "hive-field-hint", translate("settings.roleNameHint")));
    roleForm.appendChild(roleNameField);

    const adapterField = element(doc, "label", "hive-field is-narrow");
    adapterField.appendChild(element(doc, "span", "hive-field-label", translate("settings.adapter")));
    const adapterInput = element(doc, "select", "hive-input hive-settings-role-adapter");
    setAttr(adapterInput, "aria-label", translate("settings.adapterAria"));
    for (const adapter of ["dsh", "claude", "codex"]) {
      const option = element(doc, "option", null, adapter);
      setAttr(option, "value", adapter);
      adapterInput.appendChild(option);
    }
    adapterInput.value = "dsh";
    adapterField.appendChild(adapterInput);
    roleForm.appendChild(adapterField);

    const modelField = element(doc, "label", "hive-field is-narrow");
    modelField.appendChild(element(doc, "span", "hive-field-label", translate("settings.model")));
    const modelInput = element(doc, "input", "hive-input hive-settings-role-model");
    setAttr(modelInput, "type", "text");
    setAttr(modelInput, "autocomplete", "off");
    setAttr(modelInput, "placeholder", translate("settings.modelOptional"));
    setAttr(modelInput, "aria-label", translate("settings.modelAria"));
    modelField.appendChild(modelInput);
    roleForm.appendChild(modelField);
    roleSection.appendChild(roleForm);

    const roleDescriptionField = element(doc, "label", "hive-field hive-settings-role-description");
    roleDescriptionField.appendChild(element(doc, "span", "hive-field-label", translate("settings.roleDescription")));
    const roleDescriptionInput = element(doc, "textarea", "hive-textarea hive-settings-role-description-input");
    setAttr(roleDescriptionInput, "maxlength", "2000");
    setAttr(roleDescriptionInput, "rows", "3");
    setAttr(roleDescriptionInput, "aria-label", translate("settings.roleDescriptionAria"));
    roleDescriptionField.appendChild(roleDescriptionInput);
    roleDescriptionField.appendChild(
      element(
        doc,
        "span",
        "hive-field-hint",
        translate("settings.roleDescriptionHint") + " · " + translate("settings.roleDescriptionMax"),
      ),
    );
    roleSection.appendChild(roleDescriptionField);

    const roleErrorNode = element(doc, "div", "hive-limits-error is-hidden", "");
    roleSection.appendChild(roleErrorNode);
    const addRoleButton = element(
      doc,
      "button",
      "hive-btn hive-settings-add-role hive-settings-secondary",
      translate("settings.addRoleButton"),
    );
    setAttr(addRoleButton, "type", "button");
    setAttr(addRoleButton, "title", translate("settings.addRoleAria"));
    setAttr(addRoleButton, "aria-label", translate("settings.addRoleAria"));
    addRoleButton.disabled = !writable;
    addRoleButton.addEventListener("click", () => {
      void saveRole();
    });
    const roleActions = element(doc, "div", "hive-settings-form-actions hive-settings-role-actions");
    roleActions.appendChild(addRoleButton);
    roleSection.appendChild(roleActions);
    if (!writable) {
      roleNameInput.disabled = true;
      adapterInput.disabled = true;
      modelInput.disabled = true;
      roleDescriptionInput.disabled = true;
    }
    const limitsSection = element(doc, "section", "hive-settings-section");
    limitsSection.appendChild(element(doc, "div", "hive-limits-description", translate("limits.description")));
    const rowNodes = [];
    if (!supervisorAvailable) {
      limitsSection.appendChild(element(doc, "div", "hive-settings-note", translate("settings.supervisorUnavailable")));
    }
    if (rows.length === 0) {
      limitsSection.appendChild(element(doc, "div", "hive-limits-empty", translate("limits.none")));
    } else {
      const table = element(doc, "div", "hive-limits-table");
      const header = element(doc, "div", "hive-limits-row is-head");
      header.appendChild(element(doc, "span", "hive-limits-cell", translate("limits.role")));
      header.appendChild(element(doc, "span", "hive-limits-cell is-number", translate("limits.limit")));
      header.appendChild(element(doc, "span", "hive-limits-cell", translate("limits.source")));
      header.appendChild(element(doc, "span", "hive-limits-cell is-number", translate("limits.inFlight")));
      header.appendChild(element(doc, "span", "hive-limits-cell is-number", translate("limits.queued")));
      header.appendChild(element(doc, "span", "hive-limits-cell is-action", ""));
      table.appendChild(header);

      for (const role of rows) {
        const roleRow = element(doc, "div", "hive-limits-row");
        roleRow.appendChild(element(doc, "span", "hive-limits-role", role.role));
        const input = element(doc, "input", "hive-input hive-limits-input");
        setAttr(input, "type", "number");
        setAttr(input, "min", "0");
        setAttr(input, "max", "999");
        setAttr(input, "step", "1");
        setAttr(input, "inputmode", "numeric");
        setAttr(input, "aria-label", translate("limits.limitAria").replace("{role}", role.role));
        const effectiveLimit = supervisorNumber(role.limit);
        input.value = effectiveLimit === null ? "" : String(effectiveLimit);
        if (effectiveLimit === null) setAttr(input, "placeholder", "—");
        input.disabled = !writable || !supervisorAvailable;
        roleRow.appendChild(input);
        const sourceKey = role.source === "limits" ? "limits.source.limits" : role.source === "config" ? "limits.source.config" : "limits.source.default";
        const sourceCell = element(doc, "span", "hive-limits-cell hive-limits-source", translate(sourceKey));
        if (role.runtime !== null) {
          sourceCell.appendChild(
            element(
              doc,
              "span",
              "hive-limits-runtime",
              " · " + translate("limits.runtime")
                .replace("{cap}", role.limit === null ? "—" : String(role.limit))
                .replace("{runtime}", String(role.runtime)),
            ),
          );
        }
        roleRow.appendChild(sourceCell);
        roleRow.appendChild(element(doc, "span", "hive-limits-cell is-number", limitsNumberText(role.inFlight)));
        roleRow.appendChild(element(doc, "span", "hive-limits-cell is-number", limitsNumberText(role.queued)));
        if (writable) {
          const removeButton = element(doc, "button", "hive-btn hive-btn-ghost hive-btn-danger hive-role-remove", "×");
          setAttr(removeButton, "type", "button");
          const removeTitle = translate("limits.removeRoleAria").replace("{name}", role.role);
          setAttr(removeButton, "title", removeTitle);
          setAttr(removeButton, "aria-label", removeTitle);
          removeButton.addEventListener("click", () => {
            void removeRole(role.role, role.inFlight, removeButton);
          });
          roleRow.appendChild(removeButton);
        } else {
          roleRow.appendChild(element(doc, "span", "hive-limits-cell is-action", ""));
        }
        table.appendChild(roleRow);
        rowNodes.push({ role: role.role, input, initial: String(input.value) });
      }
      limitsSection.appendChild(table);
      limitsSection.appendChild(element(doc, "div", "hive-limits-hint", translate("limits.defaultHint")));
    }

    const errorNode = element(doc, "div", "hive-limits-error is-hidden", "");
    limitsSection.appendChild(errorNode);
    const saveButton = element(
      doc,
      "button",
      "hive-btn hive-settings-save hive-settings-primary",
      translate("settings.saveLimits"),
    );
    setAttr(saveButton, "type", "button");
    setAttr(saveButton, "title", translate("limits.saveAria").replace("{repo}", repo));
    setAttr(saveButton, "aria-label", translate("limits.saveAria").replace("{repo}", repo));
    saveButton.disabled = !writable || !supervisorAvailable || rows.length === 0;
    saveButton.addEventListener("click", () => {
      void saveBeeCounts();
    });
    const limitsActions = element(doc, "div", "hive-settings-form-actions hive-settings-limits-actions");
    limitsActions.appendChild(saveButton);
    limitsSection.appendChild(limitsActions);

    const queenSection = element(doc, "section", "hive-settings-section");
    queenSection.appendChild(element(doc, "div", "hive-settings-section-title", translate("help.queen")));
    const queenDescription = element(doc, "div", "hive-help-desc hive-help-queen");
    appendCodeText(queenDescription, translate("help.queenDesc"), "/queen off");
    queenSection.appendChild(queenDescription);
    const otherSection = element(doc, "section", "hive-settings-section hive-settings-other");
    otherSection.appendChild(element(doc, "div", "hive-settings-section-title", translate("settings.otherTitle")));
    otherSection.appendChild(element(doc, "div", "hive-settings-note", translate("settings.stealthDesc")));
    const stealthButton = element(doc, "button", "hive-btn hive-settings-stealth", translate("settings.stealthButton"));
    setAttr(stealthButton, "type", "button");
    setAttr(stealthButton, "title", translate("settings.stealthButton"));
    setAttr(stealthButton, "aria-label", translate("settings.stealthButton"));
    stealthButton.disabled = !writable;
    const stealthResult = element(doc, "div", "hive-settings-note hive-stealth-result is-hidden", "");
    setAttr(stealthResult, "role", "status");
    setAttr(stealthResult, "aria-live", "polite");
    setAttr(stealthResult, "aria-label", translate("settings.stealthResultAria"));
    otherSection.appendChild(stealthButton);
    otherSection.appendChild(stealthResult);

    function stealthValueList(value) {
      if (Array.isArray(value)) {
        return value.map((entry) => {
          if (entry && typeof entry === "object") return String(entry.path || entry.file || entry.name || JSON.stringify(entry));
          return String(entry);
        });
      }
      if (value && typeof value === "object") {
        const nested = value.paths ?? value.files ?? value.items;
        if (Array.isArray(nested)) return stealthValueList(nested);
        return null;
      }
      if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
      if (typeof value === "string" && value.trim() !== "") {
        return value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      }
      return null;
    }

    function parseStealthPayload(payload) {
      const data = payload && typeof payload === "object" && !Array.isArray(payload) ? { ...payload } : {};
      let text = typeof data.stdout === "string" ? data.stdout.trim() : "";
      if (text !== "") {
        try {
          const parsed = JSON.parse(text);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            Object.assign(data, parsed);
            text = "";
          }
        } catch {
          // Keep non-JSON stdout as the human-readable result.
        }
      }
      return {
        excluded: stealthValueList(data.excluded),
        skipped: stealthValueList(data.skipped),
        text,
      };
    }

    function stealthLine(labelKey, value) {
      let count;
      let items = "";
      if (Array.isArray(value)) {
        count = value.length;
        items = value.slice(0, 20).join(", ");
        if (value.length > 20) items += ", …";
      } else {
        count = value;
      }
      return translate(labelKey).replace("{count}", String(count)).replace("{items}", items);
    }

    function renderStealthResult(parsed) {
      stealthResult.textContent = "";
      stealthResult.className = "hive-settings-note hive-stealth-result";
      const rows = [];
      if (parsed.excluded !== null) rows.push(stealthLine("settings.stealthExcluded", parsed.excluded));
      if (parsed.skipped !== null) rows.push(stealthLine("settings.stealthSkipped", parsed.skipped));
      if (rows.length === 0) rows.push(parsed.text || translate("settings.stealthEmpty"));
      for (const row of rows) stealthResult.appendChild(element(doc, "div", "hive-stealth-row", row));
    }

    async function runStealthMode() {
      if (stealthButton.disabled) return;
      if (!askConfirm(translate("settings.stealthConfirm"))) return;
      const label = stealthButton.textContent;
      stealthButton.disabled = true;
      stealthButton.textContent = translate("settings.stealthRunning");
      stealthResult.className = "hive-settings-note hive-stealth-result is-hidden";
      try {
        const result = await requestAction("init", { mode: "stealth" });
        if (!result.ok) {
          const detail = actionErrorDetail(result.error) || translate("settings.stealthFailed");
          stealthResult.textContent = translate("settings.stealthFailed") + ": " + detail;
          stealthResult.className = "hive-settings-note hive-stealth-result is-error";
          showToast("error", translate("settings.stealthFailed"), detail);
          return;
        }
        const parsed = parseStealthPayload(result.payload);
        renderStealthResult(parsed);
        showToast("success", translate("settings.stealthDone"), "");
      } finally {
        stealthButton.disabled = !writable;
        stealthButton.textContent = label;
      }
    }

    stealthButton.addEventListener("click", () => {
      void runStealthMode();
    });

    const gcButton = element(doc, "button", "hive-btn hive-settings-gc", translate("settings.gcButton"));
    setAttr(gcButton, "type", "button");
    setAttr(gcButton, "title", translate("settings.gcButton"));
    setAttr(gcButton, "aria-label", translate("settings.gcButton"));
    gcButton.disabled = !writable;
    const gcResult = element(doc, "div", "hive-settings-note hive-gc-result is-hidden", "");
    setAttr(gcResult, "role", "status");
    setAttr(gcResult, "aria-live", "polite");
    setAttr(gcResult, "aria-label", translate("settings.gcResultAria"));
    otherSection.appendChild(gcButton);
    otherSection.appendChild(gcResult);

    function parseGcPayload(payload) {
      const data = payload && typeof payload === "object" && !Array.isArray(payload) ? { ...payload } : {};
      if (typeof data.stdout === "string" && data.stdout.trim() !== "") {
        try {
          const parsed = JSON.parse(data.stdout);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) Object.assign(data, parsed);
        } catch {
          // A non-JSON stdout is shown as-is below.
        }
      }
      const tasksValue = Array.isArray(data.archivedTasks) ? data.archivedTasks.length : data.archivedTasks;
      return {
        archivedTasks: supervisorNumber(tasksValue),
        archivedEventsBytes: supervisorNumber(data.archivedEventsBytes),
        raw: typeof data.stdout === "string" ? data.stdout.trim() : "",
      };
    }

    function renderGcResult(parsed) {
      gcResult.textContent = "";
      gcResult.className = "hive-settings-note hive-gc-result";
      const rows = [];
      if (parsed.archivedTasks !== null) rows.push(translate("settings.gcArchivedTasks").replace("{count}", String(parsed.archivedTasks)));
      if (parsed.archivedEventsBytes !== null) rows.push(translate("settings.gcArchivedEvents").replace("{count}", String(parsed.archivedEventsBytes)));
      if (rows.length === 0) rows.push(parsed.raw || translate("settings.gcEmpty"));
      for (const row of rows) gcResult.appendChild(element(doc, "div", "hive-gc-row", row));
    }

    async function runGc() {
      if (gcButton.disabled) return;
      if (!askConfirm(translate("settings.gcConfirm").replace("{days}", "90"))) return;
      const label = gcButton.textContent;
      gcButton.disabled = true;
      gcButton.textContent = translate("settings.gcRunning");
      gcResult.className = "hive-settings-note hive-gc-result is-hidden";
      try {
        const result = await requestAction("gc", { beforeDays: 90 });
        if (!result.ok) {
          const detail = actionErrorDetail(result.error) || translate("settings.gcFailed");
          const claimed = /claim|认领/i.test(detail) || result.error?.claimed === true;
          const message = claimed ? translate("settings.gcClaimed") : translate("settings.gcFailed") + ": " + detail;
          gcResult.textContent = message;
          gcResult.className = "hive-settings-note hive-gc-result is-error";
          showToast("error", claimed ? translate("settings.gcClaimed") : translate("settings.gcFailed"), claimed ? "" : detail);
          return;
        }
        renderGcResult(parseGcPayload(result.payload));
        showToast("success", translate("settings.gcDone"), "");
      } finally {
        gcButton.disabled = !writable;
        gcButton.textContent = label;
      }
    }

    gcButton.addEventListener("click", () => {
      void runGc();
    });

    const watchesSection = element(doc, "section", "hive-settings-section hive-watches");
    watchesSection.appendChild(element(doc, "div", "hive-settings-section-title", translate("settings.watchesTitle")));
    const watchesEmpty = element(doc, "div", "hive-settings-note hive-watches-empty", translate("settings.watchesEmpty"));
    const watchesList = element(doc, "div", "hive-watch-list");
    watchesSection.appendChild(watchesEmpty);
    watchesSection.appendChild(watchesList);

    const watchForm = element(doc, "div", "hive-field-row hive-watch-form");
    const watchFields = {};
    for (const [key, labelKey, placeholder] of [
      ["name", "settings.watchesName", "watcher"],
      ["repo", "settings.watchesRepo", "/path/to/repo"],
      ["ref", "settings.watchesRef", "main"],
      ["paths", "settings.watchesPaths", "src/**, docs/**"],
    ]) {
      const field = element(doc, "label", "hive-field");
      field.appendChild(element(doc, "span", "hive-field-label", translate(labelKey)));
      const input = element(doc, "input", "hive-input hive-watch-" + key + "-input");
      setAttr(input, "type", "text");
      setAttr(input, "autocomplete", "off");
      setAttr(input, "placeholder", placeholder);
      setAttr(input, "aria-label", translate(labelKey));
      input.disabled = !writable;
      field.appendChild(input);
      watchForm.appendChild(field);
      watchFields[key] = input;
    }
    const createField = element(doc, "label", "hive-field hive-watch-create-field");
    const createInput = element(doc, "input", "hive-watch-create-input");
    setAttr(createInput, "type", "checkbox");
    createInput.disabled = !writable;
    createField.appendChild(createInput);
    createField.appendChild(element(doc, "span", "hive-field-label", translate("settings.watchesCreateTasks")));
    watchForm.appendChild(createField);
    watchesSection.appendChild(watchForm);
    const watchesError = element(doc, "div", "hive-limits-error hive-watches-error is-hidden", "");
    const watchAdd = element(doc, "button", "hive-btn hive-settings-primary hive-watch-add", translate("settings.watchesAdd"));
    setAttr(watchAdd, "type", "button");
    watchAdd.disabled = !writable;
    watchAdd.addEventListener("click", () => {
      void addWatch();
    });
    const watchActions = element(doc, "div", "hive-settings-form-actions");
    watchActions.appendChild(watchAdd);
    watchesSection.appendChild(watchActions);
    watchesSection.appendChild(watchesError);

    function setWatchError(message) {
      watchesError.textContent = message || "";
      watchesError.className = "hive-limits-error hive-watches-error" + (message ? "" : " is-hidden");
    }

    function renderWatches() {
      clearNode(watchesList);
      const watches = Array.isArray(supervisorWatches) ? supervisorWatches : [];
      setHidden(watchesEmpty, watches.length > 0);
      if (watches.length === 0) return;
      const header = element(doc, "div", "hive-watch-row is-head");
      for (const labelKey of ["settings.watchesName", "settings.watchesRepo", "settings.watchesPaths", "settings.watchesCreateTasks", "settings.watchesLastCheck", "settings.watchesLastChange", "settings.watchesError"]) {
        header.appendChild(element(doc, "span", "hive-watch-cell", translate(labelKey)));
      }
      header.appendChild(element(doc, "span", "hive-watch-cell is-action", ""));
      watchesList.appendChild(header);
      for (const watch of watches) {
        const row = element(doc, "div", "hive-watch-row");
        const cell = (value, className = "") => element(doc, "span", "hive-watch-cell " + className, value);
        row.appendChild(cell(watch.name, "hive-watch-name"));
        row.appendChild(cell(watch.repo || "—", "hive-watch-repo"));
        row.appendChild(cell(watch.paths.length > 0 ? watch.paths.join(", ") : "—", "hive-watch-paths"));
        row.appendChild(cell(translate(watch.createTasks ? "settings.watchesCreateYes" : "settings.watchesCreateNo"), "hive-watch-create"));
        row.appendChild(cell(watch.lastCheckAt ? formatRunStamp(watch.lastCheckAt) : "—", "hive-watch-check"));
        row.appendChild(cell(watch.lastChangeAt ? formatRunStamp(watch.lastChangeAt) : "—", "hive-watch-change"));
        row.appendChild(cell(watch.error || "—", "hive-watch-error"));
        const remove = element(doc, "button", "hive-btn hive-btn-ghost hive-btn-danger hive-watch-remove", translate("settings.watchesRemove"));
        setAttr(remove, "type", "button");
        setAttr(remove, "title", translate("settings.watchesRemove"));
        setAttr(remove, "aria-label", translate("settings.watchesRemove"));
        remove.disabled = !writable;
        remove.addEventListener("click", () => {
          void removeWatch(watch, remove);
        });
        row.appendChild(remove);
        watchesList.appendChild(row);
      }
    }

    async function refreshWatches() {
      await refreshSupervisor(true);
      renderWatches();
    }

    async function addWatch() {
      if (!writable || watchAdd.disabled) return;
      const name = asString(watchFields.name.value).trim();
      const repo = asString(watchFields.repo.value).trim();
      const ref = asString(watchFields.ref.value).trim();
      const paths = asString(watchFields.paths.value).trim().split(/[,，\s]+/).filter(Boolean);
      if (!name || !repo) {
        setWatchError(translate("settings.watchesInvalid"));
        return;
      }
      watchAdd.disabled = true;
      setWatchError("");
      try {
        const result = await requestAction("watch-add", {
          name,
          repo,
          ref,
          paths,
          createTasks: createInput.checked === true,
        });
        if (!result.ok) {
          setWatchError(actionErrorDetail(result.error) || translate("settings.watchesAddFailed"));
          showToast("error", translate("settings.watchesAddFailed"), actionErrorDetail(result.error));
          return;
        }
        watchFields.name.value = "";
        watchFields.repo.value = "";
        watchFields.ref.value = "";
        watchFields.paths.value = "";
        createInput.checked = false;
        showToast("success", translate("settings.watchesAdded"), "");
        await refreshWatches();
      } finally {
        watchAdd.disabled = !writable;
      }
    }

    async function removeWatch(watch, button) {
      if (!writable) return;
      if (!askConfirm(translate("settings.watchesRemoveConfirm").replace("{name}", watch.name))) return;
      button.disabled = true;
      setWatchError("");
      try {
        const result = await requestAction("watch-rm", { name: watch.name });
        if (!result.ok) {
          const detail = actionErrorDetail(result.error) || translate("settings.watchesRemoveFailed");
          setWatchError(detail);
          showToast("error", translate("settings.watchesRemoveFailed"), detail);
          return;
        }
        showToast("success", translate("settings.watchesRemoved"), "");
        await refreshWatches();
      } finally {
        button.disabled = !writable;
      }
    }

    watchSectionRefresh = renderWatches;
    renderWatches();
    otherSection.appendChild(watchesSection);

    const tabs = element(doc, "div", "hive-settings-tabs");
    setAttr(tabs, "role", "tablist");
    setAttr(tabs, "aria-label", translate("settings.tabsAria"));
    const panelWrap = element(doc, "div", "hive-settings-panels");
    const tabEntries = [
      { id: "limits", labelKey: "settings.tabLimits", section: limitsSection },
      { id: "role", labelKey: "settings.tabRole", section: roleSection },
      { id: "other", labelKey: "settings.tabOther", section: otherSection },
    ];
    const tabNodes = new Map();
    const panelNodes = new Map();

    function selectSettingsTab(name, focusTab) {
      const active = name === "role" || name === "other" ? name : "limits";
      settingsActiveTab = active;
      for (const entry of tabEntries) {
        const selected = entry.id === active;
        const tab = tabNodes.get(entry.id);
        const panel = panelNodes.get(entry.id);
        setAttr(tab, "aria-selected", selected ? "true" : "false");
        setAttr(tab, "tabindex", selected ? "0" : "-1");
        setHidden(panel, !selected);
      }
      if (focusTab) focusNode(tabNodes.get(active));
    }

    function onSettingsTabKeydown(event, current) {
      if (!event) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Home" && event.key !== "End") {
        return;
      }
      if (typeof event.preventDefault === "function") event.preventDefault();
      const index = tabEntries.findIndex((entry) => entry.id === current);
      let next = index;
      if (event.key === "ArrowLeft") next = index === 0 ? tabEntries.length - 1 : index - 1;
      else if (event.key === "ArrowRight") next = index === tabEntries.length - 1 ? 0 : index + 1;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = tabEntries.length - 1;
      selectSettingsTab(tabEntries[next].id, true);
    }

    for (const entry of tabEntries) {
      const tabId = "hive-settings-tab-" + entry.id;
      const panelId = "hive-settings-panel-" + entry.id;
      const tab = element(doc, "button", "hive-settings-tab", translate(entry.labelKey));
      setAttr(tab, "type", "button");
      setAttr(tab, "role", "tab");
      setAttr(tab, "id", tabId);
      setAttr(tab, "aria-controls", panelId);
      setAttr(tab, "aria-selected", "false");
      setAttr(tab, "tabindex", "-1");
      tab.addEventListener("click", () => selectSettingsTab(entry.id, true));
      tab.addEventListener("keydown", (event) => onSettingsTabKeydown(event, entry.id));
      tabs.appendChild(tab);
      tabNodes.set(entry.id, tab);

      const panel = element(doc, "div", "hive-settings-tabpanel");
      setAttr(panel, "role", "tabpanel");
      setAttr(panel, "id", panelId);
      setAttr(panel, "aria-labelledby", tabId);
      setHidden(panel, true);
      panel.appendChild(entry.section);
      panelWrap.appendChild(panel);
      panelNodes.set(entry.id, panel);
    }
    body.appendChild(tabs);
    body.appendChild(panelWrap);
    selectSettingsTab(settingsActiveTab, false);
    body.appendChild(queenSection);
    dialog.appendChild(body);

    showModalDialog(dialog);
    limitsOverlay = dialog;
    limitsDialogNode = dialog;
    limitsState = {
      repo,
      rows: rowNodes,
      errorNode,
      saveButton,
      busy: false,
      writable,
      supervisorAvailable,
      roleName: roleNameInput,
      roleAdapter: adapterInput,
      roleModel: modelInput,
      roleDescription: roleDescriptionInput,
      roleButton: addRoleButton,
      roleErrorNode,
      roleBusy: false,
    };
    limitsFocusables = [
      closeButton,
      roleNameInput,
      adapterInput,
      modelInput,
      roleDescriptionInput,
      addRoleButton,
      ...rowNodes.map((entry) => entry.input),
      saveButton,
    ];
    if (typeof doc.addEventListener === "function") {
      doc.addEventListener("keydown", onLimitsKeydown);
    }
    focusNode(writable ? roleNameInput : closeButton);
  }

  function setRoleError(message) {
    if (!limitsState) return;
    limitsState.roleErrorNode.textContent = message || "";
    limitsState.roleErrorNode.className = "hive-limits-error" + (message ? "" : " is-hidden");
  }

  async function saveRole() {
    const state = limitsState;
    if (!state || state.roleBusy || !state.writable) return;
    const name = String(state.roleName.value === null || state.roleName.value === undefined ? "" : state.roleName.value).trim();
    if (!/^[a-z][a-z0-9-]{1,31}$/.test(name)) {
      setRoleError(translate("settings.roleInvalid"));
      focusNode(state.roleName);
      return;
    }
    const adapter = ["dsh", "claude", "codex"].includes(String(state.roleAdapter.value || "dsh"))
      ? String(state.roleAdapter.value || "dsh")
      : "dsh";
    const model = String(state.roleModel.value === null || state.roleModel.value === undefined ? "" : state.roleModel.value).trim();
    if (model && !/^[A-Za-z0-9._:-]{1,64}$/.test(model)) {
      setRoleError(translate("settings.modelInvalid"));
      focusNode(state.roleModel);
      return;
    }
    const description = String(
      state.roleDescription.value === null || state.roleDescription.value === undefined ? "" : state.roleDescription.value,
    ).trim();
    if (description.length > 2000) {
      setRoleError(translate("settings.descriptionTooLong"));
      focusNode(state.roleDescription);
      return;
    }

    state.roleBusy = true;
    state.roleName.disabled = true;
    state.roleAdapter.disabled = true;
    state.roleModel.disabled = true;
    state.roleDescription.disabled = true;
    state.roleButton.disabled = true;
    state.roleButton.textContent = translate("settings.addingRole");
    setRoleError("");
    try {
      const body = { name, adapter, description };
      if (model) body.model = model;
      const result = await requestAction("roles-add", body);
      if (!result.ok) {
        const detail = actionErrorDetail(result.error) || translate("settings.roleFailed");
        setRoleError(/already exists/i.test(detail) ? translate("settings.roleExists") : detail);
        return;
      }
      await refresh();
      await refreshSupervisor(true);
      if (destroyed) return;
      const trigger = limitsTriggerButton;
      closeLimitsDialog(false);
      openLimitsDialog(trigger);
      showToast("success", translate("settings.roleAdded"), name);
    } finally {
      if (!destroyed && limitsState === state) {
        state.roleBusy = false;
        state.roleName.disabled = false;
        state.roleAdapter.disabled = false;
        state.roleModel.disabled = false;
        state.roleDescription.disabled = false;
        state.roleButton.disabled = false;
        state.roleButton.textContent = translate("settings.addRoleButton");
      }
    }
  }

  async function removeRole(name, inFlight, button) {
    const state = limitsState;
    if (!state || !state.writable || state.busy || destroyed) return;
    const count = supervisorNumber(inFlight) || 0;
    let message = translate("limits.removeRoleConfirm").replace("{name}", name);
    if (count > 0) {
      const zh = String(translate("limits.removeRoleAria")).startsWith("删除角色");
      message += zh
        ? " 该角色已有 " + String(count) + " 个任务在跑。"
        : " This role has " + String(count) + " tasks running.";
    }
    if (!askConfirm(message)) return;
    button.disabled = true;
    try {
      const ok = await postAction("roles-remove", { name });
      if (!ok || destroyed) return;
      await refreshSupervisor(true);
      if (destroyed) return;
      const trigger = limitsTriggerButton;
      closeLimitsDialog(false);
      openLimitsDialog(trigger);
      showToast("success", name, "");
    } finally {
      if (!destroyed && button.parentNode) button.disabled = false;
    }
  }

  async function saveBeeCounts() {
    const state = limitsState;
    if (!state || state.busy || !state.writable || !state.supervisorAvailable) return;
    const roleLimits = {};
    let invalid = false;
    for (const entry of state.rows) {
      const raw = String(entry.input.value === null || entry.input.value === undefined ? "" : entry.input.value).trim();
      if (raw === String(entry.initial ?? "")) continue;
      const number = Number(raw);
      if (!/^\d+$/.test(raw) || !Number.isInteger(number) || number < 0 || number > 999) {
        invalid = true;
        focusNode(entry.input);
        break;
      }
      roleLimits[entry.role] = number;
    }
    if (invalid) {
      setLimitsError(translate("limits.invalid"));
      return;
    }
    if (Object.keys(roleLimits).length === 0) {
      setLimitsError(translate("limits.noChanges"));
      return;
    }
    if (!fetchImpl) {
      setLimitsError(translate("limits.failed"));
      return;
    }

    state.busy = true;
    state.saveButton.disabled = true;
    state.saveButton.textContent = translate("limits.saving");
    for (const entry of state.rows) entry.input.disabled = true;
    setLimitsError("");

    try {
      const response = await fetchImpl(supervisorEndpoint("limits"), {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ repo: state.repo, roleLimits }),
      });
      let payload = null;
      try {
        payload = response && typeof response.json === "function" ? await response.json() : null;
      } catch {
        payload = null;
      }
      if (!response || response.ok === false || (payload && payload.ok === false)) {
        const error = new Error("supervisor limits failed");
        error.stderr = asString(payload && (payload.stderr || payload.message));
        throw error;
      }
      if (destroyed) return;
      if (lastModel) {
        if (!lastModel.roles || !isRecord(lastModel.roles)) lastModel.roles = { list: [], limits: {}, error: null };
        lastModel.roles.limits = {
          ...(isRecord(lastModel.roles.limits) ? lastModel.roles.limits : {}),
          ...roleLimits,
        };
      }
      closeLimitsDialog(false);
      showToast("success", translate("limits.saved"), state.repo);
      await refreshSupervisor(true);
    } catch (error) {
      if (destroyed) return;
      state.busy = false;
      state.saveButton.disabled = false;
      state.saveButton.textContent = translate("limits.save");
      for (const entry of state.rows) entry.input.disabled = false;
      setLimitsError(actionErrorDetail(error) || translate("limits.failed"));
    }
  }

  /** Read the Max tasks field: a whole number >= 0 (0 = unlimited), or null when invalid. */
  function readPlanMaxCards(state) {
    const raw = fieldValue(state.nodes.maxCards).trim();
    const maxCards = Number(raw);
    return raw !== "" && Number.isSafeInteger(maxCards) && maxCards >= MIN_PLAN_CARDS ? maxCards : null;
  }

  async function previewPlan() {
    const state = planState;
    if (!state || state.busy) return;
    const goal = fieldValue(state.nodes.goal).trim();
    const maxCards = readPlanMaxCards(state);
    if (!goal) {
      setPlanError(state, translate("plan.goalRequired"));
      focusNode(state.nodes.goal);
      return;
    }
    if (maxCards === null) {
      setPlanError(state, translate("plan.maxInvalid"));
      focusNode(state.nodes.maxCards);
      return;
    }

    state.token += 1;
    const token = state.token;
    state.cards = [];
    state.previewed = false;
    state.goal = "";
    state.maxCards = 0;
    renderPlanPreview(state);
    clearPlanError(state);
    updatePlanApply(state);
    setPlanBusy(state, true, "preview");

    const result = await requestAction("plan", { goal, maxCards });
    if (destroyed || planState !== state || state.token !== token) return;
    setPlanBusy(state, false);
    if (!result.ok) {
      setPlanError(state, actionErrorDetail(result.error) || translate("plan.error"));
      reportError(result.error);
      return;
    }
    const plan = extractPlan(result.payload);
    state.cards = plan.cards;
    state.previewed = true;
    state.goal = goal;
    state.maxCards = maxCards;
    state.structured = plan.structured;
    renderPlanPreview(state);
    clearPlanError(state);
    updatePlanApply(state);
    if (plan.cards.length === 0 && !plan.structured && plan.raw) {
      setPlanError(state, translate("plan.previewFailed") + "\n" + summarizeActionOutput(plan.raw, 500));
    }
  }

  async function applyPlan() {
    const state = planState;
    if (!state || state.busy) return;
    const goal = fieldValue(state.nodes.goal).trim();
    const maxCards = readPlanMaxCards(state);
    if (!state.previewed || state.cards.length === 0) {
      setPlanError(state, translate("plan.previewFirst"));
      return;
    }
    if (maxCards === null) {
      setPlanError(state, translate("plan.maxInvalid"));
      return;
    }
    if (goal !== state.goal || maxCards !== state.maxCards) {
      setPlanError(state, translate("plan.stale"));
      return;
    }

    state.token += 1;
    const token = state.token;
    clearPlanError(state);
    setPlanBusy(state, true, "apply");
    const result = await requestAction("plan", { goal, maxCards, apply: true });
    if (destroyed || planState !== state || state.token !== token) return;
    if (!result.ok) {
      setPlanBusy(state, false);
      setPlanError(state, actionErrorDetail(result.error) || translate("plan.error"));
      reportError(result.error);
      return;
    }
    closePlanDialog();
    if (!destroyed) await refresh();
    if (!destroyed) showToast("success", translate("toast.planWritten"), translate("toast.pickupHint"));
  }


  // --- new task dialog -----------------------------------------------------

  function onAddKeydown(event) {
    if (event && (event.key === "Escape" || event.key === "Esc")) closeAddDialog();
  }

  function closeAddDialog(restoreFocus = true) {
    closeModalDialog(addOverlay);
    addOverlay = null;
    addDialogNode = null;
    addState = null;
    addFocusables = [];
    if (typeof doc.removeEventListener === "function") {
      doc.removeEventListener("keydown", onAddKeydown);
    }
    if (restoreFocus && !destroyed) focusNode(addTriggerButton);
    addTriggerButton = null;
  }

  function setAddError(message) {
    if (!addState) return;
    addState.error.textContent = message || "";
    addState.error.className = message ? "hive-limits-error" : "hive-limits-error is-hidden";
  }

  function addField(labelKey, input, hintKey) {
    const field = element(doc, "label", "hive-field");
    field.appendChild(element(doc, "span", "hive-field-label", translate(labelKey)));
    field.appendChild(input);
    if (hintKey) field.appendChild(element(doc, "span", "hive-field-hint", translate(hintKey)));
    return field;
  }

  function openAddDialog(trigger) {
    if (destroyed || !lastModel || !lastModel.writable) return;
    closeHelp(false);
    closePlanDialog(false);
    closeLimitsDialog(false);
    closeDrawer(false);
    closeAddDialog(false);
    addTriggerButton = trigger || null;

    const dialog = element(doc, "dialog", "hive-dialog hive-add-dialog");
    bindDialogDismiss(dialog, () => closeAddDialog());
    setAttr(dialog, "role", "dialog");
    setAttr(dialog, "aria-modal", "true");
    setAttr(dialog, "aria-label", translate("add.dialogTitle"));

    const head = element(doc, "div", "hive-dialog-head");
    const titleBox = element(doc, "div", "hive-dialog-head-title");
    titleBox.appendChild(element(doc, "h2", "hive-dialog-title", translate("add.dialogTitle")));
    head.appendChild(titleBox);
    const closeButton = dialogCloseButton(() => {
      closeAddDialog();
    });
    head.appendChild(closeButton);
    dialog.appendChild(head);

    const body = element(doc, "div", "hive-dialog-body hive-add-body");
    const titleInput = element(doc, "input", "hive-input hive-add-title");
    setAttr(titleInput, "type", "text");
    setAttr(titleInput, "maxlength", "2000");
    setAttr(titleInput, "autocomplete", "off");
    setAttr(titleInput, "aria-label", translate("add.titleAria"));
    body.appendChild(addField("add.title", titleInput));

    const roleInput = element(doc, "input", "hive-input hive-add-role");
    setAttr(roleInput, "type", "text");
    setAttr(roleInput, "autocomplete", "off");
    setAttr(roleInput, "aria-label", translate("add.roleAria"));
    roleInput.value = "coder";
    body.appendChild(addField("add.role", roleInput));

    const scopeInput = element(doc, "input", "hive-input hive-add-scope");
    setAttr(scopeInput, "type", "text");
    setAttr(scopeInput, "autocomplete", "off");
    setAttr(scopeInput, "placeholder", "src/auth.ts, docs/");
    setAttr(scopeInput, "aria-label", translate("add.scopeAria"));
    const scopeField = element(doc, "label", "hive-field");
    scopeField.appendChild(element(doc, "span", "hive-field-label", translate("add.scope")));
    scopeField.appendChild(scopeInput);
    body.appendChild(scopeField);

    const afterInput = element(doc, "input", "hive-input hive-add-after");
    setAttr(afterInput, "type", "text");
    setAttr(afterInput, "autocomplete", "off");
    setAttr(afterInput, "aria-label", translate("add.afterAria"));
    body.appendChild(addField("add.after", afterInput));

    const acceptanceInput = element(doc, "textarea", "hive-textarea hive-add-acceptance");
    setAttr(acceptanceInput, "maxlength", "2000");
    setAttr(acceptanceInput, "rows", "3");
    setAttr(acceptanceInput, "aria-label", translate("add.acceptanceAria"));
    body.appendChild(addField("add.acceptance", acceptanceInput));

    const errorNode = element(doc, "div", "hive-limits-error is-hidden", "");
    body.appendChild(errorNode);
    dialog.appendChild(body);

    const foot = element(doc, "div", "hive-dialog-foot");
    const cancelButton = element(doc, "button", "hive-btn", translate("add.cancel"));
    setAttr(cancelButton, "type", "button");
    cancelButton.addEventListener("click", () => {
      closeAddDialog();
    });
    const submitButton = element(doc, "button", "hive-btn hive-add-submit", translate("add.submit"));
    setAttr(submitButton, "type", "button");
    submitButton.addEventListener("click", () => {
      void submitAdd();
    });
    foot.appendChild(cancelButton);
    foot.appendChild(submitButton);
    dialog.appendChild(foot);

    showModalDialog(dialog);
    addOverlay = dialog;
    addDialogNode = dialog;
    addState = {
      overlay: dialog,
      dialog,
      title: titleInput,
      role: roleInput,
      scope: scopeInput,
      after: afterInput,
      acceptance: acceptanceInput,
      error: errorNode,
      submit: submitButton,
      cancel: cancelButton,
      busy: false,
    };
    addFocusables = [closeButton, titleInput, roleInput, scopeInput, afterInput, acceptanceInput, cancelButton, submitButton];
    if (typeof doc.addEventListener === "function") {
      doc.addEventListener("keydown", onAddKeydown);
    }
    focusNode(titleInput);
  }

  function setAddBusy(busy) {
    if (!addState) return;
    addState.busy = busy;
    addState.title.disabled = busy;
    addState.role.disabled = busy;
    addState.scope.disabled = busy;
    addState.after.disabled = busy;
    addState.acceptance.disabled = busy;
    addState.cancel.disabled = busy;
    addState.submit.disabled = busy;
    addState.submit.textContent = busy ? translate("add.submitting") : translate("add.submit");
  }

  async function submitAdd() {
    if (!addState || addState.busy) return;
    const title = String(addState.title.value || "").trim();
    if (!title) {
      setAddError(translate("add.required"));
      focusNode(addState.title);
      return;
    }
    const role = String(addState.role.value || "").trim() || "coder";
    const body = {
      title,
      role,
      scope: splitList(String(addState.scope.value || "")),
      after: splitList(String(addState.after.value || "")),
      acceptance: String(addState.acceptance.value || "").trim(),
    };
    setAddError("");
    setAddBusy(true);
    const result = await postAction("add", body);
    if (destroyed || !addState) return;
    if (result) {
      closeAddDialog();
      return;
    }
    setAddBusy(false);
    setAddError(translate("status.actionFailed"));
  }

  // --- drawer --------------------------------------------------------------

  function onDrawerKeydown(event) {
    if (event && (event.key === "Escape" || event.key === "Esc")) closeDrawer();
  }

  function closeDrawer(restoreFocus = true) {
    if (drawerNode) {
      if (String(drawerNode.tagName).toLowerCase() === "dialog") closeModalDialog(drawerNode);
      else if (drawerNode.parentNode) drawerNode.parentNode.removeChild(drawerNode);
    }
    drawerNode = null;
    drawerState = null;
    drawerActionBusy = false;
    drawerActionButtons = [];
    if (typeof doc.removeEventListener === "function") {
      doc.removeEventListener("keydown", onDrawerKeydown);
    }
    if (restoreFocus && !destroyed) focusNode(drawerTrigger);
    drawerTrigger = null;
  }

  function mountDrawer(eyebrow, title, ariaLabel) {
    closeHelp(false);
    closePlanDialog(false);
    closeAddDialog(false);
    closeDrawer(false);

    const panel = element(doc, "aside", "hive-drawer");
    setAttr(panel, "role", "dialog");
    setAttr(panel, "aria-label", ariaLabel || title);

    const head = element(doc, "div", "hive-drawer-head");
    const titleBox = element(doc, "div", "hive-drawer-titlebox");
    titleBox.appendChild(element(doc, "div", "hive-drawer-eyebrow", eyebrow));
    titleBox.appendChild(element(doc, "h2", "hive-drawer-title", title));
    head.appendChild(titleBox);

    const closeButton = element(doc, "button", "hive-btn hive-btn-ghost", translate("drawer.close"));
    setAttr(closeButton, "type", "button");
    setAttr(closeButton, "title", translate("drawer.closeAria"));
    setAttr(closeButton, "aria-label", translate("drawer.closeAria"));
    closeButton.addEventListener("click", closeDrawer);
    head.appendChild(closeButton);
    panel.appendChild(head);

    const body = element(doc, "div", "hive-drawer-body");
    panel.appendChild(body);

    // Keep the drawer inside the themed frame so it inherits host variable overrides.
    frame.appendChild(panel);
    drawerNode = panel;
    if (typeof doc.addEventListener === "function") {
      doc.addEventListener("keydown", onDrawerKeydown);
    }
    return body;
  }

  /**
   * The card drawer's "Last run" block. With no record it is one muted line;
   * with a record it shows status, agent, timestamps and the short commit above
   * the worker output (monospace, internally scrollable) and a copy button.
   * A record with overlapping writers adds one "Also writing" row, a record with
   * a lessons summary adds one recall row, and a record whose worker Session is
   * known, on a host that provides `openSession`, also gets the "Open agent
   * chat" button.
   * @param {object|null} run - normalized `lastRun` (see normalizeLastRun)
   * @returns {HTMLElement}
   */
function safeMarkdownHref(raw) {
  const href = asString(raw).trim();
  if (!href) return "";
  if (/^(https?:\/\/|mailto:)/i.test(href)) return href;
  if (href.startsWith("#") || href.startsWith("/")) return href;
  return "";
}

function markdownTextNode(doc, text) {
  if (typeof doc.createTextNode === "function") return doc.createTextNode(text);
  const node = doc.createElement("span");
  node.textContent = text;
  return node;
}

function appendInlineMarkdown(doc, parent, text) {
  const pattern = /(\x60[^\x60\n]+\x60|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|_[^_\n]+_|\[[^\]\n]+\]\([^)\n]+\))/g;
  let last = 0;
  let match = pattern.exec(text);
  while (match) {
    if (match.index > last) parent.appendChild(markdownTextNode(doc, text.slice(last, match.index)));
    const token = match[0];
    if (token.startsWith("\x60") && token.endsWith("\x60")) {
      parent.appendChild(element(doc, "code", "hive-md-code-inline", token.slice(1, -1)));
    } else if ((token.startsWith("**") && token.endsWith("**")) || (token.startsWith("__") && token.endsWith("__"))) {
      parent.appendChild(element(doc, "strong", null, token.slice(2, -2)));
    } else if ((token.startsWith("*") && token.endsWith("*")) || (token.startsWith("_") && token.endsWith("_"))) {
      parent.appendChild(element(doc, "em", null, token.slice(1, -1)));
    } else if (token.startsWith("[")) {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      const href = link ? safeMarkdownHref(link[2]) : "";
      if (link && href) {
        const anchor = element(doc, "a", "hive-md-link", link[1]);
        setAttr(anchor, "href", href);
        setAttr(anchor, "rel", "noreferrer noopener");
        parent.appendChild(anchor);
      } else {
        parent.appendChild(markdownTextNode(doc, token));
      }
    } else {
      parent.appendChild(markdownTextNode(doc, token));
    }
    last = pattern.lastIndex;
    match = pattern.exec(text);
  }
  if (last < text.length) parent.appendChild(markdownTextNode(doc, text.slice(last)));
}

function renderMarkdownInto(doc, host, source) {
  const lines = String(source).replace(/\r\n?/g, "\n").split("\n");
  let index = 0;
  let paragraph = [];
  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    const p = element(doc, "p", "hive-md-p");
    appendInlineMarkdown(doc, p, paragraph.join("\n"));
    host.appendChild(p);
    paragraph = [];
  };

  while (index < lines.length) {
    const line = lines[index];
    if (/^\s*\x60\x60\x60/.test(line)) {
      flushParagraph();
      const fence = /^\s*\x60\x60\x60\s*([^\s]*)/.exec(line);
      const language = fence ? fence[1] : "";
      const codeLines = [];
      index += 1;
      while (index < lines.length && !/^\s*\x60\x60\x60/.test(lines[index])) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      const pre = element(doc, "pre", "hive-md-code-block");
      if (language) setAttr(pre, "data-lang", language);
      const code = element(doc, "code", null, codeLines.join("\n"));
      pre.appendChild(code);
      host.appendChild(pre);
      continue;
    }
    if (/^\s*$/.test(line)) {
      flushParagraph();
      index += 1;
      continue;
    }
    const heading = /^\s*(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph();
      const level = heading[1].length;
      const node = element(doc, "h" + String(level), "hive-md-heading");
      appendInlineMarkdown(doc, node, heading[2]);
      host.appendChild(node);
      index += 1;
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      flushParagraph();
      const quote = element(doc, "blockquote", "hive-md-quote");
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
        const p = element(doc, "p", "hive-md-p");
        appendInlineMarkdown(doc, p, lines[index].replace(/^\s*>\s?/, ""));
        quote.appendChild(p);
        index += 1;
      }
      host.appendChild(quote);
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      flushParagraph();
      const list = element(doc, "ul", "hive-md-list");
      while (index < lines.length && /^\s*[-*+]\s+/.test(lines[index])) {
        const item = element(doc, "li", null);
        appendInlineMarkdown(doc, item, lines[index].replace(/^\s*[-*+]\s+/, ""));
        list.appendChild(item);
        index += 1;
      }
      host.appendChild(list);
      continue;
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      flushParagraph();
      const list = element(doc, "ol", "hive-md-list");
      while (index < lines.length && /^\s*\d+[.)]\s+/.test(lines[index])) {
        const item = element(doc, "li", null);
        appendInlineMarkdown(doc, item, lines[index].replace(/^\s*\d+[.)]\s+/, ""));
        list.appendChild(item);
        index += 1;
      }
      host.appendChild(list);
      continue;
    }
    paragraph.push(line);
    index += 1;
  }
  flushParagraph();
}

  function createSection(options = {}) {
    const section = element(doc, "section", "hive-section" + (options.className ? " " + options.className : ""));
    const head = element(doc, "button", "hive-section-head");
    setAttr(head, "type", "button");
    setAttr(head, "aria-expanded", "true");
    const heading = element(doc, "div", "hive-section-heading");
    const title = element(
      doc,
      "h3",
      "hive-section-title" + (options.titleClass ? " " + options.titleClass : ""),
      options.title || "",
    );
    heading.appendChild(title);
    if (options.hint) heading.appendChild(element(doc, "div", "hive-section-hint", options.hint));
    const caret = element(doc, "span", "hive-section-caret", "▾");
    setAttr(caret, "aria-hidden", "true");
    head.appendChild(heading);
    head.appendChild(caret);
    const headLabel = options.hint ? options.title + " — " + options.hint : options.title;
    setAttr(head, "title", headLabel);
    setAttr(head, "aria-label", headLabel);
    const body = element(doc, "div", "hive-section-body");
    const content = element(doc, "div", "hive-section-content");
    body.appendChild(content);
    section.appendChild(head);
    section.appendChild(body);
    let collapsed = false;
    head.addEventListener("click", () => {
      collapsed = !collapsed;
      body.className = "hive-section-body" + (collapsed ? " is-hidden" : "");
      caret.textContent = collapsed ? "▸" : "▾";
      setAttr(head, "aria-expanded", collapsed ? "false" : "true");
    });
    return { section, content, title, head };
  }

  function buildRunSection(card, lane, actionHost) {
    if (lane === "pending") return null;
    const claimed = lane === "claimed";
    const run = card.lastRun;
    const part = createSection({
      title: claimed ? translate("drawer.runningTitle") : translate("drawer.resultTitle"),
      className: "hive-card-run",
    });
    const section = part.section;
    const content = part.content;
    const addAction = (node) => {
      if (Array.isArray(actionHost)) actionHost.push(node);
      else if (actionHost && typeof actionHost.appendChild === "function") actionHost.appendChild(node);
      else section.appendChild(node);
    };

    if (!run) {
      content.appendChild(
        element(
          doc,
          "div",
          "hive-note hive-card-run-empty",
          claimed ? translate("drawer.claimedWaiting") : translate("drawer.noRuns"),
        ),
      );
      if (claimed) return section;
    }

    if (run) {
      const appendMeta = (text) => {
        if (!text) return;
        const meta = element(doc, "div", "hive-section-meta", text);
        setAttr(meta, "title", text);
        content.appendChild(meta);
      };
      if (claimed) {
        const started = formatRunStamp(run.startedAt);
        const heartbeat = formatRunStamp(run.lastHeartbeat);
        const elapsed = durationBetween(run.startedAt, null);
        appendMeta(
          [
            run.agent ? translate("drawer.agent").replace("{agent}", run.agent) : "",
            started ? translate("drawer.startedAt").replace("{time}", started) : "",
            elapsed ? translate("drawer.elapsed").replace("{duration}", elapsed) : "",
            translate("drawer.lastHeartbeat").replace("{time}", heartbeat || "—"),
          ]
            .filter(Boolean)
            .join(" · "),
        );
        if (Array.isArray(card.scope) && card.scope.length > 0) {
          const files = element(doc, "div", "hive-run-files");
          files.appendChild(element(doc, "span", "hive-run-field-label", translate("drawer.files")));
          for (const scope of card.scope) {
            const path = element(doc, "code", "hive-scope-path", asString(scope));
            setAttr(path, "title", asString(scope));
            files.appendChild(path);
          }
          content.appendChild(files);
        }
      } else {
        const duration = durationBetween(run.startedAt, run.endedAt);
        appendMeta(
          [
            translate("drawer.status").replace("{status}", laneLabel(run.status || lane)),
            duration ? translate("drawer.duration").replace("{duration}", duration) : "",
            run.commit ? translate("drawer.commit").replace("{commit}", shortCommit(run.commit)) : "",
          ]
            .filter(Boolean)
            .join(" · "),
        );
      }

      // Consensus announcements: the other agents that announced the same paths.
      const writers = [];
      for (const overlap of run.overlaps) {
        const agent = asString(overlap.agent);
        if (agent !== "" && !writers.includes(agent)) writers.push(agent);
      }
      if (writers.length > 0) {
        const overlapsLabel = translate("drawer.runOverlaps");
        const separator = /[\u4e00-\u9fff]/.test(overlapsLabel) ? "：" : ": ";
        appendMeta(overlapsLabel + separator + writers.join(", "));
      }

      const outputText = asString(run.output);
      if (claimed) {
        content.appendChild(
          element(doc, "div", "hive-run-field-label", translate("drawer.outputTail")),
        );
      }
      const output = element(doc, "div", "hive-card-run-output hive-markdown");
      const shownOutput = claimed ? outputText.split("\n").slice(-30).join("\n") : outputText;
      if (shownOutput.trim() === "") {
        output.appendChild(element(doc, "div", "hive-markdown-empty", translate("drawer.noOutput")));
      } else {
        renderMarkdownInto(doc, output, shownOutput);
      }
      content.appendChild(output);

      if (lane === "failed") {
        const reason = asString(run.reason) || asString(card.reason);
        if (reason) {
          const failure = element(doc, "div", "hive-run-failure");
          failure.appendChild(element(doc, "div", "hive-run-field-label", translate("drawer.failureReason")));
          failure.appendChild(element(doc, "div", "hive-run-failure-text", reason));
          content.appendChild(failure);
        }
      }

      const foot = element(doc, "div", "hive-card-run-foot");
      if (outputText.trim() !== "") {
        const copy = element(doc, "button", "hive-btn hive-btn-ghost hive-card-run-copy", translate("drawer.copyOutput"));
        setAttr(copy, "type", "button");
        setAttr(copy, "title", translate("drawer.copyOutput"));
        setAttr(copy, "aria-label", translate("drawer.copyOutput"));
        copy.addEventListener("click", () => {
          copyToClipboard(doc, run.output);
        });
        if (Array.isArray(actionHost) || actionHost) addAction(copy);
        else foot.appendChild(copy);
      }
      const canOpenChat = asString(run.sessionId) !== "" && typeof openSession === "function";
      if (canOpenChat) {
        const chat = element(doc, "button", "hive-btn hive-btn-ghost hive-card-run-open", translate("drawer.openChat"));
        setAttr(chat, "type", "button");
        setAttr(chat, "title", translate("drawer.openChat"));
        setAttr(chat, "aria-label", translate("drawer.openChat"));
        chat.addEventListener("click", () => {
          try {
            openSession(run.sessionId);
          } catch (error) {
            reportError(error);
          }
        });
        if (Array.isArray(actionHost) || actionHost) addAction(chat);
        else foot.appendChild(chat);
      }
      if (!actionHost && foot.children.length > 0) section.appendChild(foot);
    }
    return section;
  }

  function renderDependencies(card, body) {
    const tasks = lastModel && Array.isArray(lastModel.taskList) ? lastModel.taskList : [];
    const byId = new Map();
    for (const task of tasks) if (task && task.id) byId.set(task.id, task);
    const dependsOn = (Array.isArray(card.after) ? card.after : [])
      .map((id) => byId.get(id) || { id, title: id, state: "unknown", missing: true })
      .filter(Boolean);
    const requiredBy = tasks.filter(
      (task) =>
        task &&
        task.id !== card.id &&
        Array.isArray(task.after) &&
        task.after.includes(card.id),
    );
    if (dependsOn.length === 0 && requiredBy.length === 0) return;

    const part = createSection({
      title: translate("drawer.dependenciesTitle"),
      hint: translate("drawer.dependenciesHint"),
      className: "hive-deps",
    });
    const block = part.section;
    const content = part.content;
    const addRow = (label, list) => {
      if (list.length === 0) return;
      const row = element(doc, "div", "hive-dep-row");
      row.appendChild(element(doc, "div", "hive-dep-label", label));
      const items = element(doc, "div", "hive-dep-items");
      for (const task of list) {
        const button = element(doc, "button", "hive-dep-item");
        setAttr(button, "type", "button");
        const status = asString(task.state) || "pending";
        const marker = element(
          doc,
          "span",
          "hive-dep-status is-" + safeClassToken(status),
          status === "done" ? "✓" : "●",
        );
        setAttr(marker, "title", laneLabel(status));
        button.appendChild(marker);
        const title = task.title || task.id || translate("card.untitled");
        button.appendChild(element(doc, "span", "hive-dep-title", title));
        const aria = translate("card.openAria") + " " + title;
        setAttr(button, "title", aria);
        setAttr(button, "aria-label", aria);
        button.addEventListener("click", () => {
          openDrawer(task, status);
        });
        items.appendChild(button);
      }
      row.appendChild(items);
      content.appendChild(row);
    };
    addRow(translate("drawer.dependsOn"), dependsOn);
    addRow(translate("drawer.requiredBy"), requiredBy);
    if (content.children.length > 0) body.appendChild(block);
  }

  function renderExperience(card, body) {
    const experience = card.experience;
    if (!experience) return;
    const readCount = experience.read.count;
    const writtenCount = experience.written.count;
    if (readCount === 0 && writtenCount === 0) return;
    const part = createSection({
      title: translate("drawer.experienceTitle"),
      hint: translate("drawer.experienceHint"),
      className: "hive-experience",
    });
    if (readCount > 0) {
      part.content.appendChild(
        element(
          doc,
          "div",
          "hive-exp-count",
          translate("drawer.experienceRead").replace("{count}", String(readCount)),
        ),
      );
    }
    if (writtenCount > 0) {
      part.content.appendChild(
        element(
          doc,
          "div",
          "hive-exp-count",
          translate("drawer.experienceWritten").replace("{count}", String(writtenCount)),
        ),
      );
    }
    const items = [
      ...experience.read.items.map((item) => ({ ...item, side: "read" })),
      ...experience.written.items.map((item) => ({ ...item, side: "written" })),
    ];
    if (items.length > 0) {
      const list = element(doc, "div", "hive-exp-list");
      const appendItem = (item) => {
        const row = element(doc, "div", "hive-exp-item");
        if (item.scope) row.appendChild(element(doc, "code", "hive-exp-scope", item.scope));
        if (item.text) row.appendChild(element(doc, "span", "hive-exp-text", item.text));
        list.appendChild(row);
      };
      for (const item of items.slice(0, 3)) appendItem(item);
      const hidden = items.slice(3);
      if (hidden.length > 0) {
        const more = element(
          doc,
          "button",
          "hive-btn hive-btn-ghost hive-exp-more",
          translate("drawer.experienceMore").replace("{count}", String(hidden.length)),
        );
        setAttr(more, "type", "button");
        const moreLabel = translate("drawer.experienceMore").replace("{count}", String(hidden.length));
        setAttr(more, "title", moreLabel);
        setAttr(more, "aria-label", moreLabel);
        more.addEventListener("click", () => {
          for (const item of hidden) appendItem(item);
          more.parentNode.removeChild(more);
        });
        list.appendChild(more);
      }
      part.content.appendChild(list);
    }
    body.appendChild(part.section);
  }

  async function openCardDetail(card, lane, trigger) {
    // Open immediately from the list row so the click never waits on I/O, then
    // refresh the dialog from the id-only detail endpoint when it arrives.
    openDrawer(card, lane, trigger);
    let detail = null;
    let detailLane = lane;
    if (fetchImpl && card && card.id) {
      let url = taskUrl;
      if (url.includes("{id}")) url = url.replace("{id}", encodeURIComponent(String(card.id)));
      else url = url.replace(/\/+$/, "") + "/" + encodeURIComponent(String(card.id));
      try {
        const response = await fetchImpl(url, {
          cache: "no-store",
          headers: { accept: "application/json" },
        });
        if (response && response.ok !== false) {
          const payload = await response.json();
          const task = payload && isRecord(payload.task) ? payload.task : isRecord(payload) ? payload : null;
          if (task && task.id) {
            detail = task;
            detailLane = asString(task.state) || lane;
          }
        }
      } catch (error) {
        reportError(error);
      }
    }
    if (destroyed || !detail) return;
    if (drawerState && drawerState.card && drawerState.card.id === card.id) {
      openDrawer(normalizeCard(detail), detailLane, trigger);
    }
  }

  function renderDrawerContent(dialog, card, lane) {
    const title = card.title || translate("card.untitled");
    const id = card.id || translate("card.noId");
    const role = asString(card.role) || "—";
    const status = laneLabel(lane);
    const ariaLabel = translate("drawer.cardAria") + " " + (card.title || card.id || translate("card.untitled"));
    clearNode(dialog);
    setAttr(dialog, "role", "dialog");
    setAttr(dialog, "aria-modal", "true");
    setAttr(dialog, "aria-label", ariaLabel);

    const head = element(doc, "div", "hive-dialog-head");
    const titleBox = element(doc, "div", "hive-dialog-head-title");
    titleBox.appendChild(element(doc, "h2", "hive-dialog-title", title));
    const subline = element(doc, "div", "hive-card-subline");
    const sublineText = [id, role, status].filter(Boolean).join(" · ");
    subline.textContent = sublineText;
    setAttr(subline, "title", sublineText);
    titleBox.appendChild(subline);
    head.appendChild(titleBox);
    const closeButton = dialogCloseButton(() => {
      closeDrawer();
    });
    head.appendChild(closeButton);
    dialog.appendChild(head);

    const body = element(doc, "div", "hive-dialog-body hive-card-body");
    if (Array.isArray(card.scope) && card.scope.length > 0) {
      const scopePart = createSection({
        title: translate("drawer.scopeTitle"),
        hint: translate("drawer.scopeHint"),
        className: "hive-scope-block",
        titleClass: "hive-scope-title",
      });
      const scopeBlock = scopePart.section;
      const scopeList = element(doc, "div", "hive-scope-list");
      const scopes = card.scope.filter((scope) => asString(scope) !== "");
      const visibleScopes = scopes.slice(0, 5);
      for (const scope of visibleScopes) {
        const path = element(doc, "code", "hive-scope-path", asString(scope));
        setAttr(path, "title", asString(scope));
        scopeList.appendChild(path);
      }
      const hiddenScopes = scopes.slice(5);
      if (hiddenScopes.length > 0) {
        const more = element(
          doc,
          "button",
          "hive-btn hive-btn-ghost hive-scope-more",
          translate("drawer.scopeMore").replace("{count}", String(hiddenScopes.length)),
        );
        setAttr(more, "type", "button");
        setAttr(more, "title", translate("drawer.scopeMore").replace("{count}", String(hiddenScopes.length)));
        setAttr(more, "aria-label", translate("drawer.scopeMore").replace("{count}", String(hiddenScopes.length)));
        more.addEventListener("click", () => {
          for (const scope of hiddenScopes) {
            const path = element(doc, "code", "hive-scope-path", asString(scope));
            setAttr(path, "title", asString(scope));
            scopeList.appendChild(path);
          }
          more.parentNode.removeChild(more);
        });
        scopeList.appendChild(more);
      }
      scopePart.content.appendChild(scopeList);
      body.appendChild(scopeBlock);
    }

    renderDependencies(card, body);
    renderExperience(card, body);
    const runActions = [];
    const runSection = buildRunSection(card, lane, runActions);
    if (runSection) body.appendChild(runSection);
    dialog.appendChild(body);

    const actions = actionsForState(lane, lastModel ? lastModel.writable : false);
    if (actions.length === 0) {
      body.appendChild(
        element(
          doc,
          "div",
          "hive-note",
          lastModel && lastModel.writable ? translate("drawer.noActions") : translate("drawer.readOnly"),
        ),
      );
    }
    drawerActionBusy = false;
    drawerActionButtons = [];
    if (runActions.length > 0 || actions.length > 0) {
      const foot = element(doc, "div", "hive-dialog-foot hive-card-actions");
      setAttr(foot, "aria-label", translate("drawer.cardActions"));
      for (const runAction of runActions) foot.appendChild(runAction);
      const claimed = asString(card.state || lane) === "claimed";
      for (const action of actions) {
        const destructive = action.name === "remove";
        const button = element(
          doc,
          "button",
          "hive-btn" + (destructive ? " hive-btn-danger" : ""),
          translate(action.labelKey),
        );
        setAttr(button, "type", "button");
        const hint = destructive && claimed ? translate("drawer.removeClaimed") : translate(action.helpKey);
        setAttr(button, "title", hint);
        setAttr(button, "aria-label", hint);
        if (destructive && claimed) {
          button.disabled = true;
          setAttr(button, "aria-disabled", "true");
        }
        drawerActionButtons.push({
          button,
          action: action.name,
          labelKey: action.labelKey,
          baseDisabled: button.disabled === true,
        });
        button.addEventListener("click", () => {
          void runCardAction(action.name, card, lane, button);
        });
        foot.appendChild(button);
      }
      dialog.appendChild(foot);
    }
    return closeButton;
  }

  function drawerContentSignature(card, lane) {
    return JSON.stringify(card) +
      "|" + String(lane) +
      "|" + translate("pane.events") +
      "|" + String(lastModel && lastModel.writable);
  }

  function findDrawerBody(dialog) {
    for (const child of dialog.children || []) {
      if (String(child.className).split(/\s+/).includes("hive-dialog-body")) return child;
    }
    return null;
  }

  function refreshDrawerContent(card, lane) {
    if (!drawerNode || !drawerState || drawerState.kind !== "card") return;
    const signature = drawerContentSignature(card, lane);
    if (drawerState.signature === signature) return;
    const oldBody = findDrawerBody(drawerNode);
    const oldTop = oldBody ? Number(oldBody.scrollTop) || 0 : 0;
    const oldHeight = oldBody ? Number(oldBody.scrollHeight) || 0 : 0;
    const oldClient = oldBody ? Number(oldBody.clientHeight) || 0 : 0;
    const atBottom = oldBody && oldTop + oldClient >= oldHeight - 1;
    renderDrawerContent(drawerNode, card, lane);
    drawerState = { kind: "card", card, lane, signature };
    const body = findDrawerBody(drawerNode);
    if (body && oldTop > 0) {
      const oldMax = Math.max(0, oldHeight - oldClient);
      const newMax = Math.max(0, (Number(body.scrollHeight) || 0) - (Number(body.clientHeight) || 0));
      const target = atBottom ? (newMax > 0 ? newMax : oldMax) : oldTop;
      body.scrollTop = target;
    }
  }

  function openDrawer(card, lane, trigger) {
    if (
      drawerNode &&
      drawerState &&
      drawerState.kind === "card" &&
      drawerState.card &&
      card.id &&
      drawerState.card.id === card.id
    ) {
      refreshDrawerContent(card, lane);
      return;
    }
    closeHelp(false);
    closePlanDialog(false);
    closeAddDialog(false);
    closeDrawer(false);
    drawerTrigger = trigger || null;

    const dialog = element(doc, "dialog", "hive-dialog hive-card-dialog hive-drawer is-entering");
    bindDialogDismiss(dialog, () => closeDrawer());
    const closeButton = renderDrawerContent(dialog, card, lane);
    showModalDialog(dialog);
    drawerNode = dialog;
    drawerState = { kind: "card", card, lane, signature: drawerContentSignature(card, lane) };
    if (typeof doc.addEventListener === "function") {
      doc.addEventListener("keydown", onDrawerKeydown);
    }
    focusNode(closeButton);
  }

  // --- actions -------------------------------------------------------------

  function makeActionFailure(name, payload, status) {
    const stderr = asString(payload && payload.stderr).trim();
    const stdout = asString(payload && payload.stdout).trim();
    const payloadMessage = asString(payload && (payload.error || payload.message)).trim();
    const detail = stderr || stdout || payloadMessage;
    const error = new Error(
      "hive action " +
        name +
        " failed" +
        (status ? " (HTTP " + status + ")" : "") +
        (detail ? ": " + summarizeActionOutput(detail) : ""),
    );
    error.action = name;
    error.stderr = stderr;
    error.stdout = stdout;
    error.code = payload && payload.code;
    error.claimed = Boolean(
      (payload && payload.claimed === true) ||
      (payload && (payload.code === "claimed" || payload.code === "task-claimed")) ||
      /claim|认领/i.test(detail),
    );
    return error;
  }

  async function requestAction(name, body) {
    if (!fetchImpl) return { ok: false, error: new Error("hive: fetch is not available") };
    // The DSH host half advertises actionsUrl as
    // "/api/hive?op=action&name={name}&sessionId=..."; the standalone page keeps
    // the historical "/api/actions/<name>" shape.
    const url = actionsUrl.indexOf("{name}") >= 0
      ? actionsUrl.replace("{name}", encodeURIComponent(name))
      : actionsUrl + "/" + encodeURIComponent(name);
    let response;
    try {
      response = await fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body || {}),
      });
    } catch (error) {
      return { ok: false, error };
    }
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response || response.ok === false) {
      return { ok: false, error: makeActionFailure(name, payload, response ? response.status : 0) };
    }
    if (payload && payload.ok === false) {
      return { ok: false, error: makeActionFailure(name, payload, response.status) };
    }
    return { ok: true, payload: payload && typeof payload === "object" ? payload : {} };
  }

  async function postAction(name, body) {
    if (destroyed) return false;
    const result = await requestAction(name, body);
    if (!result.ok) {
      if (!destroyed) {
        setStatus("status.actionFailed", "error");
        reportError(result.error);
        showToast("error", translate("status.actionFailed"), actionErrorDetail(result.error));
      }
      return false;
    }
    if (!destroyed) {
      closeToast();
      await refresh();
    }
    return result.payload;
  }

  async function runQueenOn(button) {
    if (destroyed || queenBusy) return;
    const model = lastModel;
    if (!model || model.initialised === false || (model.queen && model.queen.active)) return;
    queenBusy = true;
    renderQueenHint(model);
    try {
      await postAction("queen-on", {});
    } finally {
      queenBusy = false;
      if (!destroyed && lastModel) renderQueenHint(lastModel);
      else if (button && typeof button.focus === "function") button.focus();
    }
  }

  async function runInitialise() {
    if (destroyed || initBusy) return;
    const model = lastModel;
    if (!model || model.initialised !== false || !model.writable) return;

    initBusy = true;
    initOutput = null;
    initErrorMessage = "";
    initRequestSeq += 1;
    const requestId = initRequestSeq;
    renderInit(model);
    renderQueenHint(model);

    let result;
    try {
      result = await requestAction("init", {});
    } catch (error) {
      if (destroyed || requestId !== initRequestSeq) return;
      initBusy = false;
      initErrorMessage = actionErrorDetail(error) || translate("init.failed");
      reportError(error);
      if (lastModel) {
        renderInit(lastModel);
        renderQueenHint(lastModel);
      }
      return;
    }
    if (destroyed || requestId !== initRequestSeq) return;

    initBusy = false;
    const payload = result.ok ? result.payload : null;
    const stdout = asString(payload && payload.stdout) || asString(result.error && result.error.stdout);
    const stderr = asString(payload && payload.stderr) || asString(result.error && result.error.stderr);
    initOutput = { ok: result.ok, stdout, stderr };

    if (!result.ok) {
      initErrorMessage = actionErrorDetail(result.error) || translate("init.failed");
      reportError(result.error);
      if (lastModel) {
        renderInit(lastModel);
        renderQueenHint(lastModel);
      }
      return;
    }

    // The init action succeeded, so the repository IS initialised. Switch the
    // open panel out of the init card on this render instead of waiting for the
    // next poll (a freshly initialised repo may have no refs for a while, and a
    // failed/racy snapshot fetch must not leave the stale init card up).
    if (lastSnapshot && typeof lastSnapshot === "object") {
      setSnapshot({ ...lastSnapshot, initialised: true });
    }

    queenNotice = true;
    initErrorMessage = "";
    if (lastModel) {
      renderInit(lastModel);
      renderQueenHint(lastModel);
    }
    await forceRefresh();
  }

  async function runToolbarAction(action, triggerButton) {
    if (destroyed || !action) return;
    switch (action.name) {
      case "mode":
        await postAction("mode", action.body || { mode: "free", reason: "panel" });
        break;
      case "add":
        openAddDialog(triggerButton);
        break;
      case "plan":
        openPlanDialog(triggerButton);
        break;
      default:
        break;
    }
  }

  function setDrawerActionBusy(activeButton, busy) {
    for (const entry of drawerActionButtons) {
      if (busy) {
        entry.button.disabled = true;
        setAttr(entry.button, "aria-busy", "true");
      } else {
        entry.button.disabled = entry.baseDisabled;
        if (typeof entry.button.removeAttribute === "function") entry.button.removeAttribute("aria-busy");
        else delete entry.button.attributes["aria-busy"];
      }
    }
    if (!activeButton) return;
    if (busy) {
      activeButton.textContent = translate("action.busy");
    } else {
      const entry = drawerActionButtons.find((item) => item.button === activeButton);
      if (entry) activeButton.textContent = translate(entry.labelKey);
    }
  }

  function cardActionErrorMessage(name, error) {
    const detail = actionErrorDetail(error) || translate("status.actionFailed");
    if (name === "retry" && /not failed/i.test(detail)) return translate("action.retryNotFailed");
    return detail;
  }

  async function runCardAction(name, card, lane, button) {
    if (destroyed || drawerActionBusy) return;
    drawerActionBusy = true;
    setDrawerActionBusy(button, true);
    try {
      let body = null;
      switch (name) {
        case "claim": {
          const agent = ask(translate("prompt.claimAgent"), "panel");
          if (agent === null) return;
          body = { id: card.id, agent: agent.trim() || "panel" };
          break;
        }
        case "done": {
          const sha = ask(translate("prompt.commitSha"), "");
          if (sha === null) return;
          body = { id: card.id };
          if (sha.trim()) body.sha = sha.trim();
          break;
        }
        case "fail": {
          const reason = ask(translate("prompt.failReason"), "");
          if (reason === null || !reason.trim()) return;
          body = { id: card.id, reason: reason.trim() };
          break;
        }
        case "retry":
        case "supersede":
          body = { id: card.id };
          break;
        case "remove": {
          const title = card.title || card.id || translate("card.untitled");
          const message = translate("confirm.remove").replace("{title}", title);
          if (!askConfirm(message)) return;
          body = { id: card.id };
          break;
        }
        default:
          return;
      }

      const result = await requestAction(name, body);
      if (!result.ok) {
        if (!destroyed) {
          setStatus("status.actionFailed", "error");
          reportError(result.error);
          showToast("error", translate("status.actionFailed"), cardActionErrorMessage(name, result.error));
        }
        return;
      }
      if (destroyed) return;
      const optimisticState = name === "claim" ? "claimed" : name === "done" ? "done" : name === "fail" ? "failed" : name === "retry" ? "pending" : name === "remove" ? null : undefined;
      if (optimisticState !== undefined) moveTaskOptimistically(card.id, optimisticState);
      closeDrawer();
      await forceRefresh();
      if (destroyed) return;
      if (name === "remove") showToast("success", translate("toast.taskRemoved"), "");
      else if (name === "retry") showToast("success", translate("toast.retryQueued"), "");
    } finally {
      if (!destroyed && drawerNode) setDrawerActionBusy(button, false);
      drawerActionBusy = false;
    }
  }
  // --- rendering -----------------------------------------------------------

  function renderInit(model) {
    const uninitialised = model.initialised === false;
    frame.className = "hive" + (uninitialised ? " is-uninitialised" : "");
    const repo = model.repo || "—";
    initRepoLabel.textContent = translate("init.repo");
    initRepo.textContent = repo;
    setAttr(initRepo, "title", repo);
    initTitle.textContent = translate("init.title");
    initDescription.textContent = translate("init.description");

    initButton.disabled = !model.writable || initBusy;
    const buttonLabel = initBusy ? translate("init.busy") : translate("init.button");
    const buttonAria = initBusy
      ? translate("init.busy")
      : model.writable
        ? translate("init.buttonAria")
        : translate("init.readOnlyAria");
    initButton.textContent = buttonLabel;
    setAttr(initButton, "title", buttonAria);
    setAttr(initButton, "aria-label", buttonAria);
    setAttr(initCard, "aria-busy", initBusy ? "true" : "false");

    initReadOnly.textContent = model.writable ? "" : translate("init.readOnly");
    initReadOnly.className = "hive-init-readonly" + (model.writable ? " is-hidden" : "");
    initProgress.className = "hive-init-progress" + (initBusy ? "" : " is-hidden");
    initProgressText.textContent = translate("init.busy");
    initError.className = "hive-init-error" + (initErrorMessage ? "" : " is-hidden");
    initError.textContent = initErrorMessage ? translate("init.failed") + ": " + initErrorMessage : "";
    initOutputSummary.textContent = translate("init.output");
    setAttr(initOutputSummary, "title", translate("init.output"));
    initOutputPre.textContent = initOutput && initOutput.stdout ? initOutput.stdout : translate("init.noOutput");
  }

  function queenStorage() {
    try {
      const storage = view && view.localStorage;
      if (storage && typeof storage.getItem === "function" && typeof storage.setItem === "function") {
        return storage;
      }
    } catch {
      // A failing localStorage must not break the panel.
    }
    return null;
  }

  function queenDismissStorageKey(repo) {
    return QUEEN_DISMISS_KEY + "=" + repo;
  }

  function isQueenNoticeDismissed(repo) {
    if (!repo) return false;
    if (queenDismissedFallback.has(repo)) return true;
    const storage = queenStorage();
    if (!storage) return false;
    try {
      if (storage.getItem(queenDismissStorageKey(repo)) !== null) return true;
      return storage.getItem(QUEEN_DISMISS_KEY) === repo;
    } catch {
      return false;
    }
  }

  function dismissQueenNotice() {
    const repo = lastModel ? lastModel.repo : "";
    if (!repo) return;
    queenDismissedFallback.add(repo);
    const storage = queenStorage();
    if (storage) {
      try {
        storage.setItem(queenDismissStorageKey(repo), "1");
        storage.setItem(QUEEN_DISMISS_KEY, repo);
      } catch {
        // The in-memory fallback above still hides it for this mount.
      }
    }
    if (!destroyed && lastModel) renderQueenHint(lastModel);
  }

  function maybeShowQueenExit(queen) {
    if (!queen) return;
    const active = queen.active === true;
    if (!queenSeen) {
      queenSeen = true;
      queenWasActive = active;
      return;
    }
    if (queenWasActive && !active && queen.exit) {
      const exit = queen.exit;
      const signature = [exit.at, exit.supervisor && exit.supervisor.cleared, exit.interrupted, exit.messageDelivered].join("|");
      if (signature !== queenExitSignature) {
        queenExitSignature = signature;
        const supervisorState = exit.supervisor && exit.supervisor.cleared
          ? translate("queen.exitSupervisorCleared")
          : translate("queen.exitSupervisorNotCleared");
        const interruptState = exit.interrupted
          ? translate("queen.exitInterruptedYes")
          : exit.interruptSupported === false
            ? translate("queen.exitInterruptUnsupported")
            : translate("queen.exitInterruptedNo");
        const messageState = exit.messageDelivered
          ? translate("queen.exitMessageYes")
          : translate("queen.exitMessageNo");
        const parts = [
          translate("queen.exitSupervisor").replace("{state}", supervisorState),
          translate("queen.exitInterrupted").replace("{state}", interruptState),
          translate("queen.exitMessage").replace("{state}", messageState),
        ];
        if (Array.isArray(exit.notices) && exit.notices.length > 0) {
          parts.push(translate("queen.exitNotices").replace("{notices}", exit.notices.join("; ")));
        }
        const ok = Boolean(exit.supervisor && exit.supervisor.cleared && exit.interrupted && exit.messageDelivered);
        showToast(ok ? "success" : "error", translate("queen.exited"), parts.join(" · "));
      }
    }
    queenWasActive = active;
  }

  function renderQueenHint(model) {
    const initialised = Boolean(model && model.initialised !== false);
    const state = model && isRecord(model.queen) ? model.queen : null;
    maybeShowQueenExit(state);
    const active = state ? state.active === true : Boolean(queenNotice);
    const dismissed = active && isQueenNoticeDismissed(model ? model.repo : "");
    const show = initialised && Boolean(state || queenNotice) && !dismissed;
    const offer = show && !active;

    if (initialised && state) {
      const source =
        state.source === "auto"
          ? translate("queen.source.auto")
          : state.source === "manual"
            ? translate("queen.source.manual")
            : "";
      const title = active
        ? source
          ? translate("queen.activeTitle").replace("{source}", source)
          : translate("queen.status.active")
        : translate("queen.inactiveTitle");
      queenBadge.className = "hive-queen-badge " + (active ? "is-active" : "is-inactive");
      queenBadge.textContent = active ? translate("queen.status.active") : translate("queen.status.inactive");
      setAttr(queenBadge, "title", title);
      setAttr(queenBadge, "aria-label", title);
    } else {
      queenBadge.className = "hive-queen-badge is-hidden";
      queenBadge.textContent = "";
      setAttr(queenBadge, "title", "");
      setAttr(queenBadge, "aria-label", "");
    }

    queenHint.className = "hive-queen-hint" + (show ? " is-visible" : "") + (offer ? " is-offer" : "");
    queenHintText.textContent = active ? translate("init.queen") : translate("queen.offer");
    queenOffer.className = "hive-queen-offer" + (offer ? "" : " is-hidden");
    queenDismissButton.className =
      "hive-btn hive-btn-ghost hive-queen-dismiss" + (active && show ? "" : " is-hidden");
    setAttr(queenDismissButton, "title", translate("queen.dismissAria"));
    setAttr(queenDismissButton, "aria-label", translate("queen.dismissAria"));
    queenTakeoverButton.disabled = queenBusy;
    queenTakeoverButton.textContent = queenBusy ? translate("queen.takeoverBusy") : translate("queen.takeover");
    const takeoverAria = queenBusy ? translate("queen.takeoverBusy") : translate("queen.takeoverAria");
    setAttr(queenTakeoverButton, "title", takeoverAria);
    setAttr(queenTakeoverButton, "aria-label", takeoverAria);

    queenOutputSummary.textContent = translate("init.queenOutput");
    setAttr(queenOutputSummary, "title", translate("init.queenOutput"));
    const output = initOutput && initOutput.stdout ? initOutput.stdout : translate("init.noOutput");
    queenOutputPre.textContent = output;
    queenOutputDetails.className =
      "hive-init-output hive-queen-output" + (show && active && initOutput ? "" : " is-hidden");
  }

  function supervisorEndpoint(op) {
    const base = supervisorUrl.split("#")[0];
    const separator = !base.includes("?") ? "?" : /[?&]$/.test(base) ? "" : "&";
    return base + separator + "op=" + op;
  }

  function renderSupervisor() {
    try {
      renderSupervisorContent();
    } catch {
      supervisorData = [];
      supervisorPeers = [];
      supervisorWatches = [];
      if (typeof watchSectionRefresh === "function") watchSectionRefresh();
      try {
        supervisorInline.className = "hive-supervisor-inline is-hidden";
      } catch {
        // Supervisor rendering is optional; never let it break the panel.
      }
    }
  }

  function supervisorPeerLine(peer) {
    const online = peer.online === true;
    const heartbeatDate = parseDate(peer.lastHeartbeat);
    const heartbeat = heartbeatDate
      ? translate("supervisor.nodeHeartbeat").replace("{time}", formatRunStamp(peer.lastHeartbeat))
      : translate("supervisor.nodeNoHeartbeat");
    const tasks = translate("supervisor.nodeTasks").replace("{count}", String(peer.tasks === null || peer.tasks === undefined ? 0 : peer.tasks));
    return [
      peer.name,
      translate(online ? "supervisor.nodeOnline" : "supervisor.nodeOffline"),
      heartbeat,
      tasks,
    ].join(" · ");
  }

  function renderSupervisorNodes() {
    clearNode(supervisorNodes);
    supervisorNodes.className = "hive-supervisor-nodes is-hidden";
    supervisorNodes.textContent = "";
    setAttr(supervisorNodes, "title", "");
    setAttr(supervisorNodes, "aria-label", "");
    const peers = Array.isArray(supervisorPeers) ? supervisorPeers : [];
    if (peers.length === 0) return [];
    const lines = peers.map(supervisorPeerLine);
    supervisorNodes.className = "hive-supervisor-nodes";
    for (const peer of peers) {
      const dot = element(doc, "span", "hive-supervisor-node-dot " + (peer.online === true ? "is-online" : "is-offline"), "");
      setAttr(dot, "title", supervisorPeerLine(peer));
      setAttr(dot, "aria-label", supervisorPeerLine(peer));
      supervisorNodes.appendChild(dot);
    }
    supervisorNodes.appendChild(
      element(doc, "span", "hive-supervisor-nodes-count", translate("supervisor.nodes").replace("{count}", String(peers.length))),
    );
    const nodeTooltip = lines.join(String.fromCharCode(10));
    setAttr(supervisorNodes, "title", nodeTooltip);
    setAttr(supervisorNodes, "aria-label", nodeTooltip);
    return lines;
  }

  function renderSupervisorContent() {
    supervisorInline.className = "hive-supervisor-inline is-hidden";
    supervisorInlineState.className = "hive-supervisor-inline-state";
    supervisorInlineState.textContent = "";
    clearNode(supervisorNodes);
    supervisorNodes.className = "hive-supervisor-nodes is-hidden";
    supervisorInlineLabel.textContent = translate("supervisor.label");
    supervisorInlineSep.textContent = "·";
    if (!lastModel) return;

    const row = Array.isArray(supervisorData)
      ? supervisorData.find((entry) => entry.repo === lastModel.repo)
      : null;
    const now = Date.now();
    const heartbeat = supervisorHeartbeatAt(supervisorData);
    const fresh = heartbeat !== null && now - heartbeat.getTime() <= 90_000;
    const paused = Boolean(row && (row.paused === true || row.state === "paused"));
    const status = paused ? "paused" : !row ? "unresponsive" : fresh ? "normal" : "unresponsive";
    const label =
      status === "normal"
        ? translate("supervisor.normal")
        : status === "paused"
          ? translate("supervisor.paused")
          : translate("supervisor.unresponsive");

    supervisorInline.className = "hive-supervisor-inline";
    supervisorInlineState.className = "hive-supervisor-inline-state is-" + status;
    supervisorInlineState.textContent = label;

    const details = [];
    if (heartbeat) {
      const hasTopTick = Boolean(supervisorData && parseDate(supervisorData.lastTickAt));
      details.push(
        translate(hasTopTick ? "supervisor.lastTick" : "supervisor.lastCheck").replace(
          "{seconds}",
          String(Math.max(0, Math.floor((now - heartbeat.getTime()) / 1000))),
        ),
      );
    } else {
      details.push(translate("supervisor.noData"));
    }
    const running = row ? supervisorWorkerCount(row) : null;
    details.push(translate("supervisor.tooltipRunning").replace("{count}", String(running === null ? 0 : running)));
    details.push(translate("supervisor.tooltipQueued").replace("{count}", String(row && row.queued !== null && row.queued !== undefined ? row.queued : 0)));
    if (row && row.lastError) {
      details.push(translate("supervisor.tooltipError").replace("{error}", asString(row.lastError)));
    }
    if (supervisorMeta.last && supervisorMeta.last.cwd !== "") {
      details.push(translate("supervisor.scopeBlockedTitle") + ": " + formatScopeBlocked(supervisorMeta, translate));
    }
    const peerLines = renderSupervisorNodes();
    details.push(...peerLines);
    const tooltip = details.join(" · ");
    setAttr(supervisorInline, "title", tooltip);
    setAttr(supervisorInline, "aria-label", tooltip);

  }
  function setSupervisorData(rows) {
    supervisorData = Array.isArray(rows) ? rows : [];
    supervisorPeers = Array.isArray(rows) && Array.isArray(rows.peers) ? rows.peers : [];
    supervisorWatches = Array.isArray(rows) && Array.isArray(rows.watches) ? rows.watches : [];
    renderSupervisor();
    if (typeof watchSectionRefresh === "function") watchSectionRefresh();
    if (lastModel) renderActions(lastModel);
  }


  /**
   * Surface the supervisor's queen cross-repository rejections in the panel UI:
   * a toast with the concrete tool/repo/allowed-cwd reason for every new rejection,
   * plus the same reason in the supervisor strip tooltip. The backend already
   * refused the tool call; this makes the refusal visible to the human too.
   */
  function applySupervisorMeta(payload) {
    const meta = normalizeSupervisorMeta(payload);
    supervisorMeta = meta;
    if (!meta.last) return;
    const signature = [meta.count, meta.last.at, meta.last.tool, meta.last.repo, meta.last.cwd].join("|");
    if (signature !== supervisorScopeSignature) {
      supervisorScopeSignature = signature;
      showToast("error", translate("supervisor.scopeBlockedTitle"), formatScopeBlocked(meta, translate));
    }
    renderSupervisor();
  }

  async function refreshSupervisor(force = false) {
    if (destroyed) return;
    if (!fetchImpl) {
      setSupervisorData([]);
      return;
    }
    if (supervisorRequest) {
      if (!force) return supervisorRequest;
      try {
        await supervisorRequest;
      } catch {
        // A failed status read is intentionally silent.
      }
    }
    if (destroyed) return;
    const request = (async () => {
      try {
        const response = await fetchImpl(supervisorEndpoint("status"), {
          cache: "no-store",
          headers: { accept: "application/json" },
        });
        if (!response || response.ok === false) throw new Error("supervisor status failed");
        let payload = null;
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }
        if (!destroyed) {
          setSupervisorData(normalizeSupervisorStatus(payload));
          applySupervisorMeta(payload);
        }
      } catch {
        // The supervisor service is optional; hide the strip without reporting.
        if (!destroyed) setSupervisorData([]);
      }
    })();
    supervisorRequest = request;
    try {
      await request;
    } finally {
      if (supervisorRequest === request) supervisorRequest = null;
    }
  }

  function durationLabel(count, singularKey, pluralKey) {
    const key = count === 1 ? singularKey : pluralKey;
    return translate(key).replace("{count}", String(count));
  }

  function durationBetween(start, end) {
    const from = parseDate(start);
    if (!from) return "";
    const to = parseDate(end) || new Date();
    const seconds = Math.max(0, Math.floor((to.getTime() - from.getTime()) / 1000));
    if (seconds < 60) return translate("stats.duration.justNow");
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return durationLabel(minutes, "stats.duration.minute", "stats.duration.minutes");
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return durationLabel(hours, "stats.duration.hour", "stats.duration.hours");
    return durationLabel(Math.floor(hours / 24), "stats.duration.day", "stats.duration.days");
  }

  function elapsedLabel(createdAt) {
    const date = parseDate(createdAt);
    if (!date) return "";
    const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
    if (seconds < 60) return translate("stats.duration.justNow");
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return durationLabel(minutes, "stats.duration.minute", "stats.duration.minutes");
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return durationLabel(hours, "stats.duration.hour", "stats.duration.hours");
    return durationLabel(Math.floor(hours / 24), "stats.duration.day", "stats.duration.days");
  }

  function renderStats(model) {
    clearNode(statsNode);
    const total = element(doc, "span", "hive-stat is-total");
    total.appendChild(element(doc, "strong", null, String(model.stats.total)));
    total.appendChild(element(doc, "span", "hive-stat-unit", " " + translate("stats.cards")));
    const failedCount = model.stats.byState.failed;
    if (failedCount !== undefined && failedCount !== null && Number(failedCount) > 0) {
      total.appendChild(element(doc, "span", "hive-stat-unit", " · " + laneLabel("failed") + " " + failedCount));
    }
    statsNode.appendChild(total);

    if (model.stats.oldestPending) {
      const pending = model.stats.oldestPending;
      const duration = elapsedLabel(pending.createdAt);
      const label = translate("stats.oldest") + (duration ? " " + duration : "");
      const oldest = element(doc, "span", "hive-stat is-warn hive-oldest");
      oldest.appendChild(element(doc, "span", "hive-oldest-label", label));
      setAttr(oldest, "title", label);
      statsNode.appendChild(oldest);
    }

    const roleSummary = Object.keys(model.stats.byRole)
      .map((role) => role + " " + asCount(model.stats.byRole[role], 0))
      .join(" · ");
    setAttr(statsNode, "title", roleSummary ? translate("stats.byRoleTitle") + roleSummary : "");
  }

  function renderFreezeBanner(model) {
    clearNode(freezeSlot);
    if (model.initialised === false || model.mode !== "freeze") return;
    const banner = element(doc, "div", "hive-freeze-banner");
    setAttr(banner, "role", "status");
    banner.appendChild(element(doc, "span", "hive-freeze-text", translate("mode.freeze.banner")));
    freezeSlot.appendChild(banner);
  }

  async function toggleSupervisorPause(row, button) {
    if (destroyed || !fetchImpl || supervisorBusy || !row) return;
    const resuming = row.paused === true;
    supervisorBusy = true;
    if (button) button.disabled = true;
    try {
      const response = await fetchImpl(supervisorEndpoint(resuming ? "resume" : "pause"), {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ repo: row.repo }),
      });
      let payload = null;
      try {
        payload = response && typeof response.json === "function" ? await response.json() : null;
      } catch {
        payload = null;
      }
      const status = response ? Number(response.status) || 0 : 0;
      if (!response || response.ok === false || (payload && payload.ok === false)) {
        const error = new Error(resuming ? "supervisor resume failed" : "supervisor pause failed");
        error.stderr = asString(payload && (payload.stderr || payload.message || payload.error)) || (status ? "HTTP " + String(status) : "");
        throw error;
      }
      if (destroyed) return;
      row.paused = !resuming;
      row.pausedBy = resuming ? "" : "manual";
      renderSupervisor();
      if (lastModel) renderActions(lastModel);
      await refreshSupervisor(true);
      if (!destroyed && lastModel) renderActions(lastModel);
    } catch (error) {
      if (!destroyed) {
        const fallback = translate(resuming ? "supervisor.resumeFailed" : "supervisor.pauseFailed");
        showToast("error", fallback, actionErrorDetail(error) || fallback);
      }
    } finally {
      supervisorBusy = false;
      if (!destroyed && button && button.parentNode) button.disabled = false;
    }
  }

  function renderActions(model) {
    clearNode(actionsNode);
    const supervisorRow = currentSupervisorRow();
    const supervisorToggle = Boolean(model.writable !== false && supervisorRow && supervisorRow.repo && supervisorRow.unmanaged !== true);
    const actions = supervisorToggle
      ? model.actions.filter((action) => action.name !== "mode")
      : model.actions;
    for (const action of actions) {
      const variant = action.name === "add" ? " hive-settings-primary" : "";
      const button = element(doc, "button", "hive-btn" + variant, translate(action.labelKey));
      setAttr(button, "type", "button");
      setAttr(button, "title", translate(action.helpKey));
      setAttr(button, "aria-label", translate(action.helpKey));
      button.addEventListener("click", () => {
        void runToolbarAction(action, button);
      });
      if (action.name === "plan" && planDialogNode) planTriggerButton = button;
      actionsNode.appendChild(button);
    }
    if (!supervisorToggle) return;
    const paused = supervisorRow.paused === true;
    const labelKey = paused ? "supervisor.resume" : "supervisor.pause";
    const ariaKey = paused ? "supervisor.resumeAria" : "supervisor.pauseAria";
    const button = element(doc, "button", "hive-btn hive-supervisor-toggle", translate(labelKey));
    setAttr(button, "type", "button");
    const label = translate(ariaKey).replace("{repo}", supervisorRow.repo);
    setAttr(button, "title", label);
    setAttr(button, "aria-label", label);
    button.addEventListener("click", () => {
      void toggleSupervisorPause(supervisorRow, button);
    });
    actionsNode.appendChild(button);
  }

  function selectedCount() {
    return selectedTasks.size + selectedEvents.size;
  }

  function setBatchBusyState(busy) {
    for (const state of laneRenderState.values()) {
      if (!state.menu) continue;
      for (const child of state.menu.children || []) {
        if ("disabled" in child) child.disabled = busy || child._hiveBaseDisabled === true;
      }
    }
    if (typeof eventSelectAllButton !== "undefined") {
      eventSelectAllButton.disabled = busy || eventState.items.length === 0;
      eventClearSelectionButton.disabled = busy || selectedEvents.size === 0;
      eventDeleteButton.disabled = busy || selectedEvents.size === 0;
      pruneConfirm.disabled = busy;
    }
  }

  async function readBatchResponse(response) {
    const status = Number(response && response.status) || 0;
    if (status === 204 || status === 205) {
      return { status, data: { ok: true, results: [] } };
    }
    const contentType = response && response.headers && typeof response.headers.get === "function"
      ? String(response.headers.get("content-type") || "")
      : "";
    const hasText = Boolean(response && typeof response.text === "function");
    let text = "";
    if (hasText) {
      try {
        text = await response.text();
      } catch {
        text = "";
      }
    }
    if (text !== "") {
      if (contentType !== "" && !contentType.includes("json")) {
        return { status, text, invalid: true };
      }
      try {
        return { status, data: JSON.parse(text) };
      } catch {
        return { status, text, invalid: true };
      }
    }
    if (hasText && status >= 200 && status < 300) {
      // 204/205 and empty 2xx bodies have no result list: success, never replay a delete.
      return { status, data: { ok: true, results: [] } };
    }
    if (!hasText && response && typeof response.json === "function") {
      try {
        return { status, data: await response.json() };
      } catch {
        return { status, text: "", invalid: true };
      }
    }
    return { status, text: "", invalid: true };
  }

  async function fallbackTaskBatch(op, payload) {
    if (op !== "tasks-rm") return null;
    const ids = Array.isArray(payload.ids) ? payload.ids : [];
    const results = [];
    for (const id of ids) {
      const result = await requestAction("remove", { id });
      results.push({ id, ok: result.ok === true, error: result.ok ? "" : actionErrorDetail(result.error) });
    }
    return results;
  }

  function taskStateById(id) {
    const wanted = String(id);
    for (const lane of LANE_ORDER) {
      const task = (taskSlices[lane] || []).find((entry) => String(entry.id) === wanted);
      if (task) return String(task.state || lane);
    }
    if (lastModel) {
      for (const lane of LANE_ORDER) {
        const card = ((lastModel.lanes && lastModel.lanes[lane]) || []).find((entry) => String(entry.id) === wanted);
        if (card) return String(card.state || lane);
      }
      const task = (lastModel.taskList || []).find((entry) => String(entry.id) === wanted);
      if (task) return String(task.state || "pending");
    }
    return "";
  }

  let retrySelectedBusy = false;

  function updateRetrySelectedControls() {
    const selected = [...selectedTasks];
    const allFailed = selected.length > 0 && selected.every((id) => taskStateById(id) === "failed");
    const disabled = !allFailed || retrySelectedBusy;
    const label = selected.length > 0 && !allFailed
      ? translate("retrySelected.mixed")
      : translate("retrySelected.menu");
    for (const state of laneRenderState.values()) {
      const button = state.retrySelectedButton;
      if (!button) continue;
      button._hiveBaseDisabled = disabled;
      button.disabled = disabled || batchBusy;
      setAttr(button, "title", label);
      setAttr(button, "aria-label", label);
    }
  }

  async function retrySelectedTasks() {
    if (retrySelectedBusy || !fetchImpl) return;
    const selected = [...selectedTasks];
    if (selected.length === 0) {
      showToast("error", translate("retrySelected.empty"), "");
      return;
    }
    const failedIds = selected.filter((id) => taskStateById(id) === "failed");
    if (failedIds.length !== selected.length || failedIds.length === 0) {
      updateRetrySelectedControls();
      showToast("error", translate("retrySelected.mixed"), "");
      return;
    }
    if (!askConfirm(translate("retrySelected.confirm").replace("{count}", String(failedIds.length)))) return;
    retrySelectedBusy = true;
    updateRetrySelectedControls();
    try {
      const failures = [];
      let okCount = 0;
      for (const id of failedIds) {
        const result = await requestAction("retry", { id });
        if (result.ok) {
          okCount += 1;
          moveTaskOptimistically(id, "pending");
        }
        else failures.push({ id, error: actionErrorDetail(result.error) || translate("retrySelected.empty") });
      }
      const detail = failures.map((entry) => entry.id + ": " + entry.error).join("; ");
      if (failures.length > 0) {
        showToast(
          "error",
          translate("retrySelected.partial").replace("{ok}", String(okCount)).replace("{fail}", String(failures.length)),
          detail,
        );
      } else {
        showToast("success", translate("retrySelected.done").replace("{count}", String(okCount)), "");
      }
      await loadInitialLane("failed");
      await loadInitialLane("pending");
    } finally {
      retrySelectedBusy = false;
      updateRetrySelectedControls();
    }
  }

  function batchSummaryText(okCount, failCount, skipped) {
    let text = translate("batch.summary").replace("{ok}", String(okCount)).replace("{fail}", String(failCount));
    if (skipped > 0) text += " · " + translate("batch.skippedClaimed").replace("{count}", String(skipped));
    return text;
  }

  async function runBatch(op, payload, laneNames = []) {
    if (batchBusy || !fetchImpl) return;
    batchBusy = true;
    setBatchBusyState(true);
    let skippedClaimed = 0;
    try {
      if (op === "tasks-rm" && Array.isArray(payload.ids)) {
        const deletable = [];
        for (const id of payload.ids) {
          if (taskStateById(id) === "claimed") skippedClaimed += 1;
          else deletable.push(id);
        }
        payload = { ...payload, ids: deletable };
        if (deletable.length === 0) {
          showToast(skippedClaimed > 0 ? "error" : "success", batchSummaryText(0, 0, skippedClaimed), "");
          return;
        }
      }
      let status = 0;
      let results = null;
      try {
        const response = await fetchImpl(batchUrl, {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({ op, ...payload }),
        });
        status = Number(response && response.status) || 0;
        const parsed = await readBatchResponse(response);
        if (!response || response.ok === false || parsed.invalid || !parsed.data) {
          if (status === 404 || status === 405 || status === 501 || parsed.invalid) {
            results = await fallbackTaskBatch(op, payload);
            if (results === null) {
              const error = new Error("batch endpoint unavailable");
              error.unavailable = true;
              error.status = status;
              error.detail = asString(parsed.text || (parsed.data && parsed.data.error));
              throw error;
            }
          } else {
            throw new Error("batch failed");
          }
        } else {
          results = Array.isArray(parsed.data.results) ? parsed.data.results : [];
        }
      } catch (error) {
        if (error && error.unavailable) throw error;
        if (status === 404 || status === 405 || status === 501 || /not found/i.test(String(error && error.message))) {
          results = await fallbackTaskBatch(op, payload);
          if (results === null) {
            const unavailable = new Error("batch endpoint unavailable");
            unavailable.unavailable = true;
            unavailable.status = status;
            throw unavailable;
          }
        } else {
          throw error;
        }
      }
      const failures = (results || []).filter((entry) => entry && entry.ok === false);
      const okCount = (results || []).filter((entry) => entry && entry.ok === true).length;
      const summary = batchSummaryText(okCount, failures.length, skippedClaimed);
      const detail = failures.map((entry) => asString(entry.id || entry.key || "") + ": " + asString(entry.error || entry.stderr || "")).filter(Boolean).join("; ");
      showToast(failures.length > 0 ? "error" : "success", summary, detail);
      if (op.startsWith("events-")) {
        await loadInitialEvents();
      } else if (laneNames.length > 0) {
        await Promise.all(laneNames.map((lane) => loadInitialLane(lane)));
      }
    } catch (error) {
      if (error && error.unavailable) {
        showToast("error", translate("batch.unavailable").replace("{status}", String(error.status || "?")), asString(error.detail || ""));
      } else {
        showToast("error", translate("batch.failed"), actionErrorDetail(error));
      }
      reportError(error);
    } finally {
      batchBusy = false;
      setBatchBusyState(false);
    }
  }

  function renderCard(card, lane, existing) {
    const node = existing || element(doc, "article", "hive-card");
    const title = card.title || translate("card.untitled");
    if (!existing) {
      setAttr(node, "tabindex", "0");
      setAttr(node, "role", "button");
      node.addEventListener("click", (event) => {
        const target = event && event.target;
        if (target && (target === node._hiveCheck || String(target.className || "").includes("hive-card-check"))) return;
        if (node._hiveCard) void openCardDetail(node._hiveCard, node._hiveLane, node);
      });
      node.addEventListener("keydown", (event) => {
        if (!event) return;
        const target = event.target;
        if (target && (target === node._hiveCheck || String(target.tagName || "").toUpperCase() === "INPUT")) return;
        if (event.key !== "Enter" && event.key !== " ") return;
        if (typeof event.preventDefault === "function") event.preventDefault();
        if (node._hiveCard) void openCardDetail(node._hiveCard, node._hiveLane, node);
      });
      node._hiveTitle = element(doc, "div", "hive-card-title", "");
      node._hiveCheck = element(doc, "input", "hive-card-check");
      setAttr(node._hiveCheck, "type", "checkbox");
      setAttr(node._hiveCheck, "aria-label", translate("board.selectTask"));
      const applyTaskSelection = (checked) => {
        node._hiveKnown = checked;
        if (checked) selectedTasks.add(String(card.id));
        else selectedTasks.delete(String(card.id));
        updateRetrySelectedControls();
      };
      node._hiveCheck.addEventListener("click", (event) => {
        if (event && typeof event.stopPropagation === "function") event.stopPropagation();
        const browserToggled = node._hiveCheck.checked !== node._hiveKnown;
        const next = browserToggled ? node._hiveCheck.checked : !node._hiveKnown;
        node._hiveCheck.checked = next;
        applyTaskSelection(next);
      });
      node._hiveCheck.addEventListener("change", () => {
        const next = node._hiveCheck.checked;
        if (next === node._hiveKnown) return;
        applyTaskSelection(next);
      });
      node.appendChild(node._hiveCheck);
      node.appendChild(node._hiveTitle);
    }
    node._hiveCard = card;
    node._hiveLane = lane;
    if (node._hiveCheck) {
      const claimed = String(card.state || lane) === "claimed";
      node._hiveCheck.checked = selectedTasks.has(String(card.id));
      node._hiveKnown = node._hiveCheck.checked;
      node._hiveCheck.disabled = claimed;
      const label = claimed ? translate("board.claimedNoDelete") : translate("board.selectTask");
      setAttr(node._hiveCheck, "title", label);
      setAttr(node._hiveCheck, "aria-label", label);
      node._hiveCheck.className = "hive-card-check" + (claimed ? " is-disabled" : "");
    }
    node._hiveTitle.textContent = title;
    setAttr(node, "aria-label", translate("card.openAria") + " " + title);
    setAttr(node, "title", title);
    return node;
  }
  function renderStageChips(model) {
    clearNode(stageChips);
    setAttr(stageChips, "aria-label", translate("board.filtersAria"));
    stageChipEntries = [];
    if (model.initialised === false) return;
    const total = LANE_ORDER.reduce((sum, lane) => sum + (model.lanes[lane] || []).length, 0);
    const addChip = (filter, text, label) => {
      const chip = element(doc, "button", "hive-stage-chip" + (stageFilter === filter ? " is-active" : ""));
      setAttr(chip, "type", "button");
      setAttr(chip, "aria-pressed", stageFilter === filter ? "true" : "false");
      setAttr(chip, "title", label);
      setAttr(chip, "aria-label", label);
      chip.textContent = text;
      chip.addEventListener("click", () => {
        selectStageFilter(filter);
      });
      stageChips.appendChild(chip);
      stageChipEntries.push({ filter, chip });
    };
    addChip("all", translate("board.all") + " " + total, translate("board.showAll"));
    for (const lane of LANE_ORDER) {
      const count = (model.lanes[lane] || []).length;
      const label = laneLabel(lane);
      addChip(
        lane,
        label + " " + count,
        translate("board.filterChip").replace("{lane}", label).replace("{count}", String(count)),
      );
    }
  }

  function resetLaneScroll() {
    for (const state of laneRenderState.values()) {
      state.list.scrollTop = 0;
    }
  }

  function selectStageFilter(filter) {
    stageFilter = filter;
    for (const entry of stageChipEntries) {
      entry.chip.className = "hive-stage-chip" + (entry.filter === filter ? " is-active" : "");
      setAttr(entry.chip, "aria-pressed", entry.filter === filter ? "true" : "false");
    }
    if (lastModel) renderLanes(lastModel);
    resetLaneScroll();
  }

  function cardSortTime(card) {
    const stateChanged = parseDate(card.stateChangedAt);
    if (stateChanged) return stateChanged.getTime();
    const updated = parseDate(card.updatedAt);
    if (updated) return updated.getTime();
    const created = parseDate(card.createdAt);
    if (created) return created.getTime();
    const id = asString(card.id);
    const numeric = id.match(/(\d+)$/);
    return numeric ? Number(numeric[1]) : Number.NaN;
  }

  function compareCardsNewestFirst(left, right) {
    const leftTime = cardSortTime(left);
    const rightTime = cardSortTime(right);
    if (Number.isFinite(leftTime) && Number.isFinite(rightTime) && leftTime !== rightTime) {
      return rightTime - leftTime;
    }
    if (Number.isFinite(leftTime) !== Number.isFinite(rightTime)) {
      return Number.isFinite(leftTime) ? -1 : 1;
    }
    return asString(right.id).localeCompare(asString(left.id));
  }

  const LANE_ROW_HEIGHT = 28;
  const LANE_MIN_ROWS = 8;
  const LANE_MIN_VIEWPORT = LANE_ROW_HEIGHT * LANE_MIN_ROWS;
  const LANE_ROW_BUFFER = 4;
  const LANE_VIEWPORT_FALLBACK = 480;
  const LANE_DATA_LIMIT = 5000;
  const LANE_PAGE_SIZE = 50;

  function bindScrollWheel(node, afterScroll) {
    if (!node || typeof node.addEventListener !== "function") return;
    node.addEventListener("wheel", (event) => {
      if (!event) return;
      const rawDelta = Number(event.deltaY) || 0;
      if (rawDelta === 0) return;
      const delta = event.deltaMode === 1 ? rawDelta * 16 : event.deltaMode === 2 ? rawDelta * (Number(node.clientHeight) || 400) : rawDelta;
      const max = (Number(node.scrollHeight) || 0) - (Number(node.clientHeight) || 0);
      if (max <= 1) return;
      const top = Number(node.scrollTop) || 0;
      const atTop = top <= 0;
      const atBottom = top >= max - 1;
      if ((delta < 0 && atTop) || (delta > 0 && atBottom)) return;
      if (typeof event.preventDefault === "function") event.preventDefault();
      node.scrollTop = Math.max(0, Math.min(max, top + delta));
      if (typeof afterScroll === "function") afterScroll();
    }, { passive: false });
  }

  function createLaneState(lane) {
    const column = element(doc, "section", "hive-lane hive-lane-" + lane);
    const head = element(doc, "div", "hive-lane-head");
    head.appendChild(element(doc, "span", "hive-lane-name", laneLabel(lane)));
    const count = element(doc, "span", "hive-count", "0");
    head.appendChild(count);
    const headActions = element(doc, "span", "hive-lane-head-actions");
    const menuButton = element(doc, "button", "hive-btn hive-btn-ghost hive-lane-menu-button", "…");
    setAttr(menuButton, "type", "button");
    setAttr(menuButton, "title", translate("board.more"));
    setAttr(menuButton, "aria-label", translate("board.more"));
    setAttr(menuButton, "aria-expanded", "false");
    headActions.appendChild(menuButton);
    const menu = element(doc, "div", "hive-menu hive-lane-menu is-hidden");
    const addMenuAction = (labelKey, handler, danger = false, disabled = false) => {
      const button = element(doc, "button", "hive-menu-item" + (danger ? " is-danger" : ""), translate(labelKey));
      setAttr(button, "type", "button");
      button.disabled = disabled;
      button._hiveBaseDisabled = disabled;
      button.addEventListener("click", (event) => {
        if (event && typeof event.stopPropagation === "function") event.stopPropagation();
        closeLaneMenu();
        handler();
      });
      menu.appendChild(button);
      return button;
    };
    const laneNamesForSelection = () => {
      const lanes = new Set();
      for (const laneName of LANE_ORDER) {
        for (const card of taskSlices[laneName] || []) {
          if (selectedTasks.has(String(card.id))) lanes.add(laneName);
        }
      }
      return [...lanes];
    };
    addMenuAction("board.selectAll", () => {
      for (const card of state.cards || []) selectedTasks.add(String(card.id));
      if (lastModel) renderLanes(lastModel);
    });
    addMenuAction("board.clearSelection", () => {
      selectedTasks.clear();
      if (lastModel) renderLanes(lastModel);
    });
    addMenuAction("board.deleteSelected", () => {
      const ids = [...selectedTasks];
      if (ids.length === 0) return;
      if (!confirmImpl || !confirmImpl(translate("board.deleteConfirm").replace("{count}", String(ids.length)))) return;
      const lanes = laneNamesForSelection();
      selectedTasks.clear();
      void runBatch("tasks-rm", { ids }, lanes);
    }, true);
    const retrySelectedButton = lane === "failed"
      ? addMenuAction("retrySelected.menu", () => {
        void retrySelectedTasks();
      }, false, true)
      : null;
    menuButton.addEventListener("click", (event) => {
      if (event && typeof event.stopPropagation === "function") event.stopPropagation();
      const open = menu.className.includes("is-hidden");
      closeLaneMenu();
      menu.className = "hive-menu hive-lane-menu" + (open ? "" : " is-hidden");
      setAttr(menuButton, "aria-expanded", open ? "true" : "false");
    });
    column.appendChild(menu);
    head.appendChild(headActions);
    column.appendChild(head);
    const recycle = element(doc, "div", "hive-lane-recycle is-hidden");
    const recycleText = element(doc, "span", "hive-lane-recycle-text", "");
    const recycleButton = element(doc, "button", "hive-btn hive-btn-ghost hive-lane-recycle-reload", translate("board.reloadLatest"));
    setAttr(recycleButton, "type", "button");
    recycle.appendChild(recycleText);
    recycle.appendChild(recycleButton);
    column.appendChild(recycle);

    const list = element(doc, "div", "hive-lane-cards");
    const inner = element(doc, "div", "hive-lane-virtual");
    list.appendChild(inner);
    const initialSkeleton = element(doc, "div", "hive-lane-initial");
    for (let index = 0; index < 3; index += 1) {
      initialSkeleton.appendChild(element(doc, "div", "hive-lane-initial-row", ""));
    }
    list.appendChild(initialSkeleton);
    column.appendChild(list);
    lanesNode.appendChild(column);

    const state = { lane, column, list, inner, count, cards: [], visible: new Map(), initialSkeleton, initialLoading: true, menu, menuButton, retrySelectedButton };
    const loadingRow = element(doc, "div", "hive-lane-loading is-hidden", translate("board.loading"));
    list.appendChild(loadingRow);
    list.addEventListener("scroll", () => {
      renderLaneVirtual(state);
      maybeLoadNextPage(state);
    });
    bindScrollWheel(list, () => {
      renderLaneVirtual(state);
      maybeLoadNextPage(state);
    });
    const paging = element(doc, "div", "hive-lane-paging");
    const more = element(doc, "button", "hive-btn hive-btn-ghost hive-lane-more is-hidden", translate("board.loadMore"));
    setAttr(more, "type", "button");
    const pageError = element(doc, "div", "hive-lane-page-error is-hidden", "");
    paging.appendChild(more);
    paging.appendChild(pageError);
    column.appendChild(paging);
    state.more = more;
    state.pageError = pageError;
    pageError.addEventListener("click", () => {
      if (state.pageFailure) void loadLanePage(state.lane, state);
    });
    pageError.addEventListener("keydown", (event) => {
      if (state.pageFailure && (event.key === "Enter" || event.key === " ")) {
        if (typeof event.preventDefault === "function") event.preventDefault();
        void loadLanePage(state.lane, state);
      }
    });
    state.loadingRow = loadingRow;
    state.recycle = recycle;
    state.recycleText = recycleText;
    state.recycleButton = recycleButton;
    state.recycled = 0;
    state.resizeObserver = null;
    state.lastViewportHeight = null;
    state.loadingPage = false;
    state.pageFailure = "";
    more.addEventListener("click", () => {
      void loadLanePage(state.lane, state);
    });
    recycleButton.addEventListener("click", () => {
      void reloadLaneLatest(state.lane, state);
    });
    observeLaneResize(state);
    return state;
  }

  function closeLaneMenu() {
    for (const state of laneRenderState.values()) {
      if (!state.menu) continue;
      state.menu.className = "hive-menu hive-lane-menu is-hidden";
      if (state.menuButton) setAttr(state.menuButton, "aria-expanded", "false");
    }
  }

  function laneViewportHeight(state) {
    let height = state.list ? Number(state.list.clientHeight) || 0 : 0;
    if (height <= 0) {
      try {
        if (state.list && typeof state.list.getBoundingClientRect === "function") {
          const rect = state.list.getBoundingClientRect();
          if (rect && Number(rect.height) > 0) height = Number(rect.height);
        }
      } catch {
        // Measurement can fail in a detached tree; fall through to the DOM sizes.
      }
    }
    if (height <= 0) height = LANE_VIEWPORT_FALLBACK;
    // A collapsed/zero-height flex parent must never shrink the virtual window
    // below eight rows: the first frame would otherwise render a single row.
    return Math.max(height, LANE_MIN_VIEWPORT);
  }

  function observeLaneResize(state) {
    const Observer = view && typeof view.ResizeObserver === "function" ? view.ResizeObserver : null;
    if (!Observer || state.resizeObserver) return;
    state.resizeObserver = new Observer(() => {
      if (destroyed) return;
      const height = laneViewportHeight(state);
      if (state.lastViewportHeight !== null && Math.abs(height - state.lastViewportHeight) < 1) return;
      renderLaneVirtual(state);
    });
    state.resizeObserver.observe(state.list);
  }

  function renderLaneVirtual(state) {
    const cards = state.cards;
    const total = cards.length;
    const row = LANE_ROW_HEIGHT;
    const viewport = laneViewportHeight(state);
    state.lastViewportHeight = viewport;
    const scrollTop = Number(state.list.scrollTop) || 0;
    const visibleRows = Math.max(1, Math.ceil(viewport / row));
    const maxRows = visibleRows + LANE_ROW_BUFFER * 2;
    const start = Math.max(0, Math.floor(scrollTop / row) - LANE_ROW_BUFFER);
    let end = Math.min(total, Math.ceil((scrollTop + viewport) / row) + LANE_ROW_BUFFER);
    if (end - start > maxRows) end = start + maxRows;
    const height = total === 0 ? 0 : total * row;
    setStyle(state.inner, "height", String(height) + "px");

    const next = new Map();
    for (let index = start; index < end; index += 1) {
      const card = cards[index];
      const key = String(card.id || "idx:" + index);
      const entry = state.visible.get(key);
      const node = renderCard(card, state.lane, entry ? entry.node : null);
      setStyle(node, "top", String(index * row) + "px");
      if (!entry) state.inner.appendChild(node);
      next.set(key, { node, index });
    }
    for (const [key, entry] of state.visible) {
      if (!next.has(key) && entry.node.parentNode) entry.node.parentNode.removeChild(entry.node);
    }
    state.visible = next;
  }

  function taskPageUrl(state, cursor) {
    let url = tasksUrl;
    const params = [];
    if (url.includes("{state}")) url = url.replace("{state}", encodeURIComponent(state));
    else params.push("state=" + encodeURIComponent(state));
    if (url.includes("{cursor}")) url = url.replace("{cursor}", encodeURIComponent(String(cursor)));
    else params.push("cursor=" + encodeURIComponent(String(cursor)));
    params.push("limit=" + String(LANE_PAGE_SIZE));
    return url + (url.includes("?") ? "&" : "?") + params.join("&");
  }

  function pageErrorMessage(error) {
    return asString(error && error.message) || translate("board.loadFailed");
  }

  function maybeLoadNextPage(state) {
    if (destroyed || state.loadingPage || !lastModel) return;
    const page = lastModel.lanePages ? lastModel.lanePages[state.lane] : null;
    if (!page || !page.hasMore) return;
    const list = state.list;
    const scrollTop = Number(list.scrollTop) || 0;
    const clientHeight = Number(list.clientHeight) || 0;
    const scrollHeight = Number(list.scrollHeight) || 0;
    if (scrollHeight <= 0 || clientHeight <= 0) return;
    if (scrollTop + clientHeight >= scrollHeight - 24) {
      void loadLanePage(state.lane, state);
    }
  }

  async function loadLanePage(lane, state) {
    if (destroyed || state.loadingPage) return;
    const model = lastModel;
    const page = model && model.lanePages ? model.lanePages[lane] : null;
    if (!page || !page.hasMore || !fetchImpl) return;
    state.loadingPage = true;
    state.pageFailure = "";
    state.more.disabled = true;
    state.more.textContent = translate("board.loading");
    state.loadingRow.className = "hive-lane-loading";
    state.pageError.className = "hive-lane-page-error is-hidden";
    const list = state.list;
    const beforeTop = Number(list.scrollTop) || 0;
    let added = 0;
    try {
      const response = await fetchImpl(taskPageUrl(lane, page.cursor), {
        cache: "no-store",
        headers: { accept: "application/json" },
      });
      if (!response || response.ok === false) {
        throw new Error("tasks page failed with status " + (response ? response.status : "none"));
      }
      const payload = await response.json();
      const items = Array.isArray(payload && payload.items)
        ? payload.items
        : Array.isArray(payload && payload.tasks)
          ? payload.tasks
          : null;
      if (!items) throw new Error("tasks page returned no items");
      const total = asCount(payload && payload.total, page.total);
      const cursor = payload && payload.cursor !== undefined && payload.cursor !== null ? String(payload.cursor) : "";
      const hasMore = Boolean(payload && payload.hasMore === true);
      if (!lastSnapshot) throw new Error("the board is not ready");
      const existing = Array.isArray(lastSnapshot.tasks) ? lastSnapshot.tasks : [];
      const seen = new Set(existing.map((task) => String(task && task.id)));
      const merged = [...existing];
      for (const task of items) {
        const id = String(task && task.id);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        merged.push(task);
        added += 1;
      }
      let kept = merged;
      const laneRows = merged.filter((task) => (task && (task.state || "pending")) === lane);
      let dropped = 0;
      if (laneRows.length > LANE_DATA_LIMIT) {
        const dropIds = new Set(laneRows.slice(LANE_DATA_LIMIT).map((task) => String(task && task.id)));
        dropped = dropIds.size;
        kept = merged.filter((task) => !dropIds.has(String(task && task.id)));
      }
      state.recycled += dropped;
      const lanePages = { ...(isRecord(lastSnapshot.lanePages) ? lastSnapshot.lanePages : {}) };
      lanePages[lane] = { total, cursor, hasMore };
      lastSnapshot = { ...lastSnapshot, tasks: kept, lanePages };
      lastModel = renderModel(lastSnapshot);
    } catch (error) {
      state.pageFailure = pageErrorMessage(error);
      reportError(error);
    } finally {
      state.loadingPage = false;
      state.loadingRow.className = "hive-lane-loading is-hidden";
      if (!destroyed && lastModel) renderLanes(lastModel);
      if (!destroyed && added > 0) {
        list.scrollTop = beforeTop;
      }
    }
  }

  async function reloadLaneLatest(lane, state) {
    if (destroyed || state.loadingPage || !fetchImpl || !lastSnapshot) return;
    state.loadingPage = true;
    state.pageFailure = "";
    state.more.disabled = true;
    state.more.textContent = translate("board.loading");
    state.loadingRow.className = "hive-lane-loading";
    state.pageError.className = "hive-lane-page-error is-hidden";
    state.list.scrollTop = 0;
    try {
      const response = await fetchImpl(taskPageUrl(lane, 0), {
        cache: "no-store",
        headers: { accept: "application/json" },
      });
      if (!response || response.ok === false) throw new Error("tasks page failed with status " + (response ? response.status : "none"));
      const payload = await response.json();
      const items = Array.isArray(payload && payload.items) ? payload.items : [];
      const total = asCount(payload && payload.total, items.length);
      const cursor = payload && payload.cursor !== undefined && payload.cursor !== null ? String(payload.cursor) : "";
      const hasMore = Boolean(payload && payload.hasMore === true);
      const others = (Array.isArray(lastSnapshot.tasks) ? lastSnapshot.tasks : [])
        .filter((task) => (task && (task.state || "pending")) !== lane);
      const lanePages = { ...(isRecord(lastSnapshot.lanePages) ? lastSnapshot.lanePages : {}) };
      lanePages[lane] = { total, cursor, hasMore };
      state.recycled = 0;
      setSnapshot({ ...lastSnapshot, tasks: [...others, ...items], lanePages });
      state.list.scrollTop = 0;
    } catch (error) {
      state.pageFailure = pageErrorMessage(error);
      reportError(error);
    } finally {
      state.loadingPage = false;
      state.loadingRow.className = "hive-lane-loading is-hidden";
      if (!destroyed && lastModel) renderLanes(lastModel);
    }
  }

  function renderLanes(model) {
    if (model.initialised === false) {
      clearNode(lanesNode);
      laneRenderState.clear();
      filterEmpty.textContent = "";
      filterEmpty.className = "hive-filter-empty";
      return;
    }
    const seen = new Set();
    for (const lane of LANE_ORDER) {
      const cards = [...(model.lanes[lane] || [])].sort(compareCardsNewestFirst);
      let state = laneRenderState.get(lane);
      if (!state) {
        state = createLaneState(lane);
        laneRenderState.set(lane, state);
      }
      state.cards = cards;
      if (state.initialSkeleton) {
        if (state.initialLoading) {
          state.initialSkeleton.className = "hive-lane-initial";
        } else {
          if (state.initialSkeleton.parentNode) state.initialSkeleton.parentNode.removeChild(state.initialSkeleton);
          state.initialSkeleton = null;
        }
      }
      const classes = ["hive-lane", "hive-lane-" + lane];
      if (cards.length === 0) classes.push("is-empty");
      if (stageFilter !== "all" && stageFilter !== lane) classes.push("is-filtered-out");
      state.column.className = classes.join(" ");
      renderLaneVirtual(state);
      const pageInfo = model.lanePages && model.lanePages[lane] ? model.lanePages[lane] : null;
      const loaded = cards.length;
      const total = pageInfo ? pageInfo.total : loaded;
      state.count.textContent = state.initialLoading ? "—" : total > loaded ? loaded + " / " + total : String(loaded);
      if (state.retrySelectedButton) {
        const selected = [...selectedTasks];
        const retryDisabled = selected.length === 0 || !selected.every((id) => taskStateById(id) === "failed");
        state.retrySelectedButton.disabled = retryDisabled;
        state.retrySelectedButton._hiveBaseDisabled = retryDisabled;
        const retryLabel = selected.length > 0 && retryDisabled
          ? translate("retrySelected.mixed")
          : translate("retrySelected.menu");
        setAttr(state.retrySelectedButton, "title", retryLabel);
        setAttr(state.retrySelectedButton, "aria-label", retryLabel);
      }
      const hasMore = Boolean(pageInfo && pageInfo.hasMore);
      state.more.className = "hive-btn hive-btn-ghost hive-lane-more" + (hasMore && !state.pageFailure ? "" : " is-hidden");
      state.recycle.className = "hive-lane-recycle" + (state.recycled > 0 ? "" : " is-hidden");
      state.recycleText.textContent = state.recycled > 0
        ? translate("board.recycled").replace("{count}", String(state.recycled)) + " · "
        : "";
      state.loadingRow.className = "hive-lane-loading" + (state.loadingPage && !state.initialLoading ? "" : " is-hidden");
      state.more.disabled = state.loadingPage === true;
      state.more.textContent = state.loadingPage
        ? translate("board.loading")
        : translate("board.loadMore");
      state.pageError.className = "hive-lane-page-error" + (state.pageFailure ? "" : " is-hidden");
      if (state.pageFailure) {
        state.pageError.textContent = translate("board.loadFailed") + " · " + translate("board.retry") + ": " + state.pageFailure;
        setAttr(state.pageError, "role", "button");
        setAttr(state.pageError, "tabindex", "0");
        setAttr(state.pageError, "title", translate("board.retry"));
      } else {
        state.pageError.textContent = "";
        setAttr(state.pageError, "role", "status");
        setAttr(state.pageError, "tabindex", "-1");
        setAttr(state.pageError, "title", "");
      }
      seen.add(lane);
    }
    for (const [lane, state] of laneRenderState) {
      if (seen.has(lane)) continue;
      if (state.resizeObserver) state.resizeObserver.disconnect();
      if (state.column.parentNode) state.column.parentNode.removeChild(state.column);
      laneRenderState.delete(lane);
    }

    const visible = stageFilter === "all" ? model.lanes : { [stageFilter]: model.lanes[stageFilter] || [] };
    const visibleCount = Object.values(visible).reduce((sum, cards) => sum + (cards || []).length, 0);
    if (visibleCount === 0) {
      filterEmpty.textContent = translate("board.emptyFilter");
      filterEmpty.className = "hive-filter-empty is-visible";
    } else {
      filterEmpty.textContent = "";
      filterEmpty.className = "hive-filter-empty";
    }
  }

  function eventPageCursor(cursor) {
    const number = Number(cursor);
    return Number.isFinite(number) && number >= 0 ? Math.floor(number) : 0;
  }

  function eventPageUrl(cursor) {
    const params = ["cursor=" + encodeURIComponent(String(eventPageCursor(cursor))), "limit=80"];
    if (eventState.filter) params.push("kind=" + encodeURIComponent(eventState.filter));
    return eventsUrl + (eventsUrl.includes("?") ? "&" : "?") + params.join("&");
  }

  async function readEventPagePayload(response) {
    const status = Number(response && response.status) || 0;
    if (!response || response.ok === false) {
      let detail = "";
      if (response && typeof response.text === "function") {
        try { detail = String(await response.text()).trim(); } catch { detail = ""; }
      }
      const reason = translate("events.pageFailed") + (status ? " (" + String(status) + ")" : "");
      const error = new Error(reason + (detail ? ": " + detail.slice(0, 160) : ""));
      error.pageReason = reason;
      throw error;
    }
    const contentType = response.headers && typeof response.headers.get === "function"
      ? String(response.headers.get("content-type") || "")
      : "";
    if (contentType !== "" && !contentType.includes("json")) {
      const error = new Error(translate("events.pageFailed") + ": " + contentType);
      error.pageReason = translate("events.pageFailed") + " (invalid content-type)";
      throw error;
    }
    let payload;
    try {
      payload = await response.json();
    } catch {
      const error = new Error(translate("events.pageFailed") + ": invalid JSON");
      error.pageReason = translate("events.pageFailed") + " (invalid JSON)";
      throw error;
    }
    if (!payload || typeof payload !== "object" || !Array.isArray(payload.items)) {
      const error = new Error(translate("events.pageFailed") + ": invalid payload");
      error.pageReason = translate("events.pageFailed") + " (invalid payload)";
      throw error;
    }
    return payload;
  }

  function initializeEventState(model) {
    if (!eventState.initialized || eventState.repo !== model.repo) {
      eventState.items = model.events.slice();
      eventState.total = model.eventTotal;
      eventState.cursor = model.events.length;
      eventState.filter = "";
      eventState.recycled = 0;
      eventState.loading = false;
      eventState.error = "";
      eventState.pageError = "";
      eventState.noMore = false;
      eventState.pageFailureCount = 0;
      eventState.repo = model.repo;
      eventState.initialized = true;
      eventState.paged = false;
      eventState.signature = "";
    } else {
      eventState.total = Math.max(eventState.total, model.eventTotal);
      if (!eventState.paged) {
        eventState.items = model.events.slice();
        eventState.cursor = model.events.length;
        eventState.total = model.eventTotal;
        eventState.signature = "";
      }
    }
  }

  function renderEventHeader(model) {
    eventsCount.textContent = translate("events.loaded")
      .replace("{loaded}", String(eventState.items.length))
      .replace("{total}", String(eventState.total));
    eventsRecycle.className = "hive-events-recycle" + (eventState.recycled > 0 ? "" : " is-hidden");
    eventsRecycle.textContent = eventState.recycled > 0
      ? translate("events.recycled").replace("{count}", String(eventState.recycled))
      : "";
    const knownKinds = new Set([
      "task_add", "add", "task_claim", "claim", "task_done", "done", "task_fail", "fail",
      "task_edit", "edit", "task_split", "split", "task_supersede", "supersede", "reopen",
      "task_reopen", "task_delete", "rm", "task_plan", "commit_announce", "guard", "lesson",
      "arch_review", "queen_intervention", "queen_boundary_violation", "service_down",
      "service_started", "mode", "checkpoint", "renew", "claim_overlap",
    ]);
    const counts = new Map(eventState.kindCounts);
    for (const entry of Array.isArray(model.eventKinds) ? model.eventKinds : []) {
      if (!entry || !entry.kind) continue;
      counts.set(String(entry.kind), asCount(entry.count, 0));
    }
    const loadedCounts = new Map();
    for (const event of eventState.items) {
      const kind = asString(event.kind);
      if (kind) loadedCounts.set(kind, (loadedCounts.get(kind) || 0) + 1);
    }
    for (const [kind, count] of loadedCounts) {
      if (!counts.has(kind) || asCount(counts.get(kind), 0) < count) counts.set(kind, count);
    }
    if (eventState.filter && !counts.has(eventState.filter)) counts.set(eventState.filter, 0);
    const hasEvents = asCount(eventState.total, 0) > 0 || eventState.items.length > 0;
    if (hasEvents) eventState.kindCounts = counts;
    else eventState.kindCounts.clear();
    clearNode(eventsFilter);
    const all = element(doc, "option", null, translate("events.filterAll"));
    setAttr(all, "value", "");
    eventsFilter.appendChild(all);
    if (hasEvents) {
      const ordered = [...counts.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]));
      for (const [kind, count] of ordered) {
        const label = knownKinds.has(kind) ? kind : translate("events.filterOther");
        const option = element(doc, "option", null, label + " (" + String(count) + ")");
        setAttr(option, "value", kind);
        setAttr(option, "title", kind);
        eventsFilter.appendChild(option);
      }
    } else {
      eventState.filter = "";
    }
    eventsFilter.disabled = model.initialised === false;
    eventsFilter.value = eventState.filter;
  }

  function eventTaskRef(event) {
    const raw = event.raw || event;
    const rawTask = isRecord(raw.task) ? raw.task : null;
    const id = asString(raw.task || raw.card || raw.cardId || raw.id || event.task || (rawTask && rawTask.id));
    const candidates = [];
    if (lastModel && Array.isArray(lastModel.taskList)) candidates.push(...lastModel.taskList);
    if (lastModel && lastModel.lanes) for (const lane of LANE_ORDER) candidates.push(...(lastModel.lanes[lane] || []));
    for (const lane of LANE_ORDER) candidates.push(...(taskSlices[lane] || []));
    const task = id ? candidates.find((entry) => entry && String(entry.id) === id) : null;
    const boardTitle = task && asString(task.title).trim() ? asString(task.title).trim() : "";
    const rawTitle = asString(
      raw.title || raw.taskTitle || raw.task_title || event.title || (rawTask && rawTask.title),
    ).trim();
    const archived = raw.archived === true || raw.taskArchived === true || event.archived === true ||
      (raw.archivedAt !== undefined && raw.archivedAt !== null) ||
      raw.status === "archived" || /archive/i.test(asString(event.kind || raw.kind));
    const title = boardTitle || rawTitle;
    if (archived) {
      return {
        archived: true,
        display: title ? translate("events.taskArchived") + " · " + title : translate("events.taskArchived"),
      };
    }
    return { archived: false, display: title || translate("events.taskUnknown") };
  }

  function eventTaskTitle(event) {
    return eventTaskRef(event).display;
  }

  function eventActor(event) {
    const actor = asString(event.actor || (event.raw && event.raw.actor));
    if (!actor) return "—";
    if (actor === "queen") return translate("events.actor.queen");
    if (actor === "supervisor") return translate("events.actor.supervisor");
    if (actor === "dsh") return translate("events.actor.legacy");
    const worker = /^worker:(.+)$/.exec(actor);
    if (worker) return worker[1];
    return actor;
  }

  function eventClock(ts) {
    const date = parseDate(ts);
    if (!date) return asString(ts);
    const pad = (number) => String(number).padStart(2, "0");
    return pad(date.getHours()) + ":" + pad(date.getMinutes());
  }

  function eventActionText(event) {
    const raw = event.raw || {};
    const kind = event.kind || asString(raw.kind);
    const title = eventTaskTitle(event);
    const say = (key, values = {}) => {
      let text = translate(key);
      for (const [name, value] of Object.entries(values)) {
        text = text.replace("{" + name + "}", String(value === undefined || value === null ? "" : value));
      }
      return text;
    };
    let action = "";
    switch (kind) {
      case "task_add":
      case "add":
        action = say("events.say.task_add", { title });
        break;
      case "task_claim":
      case "claim":
        action = say("events.say.task_claim", { title });
        break;
      case "task_done":
      case "done":
        action = say("events.say.task_done", { title });
        break;
      case "task_fail":
      case "fail":
        action = say("events.say.task_fail", { title });
        break;
      case "task_edit":
      case "edit":
        action = say("events.say.task_edit", { title });
        break;
      case "task_split":
      case "split":
        action = say("events.say.task_split", { title });
        break;
      case "task_supersede":
      case "supersede":
        action = say("events.say.task_supersede", { title });
        break;
      case "reopen":
      case "task_reopen":
        action = say("events.say.reopen", { title });
        break;
      case "task_delete":
      case "rm":
        action = say("events.say.task_delete", { title });
        break;
      case "task_plan":
        action = say("events.say.task_plan", { count: asCount(raw.count, 0) });
        break;
      case "commit_announce": {
        const paths = Array.isArray(raw.paths) ? raw.paths : [];
        const first = paths.length > 0 ? String(paths[0]) + (paths.length > 1 ? "…" : "") : "";
        action = say("events.say.commit", { count: paths.length, path: first });
        break;
      }
      case "guard": {
        const keys = Array.isArray(raw.keys) ? raw.keys : [];
        action = say("events.say.guard", { count: keys.length });
        break;
      }
      case "lesson":
        action = say("events.say.lesson", { scope: asString(raw.scope || raw.id) });
        break;
      case "arch_review": {
        const verdict = asString(raw.verdict);
        action = say(verdict === "reject" ? "events.say.arch_reject" : "events.say.arch_pass", { title });
        if (verdict === "reject") {
          const findings = Array.isArray(raw.findings) ? raw.findings : [];
          const detail = asString(findings[0] || raw.summary);
          if (detail) action += " · " + say("events.say.arch_detail", { detail });
        }
        break;
      }
      case "queen_intervention":
        action = say("events.say.intervention", { title, action: asString(raw.action) });
        break;
      case "queen_boundary_violation":
        action = say("events.say.boundary", { tool: asString(raw.tool) });
        break;
      case "service_down":
        action = say("events.say.service_down", { service: asString(raw.service) });
        break;
      case "service_started":
        action = say("events.say.service_started", { service: asString(raw.service) });
        break;
      case "mode":
        action = say("events.say.mode", { mode: asString(raw.mode || raw.to) });
        break;
      case "checkpoint":
        action = say("events.say.checkpoint");
        break;
      case "renew":
        action = say("events.say.renew");
        break;
      case "claim_overlap":
        action = say("events.say.overlap");
        break;
      default:
        action = say("events.unknown", { kind: kind || "?" });
        break;
    }
    return action;
  }

  function eventSentence(event) {
    return eventClock(event.ts) + " · " + eventActor(event) + " · " + eventActionText(event);
  }

  function eventFiles(event) {
    const raw = event.raw || {};
    const paths = [];
    for (const value of [raw.paths, raw.files, raw.keys]) {
      if (!Array.isArray(value)) continue;
      for (const item of value) {
        const path = asString(item && typeof item === "object" ? item.key || item.file || item.path : item);
        if (path && !paths.includes(path)) paths.push(path);
      }
    }
    if (Array.isArray(raw.overlaps)) {
      for (const overlap of raw.overlaps) {
        const path = asString(overlap && (overlap.key || overlap.file || overlap.path));
        if (path && !paths.includes(path)) paths.push(path);
      }
    }
    return paths;
  }

  function eventResultText(event) {
    const raw = event.raw || {};
    const kind = event.kind || asString(raw.kind);
    if (kind === "arch_review") {
      const verdict = asString(raw.verdict);
      const label = verdict === "reject" ? translate("events.result.reject") : translate("events.result.pass");
      const findings = Array.isArray(raw.findings) ? raw.findings.map((finding) => asString(finding)).filter(Boolean) : [];
      const summary = asString(raw.summary);
      return [label, findings.join("；"), summary].filter(Boolean).join(" · ");
    }
    if (kind === "commit_announce" || kind === "guard") {
      const overlaps = Array.isArray(raw.overlaps) ? raw.overlaps : [];
      if (overlaps.length > 0) {
        return overlaps
          .slice(0, 5)
          .map((overlap) => {
            const path = asString(overlap && (overlap.key || overlap.file || overlap.path));
            const agent = asString(overlap && overlap.agent);
            return agent ? path + "（" + agent + "）" : path;
          })
          .filter(Boolean)
          .join("、");
      }
    }
    const value = raw.reason || raw.detail || raw.error || raw.message || raw.summary;
    if (Array.isArray(value)) return value.map((item) => asString(item)).filter(Boolean).join("；");
    if (typeof value === "string") return value;
    return "";
  }

  function eventDetailEntries(event) {
    const raw = event.raw || {};
    const kind = event.kind || asString(raw.kind);
    const entries = [
      { label: translate("events.field.time"), value: eventClock(event.ts) },
      { label: translate("events.field.actor"), value: eventActor(event) },
      { label: translate("events.field.action"), value: eventActionText(event) },
    ];
    const known = new Set([
      "task_add", "add", "task_claim", "claim", "task_done", "done", "task_fail", "fail",
      "task_edit", "edit", "task_split", "split", "task_supersede", "supersede", "reopen",
      "task_reopen", "task_delete", "rm", "task_plan", "commit_announce", "guard", "lesson",
      "arch_review", "queen_intervention", "queen_boundary_violation", "service_down",
      "service_started", "mode", "checkpoint", "renew", "claim_overlap",
    ]);
    if (!known.has(kind)) return entries;
    const title = eventTaskTitle(event);
    if (title) entries.push({ label: translate("events.field.task"), value: title });
    const files = eventFiles(event);
    if (files.length > 0) {
      const visible = files.slice(0, 5);
      const suffix = files.length > visible.length ? " +" + String(files.length - visible.length) : "";
      entries.push({ label: translate("events.field.files"), value: visible.join("、") + suffix });
    }
    const result = eventResultText(event);
    if (result) entries.push({ label: translate("events.field.resultReason"), value: result });
    return entries;
  }

  function eventRowHeight(row) {
    if (typeof row.getBoundingClientRect === "function") {
      const rect = row.getBoundingClientRect();
      if (rect && Number(rect.height) > 0) return Number(rect.height);
    }
    if (Number(row.offsetHeight) > 0) return Number(row.offsetHeight);
    return 28;
  }

  function captureEventAnchor() {
    const scrollTop = Number(eventsList.scrollTop) || 0;
    if (scrollTop <= 0) return { atTop: true, scrollTop: 0 };
    const rowKeys = new Map();
    for (const entry of eventState.rowNodes.values()) rowKeys.set(entry.row, entry.key);
    const listRect = typeof eventsList.getBoundingClientRect === "function"
      ? eventsList.getBoundingClientRect()
      : null;
    let fallbackOffset = -scrollTop;
    for (const child of eventsList.children || []) {
      const key = rowKeys.get(child);
      if (key === undefined) continue;
      let offset = fallbackOffset;
      if (typeof child.getBoundingClientRect === "function" && listRect) {
        const rowRect = child.getBoundingClientRect();
        if (rowRect && Number.isFinite(Number(rowRect.top)) && Number.isFinite(Number(listRect.top))) {
          offset = Number(rowRect.top) - Number(listRect.top);
        }
      }
      const height = eventRowHeight(child);
      if (offset + height > 0) {
        return { atTop: false, key, offset, scrollTop };
      }
      fallbackOffset += height;
    }
    return { atTop: false, key: null, offset: 0, scrollTop };
  }

  function restoreEventAnchor(anchor) {
    if (!anchor) return;
    if (anchor.atTop) {
      eventsList.scrollTop = 0;
      return;
    }
    if (!anchor.key) {
      eventsList.scrollTop = anchor.scrollTop;
      return;
    }
    const entry = eventState.rowNodes.get(anchor.key);
    if (!entry || entry.row.parentNode !== eventsList) {
      eventsList.scrollTop = anchor.scrollTop;
      return;
    }
    let contentTop = null;
    if (typeof entry.row.getBoundingClientRect === "function") {
      const rowRect = entry.row.getBoundingClientRect();
      const listRect = typeof eventsList.getBoundingClientRect === "function"
        ? eventsList.getBoundingClientRect()
        : null;
      if (rowRect && listRect && Number.isFinite(Number(rowRect.top)) && Number.isFinite(Number(listRect.top))) {
        contentTop = Number(rowRect.top) - Number(listRect.top) + (Number(eventsList.scrollTop) || 0);
      }
    }
    if (contentTop === null && Number.isFinite(Number(entry.row.offsetTop))) contentTop = Number(entry.row.offsetTop);
    if (contentTop === null) {
      const index = (eventsList.children || []).indexOf(entry.row);
      contentTop = index * 28;
    }
    eventsList.scrollTop = Math.max(0, contentTop - anchor.offset);
  }

  function insertEventRow(row, before) {
    if (row.parentNode) {
      const current = row.parentNode.children ? row.parentNode.children.indexOf(row) : -1;
      if (current >= 0) row.parentNode.children.splice(current, 1);
      row.parentNode = null;
    }
    if (before) {
      if (typeof eventsList.insertBefore === "function") {
        eventsList.insertBefore(row, before);
        return;
      }
      const index = eventsList.children.indexOf(before);
      if (index >= 0) {
        row.parentNode = eventsList;
        eventsList.children.splice(index, 0, row);
        return;
      }
    }
    eventsList.appendChild(row);
  }

  function eventRowNext(row) {
    const index = (eventsList.children || []).indexOf(row);
    return index >= 0 ? eventsList.children[index + 1] || null : null;
  }

  function eventKey(event) {
    const raw = event.raw || {};
    if (event.key) return String(event.key);
    if (raw.key) return String(raw.key);
    const ref = raw.task || event.task || "";
    return JSON.stringify([String(event.ts || ""), String(event.kind || ""), String(event.actor || raw.actor || ""), String(ref)]);
  }

  function createEventRow(event) {
    const key = eventKey(event);
    const row = element(doc, "div", "hive-event");
    const check = element(doc, "input", "hive-event-check");
    setAttr(check, "type", "checkbox");
    setAttr(check, "aria-label", translate("board.selectTask"));
    check.checked = selectedEvents.has(key);
    let known = check.checked;
    if (check.checked) row.className = "hive-event is-selected";
    const applySelected = (next) => {
      known = next;
      if (next) selectedEvents.add(key);
      else selectedEvents.delete(key);
      row.className = "hive-event" + (details.open ? " is-expanded" : "") + (next ? " is-selected" : "");
      updateEventSelectionUi();
    };
    check.addEventListener("click", (inputEvent) => {
      if (inputEvent && typeof inputEvent.stopPropagation === "function") inputEvent.stopPropagation();
      const browserToggled = check.checked !== known;
      const next = browserToggled ? check.checked : !known;
      check.checked = next;
      applySelected(next);
    });
    check.addEventListener("change", () => {
      if (check.checked === known) return;
      applySelected(check.checked);
    });
    row.appendChild(check);
    row.appendChild(element(doc, "span", "hive-event-sentence", eventSentence(event)));
    const details = element(doc, "details", "hive-event-raw");
    details.appendChild(element(doc, "summary", "hive-event-summary", translate("events.details")));
    const detailBox = element(doc, "div", "hive-event-details");
    for (const entry of eventDetailEntries(event)) {
      const line = element(doc, "div", "hive-event-detail");
      line.appendChild(element(doc, "span", "hive-event-label", entry.label));
      line.appendChild(element(doc, "span", "hive-event-value", entry.value));
      detailBox.appendChild(line);
    }
    details.appendChild(detailBox);
    if (eventState.expanded.has(key)) {
      details.open = true;
      setAttr(details, "open", "");
      row.className = "hive-event is-expanded" + (selectedEvents.has(key) ? " is-selected" : "");
    }
    details.addEventListener("toggle", () => {
      if (details.open) {
        row.className = "hive-event is-expanded" + (selectedEvents.has(key) ? " is-selected" : "");
        eventState.expanded.add(key);
      } else {
        row.className = "hive-event" + (selectedEvents.has(key) ? " is-selected" : "");
        eventState.expanded.delete(key);
      }
    });
    row.appendChild(details);
    return { row, details, key };
  }

  function renderEventRows() {
    for (const child of [...(eventsList.children || [])]) {
      const classes = String(child.className).split(/\s+/);
      if (classes.includes("hive-events-initial") || classes.includes("hive-events-page-error")) {
        eventsList.removeChild(child);
      }
    }
    const signature =
      eventState.filter +
      "|" + String(eventState.items.length) +
      "|" + String(eventState.recycled) +
      "|" + String(eventState.error ? 1 : 0) +
      "|" + eventState.pageError +
      "|" + String(eventState.noMore ? 1 : 0) +
      "|" + (eventState.items[0] ? eventState.items[0].ts : "") +
      "|" + (eventState.items[eventState.items.length - 1] ? eventState.items[eventState.items.length - 1].ts : "");
    if (signature === eventState.signature) return;
    eventState.signature = signature;
    const anchor = captureEventAnchor();
    const keptTop = Number(eventsList.scrollTop) || 0;

    if (eventState.error) {
      eventState.rowNodes.clear();
      clearNode(eventsList);
      eventsList.appendChild(element(doc, "div", "hive-event-error", eventState.error));
      eventsList.scrollTop = keptTop;
      return;
    }
    if (eventState.items.length === 0) {
      eventState.rowNodes.clear();
      clearNode(eventsList);
      eventsList.appendChild(emptyState(translate("events.empty")));
      eventsList.scrollTop = keptTop;
      return;
    }

    const mappedRows = new Set([...eventState.rowNodes.values()].map((entry) => entry.row));
    for (const child of [...(eventsList.children || [])]) {
      if (String(child.className).split(/\s+/).includes("hive-event") && !mappedRows.has(child)) {
        eventsList.removeChild(child);
      }
    }
    const desired = new Set(eventState.items.map((event) => eventKey(event)));
    for (const [key, entry] of eventState.rowNodes) {
      if (desired.has(key)) continue;
      if (entry.row.parentNode) entry.row.parentNode.removeChild(entry.row);
      eventState.rowNodes.delete(key);
    }

    let cursor = null;
    for (let index = eventState.items.length - 1; index >= 0; index -= 1) {
      const event = eventState.items[index];
      const key = eventKey(event);
      let entry = eventState.rowNodes.get(key);
      if (!entry) {
        entry = createEventRow(event);
        eventState.rowNodes.set(key, entry);
      }
      if (entry.row.parentNode !== eventsList) insertEventRow(entry.row, cursor);
      cursor = entry.row;
    }
    restoreEventAnchor(anchor);
    if (eventState.pageError) {
      const errorRow = element(doc, "div", "hive-events-page-error");
      setAttr(errorRow, "role", "status");
      setAttr(errorRow, "title", eventState.pageError);
      errorRow.appendChild(element(doc, "span", "hive-events-page-error-text", translate("events.pageFailed")));
      const reason = eventState.pageError.startsWith(translate("events.pageFailed"))
        ? eventState.pageError.slice(translate("events.pageFailed").length).trim()
        : eventState.pageError;
      if (reason) errorRow.appendChild(element(doc, "span", "hive-events-page-error-reason", reason));
      const retry = element(doc, "button", "hive-btn hive-btn-ghost hive-events-page-retry", translate("events.retry"));
      setAttr(retry, "type", "button");
      retry.addEventListener("click", () => {
        eventState.pageError = "";
        eventState.signature = "";
        void loadEventPage(false);
      });
      errorRow.appendChild(retry);
      eventsList.appendChild(errorRow);
    }
  }

  function maybeLoadEventPage() {
    if (eventState.loading || eventState.pageError || eventState.noMore || !fetchImpl || !lastModel) return;
    if (eventState.items.length >= eventState.total) return;
    const list = eventsList;
    if (list.scrollHeight <= list.clientHeight) return;
    if (list.scrollTop + list.clientHeight >= list.scrollHeight - 24) void loadEventPage(false);
  }

  async function loadEventPage(reset) {
    if (eventState.loading || !fetchImpl || !lastModel) return;
    if (!reset && eventState.pageError) return;
    eventState.loading = true;
    eventState.paged = true;
    const cursor = reset ? 0 : eventPageCursor(eventState.cursor);
    try {
      const response = await fetchImpl(eventPageUrl(cursor), {
        cache: "no-store",
        headers: { accept: "application/json" },
      });
      const payload = await readEventPagePayload(response);
      const items = normalizeEvents(payload.items);
      const total = asCount(payload.total, eventState.total);
      const next = asCount(payload.cursor, cursor + items.length);
      const noMore = payload.hasMore === false || (payload.hasMore !== true && next >= total) || items.length === 0;
      if (reset) {
        eventState.items = items;
        eventState.recycled = 0;
        eventsList.scrollTop = 0;
      } else if (items.length > 0) {
        const known = new Set(eventState.items.map((event) => eventKey(event)));
        const fresh = [];
        for (const item of items) {
          const key = eventKey(item);
          if (known.has(key)) continue;
          known.add(key);
          fresh.push(item);
        }
        eventState.items = eventState.items.concat(fresh);
        if (eventState.items.length > 5000) {
          const dropped = eventState.items.length - 5000;
          eventState.items = eventState.items.slice(0, 5000);
          eventState.recycled += dropped;
        }
      }
      eventState.cursor = eventPageCursor(next);
      eventState.total = total;
      eventState.noMore = noMore;
      eventState.pageError = "";
      eventState.pageFailureCount = 0;
      eventState.signature = "";
      if (!destroyed && lastModel) {
        renderEventHeader(lastModel);
        renderEventRows();
      }
    } catch (error) {
      if (!destroyed) {
        eventState.pageError = asString(error && (error.pageReason || error.message)) || translate("events.pageFailed");
        eventState.pageFailureCount += 1;
        eventState.signature = "";
        if (!destroyed && lastModel) renderEventRows();
        reportError(error);
      }
    } finally {
      eventState.loading = false;
    }
  }

  function renderEvents(model) {
    eventsLabel.textContent = translate("pane.events");
    if (model.initialised === false) {
      eventState.initialized = false;
      eventState.items = [];
      eventState.signature = "";
      eventState.expanded.clear();
      eventState.rowNodes.clear();
      eventsCount.textContent = "0";
      clearNode(eventsFilter);
      eventsRecycle.className = "hive-events-recycle is-hidden";
      clearNode(eventsList);
      return;
    }
    initializeEventState(model);
    renderEventHeader(model);
    renderEventRows();
  }

  function renderChrome(model) {
    repoNode.textContent = model.repo || "—";
    setAttr(repoNode, "title", model.repo);

    renderInit(model);
    renderQueenHint(model);
    renderSupervisor();
    renderStats(model);
    renderActions(model);
    renderFreezeBanner(model);
    renderStageChips(model);
    renderLanes(model);
  }

  function render(model) {
    renderChrome(model);
    renderEvents(model);
  }

  // --- locale --------------------------------------------------------------

  /** Re-render the current snapshot (and any open drawer or help) in the active language. */
  function rerender() {
    if (destroyed) return;
    const helpWasOpen = helpOpen;
    if (helpWasOpen) closeHelp(false);
    if (planDialogNode) closePlanDialog(false);
    if (limitsDialogNode) closeLimitsDialog(false);
    if (addDialogNode) closeAddDialog(false);
    try {
      applyChrome();
      if (lastModel) render(lastModel);
    } catch (error) {
      reportError(error);
    }
    const state = drawerState;
    if (state) {
      if (state.kind === "card") openDrawer(state.card, state.lane);
      else closeDrawer();
    }
    if (helpWasOpen) openHelp();
  }

  // --- data flow -----------------------------------------------------------

  function resetRepoState() {
    for (const state of laneRenderState.values()) state.recycled = 0;
    resetLaneScroll();
    initRequestSeq += 1;
    initBusy = false;
    initOutput = null;
    initErrorMessage = "";
    queenNotice = false;
    queenBusy = false;
    stageFilter = "all";
    stageChipEntries = [];
    eventState.initialized = false;
    eventState.repo = "";
    eventState.filter = "";
    eventState.items = [];
    eventState.total = 0;
    eventState.cursor = 0;
    eventState.recycled = 0;
    eventState.error = "";
    eventState.paged = false;
    eventState.signature = "";
    eventState.expanded.clear();
    eventState.rowNodes.clear();
    eventState.kindCounts.clear();
    eventState.pageError = "";
    eventState.noMore = false;
    eventState.pageFailureCount = 0;
    eventsList.scrollTop = 0;
    planTriggerButton = null;
    closeHelp(false);
    closePlanDialog(false);
    closeLimitsDialog(false);
    closeDrawer();
    closeToast();
  }

  function normalizeStatusPayload(data) {
    if (!data || typeof data !== "object") return data;
    if (data.counts && !data.stats) {
      const tasks = data.counts.tasks || {};
      const byState = tasks.byState || {};
      const lanePages = {};
      for (const lane of LANE_ORDER) {
        const total = Number(byState[lane]) || 0;
        lanePages[lane] = { total, cursor: 0, hasMore: total > 0 };
      }
      return {
        ...data,
        partial: true,
        mode: data.mode || { mode: "free" },
        board: [],
        stats: {
          total: Number(tasks.total) || 0,
          byState,
          byRole: tasks.byRole || {},
          oldestPending: null,
        },
        lanePages,
        eventTotal: Number(data.counts.events && data.counts.events.total) || 0,
        eventKinds: (data.counts.events && data.counts.events.kinds) || [],
      };
    }
    return data;
  }
  function emptyLanePages() {
    const pages = {};
    for (const lane of LANE_ORDER) {
      const statusPage = statusData && statusData.lanePages ? statusData.lanePages[lane] : null;
      pages[lane] = {
        total: statusPage ? asCount(statusPage.total, 0) : 0,
        cursor: statusPage ? asCount(statusPage.cursor, 0) : 0,
        hasMore: Boolean(statusPage && statusPage.hasMore),
      };
    }
    return pages;
  }

  function buildStatusSnapshot() {
    const base = isRecord(statusData) ? statusData : {};
    const lanePages = emptyLanePages();
    for (const lane of LANE_ORDER) {
      const page = taskSlicePages[lane];
      if (!page) continue;
      lanePages[lane] = page;
    }
    return {
      ...base,
      tasks: LANE_ORDER.flatMap((lane) => taskSlices[lane] || []),
      lanePages,
      events: eventState.items,
      eventTotal: Math.max(eventState.total, asCount(base.eventTotal, 0)),
      eventKinds: Array.isArray(base.eventKinds) ? base.eventKinds : [],
    };
  }

  function optimisticTaskState(id, nextState) {
    if (!lastSnapshot || !lastModel) return;
    const wanted = String(id);
    let task = null;
    let previous = "";
    for (const lane of LANE_ORDER) {
      const index = (taskSlices[lane] || []).findIndex((entry) => entry && String(entry.id) === wanted);
      if (index >= 0) {
        task = taskSlices[lane][index];
        previous = lane;
        taskSlices[lane] = taskSlices[lane].filter((entry) => entry !== task);
        break;
      }
    }
    if (!task && Array.isArray(lastModel.taskList)) {
      const found = lastModel.taskList.find((entry) => entry && String(entry.id) === wanted);
      if (found) task = { ...found };
    }
    if (!task) return;
    return task;
  }

  function moveTaskOptimistically(id, nextState) {
    const task = optimisticTaskState(id, nextState);
    if (!task) return;
    const wanted = String(id);
    const previous = asString(task.state || "pending");
    if (previous === nextState) return;
    task.state = nextState;
    if (nextState !== null) taskSlices[nextState] = [task, ...(taskSlices[nextState] || [])];
    const stats = lastSnapshot && isRecord(lastSnapshot.stats) ? { ...lastSnapshot.stats, byState: { ...(lastSnapshot.stats.byState || {}) } } : null;
    if (stats) {
      stats.byState[previous] = Math.max(0, Number(stats.byState[previous] || 0) - 1);
      if (nextState !== null) stats.byState[nextState] = Number(stats.byState[nextState] || 0) + 1;
      lastSnapshot = { ...lastSnapshot, stats };
      statusData = { ...statusData, stats };
    }
    for (const lane of LANE_ORDER) {
      const page = taskSlicePages[lane];
      if (!page) continue;
      if (lane === previous) page.total = Math.max(0, asCount(page.total, 0) - 1);
      if (lane === nextState) page.total = asCount(page.total, 0) + 1;
    }
    lastSnapshot = buildStatusSnapshot();
    lastModel = renderModel(lastSnapshot);
    renderLanes(lastModel);
    renderChrome(lastModel);
  }

  function refreshStatusChrome() {
    if (!statusData) return;
    lastSnapshot = buildStatusSnapshot();
    lastModel = renderModel(lastSnapshot);
    renderChrome(lastModel);
  }

  function hideEventSkeleton() {
    if (eventsSkeleton && eventsSkeleton.parentNode) eventsSkeleton.parentNode.removeChild(eventsSkeleton);
  }

  function applyStatus(data) {
    statusData = isRecord(data) ? normalizeStatusPayload(data) : {};
    const snapshot = buildStatusSnapshot();
    lastSnapshot = snapshot;
    lastModel = renderModel(snapshot);
    finishLoading();
    setStatus(null);
    renderChrome(lastModel);
    // Event filters come from status, but rows stay in their loading skeleton
    // until the independent events request finishes.
    initializeEventState(lastModel);
    eventsCount.textContent = "—";
    hideEventSkeleton();
    eventsList.appendChild(eventsSkeleton);
  }

  async function loadInitialLane(lane) {
    const state = laneRenderState.get(lane);
    if (!state || !fetchImpl) {
      if (state) {
        state.initialLoading = false;
        renderLanes(lastModel);
      }
      return;
    }
    try {
      const url = tasksUrl + (tasksUrl.includes("?") ? "&" : "?") +
        "state=" + encodeURIComponent(lane) + "&cursor=0&limit=" + String(LANE_PAGE_SIZE);
      const response = await fetchImpl(url, { cache: "no-store", headers: { accept: "application/json" } });
      if (!response || response.ok === false) throw new Error("tasks failed for " + lane);
      const payload = await response.json();
      const items = Array.isArray(payload && payload.items) ? payload.items : [];
      const total = asCount(payload && payload.total, items.length);
      const cursor = payload && payload.cursor !== undefined && payload.cursor !== null ? String(payload.cursor) : "";
      taskSlices[lane] = items;
      taskSlicePages[lane] = { total, cursor, hasMore: Boolean(payload && payload.hasMore) };
      state.initialLoading = false;
      if (!destroyed) refreshStatusChrome();
    } catch (error) {
      state.initialLoading = false;
      state.pageFailure = actionErrorDetail(error) || translate("loading.failed");
      if (!destroyed && lastModel) renderLanes(lastModel);
      reportError(error);
    }
  }

  async function loadInitialEvents() {
    if (!fetchImpl) return;
    try {
      const url = eventsUrl + (eventsUrl.includes("?") ? "&" : "?") + "cursor=0&limit=80";
      const response = await fetchImpl(url, { cache: "no-store", headers: { accept: "application/json" } });
      if (!response || response.ok === false) throw new Error("events failed");
      const payload = await response.json();
      const items = normalizeEvents(Array.isArray(payload && payload.items) ? payload.items : []);
      eventState.initialized = true;
      eventState.repo = statusData ? asString(statusData.repo) : "";
      eventState.items = items;
      eventState.total = asCount(payload && payload.total, items.length);
      eventState.cursor = asCount(payload && payload.cursor, items.length);
      eventState.pollCursor = items.length > 0 ? eventKey(items[0]) : "";
      eventState.filter = "";
      eventState.recycled = 0;
      eventState.paged = false;
      eventState.pageError = "";
      eventState.noMore = payload.hasMore === false || eventState.cursor >= eventState.total;
      eventState.signature = "";
      hideEventSkeleton();
      if (!destroyed && lastModel) {
        eventsFilter.disabled = false;
        renderEventHeader(lastModel);
        renderEventRows();
      }
    } catch (error) {
      hideEventSkeleton();
      eventState.error = "";
      if (!destroyed) {
        clearNode(eventsList);
        const message = actionErrorDetail(error) || translate("events.loadFailed");
        eventsList.appendChild(element(doc, "div", "hive-event-error", translate("events.loadFailed") + ": " + message));
        const retry = element(doc, "button", "hive-btn hive-btn-ghost hive-events-retry", translate("loading.retry"));
        retry.addEventListener("click", () => {
          void loadInitialEvents();
        });
        eventsList.appendChild(retry);
        reportError(error);
      }
    }
  }

  async function startInitialData() {
    if (initialDataPromise) return initialDataPromise;
    initialDataPromise = (async () => {
      if (!statusData || statusData.initialised === false) {
        for (const lane of LANE_ORDER) {
          const state = laneRenderState.get(lane);
          if (state) state.initialLoading = false;
        }
        hideEventSkeleton();
        if (lastModel) renderLanes(lastModel);
        return;
      }
      await Promise.all([
        ...LANE_ORDER.map((lane) => loadInitialLane(lane)),
        loadInitialEvents(),
      ]);
      initialDataLoaded = true;
    })().finally(() => {
      initialDataPromise = null;
    });
    return initialDataPromise;
  }

  function setSnapshot(snapshot) {
    if (destroyed) return null;
    lastSnapshot = isRecord(snapshot) ? snapshot : {};
    statusData = lastSnapshot;
    initialDataLoaded = true;
    for (const state of laneRenderState.values()) state.initialLoading = false;
    hideEventSkeleton();
    const model = renderModel(lastSnapshot);
    if (lastModel && lastModel.repo !== model.repo) resetRepoState();
    lastModel = model;
    // Hide the skeleton before measuring lane heights so the first data frame
    // already has the final viewport and renders once, in the same task.
    finishLoading();
    try {
      render(model);
      setStatus(null);
    } catch (error) {
      reportError(error);
    }
    if (planDialogNode && (!model.writable || !model.initialised)) closePlanDialog(false);
    if (helpOpen && helpSignature !== helpSignatureOf(model)) {
      closeHelp(false);
      openHelp();
    }
    return model;
  }

  async function doRefresh() {
    const requestSeq = ++dataRequestSeq;
    if (!fetchImpl) {
      const missing = new Error("hive: fetch is not available");
      if (!destroyed) {
        setStatus("status.disconnected", "error");
        reportError(missing);
      }
      return;
    }
    if (!statusData && !initialDataLoaded) {
      try {
        const response = await fetchImpl(statusUrl, {
          cache: "no-store",
          headers: { accept: "application/json" },
        });
        if (response && response.ok !== false) {
          const data = await response.json();
          if (!destroyed && requestSeq === dataRequestSeq) {
            const hasPageData = Boolean(
              (Array.isArray(data.tasks) && data.tasks.length > 0) ||
              (Array.isArray(data.events) && data.events.length > 0) ||
              Object.values(data.lanePages || {}).some((page) => page && Array.isArray(page.items) && page.items.length > 0),
            );
            if (data.partial === true || !hasPageData) {
              applyStatus(data);
              await startInitialData();
              return;
            }
            setSnapshot(data);
            statusData = data;
            initialDataLoaded = true;
            return;
          }
        }
      } catch {
        // Older hosts do not expose /api/status; fall back to the full snapshot.
      }
    }
    try {
      const response = await fetchImpl(snapshotUrl, {
        cache: "no-store",
        headers: { accept: "application/json" },
      });
      if (!response || response.ok === false) {
        throw new Error("hive snapshot failed with status " + (response ? response.status : "none"));
      }
      const data = await response.json();
      if (!destroyed && requestSeq === dataRequestSeq) setSnapshot(data);
    } catch (error) {
      if (!destroyed) {
        setStatus("status.disconnected", "error");
        reportError(error);
        if (!lastModel || loadingActive) failLoading(error);
      }
    }
  }

  function isNodeVisible(node) {
    if (!node || !node.parentNode) return false;
    if (String(node.className).split(/\s+/).includes("is-hidden")) return false;
    if (typeof node.getBoundingClientRect === "function") {
      const rect = node.getBoundingClientRect();
      if (rect && (Number(rect.width) === 0 || Number(rect.height) === 0)) return false;
    }
    return true;
  }

  async function pollEventsIncremental() {
    if (!fetchImpl || !initialDataLoaded || eventState.filter) return;
    if (!isNodeVisible(eventsDrawer)) return;
    const after = eventState.pollCursor === undefined || eventState.pollCursor === null ? "" : String(eventState.pollCursor);
    try {
      const url = eventsUrl + (eventsUrl.includes("?") ? "&" : "?") +
        "after=" + encodeURIComponent(after) + "&limit=50";
      const response = await fetchImpl(url, { cache: "no-store", headers: { accept: "application/json" } });
      if (!response || response.ok === false) return;
      const payload = await response.json();
      if (payload && payload.dropped === true) {
        await loadInitialEvents();
        if (!destroyed) showToast("error", translate("events.missed"), translate("events.missedReloaded"));
        return;
      }
      const items = normalizeEvents(Array.isArray(payload && payload.items) ? payload.items : []);
      const nextCursor = payload && payload.cursor !== undefined && payload.cursor !== null ? String(payload.cursor) : after;
      const total = asCount(payload && payload.total, eventState.total);
      eventState.pollCursor = nextCursor;
      eventState.total = Math.max(total, eventState.items.length);
      const known = new Set(eventState.items.map((event) => eventKey(event)));
      const fresh = items.filter((event) => !known.has(eventKey(event)));
      if (fresh.length > 0) {
        eventState.items = fresh.concat(eventState.items);
        eventState.signature = "";
        if (!destroyed && lastModel) {
          renderEventHeader(lastModel);
          renderEventRows();
        }
      }
    } catch (error) {
      reportError(error);
    }
  }

  async function pollVisibleData() {
    if (destroyed || doc.hidden) return;
    if (!initialDataLoaded || !statusData) {
      await refresh();
      return;
    }
    const requestSeq = ++dataRequestSeq;
    try {
      const response = await fetchImpl(statusUrl, {
        cache: "no-store",
        headers: { accept: "application/json" },
      });
      if (response && response.ok !== false) {
        const data = await response.json();
        if (!destroyed && requestSeq === dataRequestSeq && data) {
          const normalized = normalizeStatusPayload(data);
          statusData = { ...statusData, ...(normalized && normalized.partial === true ? normalized : data) };
          refreshStatusChrome();
          eventsCount.textContent = translate("events.loaded")
            .replace("{loaded}", String(eventState.items.length))
            .replace("{total}", String(eventState.total));
        }
      }
    } catch (error) {
      reportError(error);
    }
    if (!destroyed && requestSeq === dataRequestSeq) await pollEventsIncremental();
  }

  function refresh() {
    if (destroyed) return Promise.resolve();
    void refreshSupervisor().catch(() => {
      // Status is optional; a rejected read must never surface as a panel error.
    });
    if (refreshPromise) return refreshPromise;
    refreshPromise = doRefresh().finally(() => {
      refreshPromise = null;
    });
    return refreshPromise;
  }

  async function forceRefresh() {
    if (destroyed) return;
    if (refreshPromise) {
      try {
        await refreshPromise;
      } catch {
        // doRefresh already folds failures into the disconnected status.
      }
    }
    if (!destroyed) await refresh();
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (unsubscribeLocale) {
      try {
        unsubscribeLocale();
      } catch {
        // Disposal must never throw.
      }
      unsubscribeLocale = null;
    }
    if (timer !== null) {
      unschedule(timer);
      timer = null;
    }
    stopLoadingTimer();
    if (typeof doc.removeEventListener === "function") {
      doc.removeEventListener("visibilitychange", onVisibilityChange);
    }
    if (view && typeof view.removeEventListener === "function") {
      view.removeEventListener("focus", onWindowFocus);
    }
    closeHelp(false);
    closePlanDialog(false);
    closeLimitsDialog(false);
    closeAddDialog(false);
    closeToast();
    closeDrawer();
    if (portalHost && portalHost.parentNode) portalHost.parentNode.removeChild(portalHost);
    portalHost = null;
    if (frame.parentNode) frame.parentNode.removeChild(frame);
    lastSnapshot = null;
    lastModel = null;
  }

  const THEME_TOKEN_NAMES = [
    "--dsw-alias-bg-base",
    "--dsw-alias-bg-layer-1",
    "--dsw-alias-bg-layer-2",
    "--dsw-alias-bg-layer-3",
    "--dsw-alias-border-l1",
    "--dsw-alias-border-l2",
    "--dsw-alias-label-primary",
    "--dsw-alias-label-secondary",
    "--dsw-alias-label-tertiary",
    "--dsw-alias-brand-primary",
    "--dsw-alias-interactive-bg-hover",
    "--dsw-alias-border-selected",
    "--dsw-alias-state-error-primary",
    "--dsw-alias-state-success-primary",
    "--dsw-alias-state-warn-primary",
    "--dsw-radius-sm",
    "--dsw-radius-md",
    "--dsw-radius-lg",
    "--dsw-elevation-panel",
  ];

  function assertThemeTokens() {
    if (!view || typeof view.getComputedStyle !== "function") return;
    let computed = null;
    try {
      computed = view.getComputedStyle(frame);
    } catch {
      return;
    }
    if (!computed) return;
    for (const token of THEME_TOKEN_NAMES) {
      if (computed.getPropertyValue(token).trim() === "" && view.console && typeof view.console.warn === "function") {
        view.console.warn("hive: " + token + " is empty; the neutral fallback keeps the panel visible");
      }
    }
  }

  applyChrome();
  assertThemeTokens();

  if (typeof opts.subscribeLocale === "function") {
    try {
      const unsubscribe = opts.subscribeLocale(rerender);
      if (typeof unsubscribe === "function") unsubscribeLocale = unsubscribe;
    } catch (error) {
      reportError(error);
    }
  }


  function setLoadingInteractions(disabled) {
    frame.className =
      "hive" +
      (disabled ? " is-loading" : "") +
      (lastModel && lastModel.initialised === false ? " is-uninitialised" : "");
    setAttr(stage, "aria-busy", disabled ? "true" : "false");
    for (const child of actionsNode.children) {
      if ("disabled" in child) child.disabled = disabled;
    }
  }

  function renderActionPlaceholders() {
    clearNode(actionsNode);
    for (const action of toolbarActions(true, "free")) {
      const button = element(doc, "button", "hive-btn hive-action-placeholder", translate(action.labelKey));
      setAttr(button, "type", "button");
      setAttr(button, "title", translate(action.helpKey));
      setAttr(button, "disabled", "disabled");
      button.disabled = true;
      actionsNode.appendChild(button);
    }
  }

  function primeInitialUI() {
    renderActionPlaceholders();
    for (const lane of LANE_ORDER) {
      if (laneRenderState.has(lane)) continue;
      const state = createLaneState(lane);
      state.initialLoading = true;
      state.count.textContent = "—";
      laneRenderState.set(lane, state);
    }
    eventsLabel.textContent = translate("pane.events");
    eventsCount.textContent = "—";
    eventsFilter.disabled = true;
    eventsList.appendChild(eventsSkeleton);
    showStatusPlaceholders();
  }

  function showStatusPlaceholders() {
    clearNode(statsNode);
    statsNode.appendChild(element(doc, "span", "hive-stat is-total", "—"));
    queenBadge.className = "hive-queen-badge is-hidden";
  }

  function showSkeletonStats() {
    showStatusPlaceholders();
  }

  function showLoadingPanel(text) {
    loadingText.textContent = text;
    loadingPanel.className = "hive-loading";
  }

  function stopLoadingTimer() {
    if (loadingTimer === null) return;
    clearScheduledTimeout(loadingTimer);
    loadingTimer = null;
  }

  function loadingTick() {
    if (!loadingActive || destroyed) return;
    loadingTicks += 1;
    if (loadingTicks >= 5) {
      showLoadingPanel(translate("loading.slow").replace("{seconds}", String(loadingTicks)));
    }
    loadingTimer = scheduleTimeout(loadingTick, 1000);
  }

  function beginLoading() {
    if (destroyed) return;
    loadingActive = true;
    loadingTicks = 0;
    loadingPanelError = "";
    loadingPanel.className = "hive-loading is-hidden";
    loadingBadge.className = "hive-loading-badge is-hidden";
    skeletonNode.className = "hive-skeleton is-hidden";
    showSkeletonStats();
    setLoadingInteractions(true);
    stopLoadingTimer();
  }

  function finishLoading() {
    loadingActive = false;
    loadingPanelError = "";
    stopLoadingTimer();
    skeletonNode.className = "hive-skeleton is-hidden";
    loadingPanel.className = "hive-loading is-hidden";
    loadingBadge.className = "hive-loading-badge is-hidden";
    setLoadingInteractions(false);
  }

  function failLoading(error) {
    loadingActive = false;
    stopLoadingTimer();
    const detail = asString(error && error.message) || translate("loading.failed");
    loadingPanelError = detail;
    showLoadingPanel(translate("loading.failed") + ": " + detail);
    loadingBadge.className = "hive-loading-badge is-hidden";
    setLoadingInteractions(true);
  }

  function stopPolling() {
    if (timer === null) return;
    unschedule(timer);
    timer = null;
  }

  function startPolling() {
    if (destroyed || timer !== null || doc.hidden) return;
    timer = schedule(() => {
      if (!doc.hidden) void pollVisibleData();
    }, intervalMs);
  }

  function onVisibilityChange() {
    if (destroyed) return;
    if (doc.hidden) {
      stopPolling();
    } else {
      startPolling();
      if (initialDataLoaded) void pollVisibleData();
      else void refresh();
    }
  }

  function onWindowFocus() {
    if (destroyed || doc.hidden) return;
    startPolling();
    if (initialDataLoaded) void pollVisibleData();
    else void refresh();
  }

  if (typeof doc.addEventListener === "function") {
    doc.addEventListener("visibilitychange", onVisibilityChange);
  }
  if (view && typeof view.addEventListener === "function") {
    view.addEventListener("focus", onWindowFocus);
  }
  primeInitialUI();
  beginLoading();
  startPolling();
  void refresh();

  return { setSnapshot, destroy, refresh, rerender };
}
