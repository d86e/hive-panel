// Hive panel — zero-dependency ESM renderer for hive-panel 0.3.2 snapshots.
// User-provided values are always written with textContent; no raw HTML is assigned.
//
// Visible copy is translated through the built-in \`messages\` dictionaries
// (en / zh) and, when a host provides one, a \`t(key)\` translate function.
// Hosts can hot-swap languages by calling \`subscribeLocale\` and re-rendering.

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

const ACTION_LABEL_KEYS = Object.freeze({
  claim: "action.claim",
  done: "action.done",
  fail: "action.fail",
  retry: "action.retry",
});

const LANE_LABEL_KEYS = Object.freeze({
  pending: "lane.pending",
  claimed: "lane.claimed",
  done: "lane.done",
  blocked: "lane.blocked",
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
    "action.add": "new card",
    "action.claim": "claim",
    "action.commit": "commit",
    "action.done": "done",
    "action.fail": "fail",
    "action.freeze": "freeze",
    "action.learn": "learn",
    "action.modeTitle": "Toggle board mode",
    "action.recall": "recall",
    "action.retry": "retry",
    "action.run": "run round",
    "action.unfreeze": "unfreeze",
    "pane.agents": "agents",
    "pane.board": "board",
    "pane.events": "events",
    "board.hint": "5 lanes",
    "lane.pending": "pending",
    "lane.claimed": "claimed",
    "lane.done": "done",
    "lane.blocked": "blocked",
    "lane.failed": "failed",
    "mode.free": "free",
    "mode.freeze": "freeze",
    "mode.title": "mode:",
    "stats.cards": "cards",
    "stats.oldest": "oldest",
    "stats.byRoleTitle": "by role: ",
    "status.actionFailed": "action failed",
    "status.disconnected": "disconnected",
    "agents.empty": "No agents on the board.",
    "agent.idle": "idle",
    "agent.task": "task",
    "agent.unknown": "unknown",
    "agent.seen": "seen",
    "card.untitled": "(untitled)",
    "card.noId": "no id",
    "card.openAria": "Open card",
    "card.role": "role",
    "card.owner": "owner",
    "drawer.actionOutput": "action output",
    "drawer.close": "close",
    "drawer.closeAria": "Close details",
    "drawer.output": "output",
    "drawer.noOutput": "(no output)",
    "drawer.cardAria": "Card",
    "drawer.cardActions": "card actions",
    "drawer.noActions": "No actions for this state.",
    "drawer.readOnly": "Read-only: writable=false.",
    "drawer.rawJson": "raw json",
    "events.empty": "No events yet.",
    "event.unknown": "event",
    "prompt.newTitle": "New card title",
    "prompt.role": "Role",
    "prompt.scope": "Scope (comma separated, optional)",
    "prompt.after": "After card ids (comma separated, optional)",
    "prompt.lessonScope": "Lesson scope",
    "prompt.lessonText": "Lesson text",
    "prompt.recallScope": "Recall scope",
    "prompt.commitMessage": "Commit message",
    "prompt.paths": "Paths (comma separated, optional)",
    "prompt.claimAgent": "Claim as agent",
    "prompt.commitSha": "Commit sha (optional)",
    "prompt.failReason": "Failure reason",
  }),
  zh: Object.freeze({
    "view.label": "Hive",
    "actions.aria": "看板操作",
    "action.add": "新建卡片",
    "action.claim": "认领",
    "action.commit": "提交",
    "action.done": "完成",
    "action.fail": "标记失败",
    "action.freeze": "冻结",
    "action.learn": "记录经验",
    "action.modeTitle": "切换看板模式",
    "action.recall": "召回",
    "action.retry": "重试",
    "action.run": "跑一轮",
    "action.unfreeze": "解冻",
    "pane.agents": "代理",
    "pane.board": "任务",
    "pane.events": "事件",
    "board.hint": "5 条泳道",
    "lane.pending": "待办",
    "lane.claimed": "已认领",
    "lane.done": "已完成",
    "lane.blocked": "受阻",
    "lane.failed": "失败",
    "mode.free": "自由",
    "mode.freeze": "冻结",
    "mode.title": "模式：",
    "stats.cards": "张卡片",
    "stats.oldest": "最久待办",
    "stats.byRoleTitle": "按角色：",
    "status.actionFailed": "操作失败",
    "status.disconnected": "连接断开",
    "agents.empty": "看板上暂无代理。",
    "agent.idle": "空闲",
    "agent.task": "任务",
    "agent.unknown": "未知",
    "agent.seen": "上次活跃",
    "card.untitled": "（无标题）",
    "card.noId": "无 ID",
    "card.openAria": "打开卡片",
    "card.role": "角色",
    "card.owner": "负责人",
    "drawer.actionOutput": "操作输出",
    "drawer.close": "关闭",
    "drawer.closeAria": "关闭详情",
    "drawer.output": "输出",
    "drawer.noOutput": "（无输出）",
    "drawer.cardAria": "卡片",
    "drawer.cardActions": "卡片操作",
    "drawer.noActions": "该状态没有可用操作。",
    "drawer.readOnly": "只读：writable=false。",
    "drawer.rawJson": "原始 JSON",
    "events.empty": "暂无事件。",
    "event.unknown": "事件",
    "prompt.newTitle": "新卡片标题",
    "prompt.role": "角色",
    "prompt.scope": "范围（逗号分隔，可选）",
    "prompt.after": "排在哪些卡片之后（卡片 ID，逗号分隔，可选）",
    "prompt.lessonScope": "经验范围",
    "prompt.lessonText": "经验内容",
    "prompt.recallScope": "召回范围",
    "prompt.commitMessage": "提交信息",
    "prompt.paths": "路径（逗号分隔，可选）",
    "prompt.claimAgent": "以哪个代理认领",
    "prompt.commitSha": "提交 SHA（可选）",
    "prompt.failReason": "失败原因",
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
  return names.map((name) => ({ name, labelKey: ACTION_LABEL_KEYS[name] || name }));
}

function toolbarActions(mode, writable) {
  if (!writable) return [];
  const nextMode = mode === "freeze" ? "free" : "freeze";
  return [
    {
      name: "mode",
      labelKey: mode === "freeze" ? "action.unfreeze" : "action.freeze",
      body: { mode: nextMode, reason: "panel" },
    },
    { name: "add", labelKey: "action.add" },
    { name: "run", labelKey: "action.run", body: { concurrency: 3, timeout: "15m" } },
    { name: "learn", labelKey: "action.learn" },
    { name: "recall", labelKey: "action.recall" },
    { name: "commit", labelKey: "action.commit" },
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
 *   fetch?: typeof fetch,
 *   t?: (key: string) => string,
 *   subscribeLocale?: (listener: () => void) => (() => void)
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

  /** @param {string} mode - raw board mode. @returns {string} */
  function modeLabel(mode) {
    const value = asString(mode) || "free";
    if (value === "free" || value === "freeze") return translate("mode." + value);
    return value;
  }

  let destroyed = false;
  let timer = null;
  let refreshPromise = null;
  let lastSnapshot = null;
  let lastModel = null;
  let drawerNode = null;
  let drawerState = null;
  let unsubscribeLocale = null;
  let statusKey = null;
  let statusKind = "info";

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

  const badgeNode = element(doc, "span", "hive-badge is-free", "");
  bar.appendChild(badgeNode);

  const statsNode = element(doc, "div", "hive-stats");
  bar.appendChild(statsNode);

  const statusNode = element(doc, "span", "hive-status", "");
  bar.appendChild(statusNode);

  const actionsNode = element(doc, "div", "hive-actions");
  bar.appendChild(actionsNode);

  const main = element(doc, "main", "hive-main");

  // Agents pane.
  const agentsPane = element(doc, "section", "hive-pane hive-agents");
  const agentsHead = element(doc, "div", "hive-pane-head");
  const agentsLabel = element(doc, "span", null, "");
  agentsHead.appendChild(agentsLabel);
  const agentsCount = element(doc, "span", "hive-count", "0");
  agentsHead.appendChild(agentsCount);
  const agentsList = element(doc, "div", "hive-scroll hive-agent-list");
  agentsPane.appendChild(agentsHead);
  agentsPane.appendChild(agentsList);

  // Board pane.
  const boardPane = element(doc, "section", "hive-pane hive-board");
  const boardHead = element(doc, "div", "hive-pane-head");
  const boardLabel = element(doc, "span", null, "");
  boardHead.appendChild(boardLabel);
  const boardHint = element(doc, "span", "hive-hint", "");
  boardHead.appendChild(boardHint);
  const boardCount = element(doc, "span", "hive-count", "0");
  boardHead.appendChild(boardCount);
  const lanesNode = element(doc, "div", "hive-lanes");
  boardPane.appendChild(boardHead);
  boardPane.appendChild(lanesNode);

  // Events pane.
  const eventsPane = element(doc, "section", "hive-pane hive-events");
  const eventsHead = element(doc, "div", "hive-pane-head");
  const eventsLabel = element(doc, "span", null, "");
  eventsHead.appendChild(eventsLabel);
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
    agentsLabel.textContent = translate("pane.agents");
    boardLabel.textContent = translate("pane.board");
    boardHint.textContent = translate("board.hint");
    eventsLabel.textContent = translate("pane.events");
    if (statusKey) statusNode.textContent = translate(statusKey);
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
    drawerState = null;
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

    const closeButton = element(doc, "button", "hive-btn hive-btn-ghost", translate("drawer.close"));
    setAttr(closeButton, "type", "button");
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

  function openResultDrawer(title, output) {
    const body = mountDrawer(
      translate("drawer.actionOutput"),
      title,
      translate("drawer.actionOutput") + ": " + title,
    );
    drawerState = { kind: "output", title, output };
    body.appendChild(element(doc, "div", "hive-section-label", translate("drawer.output")));
    body.appendChild(element(doc, "pre", "hive-json", output || translate("drawer.noOutput")));
  }

  function openDrawer(card, lane) {
    const raw = findRawTask(card) || { ...card, state: lane };
    const title = card.title || translate("card.untitled");
    const body = mountDrawer(
      laneLabel(lane) + " · " + (card.id || translate("card.noId")),
      title,
      translate("drawer.cardAria") + " " + (card.title || card.id || translate("card.untitled")),
    );
    drawerState = { kind: "card", card, lane };
    const actions = actionsForState(lane, lastModel ? lastModel.writable : false);

    if (actions.length > 0) {
      const actionRow = element(doc, "div", "hive-actions-row");
      setAttr(actionRow, "aria-label", translate("drawer.cardActions"));
      for (const action of actions) {
        const button = element(doc, "button", "hive-btn", translate(action.labelKey));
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
        lastModel && lastModel.writable ? translate("drawer.noActions") : translate("drawer.readOnly"),
      );
      body.appendChild(note);
    }

    const label = element(doc, "div", "hive-section-label", translate("drawer.rawJson"));
    body.appendChild(label);
    const pre = element(doc, "pre", "hive-json", JSON.stringify(raw, null, 2));
    body.appendChild(pre);
  }

  // --- actions -------------------------------------------------------------

  async function postAction(name, body) {
    if (destroyed) return false;
    if (!fetchImpl) {
      const missing = new Error("hive: fetch is not available");
      setStatus("status.actionFailed", "error");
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
        setStatus("status.actionFailed", "error");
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
        const title = ask(translate("prompt.newTitle"), "");
        if (title === null || !title.trim()) return;
        const role = ask(translate("prompt.role"), "coder");
        if (role === null) return;
        const scope = ask(translate("prompt.scope"), "");
        if (scope === null) return;
        const after = ask(translate("prompt.after"), "");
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
        const scope = ask(translate("prompt.lessonScope"), "");
        if (scope === null || !scope.trim()) return;
        const text = ask(translate("prompt.lessonText"), "");
        if (text === null || !text.trim()) return;
        await postAction("learn", { scope: scope.trim(), text: text.trim() });
        break;
      }
      case "recall": {
        const scope = ask(translate("prompt.recallScope"), "");
        if (scope === null || !scope.trim()) return;
        const result = await postAction("recall", { scope: scope.trim() });
        if (!result || destroyed) return;
        const output = [result.stdout, result.stderr].filter(Boolean).join("\n");
        openResultDrawer(translate("action.recall") + " · " + scope.trim(), output);
        break;
      }
      case "commit": {
        const message = ask(translate("prompt.commitMessage"), "panel commit");
        if (message === null) return;
        const paths = ask(translate("prompt.paths"), "");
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
        const agent = ask(translate("prompt.claimAgent"), "panel");
        if (agent === null) return;
        ok = await postAction("claim", { id: card.id, agent: agent.trim() || "panel" });
        break;
      }
      case "done": {
        const sha = ask(translate("prompt.commitSha"), "");
        if (sha === null) return;
        const body = { id: card.id };
        if (sha.trim()) body.sha = sha.trim();
        ok = await postAction("done", body);
        break;
      }
      case "fail": {
        const reason = ask(translate("prompt.failReason"), "");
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
    total.appendChild(element(doc, "span", "hive-stat-unit", " " + translate("stats.cards")));
    statsNode.appendChild(total);

    for (const state of LANE_ORDER) {
      const count = model.stats.byState[state];
      if (count === undefined || count === null) continue;
      const pill = element(doc, "span", "hive-stat", laneLabel(state) + " " + count);
      statsNode.appendChild(pill);
    }

    if (model.stats.oldestPending) {
      const oldest = element(
        doc,
        "span",
        "hive-stat is-warn",
        translate("stats.oldest") + " " + formatTime(model.stats.oldestPending),
      );
      setAttr(oldest, "title", model.stats.oldestPending);
      statsNode.appendChild(oldest);
    }

    const roleSummary = Object.keys(model.stats.byRole)
      .map((role) => role + " " + model.stats.byRole[role])
      .join(" · ");
    setAttr(statsNode, "title", roleSummary ? translate("stats.byRoleTitle") + roleSummary : "");
  }

  function renderActions(model) {
    clearNode(actionsNode);
    for (const action of model.actions) {
      const button = element(doc, "button", "hive-btn", translate(action.labelKey));
      setAttr(button, "type", "button");
      if (action.name === "mode") setAttr(button, "title", translate("action.modeTitle"));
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
      agentsList.appendChild(emptyState(translate("agents.empty")));
      return;
    }
    for (const agent of model.agents) {
      const card = element(doc, "div", "hive-agent");
      const head = element(doc, "div", "hive-agent-head");
      const dot = element(doc, "span", "hive-dot is-" + safeClassToken(agent.state));
      setAttr(dot, "title", agent.state || translate("agent.idle"));
      head.appendChild(dot);
      head.appendChild(element(doc, "span", "hive-agent-name", agent.agent || translate("agent.unknown")));
      card.appendChild(head);

      const bits = [];
      if (agent.state) bits.push(agent.state);
      if (agent.task) bits.push(translate("agent.task") + " " + agent.task);
      if (bits.length) card.appendChild(element(doc, "div", "hive-meta", bits.join(" · ")));

      if (agent.files.length) {
        const files = agent.files.join(", ");
        const row = element(doc, "div", "hive-meta hive-agent-files", files);
        setAttr(row, "title", files);
        card.appendChild(row);
      }
      if (agent.updatedAt) {
        card.appendChild(
          element(doc, "div", "hive-meta", translate("agent.seen") + " " + formatTime(agent.updatedAt)),
        );
      }
      agentsList.appendChild(card);
    }
  }

  function renderCard(card, lane) {
    const node = element(doc, "article", "hive-card");
    setAttr(node, "tabindex", "0");
    setAttr(node, "role", "button");
    setAttr(
      node,
      "aria-label",
      translate("card.openAria") + " " + (card.title || card.id || translate("card.untitled")),
    );

    node.appendChild(element(doc, "div", "hive-card-title", card.title || translate("card.untitled")));

    const meta = [];
    if (card.role) meta.push(translate("card.role") + " " + card.role);
    if (card.owner) meta.push(translate("card.owner") + " " + card.owner);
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
    foot.appendChild(element(doc, "span", "hive-card-id", card.id || translate("card.noId")));
    foot.appendChild(element(doc, "span", "hive-card-state", laneLabel(lane)));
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
      head.appendChild(element(doc, "span", "hive-lane-name", laneLabel(lane)));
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
      eventsList.appendChild(emptyState(translate("events.empty")));
      return;
    }
    for (const event of model.events) {
      const row = element(doc, "div", "hive-event");
      const time = element(doc, "time", "hive-event-time", formatTime(event.ts));
      setAttr(time, "datetime", event.ts);
      row.appendChild(time);
      row.appendChild(element(doc, "span", "hive-event-kind", event.kind || translate("event.unknown")));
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

    const label = modeLabel(model.mode);
    badgeNode.textContent = label;
    badgeNode.className =
      "hive-badge " +
      (model.mode === "freeze" ? "is-freeze" : model.mode === "free" ? "is-free" : "is-custom");
    setAttr(badgeNode, "title", translate("mode.title") + " " + label);

    renderStats(model);
    renderActions(model);
    renderAgents(model);
    renderLanes(model);
    renderEvents(model);
  }

  // --- locale --------------------------------------------------------------

  /** Re-render the current snapshot (and any open drawer) in the active language. */
  function rerender() {
    if (destroyed) return;
    try {
      applyChrome();
      if (lastModel) render(lastModel);
    } catch (error) {
      reportError(error);
    }
    const state = drawerState;
    if (!state) return;
    closeDrawer();
    if (state.kind === "output") openResultDrawer(state.title, state.output);
    else openDrawer(state.card, state.lane);
  }

  // --- data flow -----------------------------------------------------------

  function setSnapshot(snapshot) {
    if (destroyed) return null;
    lastSnapshot = isRecord(snapshot) ? snapshot : {};
    const model = renderModel(lastSnapshot);
    lastModel = model;
    try {
      render(model);
      setStatus(null);
    } catch (error) {
      reportError(error);
    }
    return model;
  }

  async function doRefresh() {
    if (!fetchImpl) {
      const missing = new Error("hive: fetch is not available");
      if (!destroyed) {
        setStatus("status.disconnected", "error");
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
        setStatus("status.disconnected", "error");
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
    closeDrawer();
    if (frame.parentNode) frame.parentNode.removeChild(frame);
    lastSnapshot = null;
    lastModel = null;
  }

  applyChrome();

  if (typeof opts.subscribeLocale === "function") {
    try {
      const unsubscribe = opts.subscribeLocale(rerender);
      if (typeof unsubscribe === "function") unsubscribeLocale = unsubscribe;
    } catch (error) {
      reportError(error);
    }
  }

  timer = schedule(() => {
    void refresh();
  }, intervalMs);
  void refresh();

  return { setSnapshot, destroy, refresh, rerender };
}
