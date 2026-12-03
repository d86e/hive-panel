// Hive panel — zero-dependency ESM renderer for hive-panel 0.3.2 snapshots.
// User-provided values are always written with textContent; no raw HTML is assigned.

const LANE_ORDER = Object.freeze(["pending", "claimed", "done", "blocked", "failed"]);
const MAX_EVENTS = 80;
const DEFAULT_SNAPSHOT_URL = "/api/snapshot";
const DEFAULT_ACTIONS_URL = "/api/actions";
const DEFAULT_INTERVAL_MS = 3000;

const CARD_ACTIONS = Object.freeze({
  pending: Object.freeze(["claim"]),
  claimed: Object.freeze(["done", "fail"]),
  done: Object.freeze([]),
  blocked: Object.freeze(["retry"]),
  failed: Object.freeze(["retry"]),
});

const ACTION_LABELS = Object.freeze({
  claim: "claim",
  done: "done",
  fail: "fail",
  retry: "retry",
});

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

function normalizeCard(task) {
  return {
    id: asString(task.id),
    title: asString(task.title),
    role: asString(task.role),
    owner: asString(task.owner),
    scope: normalizeScope(task.scope),
    reason: asString(task.reason),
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

  const oldestPending =
    source.oldestPending === undefined || source.oldestPending === null
      ? null
      : asString(source.oldestPending);

  return { total, byState, byRole, oldestPending };
}

function normalizeAgents(board) {
  const agents = [];
  for (const rawEntry of asArray(board)) {
    const entry = isRecord(rawEntry) && isRecord(rawEntry.value) ? rawEntry.value : rawEntry;
    if (!isRecord(entry)) continue;
    agents.push({
      agent: asString(entry.agent || entry.key || entry.name),
      state: asString(entry.state),
      task: asString(entry.task),
      files: asArray(entry.files).map((file) => asString(file)).filter(Boolean),
      updatedAt: asString(entry.updatedAt),
    });
  }
  return agents;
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
  }));
}

function actionsForState(state, writable) {
  if (!writable) return [];
  const names = CARD_ACTIONS[asString(state)] || [];
  return names.map((name) => ({ name, label: ACTION_LABELS[name] || name }));
}

function toolbarActions(mode, writable) {
  if (!writable) return [];
  const nextMode = mode === "freeze" ? "free" : "freeze";
  return [
    {
      name: "mode",
      label: mode === "freeze" ? "unfreeze" : "freeze",
      body: { mode: nextMode, reason: "panel" },
    },
    { name: "add", label: "new card" },
    { name: "run", label: "run round", body: { concurrency: 3, timeout: "15m" } },
    { name: "learn", label: "learn" },
    { name: "recall", label: "recall" },
    { name: "commit", label: "commit" },
  ];
}

/**
 * Build a plain, testable view model from a hive-panel snapshot.
 *
 * @param {object} snapshot
 * @returns {{
 *   at: string, repo: string, mode: string, writable: boolean,
 *   lanes: Record<string, Array<{id:string,title:string,role:string,owner:string,scope:string[],reason:string}>>,
 *   laneOrder: string[],
 *   stats: {total:number, byState:Record<string,number>, byRole:Record<string,number>, oldestPending:string|null},
 *   agents: Array<{agent:string,state:string,task:string,files:string[],updatedAt:string}>,
 *   events: Array<{ts:string,kind:string,task:string,actor:string}>,
 *   actions: Array<{name:string,label:string,body?:object}>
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

  return {
    at: asString(source.at),
    repo: asString(source.repo),
    mode,
    writable,
    lanes,
    laneOrder: [...LANE_ORDER],
    stats: normalizeStats(source.stats, tasks),
    agents: normalizeAgents(source.board),
    events: normalizeEvents(source.events),
    actions: toolbarActions(mode, writable),
  };
}

function element(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function setAttr(node, name, value) {
  if (node && typeof node.setAttribute === "function") {
    node.setAttribute(name, value === null || value === undefined ? "" : String(value));
  }
}

function clearNode(node) {
  node.textContent = "";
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

function formatStamp(value) {
  const date = parseDate(value);
  if (!date) return asString(value);
  try {
    return date.toLocaleString([], {
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return date.toISOString();
  }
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

/**
 * Mount the panel into a host element.
 *
 * @param {HTMLElement} root
 * @param {{
 *   snapshotUrl?: string,
 *   actionsUrl?: string,
 *   intervalMs?: number,
 *   onError?: (error: Error) => void,
 *   fetch?: typeof fetch
 * }} [options]
 * @returns {{ setSnapshot: (snapshot: object) => object|null, destroy: () => void, refresh: () => Promise<void> }}
 */
export function mount(root, options = {}) {
  if (!root || typeof root.appendChild !== "function") {
    throw new TypeError("hive mount: root must be a DOM element");
  }
  const doc = root.ownerDocument || globalThis.document;
  if (!doc || typeof doc.createElement !== "function") {
    throw new TypeError("hive mount: no document available");
  }

  const opts = isRecord(options) ? options : {};
  const view = doc.defaultView || globalThis;
  const snapshotUrl = asString(opts.snapshotUrl) || DEFAULT_SNAPSHOT_URL;
  const actionsUrl = (asString(opts.actionsUrl) || DEFAULT_ACTIONS_URL).replace(/\/+$/, "");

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

  const schedule =
    typeof view.setInterval === "function" ? view.setInterval.bind(view) : globalThis.setInterval.bind(globalThis);
  const unschedule =
    typeof view.clearInterval === "function" ? view.clearInterval.bind(view) : globalThis.clearInterval.bind(globalThis);

  let destroyed = false;
  let timer = null;
  let refreshPromise = null;
  let lastSnapshot = null;
  let lastModel = null;
  let drawerNode = null;

  // --- shell ---------------------------------------------------------------

  const frame = element(doc, "div", "hive");
  const bar = element(doc, "header", "hive-bar");

  const ident = element(doc, "div", "hive-ident");
  ident.appendChild(element(doc, "span", "hive-brand", "hive"));
  const repoNode = element(doc, "span", "hive-repo", "—");
  ident.appendChild(repoNode);
  bar.appendChild(ident);

  const timeNode = element(doc, "time", "hive-time", "");
  bar.appendChild(timeNode);

  const badgeNode = element(doc, "span", "hive-badge is-free", "free");
  bar.appendChild(badgeNode);

  const statsNode = element(doc, "div", "hive-stats");
  bar.appendChild(statsNode);

  const statusNode = element(doc, "span", "hive-status", "");
  bar.appendChild(statusNode);

  const actionsNode = element(doc, "div", "hive-actions");
  setAttr(actionsNode, "aria-label", "board actions");
  bar.appendChild(actionsNode);

  const main = element(doc, "main", "hive-main");

  // Agents pane.
  const agentsPane = element(doc, "section", "hive-pane hive-agents");
  const agentsHead = element(doc, "div", "hive-pane-head");
  agentsHead.appendChild(element(doc, "span", null, "agents"));
  const agentsCount = element(doc, "span", "hive-count", "0");
  agentsHead.appendChild(agentsCount);
  const agentsList = element(doc, "div", "hive-scroll hive-agent-list");
  agentsPane.appendChild(agentsHead);
  agentsPane.appendChild(agentsList);

  // Board pane.
  const boardPane = element(doc, "section", "hive-pane hive-board");
  const boardHead = element(doc, "div", "hive-pane-head");
  boardHead.appendChild(element(doc, "span", null, "board"));
  const boardHint = element(doc, "span", "hive-hint", "5 lanes");
  boardHead.appendChild(boardHint);
  const boardCount = element(doc, "span", "hive-count", "0");
  boardHead.appendChild(boardCount);
  const lanesNode = element(doc, "div", "hive-lanes");
  boardPane.appendChild(boardHead);
  boardPane.appendChild(lanesNode);

  // Events pane.
  const eventsPane = element(doc, "section", "hive-pane hive-events");
  const eventsHead = element(doc, "div", "hive-pane-head");
  eventsHead.appendChild(element(doc, "span", null, "events"));
  const eventsCount = element(doc, "span", "hive-count", "0");
  eventsHead.appendChild(eventsCount);
  const eventsList = element(doc, "div", "hive-scroll hive-event-list");
  eventsPane.appendChild(eventsHead);
  eventsPane.appendChild(eventsList);

  main.appendChild(agentsPane);
  main.appendChild(boardPane);
  main.appendChild(eventsPane);
  frame.appendChild(bar);
  frame.appendChild(main);

  root.textContent = "";
  root.appendChild(frame);

  // --- helpers -------------------------------------------------------------

  function reportError(error) {
    if (typeof opts.onError !== "function") return;
    try {
      opts.onError(error instanceof Error ? error : new Error(asString(error)));
    } catch {
      // A throwing error handler must not break polling.
    }
  }

  function setStatus(text, kind) {
    statusNode.textContent = text || "";
    statusNode.className = "hive-status" + (text ? " is-" + (kind || "info") : "");
  }

  function ask(message, initial) {
    if (!promptImpl) return null;
    const answer = promptImpl(message, initial === undefined ? "" : initial);
    return answer === null || answer === undefined ? null : String(answer);
  }

  function emptyState(text) {
    return element(doc, "div", "hive-empty", text);
  }

  function findRawTask(card) {
    const tasks = lastSnapshot && Array.isArray(lastSnapshot.tasks) ? lastSnapshot.tasks : [];
    for (const task of tasks) {
      if (isRecord(task) && asString(task.id) === card.id) return task;
    }
    return null;
  }

  // --- drawer --------------------------------------------------------------

  function onDrawerKeydown(event) {
    if (event && (event.key === "Escape" || event.key === "Esc")) closeDrawer();
  }

  function closeDrawer() {
    if (drawerNode && drawerNode.parentNode) drawerNode.parentNode.removeChild(drawerNode);
    drawerNode = null;
    if (typeof doc.removeEventListener === "function") {
      doc.removeEventListener("keydown", onDrawerKeydown);
    }
  }

  function mountDrawer(eyebrow, title, ariaLabel) {
    closeDrawer();

    const panel = element(doc, "aside", "hive-drawer");
    setAttr(panel, "role", "dialog");
    setAttr(panel, "aria-label", ariaLabel || title);

    const head = element(doc, "div", "hive-drawer-head");
    const titleBox = element(doc, "div", "hive-drawer-titlebox");
    titleBox.appendChild(element(doc, "div", "hive-drawer-eyebrow", eyebrow));
    titleBox.appendChild(element(doc, "h2", "hive-drawer-title", title));
    head.appendChild(titleBox);

    const closeButton = element(doc, "button", "hive-btn hive-btn-ghost", "close");
    setAttr(closeButton, "type", "button");
    setAttr(closeButton, "aria-label", "Close details");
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

  function openResultDrawer(title, output) {
    const body = mountDrawer("action output", title, "Action output: " + title);
    body.appendChild(element(doc, "div", "hive-section-label", "output"));
    body.appendChild(element(doc, "pre", "hive-json", output || "(no output)"));
  }

  function openDrawer(card, lane) {
    const raw = findRawTask(card) || { ...card, state: lane };
    const body = mountDrawer(
      lane + " · " + (card.id || "no id"),
      card.title || "(untitled)",
      "Card " + (card.title || card.id || "details"),
    );
    const actions = actionsForState(lane, lastModel ? lastModel.writable : false);

    if (actions.length > 0) {
      const actionRow = element(doc, "div", "hive-actions-row");
      setAttr(actionRow, "aria-label", "card actions");
      for (const action of actions) {
        const button = element(doc, "button", "hive-btn", action.label);
        setAttr(button, "type", "button");
        button.addEventListener("click", () => {
          void runCardAction(action.name, card, lane);
        });
        actionRow.appendChild(button);
      }
      body.appendChild(actionRow);
    } else {
      const note = element(
        doc,
        "div",
        "hive-note",
        lastModel && lastModel.writable ? "No actions for this state." : "Read-only: writable=false.",
      );
      body.appendChild(note);
    }

    const label = element(doc, "div", "hive-section-label", "raw json");
    body.appendChild(label);
    const pre = element(doc, "pre", "hive-json", JSON.stringify(raw, null, 2));
    body.appendChild(pre);
  }

  // --- actions -------------------------------------------------------------

  async function postAction(name, body) {
    if (destroyed) return false;
    if (!fetchImpl) {
      const missing = new Error("hive: fetch is not available");
      setStatus("action failed", "error");
      reportError(missing);
      return false;
    }
    const url = actionsUrl + "/" + encodeURIComponent(name);
    try {
      const response = await fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body || {}),
      });
      if (!response || response.ok === false) {
        throw new Error("hive action " + name + " failed with status " + (response ? response.status : "none"));
      }
      let payload = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
      if (payload && payload.ok === false) {
        const detail = [payload.stderr, payload.stdout].filter(Boolean).join("\n");
        throw new Error("hive action " + name + " failed" + (detail ? ": " + detail : ""));
      }
      if (!destroyed) await refresh();
      return payload && typeof payload === "object" ? payload : {};
    } catch (error) {
      if (!destroyed) {
        setStatus("action failed", "error");
        reportError(error);
      }
      return false;
    }
  }

  async function runToolbarAction(action) {
    if (destroyed || !action) return;
    switch (action.name) {
      case "mode":
        await postAction("mode", action.body || { mode: "free", reason: "panel" });
        break;
      case "add": {
        const title = ask("New card title", "");
        if (title === null || !title.trim()) return;
        const role = ask("Role", "coder");
        if (role === null) return;
        const scope = ask("Scope (comma separated, optional)", "");
        if (scope === null) return;
        const after = ask("After card ids (comma separated, optional)", "");
        if (after === null) return;
        await postAction("add", {
          title: title.trim(),
          role: role.trim() || "coder",
          scope: splitList(scope),
          after: splitList(after),
        });
        break;
      }
      case "run":
        await postAction("run", action.body || { concurrency: 3, timeout: "15m" });
        break;
      case "learn": {
        const scope = ask("Lesson scope", "");
        if (scope === null || !scope.trim()) return;
        const text = ask("Lesson text", "");
        if (text === null || !text.trim()) return;
        await postAction("learn", { scope: scope.trim(), text: text.trim() });
        break;
      }
      case "recall": {
        const scope = ask("Recall scope", "");
        if (scope === null || !scope.trim()) return;
        const result = await postAction("recall", { scope: scope.trim() });
        if (!result || destroyed) return;
        const output = [result.stdout, result.stderr].filter(Boolean).join("\n");
        openResultDrawer("recall · " + scope.trim(), output);
        break;
      }
      case "commit": {
        const message = ask("Commit message", "panel commit");
        if (message === null) return;
        const paths = ask("Paths (comma separated, optional)", "");
        if (paths === null) return;
        await postAction("commit", { message: message.trim() || "panel commit", set: splitList(paths) });
        break;
      }
      default:
        break;
    }
  }

  async function runCardAction(name, card, lane) {
    if (destroyed) return;
    let ok = false;
    switch (name) {
      case "claim": {
        const agent = ask("Claim as agent", "panel");
        if (agent === null) return;
        ok = await postAction("claim", { id: card.id, agent: agent.trim() || "panel" });
        break;
      }
      case "done": {
        const sha = ask("Commit sha (optional)", "");
        if (sha === null) return;
        const body = { id: card.id };
        if (sha.trim()) body.sha = sha.trim();
        ok = await postAction("done", body);
        break;
      }
      case "fail": {
        const reason = ask("Failure reason", "");
        if (reason === null || !reason.trim()) return;
        ok = await postAction("fail", { id: card.id, reason: reason.trim() });
        break;
      }
      case "retry":
        ok = await postAction("retry", { id: card.id });
        break;
      default:
        break;
    }
    if (ok && !destroyed) {
      closeDrawer();
      void refresh();
    }
  }

  // --- rendering -----------------------------------------------------------

  function renderStats(model) {
    clearNode(statsNode);
    const total = element(doc, "span", "hive-stat is-total");
    total.appendChild(element(doc, "strong", null, String(model.stats.total)));
    total.appendChild(element(doc, "span", "hive-stat-unit", " cards"));
    statsNode.appendChild(total);

    for (const state of LANE_ORDER) {
      const count = model.stats.byState[state];
      if (count === undefined || count === null) continue;
      const pill = element(doc, "span", "hive-stat", state + " " + count);
      statsNode.appendChild(pill);
    }

    if (model.stats.oldestPending) {
      const oldest = element(doc, "span", "hive-stat is-warn", "oldest " + formatTime(model.stats.oldestPending));
      setAttr(oldest, "title", model.stats.oldestPending);
      statsNode.appendChild(oldest);
    }

    const roleSummary = Object.keys(model.stats.byRole)
      .map((role) => role + " " + model.stats.byRole[role])
      .join(" · ");
    setAttr(statsNode, "title", roleSummary ? "by role: " + roleSummary : "");
  }

  function renderActions(model) {
    clearNode(actionsNode);
    for (const action of model.actions) {
      const button = element(doc, "button", "hive-btn", action.label);
      setAttr(button, "type", "button");
      if (action.name === "mode") setAttr(button, "title", "Toggle board mode");
      button.addEventListener("click", () => {
        void runToolbarAction(action);
      });
      actionsNode.appendChild(button);
    }
  }

  function renderAgents(model) {
    clearNode(agentsList);
    agentsCount.textContent = String(model.agents.length);
    if (model.agents.length === 0) {
      agentsList.appendChild(emptyState("No agents on the board."));
      return;
    }
    for (const agent of model.agents) {
      const card = element(doc, "div", "hive-agent");
      const head = element(doc, "div", "hive-agent-head");
      const dot = element(doc, "span", "hive-dot is-" + safeClassToken(agent.state));
      setAttr(dot, "title", agent.state || "idle");
      head.appendChild(dot);
      head.appendChild(element(doc, "span", "hive-agent-name", agent.agent || "unknown"));
      card.appendChild(head);

      const bits = [];
      if (agent.state) bits.push(agent.state);
      if (agent.task) bits.push("task " + agent.task);
      if (bits.length) card.appendChild(element(doc, "div", "hive-meta", bits.join(" · ")));

      if (agent.files.length) {
        const files = agent.files.join(", ");
        const row = element(doc, "div", "hive-meta hive-agent-files", files);
        setAttr(row, "title", files);
        card.appendChild(row);
      }
      if (agent.updatedAt) {
        card.appendChild(element(doc, "div", "hive-meta", "seen " + formatTime(agent.updatedAt)));
      }
      agentsList.appendChild(card);
    }
  }

  function renderCard(card, lane) {
    const node = element(doc, "article", "hive-card");
    setAttr(node, "tabindex", "0");
    setAttr(node, "role", "button");
    setAttr(node, "aria-label", "Open card " + (card.title || card.id || "untitled"));

    node.appendChild(element(doc, "div", "hive-card-title", card.title || "(untitled)"));

    const meta = [];
    if (card.role) meta.push("role " + card.role);
    if (card.owner) meta.push("owner " + card.owner);
    if (meta.length) node.appendChild(element(doc, "div", "hive-card-meta", meta.join(" · ")));

    if (card.scope.length) {
      const scopes = element(doc, "div", "hive-scopes");
      for (const scope of card.scope) {
        const chip = element(doc, "span", "hive-scope", scope);
        setAttr(chip, "title", scope);
        scopes.appendChild(chip);
      }
      node.appendChild(scopes);
    }

    if (card.reason) {
      node.appendChild(element(doc, "div", "hive-reason", card.reason));
    }

    const foot = element(doc, "div", "hive-card-foot");
    foot.appendChild(element(doc, "span", "hive-card-id", card.id || "no id"));
    foot.appendChild(element(doc, "span", "hive-card-state", lane));
    node.appendChild(foot);

    node.addEventListener("click", () => openDrawer(card, lane));
    node.addEventListener("keydown", (event) => {
      if (!event || (event.key !== "Enter" && event.key !== " ")) return;
      if (typeof event.preventDefault === "function") event.preventDefault();
      openDrawer(card, lane);
    });
    return node;
  }

  function renderLanes(model) {
    clearNode(lanesNode);
    boardCount.textContent = String(model.stats.total);
    for (const lane of LANE_ORDER) {
      const cards = model.lanes[lane] || [];
      const column = element(doc, "section", "hive-lane hive-lane-" + lane);
      const head = element(doc, "div", "hive-lane-head");
      head.appendChild(element(doc, "span", "hive-lane-name", lane));
      head.appendChild(element(doc, "span", "hive-count", String(cards.length)));
      column.appendChild(head);

      const list = element(doc, "div", "hive-lane-cards");
      if (cards.length === 0) {
        list.appendChild(emptyState("—"));
      } else {
        for (const card of cards) list.appendChild(renderCard(card, lane));
      }
      column.appendChild(list);
      lanesNode.appendChild(column);
    }
  }

  function renderEvents(model) {
    clearNode(eventsList);
    eventsCount.textContent = String(model.events.length);
    if (model.events.length === 0) {
      eventsList.appendChild(emptyState("No events yet."));
      return;
    }
    for (const event of model.events) {
      const row = element(doc, "div", "hive-event");
      const time = element(doc, "time", "hive-event-time", formatTime(event.ts));
      setAttr(time, "datetime", event.ts);
      row.appendChild(time);
      row.appendChild(element(doc, "span", "hive-event-kind", event.kind || "event"));
      const detail = [];
      if (event.task) detail.push(event.task);
      if (event.actor) detail.push("@" + event.actor);
      row.appendChild(element(doc, "span", "hive-event-text", detail.join(" ") || "—"));
      eventsList.appendChild(row);
    }
  }

  function render(model) {
    repoNode.textContent = model.repo || "—";
    setAttr(repoNode, "title", model.repo);
    timeNode.textContent = model.at ? formatStamp(model.at) : "—";
    setAttr(timeNode, "datetime", model.at);

    badgeNode.textContent = model.mode || "free";
    badgeNode.className =
      "hive-badge " +
      (model.mode === "freeze" ? "is-freeze" : model.mode === "free" ? "is-free" : "is-custom");
    setAttr(badgeNode, "title", "mode: " + (model.mode || "free"));

    renderStats(model);
    renderActions(model);
    renderAgents(model);
    renderLanes(model);
    renderEvents(model);
  }

  // --- data flow -----------------------------------------------------------

  function setSnapshot(snapshot) {
    if (destroyed) return null;
    lastSnapshot = isRecord(snapshot) ? snapshot : {};
    const model = renderModel(lastSnapshot);
    lastModel = model;
    try {
      render(model);
      setStatus("");
    } catch (error) {
      reportError(error);
    }
    return model;
  }

  async function doRefresh() {
    if (!fetchImpl) {
      const missing = new Error("hive: fetch is not available");
      if (!destroyed) {
        setStatus("disconnected", "error");
        reportError(missing);
      }
      return;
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
      if (!destroyed) setSnapshot(data);
    } catch (error) {
      if (!destroyed) {
        setStatus("disconnected", "error");
        reportError(error);
      }
    }
  }

  function refresh() {
    if (destroyed) return Promise.resolve();
    if (refreshPromise) return refreshPromise;
    refreshPromise = doRefresh().finally(() => {
      refreshPromise = null;
    });
    return refreshPromise;
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (timer !== null) {
      unschedule(timer);
      timer = null;
    }
    closeDrawer();
    if (frame.parentNode) frame.parentNode.removeChild(frame);
    lastSnapshot = null;
    lastModel = null;
  }

  timer = schedule(() => {
    void refresh();
  }, intervalMs);
  void refresh();

  return { setSnapshot, destroy, refresh };
}
