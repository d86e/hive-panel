import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { messages, mount } from "../public/panel.js";

/**
 * Small DOM shim: enough for the renderer, the help popover, the goal dialog
 * and the toast without jsdom.
 */
function createHarness() {
  const intervals = [];
  const cleared = [];
  const docListeners = new Map();
  const viewListeners = new Map();

  const view = {
    setInterval(handler, delay) {
      const id = intervals.length + 1;
      intervals.push({ id, handler, delay });
      return id;
    },
    clearInterval(id) {
      cleared.push(id);
    },
    addEventListener(type, handler) {
      if (!viewListeners.has(type)) viewListeners.set(type, []);
      viewListeners.get(type).push(handler);
    },
    removeEventListener(type, handler) {
      const list = viewListeners.get(type);
      if (!list) return;
      const index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
    },
    dispatch(type, event = {}) {
      for (const handler of viewListeners.get(type) || []) handler(event);
    },
  };

  function makeNode(tag) {
    const node = {
      ownerDocument: doc,
      tagName: String(tag).toUpperCase(),
      className: "",
      children: [],
      attributes: Object.create(null),
      listeners: new Map(),
      parentNode: null,
      style: {},
      value: "",
      disabled: false,
      _text: "",
      appendChild(child) {
        child.parentNode = node;
        node.children.push(child);
        return child;
      },
      removeChild(child) {
        const index = node.children.indexOf(child);
        if (index >= 0) node.children.splice(index, 1);
        child.parentNode = null;
        return child;
      },
      setAttribute(name, value) {
        node.attributes[name] = String(value);
      },
      getAttribute(name) {
        return Object.prototype.hasOwnProperty.call(node.attributes, name) ? node.attributes[name] : null;
      },
      addEventListener(type, handler) {
        if (!node.listeners.has(type)) node.listeners.set(type, []);
        node.listeners.get(type).push(handler);
      },
      removeEventListener(type, handler) {
        const list = node.listeners.get(type);
        if (!list) return;
        const index = list.indexOf(handler);
        if (index >= 0) list.splice(index, 1);
      },
      dispatch(type, event = {}) {
        for (const handler of node.listeners.get(type) || []) handler(event);
      },
      focus() {
        doc.activeElement = node;
      },
    };
    Object.defineProperty(node, "textContent", {
      get() {
        return node._text + node.children.map((child) => child.textContent).join("");
      },
      set(value) {
        node._text = value === null || value === undefined ? "" : String(value);
        node.children.length = 0;
      },
    });
    return node;
  }

  const doc = {
    defaultView: view,
    activeElement: null,
    listeners: docListeners,
    createElement(tag) {
      return makeNode(tag);
    },
    querySelector(selector) {
      if (selector === "style[data-hive-panel-overlays]") {
        return (
          doc.head.children.find(
            (child) => child.tagName === "STYLE" && child.getAttribute("data-hive-panel-overlays") !== null,
          ) || null
        );
      }
      return null;
    },
    addEventListener(type, handler) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(handler);
    },
    removeEventListener(type, handler) {
      const list = docListeners.get(type);
      if (!list) return;
      const index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
    },
  };

  doc.head = makeNode("head");
  doc.documentElement = makeNode("html");
  const stored = new Map();
  view.localStorage = {
    getItem(key) {
      return stored.has(String(key)) ? stored.get(String(key)) : null;
    },
    setItem(key, value) {
      stored.set(String(key), String(value));
    },
    removeItem(key) {
      stored.delete(String(key));
    },
    clear() {
      stored.clear();
    },
    key(index) {
      return [...stored.keys()][index] ?? null;
    },
    get length() {
      return stored.size;
    },
  };
  const root = makeNode("div");
  return { doc, root, view, intervals, cleared, viewListeners };
}

function collectText(node) {
  const parts = [];
  (function walk(current) {
    if (current._text) parts.push(current._text);
    for (const child of current.children) walk(child);
  })(node);
  return parts.join(" | ");
}

function cssRule(cssText, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const rule = new RegExp("(?:^|\\n)\\s*" + escaped + "\\s*\\{([^}]*)\\}", "g");
  let match;
  let last = null;
  while ((match = rule.exec(cssText))) last = match[1];
  assert.ok(last !== null, "missing CSS rule for " + selector);
  const declarations = Object.create(null);
  for (const part of last.split(";")) {
    const index = part.indexOf(":");
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim().replace(/\s+/g, " ");
    if (name) declarations[name] = value;
  }
  return declarations;
}

function byClass(node, wanted, result = []) {
  if (String(node.className).split(/\s+/).includes(wanted)) result.push(node);
  for (const child of node.children) byClass(child, wanted, result);
  return result;
}

function buttons(root) {
  const found = [];
  (function walk(node) {
    if (node.tagName === "BUTTON") found.push(node);
    for (const child of node.children) walk(child);
  })(root);
  return found;
}

function buttonByText(root, text) {
  return buttons(root).find((button) => button.textContent.includes(text));
}

function dispatchDocument(doc, type, event) {
  for (const handler of doc.listeners.get(type) || []) handler(event);
}

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve: (value) => resolve(value) };
}

function response(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return payload;
    },
  };
}

function createSnapshot() {
  return {
    at: "2026-12-04T02:00:00.000Z",
    repo: "/tmp/hive-usability",
    mode: "free",
    writable: true,
    board: [{ agent: "w1", state: "working", task: "t-1", files: [], updatedAt: "2026-12-04T01:59:00.000Z" }],
    tasks: [
      { id: "t-1", title: "First task", state: "pending", role: "coder", owner: "", scope: ["src/a.js"], reason: "" },
      { id: "t-2", title: "Second task", state: "claimed", role: "tester", owner: "w1", scope: [], reason: "" },
    ],
    stats: { total: 2, byState: { pending: 1, claimed: 1 }, byRole: { coder: 1, tester: 1 }, oldestPending: null },
    events: [],
  };
}

function createLocale() {
  let language = "en";
  const listeners = new Set();
  return {
    t(key) {
      return messages[language][key] ?? key;
    },
    subscribeLocale(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next) {
      language = next;
      for (const listener of [...listeners]) listener();
    },
    get language() {
      return language;
    },
  };
}

function snapshotFetch(snapshot, action) {
  return async (url, init = {}) => {
    const textUrl = String(url);
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl.includes("/actions/")) {
      const name = textUrl.slice(textUrl.lastIndexOf("/") + 1);
      const body = init.body ? JSON.parse(init.body) : {};
      return action(name, body);
    }
    throw new Error("unexpected url: " + textUrl);
  };
}

async function settle() {
  for (let index = 0; index < 4; index += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

test("all action buttons expose dictionary tooltips and aria-labels", async () => {
  const harness = createHarness();
  const locale = createLocale();
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
    t: locale.t,
    subscribeLocale: locale.subscribeLocale,
  });
  await settle();

  assert.equal(byClass(harness.root, "hive-brand").length, 0, "the header starts at the repository path");
  assert.ok(byClass(harness.root, "hive-ident")[0].children[0].className.includes("hive-repo"));
  const statsGroup = byClass(harness.root, "hive-stats")[0];
  assert.equal(byClass(statsGroup, "hive-stat").length, 1, "task counts share one chip");
  assert.ok(collectText(byClass(statsGroup, "hive-stat")[0]).includes("tasks"));
  assert.equal(collectText(statsGroup).includes("failed 0"), false, "failed 0 is not rendered");
  const toolbar = byClass(harness.root, "hive-actions")[0];
  assert.ok(toolbar, "toolbar should render");
  const toolbarButtons = toolbar.children.filter((node) => node.tagName === "BUTTON");
  assert.equal(toolbarButtons.length, 3);
  for (const button of toolbarButtons) {
    assert.ok(button.attributes.title, "toolbar button is missing title: " + button.textContent);
    assert.ok(button.attributes["aria-label"], "toolbar button is missing aria-label: " + button.textContent);
  }
  assert.equal(buttonByText(harness.root, "New task").attributes.title, messages.en["help.action.add"]);
  assert.ok(buttonByText(harness.root, "New task").className.includes("hive-settings-primary"));
  assert.ok(!buttonByText(harness.root, "Set the Queen a goal").className.includes("hive-settings-primary"));
  assert.equal(byClass(harness.root, "hive-help-trigger").length, 0);
  assert.equal(byClass(harness.root, "hive-settings-trigger").length, 1);

  const card = byClass(harness.root, "hive-card")[0];
  assert.ok(card, "a task card should render");
  card.dispatch("click");
  const drawer = byClass(harness.root, "hive-drawer")[0];
  assert.ok(drawer, "drawer should open");
  for (const button of buttons(drawer)) {
    assert.ok(button.attributes.title, "drawer button is missing title: " + button.textContent);
    assert.ok(button.attributes["aria-label"], "drawer button is missing aria-label: " + button.textContent);
  }

  locale.set("zh");
  assert.equal(buttonByText(harness.root, "新建任务").attributes.title, messages.zh["help.action.add"]);
  assert.ok(buttonByText(harness.root, "暂停"));

  panel.destroy();
});

test("the toolbar carries Pause and no menu icon", async () => {
  const harness = createHarness();
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();

  assert.equal(byClass(harness.root, "hive-help-trigger").length, 0);
  assert.equal(byClass(harness.root, "hive-help").length, 0);
  const pause = buttonByText(harness.root, "Pause");
  assert.ok(pause, "Pause should be on the toolbar");
  assert.equal(pause.attributes.title, messages.en["help.action.freeze"]);
  assert.equal(pause.attributes["aria-label"], messages.en["help.action.freeze"]);
  assert.equal(byClass(harness.root, "hive-settings-trigger").length, 1);

  panel.destroy();
});
test("read-only mode hides write buttons and the menu", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.writable = false;
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
    t: (key) => messages.zh[key] ?? key,
  });
  await settle();

  assert.equal(byClass(harness.root, "hive-actions")[0].children.filter((node) => node.tagName === "BUTTON").length, 0);
  assert.equal(byClass(harness.root, "hive-help-trigger").length, 0);
  assert.equal(byClass(harness.root, "hive-settings-trigger").length, 1);

  panel.destroy();
});

test("an action failure shows the stderr summary in a dismissible toast", async () => {
  const harness = createHarness();
  let captured = null;
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async () =>
      response({ ok: false, code: 1, stdout: "", stderr: "moc: nothing to commit\nhint: stage a file first" }),
    ),
    intervalMs: 60000,
    onError: (error) => {
      captured = error;
    },
  });
  await settle();

  const pause = buttonByText(harness.root, "Pause");
  assert.ok(pause, "the toolbar should expose Pause");
  pause.dispatch("click");
  await settle();

  const toast = byClass(harness.root, "hive-toast")[0];
  assert.ok(toast, "action failure should show a toast");
  const text = collectText(toast);
  assert.ok(text.includes("action failed"));
  assert.ok(text.includes("moc: nothing to commit"));
  assert.ok(text.includes("hint: stage a file first"));
  assert.ok(captured instanceof Error, "onError should receive the failure");
  assert.equal(captured.stderr, "moc: nothing to commit\nhint: stage a file first");
  const close = buttons(toast).find((button) => button.textContent.includes("×"));
  assert.ok(close, "toast should have a close button");
  assert.ok(close.attributes.title);
  assert.ok(close.attributes["aria-label"]);
  close.dispatch("click");
  assert.equal(byClass(harness.root, "hive-toast").length, 0);

  panel.destroy();
});

test("the Queen goal dialog previews the plan and writes it with apply=true", async () => {
  const harness = createHarness();
  const calls = [];
  const planCards = [
    { key: "T0", title: "Guard the session", role: "coder", scope: ["src/auth.js"], after: [] },
    { key: "T1", title: "Test the refresh", role: "tester", scope: ["test/auth.test.mjs"], after: ["T0"] },
  ];
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async (name, body) => {
      calls.push({ name, body });
      if (body.apply === true) return response({ ok: true, code: 0, stdout: "created 2 tasks", stderr: "" });
      return response({ ok: true, code: 0, stdout: JSON.stringify(planCards), stderr: "" });
    }),
    intervalMs: 60000,
  });
  await settle();

  buttonByText(harness.root, "Set the Queen a goal").dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  assert.ok(dialog, "goal dialog should open");
  for (const button of buttons(dialog)) {
    assert.ok(button.attributes.title, "dialog button is missing title: " + button.textContent);
    assert.ok(button.attributes["aria-label"], "dialog button is missing aria-label: " + button.textContent);
  }
  const goal = byClass(harness.root, "hive-textarea")[0];
  const maxCards = byClass(harness.root, "hive-input")[0];
  assert.equal(maxCards.value, "50", "Max tasks must default to 50");
  assert.equal(maxCards.attributes.min, "0", "the UI minimum must allow 0 = unlimited");
  assert.ok(collectText(dialog).includes("0 = no limit"), "the Max tasks hint must explain 0");
  goal.value = "Make auth refresh safe";

  buttonByText(harness.root, "Preview plan").dispatch("click");
  await settle();

  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "plan");
  assert.deepEqual(calls[0].body, { goal: "Make auth refresh safe", maxCards: 50 });
  const preview = byClass(harness.root, "hive-plan-list")[0];
  const previewText = collectText(preview);
  for (const expected of ["Guard the session", "Test the refresh", "coder", "src/auth.js", "T0"]) {
    assert.ok(previewText.includes(expected), "preview is missing " + expected);
  }
  const apply = buttonByText(harness.root, "Write tasks");
  assert.ok(apply, "write button should exist");
  assert.ok(apply.className.includes("hive-settings-primary"));
  assert.equal(apply.disabled, false, "write should be enabled after a preview");

  // 0 means unlimited and must reach the action unchanged.
  maxCards.value = "0";
  buttonByText(harness.root, "Preview plan").dispatch("click");
  await settle();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].body, { goal: "Make auth refresh safe", maxCards: 0 });
  assert.equal(apply.disabled, false, "write should be enabled after re-previewing with 0");

  apply.dispatch("click");
  await settle();

  assert.equal(calls.length, 3);
  assert.equal(calls[2].name, "plan");
  assert.equal(calls[2].body.apply, true);
  assert.equal(calls[2].body.goal, "Make auth refresh safe");
  assert.equal(calls[2].body.maxCards, 0);
  assert.equal(byClass(harness.root, "hive-dialog").length, 0, "dialog should close after writing");
  const toast = byClass(harness.root, "hive-toast")[0];
  assert.ok(toast, "success toast should appear");
  assert.ok(collectText(toast).includes("Tasks written"));
  assert.ok(collectText(toast).includes("The supervisor will pick them up automatically."));

  panel.destroy();
});

test("a failed plan keeps the dialog open and shows stderr inside it", async () => {
  const harness = createHarness();
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async () =>
      response({ ok: false, code: 1, stdout: "", stderr: "queen exploded: no model configured" }),
    ),
    intervalMs: 60000,
  });
  await settle();

  buttonByText(harness.root, "Set the Queen a goal").dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  assert.ok(dialog);
  byClass(harness.root, "hive-textarea")[0].value = "Ship the thing";
  buttonByText(harness.root, "Preview plan").dispatch("click");
  await settle();

  assert.ok(byClass(harness.root, "hive-dialog")[0], "dialog must stay open on failure");
  const error = byClass(harness.root, "hive-plan-error")[0];
  assert.ok(error);
  assert.ok(collectText(error).includes("queen exploded: no model configured"));
  const apply = buttonByText(harness.root, "Write tasks");
  assert.equal(apply.disabled, true, "write stays disabled when planning failed");
  dispatchDocument(harness.doc, "keydown", { key: "Escape" });
  assert.equal(byClass(harness.root, "hive-dialog").length, 0, "Escape closes the goal dialog");

  panel.destroy();
});

test("the goal dialog rejects Max tasks values that are not whole numbers of 0 or more", async () => {
  const harness = createHarness();
  const calls = [];
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async (name, body) => {
      calls.push({ name, body });
      return response({ ok: true, code: 0, stdout: "[]", stderr: "" });
    }),
    intervalMs: 60000,
  });
  await settle();

  buttonByText(harness.root, "Set the Queen a goal").dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  byClass(harness.root, "hive-textarea")[0].value = "Ship it";
  const maxCards = byClass(harness.root, "hive-input")[0];
  for (const invalid of ["-1", "1.5", "abc", ""]) {
    maxCards.value = invalid;
    buttonByText(dialog, "Preview plan").dispatch("click");
    await settle();
    assert.equal(calls.length, 0, "invalid Max tasks must not reach the plan action: " + JSON.stringify(invalid));
    assert.ok(
      collectText(dialog).includes("Max tasks must be a whole number of 0 or more (0 = no limit)."),
      "invalid Max tasks must show the validation message: " + JSON.stringify(invalid),
    );
  }

  panel.destroy();
});

test("toolbar Pause drives the paused banner and Resume", async () => {
  const harness = createHarness();
  const calls = [];
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async (name, body) => {
      calls.push({ name, body });
      return response({ ok: true, code: 0, stdout: "", stderr: "" });
    }),
    intervalMs: 60000,
    t: (key) => messages.zh[key] ?? key,
  });
  await settle();

  assert.equal(byClass(harness.root, "hive-badge").length, 0, "free mode must not render a badge");
  const toggleButtons = () => buttons(harness.root).filter((button) => button.textContent === "暂停" || button.textContent === "恢复");
  assert.equal(toggleButtons().length, 1, "running has exactly one Pause/Resume toggle");
  assert.equal(toggleButtons()[0].textContent, "暂停");
  const pause = buttonByText(harness.root, "暂停");
  assert.ok(pause, "Pause should be on the toolbar");
  assert.equal(pause.attributes.title, messages.zh["help.action.freeze"]);
  assert.equal(pause.attributes["aria-label"], messages.zh["help.action.freeze"]);
  pause.dispatch("click");
  await settle();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "mode");
  assert.deepEqual(calls[0].body, { mode: "freeze", reason: "panel" });

  const frozen = createSnapshot();
  frozen.mode = "freeze";
  panel.setSnapshot(frozen);
  assert.equal(byClass(harness.root, "hive-badge").length, 0, "freeze mode uses a banner, not a badge");
  assert.equal(toggleButtons().length, 1, "paused has exactly one Pause/Resume toggle");
  assert.equal(toggleButtons()[0].textContent, "恢复");
  const banner = byClass(harness.root, "hive-freeze-banner")[0];
  assert.ok(banner, "freeze mode should show a warning banner");
  assert.ok(collectText(banner).includes(messages.zh["mode.freeze.banner"]));
  assert.equal(buttons(banner).length, 0, "the status banner has no duplicate Resume button");
  const toolbar = byClass(harness.root, "hive-actions")[0];
  const resumeButtons = buttons(toolbar).filter((button) => button.textContent === "恢复");
  assert.equal(resumeButtons.length, 1, "the toolbar keeps exactly one Pause/Resume toggle");
  const resume = resumeButtons[0];
  assert.equal(resume.attributes.title, messages.zh["help.action.unfreeze"]);
  assert.equal(resume.attributes["aria-label"], messages.zh["help.action.unfreeze"]);

  resume.dispatch("click");
  await settle();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].body, { mode: "free", reason: "panel" });
  assert.equal(byClass(harness.root, "hive-freeze-banner").length, 0);

  panel.destroy();
});

test("the event strip shows all events by default without a collapse control", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.events = Array.from({ length: 6 }, (_, index) => ({
    ts: new Date(Date.UTC(2026, 11, 4, 2, 0, index)).toISOString(),
    kind: "event-" + index,
    task: "t-" + index,
    actor: "w1",
  }));
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  assert.equal(byClass(harness.root, "hive-events-toggle").length, 0);
  assert.equal(byClass(harness.root, "hive-events-caret").length, 0);
  assert.equal(byClass(harness.root, "hive-event").length, 6);
  const text = collectText(byClass(harness.root, "hive-event-list")[0]);
  assert.ok(text.includes("event-5"));
  assert.ok(text.includes("t-5"));
  panel.destroy();
});

test("state chips filter the narrow card list", async () => {
  const harness = createHarness();
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();

  const chips = byClass(harness.root, "hive-stage-chip");
  assert.equal(chips.length, 5);
  for (const chip of chips) {
    assert.ok(chip.attributes.title);
    assert.ok(chip.attributes["aria-label"]);
  }
  const pending = chips.find((chip) => chip.textContent.startsWith("pending"));
  assert.ok(pending, "pending chip should exist");
  pending.dispatch("click");
  const lanes = byClass(harness.root, "hive-lane");
  const pendingLane = lanes.find((lane) => lane.className.includes("hive-lane-pending"));
  const claimedLane = lanes.find((lane) => lane.className.includes("hive-lane-claimed"));
  assert.ok(!pendingLane.className.includes("is-filtered-out"));
  assert.ok(claimedLane.className.includes("is-filtered-out"));
  assert.equal(pending.attributes["aria-pressed"], "true");

  const all = byClass(harness.root, "hive-stage-chip").find((chip) => chip.textContent.startsWith("all"));
  all.dispatch("click");
  assert.ok(!byClass(harness.root, "hive-lane").some((lane) => lane.className.includes("is-filtered-out")));

  panel.destroy();
});

test("an uninitialised repo shows the init card, progress, stdout and queen hint", async () => {
  const harness = createHarness();
  const base = createSnapshot();
  const uninitialised = {
    ...base,
    initialised: false,
    board: [],
    tasks: [],
    stats: null,
    events: [],
  };
  let initialised = false;
  let resolveInit;
  const gate = new Promise((resolve) => { resolveInit = resolve; });
  const calls = [];
  const fetch = async (url, init = {}) => {
    const textUrl = String(url);
    if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
    if (textUrl.endsWith("/snapshot")) {
      return response(
        initialised
          ? { ...base, initialised: true, queen: { active: true, source: "manual", repo: base.repo } }
          : uninitialised,
      );
    }
    if (textUrl.endsWith("/actions/init")) {
      calls.push(JSON.parse(init.body || "{}"));
      return gate;
    }
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, intervalMs: 60000 });
  await settle();

  const frame = byClass(harness.root, "hive")[0];
  assert.ok(frame.className.includes("is-uninitialised"));
  const initCard = byClass(harness.root, "hive-init-card")[0];
  assert.ok(initCard);
  assert.ok(collectText(initCard).includes(base.repo));
  assert.ok(collectText(initCard).includes(messages.en["init.title"]));
  assert.equal(byClass(harness.root, "hive-actions")[0].children.filter((node) => node.tagName === "BUTTON").length, 0);

  const initButton = byClass(harness.root, "hive-init-button")[0];
  assert.equal(initButton.disabled, false);
  initButton.dispatch("click");
  assert.equal(initButton.disabled, true);
  assert.equal(byClass(harness.root, "hive-init-progress")[0].className.includes("is-hidden"), false);

  initialised = true;
  resolveInit(response({ ok: true, code: 0, stdout: "hive init complete", stderr: "" }));
  await settle();

  assert.deepEqual(calls, [{}]);
  assert.equal(frame.className.includes("is-uninitialised"), false);
  const hint = byClass(harness.root, "hive-queen-hint")[0];
  assert.ok(hint.className.includes("is-visible"));
  const hintText = collectText(hint);
  assert.ok(!hintText.includes("/queen off"));
  assert.ok(!hintText.includes(messages.en["queen.dismiss"]));
  assert.ok(hintText.includes("hive init complete"));
  assert.ok(byClass(hint, "hive-queen-text")[0].textContent.includes("input now routes"));
  const dismiss = byClass(hint, "hive-queen-dismiss")[0];
  assert.ok(dismiss, "active queen notice must expose a dismiss control");
  assert.equal(dismiss.textContent, "×");
  assert.equal(dismiss.listeners.size > 0, true);
  assert.ok(byClass(harness.root, "hive-card").length > 0);

  panel.destroy();
});

test("the init button is disabled with a reason in read-only mode", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.initialised = false;
  snapshot.writable = false;
  snapshot.board = [];
  snapshot.tasks = [];
  snapshot.stats = null;
  snapshot.events = [];
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();

  const button = byClass(harness.root, "hive-init-button")[0];
  assert.equal(button.disabled, true);
  assert.equal(button.getAttribute("aria-label"), messages.en["init.readOnlyAria"]);
  assert.ok(collectText(byClass(harness.root, "hive-init-readonly")[0]).includes(messages.en["init.readOnly"]));
  assert.equal(byClass(harness.root, "hive-actions")[0].children.filter((node) => node.tagName === "BUTTON").length, 0);

  panel.destroy();
});

test("init failures stay in the card and show stderr plus stdout", async () => {
  const harness = createHarness();
  const base = createSnapshot();
  const uninitialised = { ...base, initialised: false, board: [], tasks: [], stats: null, events: [] };
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
      if (textUrl.endsWith("/snapshot")) return response(uninitialised);
      if (textUrl.endsWith("/actions/init")) {
        return response({ ok: false, code: 1, stdout: "half-written", stderr: "init exploded" });
      }
      throw new Error("unexpected url: " + textUrl);
    },
    intervalMs: 60000,
  });
  await settle();

  byClass(harness.root, "hive-init-button")[0].dispatch("click");
  await settle();

  const frame = byClass(harness.root, "hive")[0];
  assert.ok(frame.className.includes("is-uninitialised"));
  const error = byClass(harness.root, "hive-init-error")[0];
  assert.ok(collectText(error).includes("init exploded"));
  assert.ok(collectText(byClass(harness.root, "hive-init-output")[0]).includes("half-written"));
  assert.equal(byClass(harness.root, "hive-init-button")[0].disabled, false);

  panel.destroy();
});

test("the supervisor status text has no pause or resume control", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.repo = "/repo/b";
  const fresh = new Date().toISOString();
  const status = {
    repos: [
      { repo: "/repo/a", state: "running", running: 2, lastCheckAt: fresh },
      { repo: "/repo/b", state: "paused", lastCheckAt: fresh },
      { repo: "/repo/c", state: "backoff", lastCheckAt: fresh },
      { repo: "/repo/d", state: "idle", lastCheckAt: fresh },
    ],
  };
  let supervisorActionCalls = 0;
  const fetch = async (url) => {
    const textUrl = String(url);
    if (textUrl.includes("/api/hive-runner")) {
      if (textUrl.includes("op=resume") || textUrl.includes("op=pause")) supervisorActionCalls += 1;
      return response(status);
    }
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl.includes("/actions/")) return response({ ok: true, stdout: "", stderr: "" });
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, supervisorUrl: "/api/hive-runner", intervalMs: 60000 });
  await settle();

  const inline = byClass(harness.root, "hive-supervisor-inline")[0];
  assert.ok(inline);
  assert.ok(collectText(inline).includes("Paused"));
  assert.equal(buttons(inline).length, 0, "the supervisor status text has no pause/resume control");
  const toggles = buttons(harness.root).filter((button) => /^(pause|resume|暂停|恢复)$/i.test(button.textContent));
  assert.equal(toggles.length, 1, "the page has exactly one pause/resume control");
  assert.equal(byClass(harness.root, "hive-supervisor-toggle")[0].textContent, "Pause", "a state string alone does not decide pause/resume; the paused field does");
  assert.equal(supervisorActionCalls, 0, "the status text does not trigger supervisor actions");
  panel.destroy();
});

test("supervisor peers render a node count, tooltip details and offline dots", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.repo = "/repo/nodes";
  const fresh = new Date().toISOString();
  const status = {
    repos: [{ repo: "/repo/nodes", state: "running", running: 1, lastCheckAt: fresh }],
    node: { name: "self", online: true },
    peers: [
      { name: "alpha", online: true, lastHeartbeat: fresh, tasks: 3 },
      { name: "beta", online: false, lastHeartbeat: fresh, tasks: 0 },
    ],
  };
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/hive-runner")) return response(status);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      throw new Error("unexpected url: " + textUrl);
    },
    supervisorUrl: "/api/hive-runner",
    intervalMs: 60000,
  });
  await settle();
  const inline = byClass(harness.root, "hive-supervisor-inline")[0];
  const nodes = byClass(inline, "hive-supervisor-nodes")[0];
  assert.ok(nodes);
  assert.equal(nodes.className.includes("is-hidden"), false);
  assert.ok(collectText(nodes).includes("2 nodes"), "the peer count is visible");
  assert.equal(nodes.attributes.title.split(String.fromCharCode(10)).length, 2, "the tooltip lists every peer on its own line");
  assert.ok(nodes.attributes.title.includes("alpha"));
  assert.ok(nodes.attributes.title.includes("beta"));
  assert.ok(nodes.attributes.title.includes("online"));
  assert.ok(nodes.attributes.title.includes("offline"));
  assert.ok(nodes.attributes.title.includes("last heartbeat"));
  assert.ok(nodes.attributes.title.includes("tasks 3"));
  const dots = byClass(nodes, "hive-supervisor-node-dot");
  assert.equal(dots.length, 2);
  assert.ok(dots[0].className.includes("is-online"));
  assert.ok(dots[1].className.includes("is-offline"), "offline peers use the offline dot style");
  panel.destroy();
});

test("supervisor peers stay hidden when the status has no peer data", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.repo = "/repo/none";
  const status = {
    repos: [{ repo: "/repo/none", state: "running", lastCheckAt: new Date().toISOString() }],
  };
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/hive-runner")) return response(status);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      throw new Error("unexpected url: " + textUrl);
    },
    supervisorUrl: "/api/hive-runner",
    intervalMs: 60000,
  });
  await settle();
  const inline = byClass(harness.root, "hive-supervisor-inline")[0];
  const nodes = byClass(inline, "hive-supervisor-nodes")[0];
  assert.ok(nodes);
  assert.ok(nodes.className.includes("is-hidden"), "no peer data hides the node display");
  assert.equal(collectText(nodes).includes("nodes"), false);
  panel.destroy();
});

test("supervisor auto-pause shows Resume and calls op=resume with the repo", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.repo = "/repo/sup";
  let status = {
    repos: [{
      repo: "/repo/sup",
      state: "backoff",
      paused: false,
      pausedBy: "supervisor",
      running: 0,
      lastCheckAt: new Date().toISOString(),
    }],
  };
  const calls = [];
  const fetch = async (url, init = {}) => {
    const textUrl = String(url);
    if (textUrl.includes("/api/hive-runner")) {
      if (textUrl.includes("op=resume")) {
        calls.push({ url: textUrl, body: JSON.parse(init.body || "{}") });
        status = {
          repos: [{ ...status.repos[0], state: "running", paused: false, pausedBy: "", running: 0 }],
        };
        return response({ ok: true });
      }
      return response(status);
    }
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, supervisorUrl: "/api/hive-runner", intervalMs: 60000 });
  await settle();
  const toggle = byClass(harness.root, "hive-supervisor-toggle")[0];
  assert.ok(toggle, "the rightmost control is the supervisor toggle");
  assert.equal(toggle.textContent, "Resume", "pausedBy=supervisor is paused even when state is backoff");
  toggle.dispatch("click");
  await settle();
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.includes("op=resume"));
  assert.deepEqual(calls[0].body, { repo: "/repo/sup" });
  const updated = byClass(harness.root, "hive-supervisor-toggle")[0];
  assert.equal(updated.textContent, "Pause", "a successful resume updates the toggle");
  panel.destroy();
});

test("a manual supervisor pause also shows Resume", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.repo = "/repo/manual";
  const status = {
    repos: [{ repo: "/repo/manual", state: "paused", paused: true, pausedBy: "manual", running: 0, lastCheckAt: new Date().toISOString() }],
  };
  const fetch = async (url) => {
    const textUrl = String(url);
    if (textUrl.includes("/api/hive-runner")) return response(status);
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, supervisorUrl: "/api/hive-runner", intervalMs: 60000 });
  await settle();
  const toggle = byClass(harness.root, "hive-supervisor-toggle")[0];
  assert.ok(toggle);
  assert.equal(toggle.textContent, "Resume", "a manual pause uses the same Resume control");
  panel.destroy();
});

test("a failed supervisor resume shows the host reason", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.repo = "/repo/sup";
  const status = {
    repos: [{
      repo: "/repo/sup",
      state: "paused",
      paused: true,
      pausedBy: "supervisor",
      running: 0,
      lastCheckAt: new Date().toISOString(),
    }],
  };
  const fetch = async (url) => {
    const textUrl = String(url);
    if (textUrl.includes("/api/hive-runner")) {
      if (textUrl.includes("op=resume")) return response({ ok: false, message: "repo is locked" }, 409);
      return response(status);
    }
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, supervisorUrl: "/api/hive-runner", intervalMs: 60000 });
  await settle();
  byClass(harness.root, "hive-supervisor-toggle")[0].dispatch("click");
  await settle();
  const toast = byClass(harness.root, "hive-toast")[0];
  assert.ok(toast, "a failed resume surfaces a toast");
  assert.ok(collectText(toast).includes("repo is locked"), "the host reason is readable");
  panel.destroy();
});

test("a missing supervisor status hides the strip silently", async () => {
  const harness = createHarness();
  const errors = [];
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/hive-runner")) throw new Error("supervisor offline");
      if (textUrl.endsWith("/snapshot")) return response(createSnapshot());
      if (textUrl.includes("/actions/")) return response({ ok: true, stdout: "", stderr: "" });
      throw new Error("unexpected url: " + textUrl);
    },
    intervalMs: 60000,
    onError: (error) => errors.push(error),
  });
  await settle();

  const inline = byClass(harness.root, "hive-supervisor-inline")[0];
  assert.equal(inline.className.includes("is-hidden"), false);
  assert.ok(collectText(inline).includes("Unresponsive"));
  assert.equal(byClass(inline, "is-unresponsive").length, 1);
  assert.equal(byClass(harness.root, "hive-supervisor").length, 0);
  const gear = byClass(harness.root, "hive-settings-trigger")[0];
  assert.ok(gear);
  assert.ok(!gear.className.includes("is-hidden"));
  assert.equal(errors.length, 0);

  panel.destroy();
});

test("a repo change resets the drawer, event expansion and state filter", async () => {
  const harness = createHarness();
  const snapshotA = createSnapshot();
  snapshotA.events = Array.from({ length: 5 }, (_, index) => ({
    ts: new Date(Date.UTC(2026, 11, 4, 3, 0, index)).toISOString(),
    kind: "event-" + index,
    task: "t-" + index,
    actor: "w1",
  }));
  const snapshotB = createSnapshot();
  snapshotB.repo = "/tmp/hive-other";
  snapshotB.events = Array.from({ length: 5 }, (_, index) => ({
    ts: new Date(Date.UTC(2026, 11, 4, 4, 0, index)).toISOString(),
    kind: "other-" + index,
    task: "u-" + index,
    actor: "w2",
  }));
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshotA, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();

  byClass(harness.root, "hive-card")[0].dispatch("click");
  assert.ok(byClass(harness.root, "hive-drawer").length > 0);
  const pendingChip = byClass(harness.root, "hive-stage-chip").find((chip) => chip.textContent.startsWith("pending"));
  pendingChip.dispatch("click");
  assert.equal(byClass(harness.root, "hive-event").length, 5);

  panel.setSnapshot(snapshotB);

  assert.equal(byClass(harness.root, "hive-drawer").length, 0);
  assert.equal(byClass(harness.root, "hive-event").length, 5);
  const chips = byClass(harness.root, "hive-stage-chip");
  const all = chips.find((chip) => chip.textContent.startsWith("all"));
  assert.ok(all.className.includes("is-active"));
  assert.ok(!byClass(harness.root, "hive-lane").some((lane) => lane.className.includes("is-filtered-out")));

  panel.destroy();
});

test("an uninitialised snapshot renders an enabled init button", async () => {
  const harness = createHarness();
  const snapshot = {
    at: "2026-12-04T03:00:00.000Z",
    repo: "/tmp/hive-uninit",
    initialised: false,
    mode: { mode: "free" },
    board: [],
    tasks: [],
    stats: null,
    events: [],
    writable: true,
  };
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();

  const button = byClass(harness.root, "hive-init-button")[0];
  assert.ok(button, "uninitialised snapshots must render the init button");
  assert.equal(button.disabled, false);
  assert.ok(collectText(byClass(harness.root, "hive-init-card")[0]).includes("/tmp/hive-uninit"));
  const frame = byClass(harness.root, "hive")[0];
  assert.ok(frame.className.includes("is-uninitialised"));

  panel.destroy();
});

test("an initialised snapshot with tasks renders the board", async () => {
  const harness = createHarness();
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();

  const frame = byClass(harness.root, "hive")[0];
  assert.equal(frame.className.includes("is-uninitialised"), false);
  assert.ok(byClass(harness.root, "hive-board").length > 0);
  assert.ok(byClass(harness.root, "hive-card").length > 0);
  assert.ok(collectText(byClass(harness.root, "hive-board")[0]).includes("First task"));

  panel.destroy();
});

test("init uses the DSH actionsUrl {name} template", async () => {
  const harness = createHarness();
  const snapshot = {
    at: "2026-12-04T03:00:00.000Z",
    repo: "/tmp/hive-uninit",
    initialised: false,
    mode: { mode: "free" },
    board: [],
    tasks: [],
    stats: null,
    events: [],
    writable: true,
  };
  let initUrl = "";
  const fetch = async (url, init = {}) => {
    const textUrl = String(url);
    if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl.includes("op=action&name=init")) {
      initUrl = textUrl;
      return response({ ok: true, code: 0, stdout: "", stderr: "" });
    }
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, {
    fetch,
    actionsUrl: "/api/hive?op=action&name={name}&sessionId=s-1",
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-init-button")[0].dispatch("click");
  await settle();

  assert.equal(initUrl, "/api/hive?op=action&name=init&sessionId=s-1");
  panel.destroy();
});

test("a non-200 supervisor response hides the strip silently", async () => {
  const harness = createHarness();
  const errors = [];
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/hive-runner")) return response({ error: "nope" }, 500);
      if (textUrl.endsWith("/snapshot")) return response(createSnapshot());
      throw new Error("unexpected url: " + textUrl);
    },
    intervalMs: 60000,
    onError: (error) => errors.push(error),
  });
  await settle();

  const inline = byClass(harness.root, "hive-supervisor-inline")[0];
  assert.equal(inline.className.includes("is-hidden"), false);
  assert.ok(collectText(inline).includes("Unresponsive"));
  assert.equal(byClass(inline, "is-unresponsive").length, 1);
  assert.equal(byClass(harness.root, "hive-supervisor").length, 0);
  const gear = byClass(harness.root, "hive-settings-trigger")[0];
  assert.ok(gear);
  assert.ok(!gear.className.includes("is-hidden"));
  assert.equal(errors.length, 0);
  panel.destroy();
});

test("agent concurrency settings edit per-role limits and save through op=limits", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.repo = "/repo/a";
  let limitsUrl = "";
  let limitsBody = null;
  let statusFetches = 0;
  const status = {
    repos: [
      {
        repo: "/repo/a",
        state: "running",
        running: 1,
        roles: [
          { role: "coder", limit: 3, inFlight: 2, queued: 4 },
          { role: "reviewer", limit: null, inFlight: 0, queued: 1 },
        ],
      },
    ],
  };
  const fetch = async (url, init = {}) => {
    const textUrl = String(url);
    if (textUrl.includes("/api/hive-runner")) {
      if (textUrl.includes("op=limits")) {
        limitsUrl = textUrl;
        limitsBody = JSON.parse(init.body || "{}");
        return response({ ok: true });
      }
      statusFetches += 1;
      return response(status);
    }
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl.includes("/actions/")) return response({ ok: true, stdout: "", stderr: "" });
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, supervisorUrl: "/api/hive-runner", intervalMs: 60000 });
  await settle();

  const gear = byClass(harness.root, "hive-settings-trigger")[0];
  assert.ok(gear, "the settings gear is always available");
  gear.dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  assert.ok(dialog, "settings gear should open the settings panel");
  assert.ok(!dialog.className.includes("is-hidden"));
  assert.ok(collectText(dialog).includes("Settings"));
  assert.ok(collectText(dialog).includes("Add role"));
  assert.equal(byClass(harness.root, "hive-settings-role-adapter")[0].value, "dsh");
  const roleName = byClass(harness.root, "hive-settings-role-name")[0];
  assert.equal(roleName.attributes.placeholder, messages.en["settings.roleNameExample"]);
  const roleHints = byClass(dialog, "hive-field-hint").map((node) => node.textContent);
  assert.equal(roleHints.filter((text) => text === messages.en["settings.roleNameHint"]).length, 1);
  const description = byClass(harness.root, "hive-settings-role-description-input")[0];
  assert.equal(description.tagName, "TEXTAREA");
  assert.equal(description.attributes.maxlength, "2000");
  assert.ok(roleHints.some((text) => text.includes(messages.en["settings.roleDescriptionHint"])));
  const inputs = byClass(harness.root, "hive-limits-input");
  assert.equal(inputs.length, 3, "roles used by tasks are merged into the settings list");
  assert.deepEqual(inputs.map((input) => input.value), ["3", "", ""], "unknown limits stay empty instead of a hardcoded default");
  const dialogText = collectText(dialog);
  for (const expected of ["coder", "reviewer", "tester", "2", "4", "Config", "Default"]) {
    assert.ok(dialogText.includes(expected), "settings panel is missing " + expected);
  }
  const roleActions = byClass(dialog, "hive-settings-role-actions")[0];
  assert.ok(roleActions, "the add-role form has its own action row");
  assert.equal(roleActions.children.length, 1);
  assert.ok(roleActions.children[0].className.includes("hive-settings-add-role"));
  assert.ok(roleActions.children[0].className.includes("hive-settings-secondary"));
  const limitsActions = byClass(dialog, "hive-settings-limits-actions")[0];
  assert.ok(limitsActions, "the limits form has its own action row");
  assert.equal(limitsActions.children.length, 1);
  assert.ok(limitsActions.children[0].className.includes("hive-settings-save"));
  assert.ok(limitsActions.children[0].className.includes("hive-settings-primary"));
  assert.equal(byClass(dialog, "hive-settings-actions").length, 0, "forms must not share one footer bar");
  assert.equal(byClass(dialog, "hive-dialog-foot").length, 0, "the settings dialog has no shared footer");

  inputs[0].value = "7";
  buttonByText(dialog, "Save limits").dispatch("click");
  await settle();

  assert.equal(limitsUrl, "/api/hive-runner?op=limits");
  assert.deepEqual(limitsBody, { repo: "/repo/a", roleLimits: { coder: 7 } }, "only the changed role is submitted");
  assert.equal(byClass(harness.root, "hive-dialog").length, 0);
  assert.ok(collectText(harness.root).includes("Agent concurrency saved."));
  assert.ok(statusFetches >= 2);

  panel.destroy();
});

test("settings stay reachable while read-only but disable writes", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.repo = "/repo/a";
  snapshot.writable = false;
  const status = {
    repos: [{ repo: "/repo/a", state: "running", running: 1, roles: [{ role: "coder", limit: 3 }] }],
  };
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/hive-runner")) return response(status);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("/actions/")) return response({ ok: true, stdout: "", stderr: "" });
      throw new Error("unexpected url: " + textUrl);
    },
    intervalMs: 60000,
  });
  await settle();

  const gear = byClass(harness.root, "hive-settings-trigger")[0];
  assert.ok(gear);
  assert.ok(!gear.className.includes("is-hidden"));
  gear.dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  assert.ok(collectText(dialog).includes("Read-only"));
  assert.equal(byClass(harness.root, "hive-limits-input")[0].disabled, true);
  assert.equal(byClass(harness.root, "hive-settings-role-name")[0].disabled, true);
  assert.equal(byClass(harness.root, "hive-settings-role-description-input")[0].disabled, true);
  assert.equal(byClass(harness.root, "hive-settings-add-role")[0].disabled, true);
  assert.equal(buttonByText(dialog, "Save limits").disabled, true);

  panel.destroy();
});

test("opening and closing limits never writes; only a changed save posts once", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.repo = "/repo/a";
  const status = {
    repos: [{ repo: "/repo/a", state: "running", roles: [{ role: "coder", limit: 3 }, { role: "reviewer", limit: 2 }] }],
  };
  const calls = [];
  const panel = mount(harness.root, {
    fetch: async (url, init = {}) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/hive-runner")) {
        if (textUrl.includes("op=limits")) {
          calls.push(JSON.parse(init.body || "{}"));
          return response({ ok: true });
        }
        return response(status);
      }
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      throw new Error("unexpected url: " + textUrl);
    },
    supervisorUrl: "/api/hive-runner",
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  await settle();
  assert.equal(calls.length, 0, "opening settings does not save");
  byClass(harness.root, "hive-dialog-close")[0].dispatch("click");
  await settle();
  assert.equal(calls.length, 0, "closing settings does not save");

  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  buttonByText(dialog, "Save limits").dispatch("click");
  await settle();
  assert.equal(calls.length, 0, "save without changes does not write");
  const inputs = byClass(harness.root, "hive-limits-input");
  inputs[0].value = "20";
  buttonByText(dialog, "Save limits").dispatch("click");
  await settle();
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], { repo: "/repo/a", roleLimits: { coder: 20 } });
  panel.destroy();
});
test("agent concurrency settings reject limits outside 0-999 without posting", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.repo = "/repo/a";
  let posted = null;
  const fetch = async (url, init = {}) => {
    const textUrl = String(url);
    if (textUrl.includes("/api/hive-runner")) {
      if (textUrl.includes("op=limits")) {
        posted = JSON.parse(init.body || "{}");
        return response({ ok: true });
      }
      return response({
        repos: [{ repo: "/repo/a", state: "running", roles: [{ role: "coder", limit: 3 }] }],
      });
    }
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl.includes("/actions/")) return response({ ok: true, stdout: "", stderr: "" });
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, intervalMs: 60000 });
  await settle();
  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  byClass(harness.root, "hive-limits-input")[0].value = "1000";
  buttonByText(dialog, "Save limits").dispatch("click");
  await settle();

  assert.equal(posted, null);
  assert.ok(collectText(dialog).includes("Every limit must be an integer from 0 to 999."));
  assert.equal(byClass(harness.root, "hive-dialog").length, 1);

  panel.destroy();
});

test("a stale overlay style tag is refreshed on mount", async () => {
  const harness = createHarness();
  const stale = harness.doc.createElement("style");
  stale.setAttribute("data-hive-panel-overlays", "");
  stale.textContent = ".hive { color: red; }";
  harness.doc.head.appendChild(stale);
  harness.doc.__hivePanelOverlayStyles = true;

  const snapshot = createSnapshot();
  snapshot.initialised = false;
  snapshot.board = [];
  snapshot.tasks = [];
  snapshot.stats = null;
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();

  assert.ok(byClass(harness.root, "hive-init-button").length > 0);
  assert.ok(stale.textContent.includes(".hive-init-pane"));
  assert.ok(stale.textContent.includes(".hive-queen-dismiss"));
  assert.ok(stale.textContent.includes(".hive-queen-body"));
  assert.equal(harness.doc.head.children.filter((child) => child.tagName === "STYLE").length, 1);
  panel.destroy();
});

test("oldestPending objects render elapsed time and a monospace id", async () => {
  const harness = createHarness();
  const locale = createLocale();
  const snapshot = createSnapshot();
  const withAge = (milliseconds, id) => ({
    ...snapshot,
    stats: {
      ...snapshot.stats,
      oldestPending: { id, createdAt: new Date(Date.now() - milliseconds).toISOString() },
    },
  });
  const panel = mount(harness.root, {
    fetch: snapshotFetch(withAge(3 * 60 * 1000 + 4000, "card-42"), async () =>
      response({ ok: true, stdout: "", stderr: "" }),
    ),
    intervalMs: 60000,
    t: locale.t,
    subscribeLocale: locale.subscribeLocale,
  });
  await settle();

  const oldest = byClass(harness.root, "hive-oldest")[0];
  assert.ok(oldest, "oldest pending must render when the stats object is present");
  assert.ok(byClass(oldest, "hive-oldest-label")[0].textContent.includes("oldest 3 min"));
  assert.equal(byClass(oldest, "hive-oldest-id").length, 0);
  assert.ok(!collectText(byClass(harness.root, "hive-bar")[0]).includes("card-42"), "the bar never shows a task id");
  assert.ok(!String(oldest.attributes.title || "").includes("card-42"));
  assert.ok(!collectText(harness.root).includes("[object Object]"));

  panel.setSnapshot(withAge(2 * 3600 * 1000 + 4000, "card-2h"));
  assert.ok(byClass(harness.root, "hive-oldest-label")[0].textContent.includes("oldest 2 hr"));

  panel.setSnapshot(withAge(3 * 24 * 3600 * 1000 + 4000, "card-3d"));
  assert.ok(byClass(harness.root, "hive-oldest-label")[0].textContent.includes("oldest 3 days"));

  locale.set("zh");
  assert.ok(byClass(harness.root, "hive-oldest-label")[0].textContent.includes("最久待办 3 天"));

  panel.setSnapshot({ ...snapshot, stats: { ...snapshot.stats, oldestPending: null } });
  assert.equal(byClass(harness.root, "hive-oldest").length, 0);

  panel.destroy();
});

test("queen snapshots show the active header badge and dismiss control", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.queen = { active: true, source: "auto", repo: snapshot.repo };
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();

  const badge = byClass(harness.root, "hive-queen-badge")[0];
  assert.ok(badge);
  assert.ok(!badge.className.includes("is-hidden"));
  assert.ok(badge.className.includes("is-active"));
  assert.equal(badge.textContent, "Queen active");
  assert.ok(badge.attributes.title.includes("auto"));
  const hint = byClass(harness.root, "hive-queen-hint")[0];
  assert.ok(hint.className.includes("is-visible"));
  assert.ok(!hint.className.includes("is-offer"));
  assert.ok(byClass(hint, "hive-queen-offer")[0].className.includes("is-hidden"));
  const hintText = collectText(hint);
  assert.ok(!hintText.includes("/queen off"));
  assert.ok(!hintText.includes("Exit from the chat window"));
  const dismiss = byClass(hint, "hive-queen-dismiss")[0];
  assert.ok(!dismiss.className.includes("is-hidden"));
  assert.equal(dismiss.textContent, "×");

  panel.destroy();
});

test("an inactive queen offers takeover even when the panel is read-only", async () => {
  const harness = createHarness();
  const base = createSnapshot();
  let snapshot = { ...base, writable: false, queen: { active: false, source: null, repo: base.repo } };
  let actionUrl = "";
  let actionBody = null;
  const fetch = async (url, init = {}) => {
    const textUrl = String(url);
    if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
    if (textUrl.includes("name=queen-on")) {
      actionUrl = textUrl;
      actionBody = JSON.parse(init.body || "{}");
      snapshot = {
        ...snapshot,
        queen: { active: true, source: "manual", repo: base.repo },
      };
      return response({ ok: true, code: 0, stdout: "", stderr: "" });
    }
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, {
    fetch,
    actionsUrl: "/api/hive?op=action&name={name}&sessionId=s1",
    intervalMs: 60000,
  });
  await settle();

  const badge = byClass(harness.root, "hive-queen-badge")[0];
  assert.ok(badge.className.includes("is-inactive"));
  assert.equal(badge.textContent, "Queen not active");
  const hint = byClass(harness.root, "hive-queen-hint")[0];
  assert.ok(hint.className.includes("is-visible"));
  assert.ok(hint.className.includes("is-offer"));
  const offer = byClass(hint, "hive-queen-offer")[0];
  assert.ok(!offer.className.includes("is-hidden"));
  assert.ok(byClass(hint, "hive-queen-dismiss")[0].className.includes("is-hidden"));
  const takeover = byClass(hint, "hive-queen-takeover")[0];
  assert.equal(takeover.textContent, "Let the Queen take over");
  assert.equal(takeover.disabled, false);

  takeover.dispatch("click");
  await settle();

  assert.equal(actionUrl, "/api/hive?op=action&name=queen-on&sessionId=s1");
  assert.deepEqual(actionBody, {});
  const activeBadge = byClass(harness.root, "hive-queen-badge")[0];
  assert.ok(activeBadge.className.includes("is-active"));
  assert.ok(activeBadge.attributes.title.includes("manual"));
  assert.ok(byClass(harness.root, "hive-queen-hint")[0].className.includes("is-visible"));
  assert.ok(byClass(harness.root, "hive-queen-offer")[0].className.includes("is-hidden"));

  panel.destroy();
});

test("uninitialised repos hide queen status and takeover", async () => {
  const harness = createHarness();
  const base = createSnapshot();
  const snapshot = {
    ...base,
    initialised: false,
    board: [],
    tasks: [],
    stats: null,
    events: [],
    queen: { active: false, source: null, repo: base.repo },
  };
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();

  assert.ok(byClass(harness.root, "hive-queen-badge")[0].className.includes("is-hidden"));
  assert.ok(!byClass(harness.root, "hive-queen-hint")[0].className.includes("is-visible"));
  assert.ok(byClass(harness.root, "hive-queen-offer")[0].className.includes("is-hidden"));

  panel.destroy();
});

test("dismissing the queen notice persists per repository", async () => {
  const harness = createHarness();
  const snapshotA = createSnapshot();
  snapshotA.repo = "/repo/a";
  snapshotA.queen = { active: true, source: "auto", repo: "/repo/a" };
  const snapshotB = createSnapshot();
  snapshotB.repo = "/repo/b";
  snapshotB.queen = { active: true, source: "manual", repo: "/repo/b" };
  const fetch = async (url) => {
    const textUrl = String(url);
    if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
    if (textUrl.endsWith("/snapshot")) return response(snapshotA);
    throw new Error("unexpected url: " + textUrl);
  };
  const first = mount(harness.root, { fetch, intervalMs: 60000 });
  await settle();
  const hint = byClass(harness.root, "hive-queen-hint")[0];
  assert.ok(hint.className.includes("is-visible"));
  const dismiss = byClass(hint, "hive-queen-dismiss")[0];
  assert.equal(dismiss.attributes.title, messages.en["queen.dismissAria"]);
  assert.equal(dismiss.attributes["aria-label"], messages.en["queen.dismissAria"]);
  dismiss.dispatch("click");
  assert.ok(!hint.className.includes("is-visible"));
  assert.ok(byClass(harness.root, "hive-queen-badge")[0].className.includes("is-active"));
  assert.equal(harness.view.localStorage.getItem("hive.queenNoticeDismissed=/repo/a"), "1");
  assert.equal(harness.view.localStorage.getItem("hive.queenNoticeDismissed"), "/repo/a");
  first.destroy();

  const second = mount(harness.root, { fetch, intervalMs: 60000 });
  await settle();
  assert.ok(!byClass(harness.root, "hive-queen-hint")[0].className.includes("is-visible"));

  second.setSnapshot(snapshotB);
  assert.ok(byClass(harness.root, "hive-queen-hint")[0].className.includes("is-visible"));
  assert.ok(byClass(harness.root, "hive-queen-dismiss")[0].className.includes("is-hidden") === false);
  second.destroy();
});

test("settings documents queen exit and notice dismissal", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.queen = { active: true, source: "auto", repo: snapshot.repo };
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  const text = collectText(dialog);
  assert.ok(text.includes("Queen mode"));
  assert.ok(text.includes("Type"));
  assert.ok(text.includes("in the chat box to leave Queen mode"));
  assert.ok(text.includes("normal coding mode"));
  assert.equal(byClass(dialog, "hive-queen-command")[0].textContent, "/queen off");
  assert.ok(!text.includes("does not change Queen mode"), "the settings description only explains /queen off");
  panel.destroy();
});
test("the header inlines supervisor state and keeps the gear after the menu", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.repo = "/repo/a";
  const status = { repos: [{ repo: "/repo/a", state: "running", running: 2, lastCheckAt: new Date().toISOString() }] };
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/hive-runner")) return response(status);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("/actions/")) return response({ ok: true, stdout: "", stderr: "" });
      throw new Error("unexpected url: " + textUrl);
    },
    intervalMs: 60000,
  });
  await settle();

  assert.equal(byClass(harness.root, "hive-time").length, 0);
  assert.equal(byClass(harness.root, "hive-supervisor").length, 0);
  const inline = byClass(harness.root, "hive-supervisor-inline")[0];
  assert.ok(!inline.className.includes("is-hidden"));
  assert.ok(collectText(inline).includes("Normal"));
  assert.equal(byClass(inline, "is-normal").length, 1);
  const group = byClass(harness.root, "hive-action-group")[0];
  assert.ok(group.children[group.children.length - 1].className.includes("hive-settings-trigger"));
  assert.equal(byClass(harness.root, "hive-menu-trigger").length, 0);
  const gear = byClass(harness.root, "hive-settings-trigger")[0];
  assert.ok(gear.className.includes("hive-icon-button"));
  assert.equal(gear.children[0].tagName, "SVG");
  assert.equal(gear.children[0].attributes.width, "16");
  assert.equal(gear.children[0].attributes.height, "16");
  assert.equal(gear.children[0].attributes["stroke-width"], "1.75");

  panel.destroy();
});

test("settings roles-add calls roles-add and refreshes roles and limits", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.repo = "/repo/a";
  snapshot.roles = {
    list: [{ name: "coder", adapter: "dsh", model: null, prompt: null, promptExists: true, limit: 3 }],
    limits: { coder: 3 },
    error: null,
  };
  let status = {
    repos: [{ repo: "/repo/a", state: "running", roles: [{ role: "coder", limit: 3, inFlight: 2, queued: 4 }] }],
  };
  let actionUrl = "";
  let actionBody = null;
  const fetch = async (url, init = {}) => {
    const textUrl = String(url);
    if (textUrl.includes("/api/hive-runner")) return response(status);
    if (textUrl.includes("name=roles-add")) {
      actionUrl = textUrl;
      actionBody = JSON.parse(init.body || "{}");
      snapshot.roles = {
        list: [
          { name: "coder", adapter: "dsh", model: null, prompt: null, promptExists: true, limit: 3 },
          { name: "reviewer", adapter: "claude", model: "claude-x", prompt: null, promptExists: true, limit: 5 },
        ],
        limits: { coder: 3, reviewer: 5 },
        error: null,
      };
      status = {
        repos: [{
          repo: "/repo/a",
          state: "running",
          roles: [
            { role: "coder", limit: 3, inFlight: 2, queued: 4 },
            { role: "reviewer", limit: 5, inFlight: 0, queued: 0 },
          ],
        }],
      };
      return response({ ok: true, code: 0, stdout: "added role reviewer", stderr: "" });
    }
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl.includes("/actions/")) return response({ ok: true, stdout: "", stderr: "" });
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, {
    fetch,
    actionsUrl: "/api/hive?op=action&name={name}&sessionId=s1",
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  let dialog = byClass(harness.root, "hive-dialog")[0];
  byClass(dialog, "hive-settings-tab")[1].dispatch("click");
  byClass(harness.root, "hive-settings-role-name")[0].value = "reviewer";
  byClass(harness.root, "hive-settings-role-adapter")[0].value = "claude";
  byClass(harness.root, "hive-settings-role-model")[0].value = "claude-x";
  byClass(harness.root, "hive-settings-role-description-input")[0].value = "Reviews pull requests";
  byClass(dialog, "hive-settings-add-role")[0].dispatch("click");
  await settle();

  assert.equal(actionUrl, "/api/hive?op=action&name=roles-add&sessionId=s1");
  assert.deepEqual(actionBody, {
    name: "reviewer",
    adapter: "claude",
    description: "Reviews pull requests",
    model: "claude-x",
  });
  dialog = byClass(harness.root, "hive-dialog")[0];
  assert.ok(dialog, "settings should reopen after adding a role");
  assert.ok(collectText(dialog).includes("reviewer"));
  assert.deepEqual(
    byClass(harness.root, "hive-limits-input").map((input) => input.value),
    ["3", "5", ""],
  );

  panel.destroy();
});

test("settings roles-add failure shows the stderr summary", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.repo = "/repo/a";
  snapshot.roles = {
    list: [{ name: "coder", adapter: "dsh", model: null, prompt: null, promptExists: true, limit: 3 }],
    limits: { coder: 3 },
    error: null,
  };
  const status = {
    repos: [{ repo: "/repo/a", state: "running", roles: [{ role: "coder", limit: 3 }] }],
  };
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/hive-runner")) return response(status);
      if (textUrl.includes("name=roles-add")) {
        return response({ ok: false, code: 2, stdout: "", stderr: "hive roles: write failed" }, 400);
      }
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("/actions/")) return response({ ok: true, stdout: "", stderr: "" });
      throw new Error("unexpected url: " + textUrl);
    },
    actionsUrl: "/api/hive?op=action&name={name}&sessionId=s1",
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  byClass(harness.root, "hive-settings-role-name")[0].value = "reviewer";
  byClass(dialog, "hive-settings-add-role")[0].dispatch("click");
  await settle();

  assert.ok(collectText(dialog).includes("write failed"));
  assert.equal(byClass(harness.root, "hive-dialog").length, 1);

  panel.destroy();
});

test("roles-add rejects descriptions over 2000 characters", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.repo = "/repo/a";
  snapshot.roles = {
    list: [{ name: "coder", adapter: "dsh", model: null, prompt: null, promptExists: true, limit: 3 }],
    limits: { coder: 3 },
    error: null,
  };
  const status = {
    repos: [{ repo: "/repo/a", state: "running", roles: [{ role: "coder", limit: 3 }] }],
  };
  let posted = false;
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/hive-runner")) return response(status);
      if (textUrl.includes("name=roles-add")) {
        posted = true;
        return response({ ok: true, code: 0, stdout: "", stderr: "" });
      }
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("/actions/")) return response({ ok: true, stdout: "", stderr: "" });
      throw new Error("unexpected url: " + textUrl);
    },
    actionsUrl: "/api/hive?op=action&name={name}&sessionId=s1",
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  byClass(harness.root, "hive-settings-role-name")[0].value = "reviewer";
  byClass(harness.root, "hive-settings-role-description-input")[0].value = "x".repeat(2001);
  byClass(dialog, "hive-settings-add-role")[0].dispatch("click");
  await settle();

  assert.equal(posted, false);
  assert.ok(collectText(dialog).includes("Responsibilities must be at most 2000 characters."));
  assert.equal(byClass(harness.root, "hive-dialog").length, 1);

  panel.destroy();
});

test("New task opens a real form instead of window.prompt", async () => {
  const harness = createHarness();
  let promptCalls = 0;
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
    prompt: () => {
      promptCalls += 1;
      return null;
    },
  });
  await settle();

  buttonByText(harness.root, "New task").dispatch("click");
  await settle();
  const dialog = byClass(harness.root, "hive-add-dialog")[0];
  assert.ok(dialog, "New task should open a dialog");
  assert.equal(dialog.attributes.role, "dialog");
  assert.equal(dialog.attributes["aria-modal"], "true");
  assert.ok(byClass(harness.root, "hive-add-title")[0]);
  assert.ok(byClass(harness.root, "hive-add-role")[0]);
  const scope = byClass(harness.root, "hive-add-scope")[0];
  assert.equal(scope.attributes.placeholder, "src/auth.ts, docs/");
  assert.ok(byClass(harness.root, "hive-add-after")[0]);
  assert.ok(byClass(harness.root, "hive-add-acceptance")[0]);
  assert.equal(promptCalls, 0, "the panel must not use window.prompt");

  byClass(harness.root, "hive-dialog-close")[0].dispatch("click");
  await settle();
  assert.equal(byClass(harness.root, "hive-add-dialog").length, 0);
  panel.destroy();
});

test("New task submits add with every field and refreshes", async () => {
  const harness = createHarness();
  let actionUrl = "";
  let actionBody = null;
  let snapshots = 0;
  const panel = mount(harness.root, {
    fetch: async (url, init = {}) => {
      const textUrl = String(url);
      if (textUrl.endsWith("/snapshot")) {
        snapshots += 1;
        return response(createSnapshot());
      }
      if (textUrl.includes("name=add")) {
        actionUrl = textUrl;
        actionBody = JSON.parse(init.body || "{}");
        return response({ ok: true, code: 0, stdout: "added", stderr: "" });
      }
      throw new Error("unexpected url: " + textUrl);
    },
    actionsUrl: "/api/hive?op=action&name={name}&sessionId=s1",
    intervalMs: 60000,
  });
  await settle();
  const before = snapshots;

  buttonByText(harness.root, "New task").dispatch("click");
  const dialog = byClass(harness.root, "hive-add-dialog")[0];
  byClass(harness.root, "hive-add-title")[0].value = "Write docs";
  byClass(harness.root, "hive-add-role")[0].value = "writer";
  byClass(harness.root, "hive-add-scope")[0].value = "docs/a.md, docs/b.md";
  byClass(harness.root, "hive-add-after")[0].value = "t-1";
  byClass(harness.root, "hive-add-acceptance")[0].value = "Docs build passes";
  buttonByText(dialog, "Add task").dispatch("click");
  await settle();

  assert.equal(actionUrl, "/api/hive?op=action&name=add&sessionId=s1");
  assert.deepEqual(actionBody, {
    title: "Write docs",
    role: "writer",
    scope: ["docs/a.md", "docs/b.md"],
    after: ["t-1"],
    acceptance: "Docs build passes",
  });
  assert.ok(snapshots > before, "a successful add must refresh the snapshot");
  assert.equal(byClass(harness.root, "hive-add-dialog").length, 0);
  panel.destroy();
});

test("card details open in a centered modal and close with Esc, mask or focus return", async () => {
  const harness = createHarness();
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();

  const card = byClass(harness.root, "hive-card")[0];
  card.dispatch("click");
  await settle();
  const dialog = byClass(harness.root, "hive-card-dialog")[0];
  assert.ok(dialog, "card details should open in a modal");
  assert.equal(dialog.attributes.role, "dialog");
  assert.equal(dialog.attributes["aria-modal"], "true");
  assert.equal(byClass(harness.root, "hive-dialog-title")[0].textContent, "First task");
  const subline = byClass(harness.root, "hive-card-subline")[0].textContent;
  for (const expected of ["t-1", "coder", "pending"]) {
    assert.ok(subline.includes(expected), "card subline is missing " + expected);
  }
  assert.equal(subline.includes("/tmp/hive-usability"), false, "the subline never repeats the repo path");
  assert.equal(byClass(harness.root, "hive-card-run").length, 0, "pending cards do not render an execution section");
  assert.equal(byClass(harness.root, "hive-card-json").length, 0, "the raw JSON block is gone");
  const actionButtons = buttons(dialog).filter((button) => button.className.includes("hive-btn"));
  assert.ok(actionButtons.some((button) => button.textContent === "claim"));
  assert.ok(actionButtons.some((button) => button.className.includes("hive-btn-danger")));
  const close = byClass(harness.root, "hive-dialog-close")[0];
  assert.equal(harness.doc.activeElement, close, "focus starts on the close button");

  close.dispatch("click");
  await settle();
  assert.equal(byClass(harness.root, "hive-card-dialog").length, 0);
  assert.equal(harness.doc.activeElement, card, "focus returns to the triggering card");

  card.dispatch("click");
  await settle();
  dispatchDocument(harness.doc, "keydown", { key: "Escape" });
  assert.equal(byClass(harness.root, "hive-card-dialog").length, 0);
  assert.equal(harness.doc.activeElement, card, "Escape returns focus to the card");

  card.dispatch("click");
  await settle();
  dialog.dispatch("click", { target: dialog });
  assert.equal(byClass(harness.root, "hive-card-dialog").length, 0);
  assert.equal(harness.doc.activeElement, card, "mask click returns focus to the card");

  panel.destroy();
});

test("a card with a last run shows status, agent, times, short commit and the output", async () => {
  const harness = createHarness();
  let copied = "";
  harness.view.navigator = {
    clipboard: {
      writeText(text) {
        copied = String(text);
        return Promise.resolve();
      },
    },
  };
  const snapshot = createSnapshot();
  snapshot.tasks[0].state = "done";
  snapshot.tasks[0].lastRun = {
    cardId: "t-1",
    agent: "dsh",
    startedAt: "2026-12-04T01:00:00.000Z",
    endedAt: "2026-12-04T01:05:00.000Z",
    status: "done",
    exitCode: 0,
    commit: "abcdef1234567890",
    output: "line one\nline two",
  };
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();

  byClass(harness.root, "hive-card")
    .find((card) => collectText(card).includes("First task"))
    .dispatch("click");
  await settle();
  const section = byClass(harness.root, "hive-card-run")[0];
  assert.ok(section, "the last-run section renders");
  const text = collectText(section);
  for (const expected of ["Execution result", "done", "abcdef1", "line one", "line two"]) {
    assert.ok(text.includes(expected), "execution section is missing " + expected);
  }
  assert.equal(text.includes("Last run"), false);
  assert.equal(text.includes("abcdef1234567890"), false, "the commit is shortened");
  assert.equal(text.includes("No runs yet"), false, "a recorded run hides the empty line");
  assert.equal(byClass(section, "hive-card-run-output")[0].textContent, "line one\nline two");
  const copy = buttonByText(harness.root, "Copy output");
  assert.ok(copy, "the copy button is rendered");
  assert.equal(copy.attributes["aria-label"], messages.en["drawer.copyOutput"]);
  copy.dispatch("click");
  await settle();
  assert.equal(copied, "line one\nline two", "the copy button copies the output");
  assert.equal(buttonByText(harness.root, "Open agent chat"), undefined, "a record without a Session id gets no chat button");
  panel.destroy();
});

test("a recorded worker Session opens the agent chat through the host callback", async () => {
  const harness = createHarness();
  const opened = [];
  const snapshot = createSnapshot();
  snapshot.tasks[0].state = "done";
  snapshot.tasks[0].lastRun = {
    cardId: "t-1",
    agent: "dsh",
    startedAt: "2026-12-04T01:00:00.000Z",
    endedAt: "2026-12-04T01:05:00.000Z",
    status: "done",
    exitCode: 0,
    sessionId: "child-42",
    output: "worker output",
  };
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
    openSession(sessionId) {
      opened.push(sessionId);
    },
  });
  await settle();

  byClass(harness.root, "hive-card")
    .find((card) => collectText(card).includes("First task"))
    .dispatch("click");
  await settle();
  const section = byClass(harness.root, "hive-card-run")[0];
  const chat = buttonByText(harness.root, "Open agent chat");
  assert.ok(chat, "a recorded Session plus a host callback renders the chat button");
  assert.equal(chat.attributes.type, "button");
  assert.equal(chat.attributes.title, messages.en["drawer.openChat"]);
  assert.equal(chat.attributes["aria-label"], messages.en["drawer.openChat"]);
  assert.ok(chat.className.includes("hive-btn"), "the chat button reuses the ghost button style");

  chat.dispatch("click");
  assert.deepEqual(opened, ["child-42"], "the button forwards the record's Session id");
  panel.destroy();
});

test("the Open agent chat button is absent when the host callback or the Session id is missing", async () => {
  // A host without the navigation callback: the record alone is not enough.
  const withoutHost = createHarness();
  const sessionSnapshot = createSnapshot();
  sessionSnapshot.tasks[0].state = "done";
  sessionSnapshot.tasks[0].lastRun = {
    cardId: "t-1",
    agent: "dsh",
    status: "failed",
    sessionId: "child-42",
    output: "failed",
  };
  const first = mount(withoutHost.root, {
    fetch: snapshotFetch(sessionSnapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  byClass(withoutHost.root, "hive-card")
    .find((card) => collectText(card).includes("First task"))
    .dispatch("click");
  await settle();
  assert.equal(
    buttonByText(byClass(withoutHost.root, "hive-card-run")[0], "Open agent chat"),
    undefined,
    "no host callback means no chat button",
  );
  first.destroy();

  // A callback without a recorded Session: there is no conversation to open.
  const withoutSession = createHarness();
  const plainSnapshot = createSnapshot();
  plainSnapshot.tasks[0].state = "done";
  plainSnapshot.tasks[0].lastRun = {
    cardId: "t-1",
    agent: "dsh",
    status: "done",
    output: "output",
  };
  const opened = [];
  const second = mount(withoutSession.root, {
    fetch: snapshotFetch(plainSnapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
    openSession(sessionId) {
      opened.push(sessionId);
    },
  });
  await settle();
  byClass(withoutSession.root, "hive-card")
    .find((card) => collectText(card).includes("First task"))
    .dispatch("click");
  await settle();
  const section = byClass(withoutSession.root, "hive-card-run")[0];
  assert.equal(buttonByText(withoutSession.root, "Open agent chat"), undefined, "a record without a Session id gets no chat button");
  assert.deepEqual(opened, [], "the callback is never called without a Session id");
  second.destroy();
});

test("a running card with a worker Session shows the Open agent chat button", async () => {
  const harness = createHarness();
  const opened = [];
  const snapshot = createSnapshot();
  snapshot.tasks[0].state = "claimed";
  snapshot.tasks[0].lastRun = {
    cardId: "t-1",
    agent: "dsh",
    startedAt: "2026-12-04T01:00:00.000Z",
    endedAt: null,
    status: "running",
    sessionId: "child-7",
    output: "",
  };
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
    openSession(sessionId) {
      opened.push(sessionId);
    },
  });
  await settle();

  byClass(harness.root, "hive-card")
    .find((card) => collectText(card).includes("First task"))
    .dispatch("click");
  await settle();
  const section = byClass(harness.root, "hive-card-run")[0];
  assert.ok(collectText(section).includes("Running"), "the record is rendered as in progress");
  const chat = buttonByText(harness.root, "Open agent chat");
  assert.ok(chat, "a running record with a Session id and a host callback shows the chat button");
  chat.dispatch("click");
  assert.deepEqual(opened, ["child-7"], "the running card opens its worker Session");
  panel.destroy();
});

test("a last run with overlapping writers shows one Also writing row", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.tasks[0].state = "done";
  snapshot.tasks[0].lastRun = {
    cardId: "t-1",
    agent: "dsh",
    status: "done",
    output: "",
    overlaps: [
      { key: "src/a.ts", agent: "agent-b", task: "t-2", expiresAt: "2026-12-04T07:00:00.000Z" },
      { key: "src/a.ts", agent: "agent-b", task: "t-3", expiresAt: "2026-12-04T07:00:00.000Z" },
      { key: "src/b.ts", agent: "agent-c", task: "t-4", expiresAt: "2026-12-04T07:00:00.000Z" },
      { key: "src/c.ts", agent: "", task: "t-5", expiresAt: "2026-12-04T07:00:00.000Z" },
    ],
  };
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();

  byClass(harness.root, "hive-card")
    .find((card) => collectText(card).includes("First task"))
    .dispatch("click");
  await settle();
  const section = byClass(harness.root, "hive-card-run")[0];
  assert.ok(section, "the last-run section renders");
  const text = collectText(section);
  assert.ok(text.includes("Also writing: agent-b, agent-c"), "two unique writers are listed once each");
  assert.equal(text.includes("agent-b, agent-b"), false, "a duplicate announcement collapses to one name");
  panel.destroy();

  const quiet = createHarness();
  const quietSnapshot = createSnapshot();
  quietSnapshot.tasks[0].state = "done";
  quietSnapshot.tasks[0].lastRun = { cardId: "t-1", agent: "dsh", status: "done", output: "" };
  const second = mount(quiet.root, {
    fetch: snapshotFetch(quietSnapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  byClass(quiet.root, "hive-card")
    .find((card) => collectText(card).includes("First task"))
    .dispatch("click");
  await settle();
  const quietSection = byClass(quiet.root, "hive-card-run")[0];
  assert.equal(collectText(quietSection).includes("Also writing"), false, "no overlapping writer means no row");
  second.destroy();
});

test("shared experience sits beside the run and folds after three summaries", async () => {
  async function openExperience(experience) {
    const harness = createHarness();
    const snapshot = createSnapshot();
    snapshot.tasks[0].state = "done";
    snapshot.tasks[0].experience = experience;
    const panel = mount(harness.root, {
      fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
      intervalMs: 60000,
    });
    await settle();
    byClass(harness.root, "hive-card")
      .find((card) => collectText(card).includes("First task"))
      .dispatch("click");
    await settle();
    return { panel, root: harness.root };
  }

  const items = [
    { scope: "docs/a.md", text: "First lesson" },
    { scope: "docs/b.md", text: "Second lesson" },
    { scope: "docs/c.md", text: "Third lesson" },
    { scope: "docs/d.md", text: "Fourth lesson" },
    { scope: "docs/e.md", text: "Fifth lesson" },
    { scope: "docs/f.md", text: "Sixth lesson" },
  ];
  const open = await openExperience({
    read: { count: 4, items: items.slice(0, 4) },
    written: { count: 2, items: items.slice(4) },
  });
  const section = byClass(open.root, "hive-experience")[0];
  assert.ok(section, "the experience section is rendered");
  assert.ok(collectText(section).includes("Experience"));
  assert.ok(collectText(section).includes("Shared experience this task read and wrote."));
  assert.ok(collectText(section).includes("Read 4"));
  assert.ok(collectText(section).includes("Wrote 2"));
  assert.equal(byClass(section, "hive-exp-item").length, 3);
  const more = byClass(section, "hive-exp-more")[0];
  assert.ok(more);
  assert.equal(collectText(more), "+3 more");
  more.dispatch("click");
  assert.equal(byClass(section, "hive-exp-item").length, 6);
  const runText = collectText(byClass(open.root, "hive-card-run")[0]);
  assert.equal(runText.includes("Read 4"), false, "experience is not part of the last run");
  assert.equal(runText.includes("lessons"), false);
  open.panel.destroy();

  const empty = await openExperience({ read: { count: 0 }, written: { count: 0 } });
  assert.equal(byClass(empty.root, "hive-experience").length, 0);
  empty.panel.destroy();
});

test("settings tabs switch with arrows and remember the active tab", async () => {
  const harness = createHarness();
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();

  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  let dialog = byClass(harness.root, "hive-dialog")[0];
  assert.equal(byClass(dialog, "hive-limits-repo").length, 0, "settings omits the duplicated repository line");
  const tablist = byClass(dialog, "hive-settings-tabs")[0];
  assert.equal(tablist.attributes.role, "tablist");
  const tabs = byClass(dialog, "hive-settings-tab");
  assert.equal(tabs.length, 3);
  assert.equal(tabs[0].attributes.role, "tab");
  assert.equal(tabs[1].attributes.role, "tab");
  assert.equal(tabs[2].attributes.role, "tab");
  assert.equal(tabs[0].textContent, messages.en["settings.tabLimits"]);
  assert.equal(tabs[1].textContent, messages.en["settings.tabRole"]);
  assert.equal(tabs[2].textContent, messages.en["settings.tabOther"]);
  assert.equal(tabs[0].attributes["aria-selected"], "true");
  assert.equal(tabs[1].attributes["aria-selected"], "false");
  assert.equal(tabs[2].attributes["aria-selected"], "false");
  const panels = byClass(dialog, "hive-settings-tabpanel");
  assert.equal(panels.length, 3);
  assert.equal(panels[0].attributes.role, "tabpanel");
  assert.equal(panels[0].attributes.hidden, undefined);
  assert.equal(panels[1].attributes.hidden, "");
  assert.equal(panels[2].attributes.hidden, "");

  tabs[0].dispatch("keydown", {
    key: "ArrowRight",
    preventDefault() {},
  });
  await settle();
  assert.equal(tabs[0].attributes["aria-selected"], "false");
  assert.equal(tabs[1].attributes["aria-selected"], "true");
  assert.equal(panels[0].attributes.hidden, "");
  assert.equal(panels[1].attributes.hidden, undefined);
  assert.equal(harness.doc.activeElement, tabs[1], "focus follows the selected tab");
  assert.ok(byClass(panels[1], "hive-settings-add-role")[0], "Add role button lives in its panel");
  assert.ok(byClass(panels[0], "hive-settings-save")[0], "Save limits button lives in its panel");
  tabs[1].dispatch("keydown", { key: "ArrowRight", preventDefault() {} });
  await settle();
  assert.equal(tabs[2].attributes["aria-selected"], "true");
  assert.equal(panels[2].attributes.hidden, undefined);
  assert.ok(byClass(panels[2], "hive-settings-stealth")[0], "the stealth action lives in the other panel");

  byClass(dialog, "hive-dialog-close")[0].dispatch("click");
  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  dialog = byClass(harness.root, "hive-dialog")[0];
  const reopenedTabs = byClass(dialog, "hive-settings-tab");
  assert.equal(reopenedTabs[2].attributes["aria-selected"], "true", "the dialog remembers the last tab");
  assert.equal(byClass(dialog, "hive-settings-tabpanel")[2].attributes.hidden, undefined);

  panel.destroy();
});

test("settings role rows delete through roles-remove after confirmation", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.roles = {
    list: [
      { name: "coder", adapter: "dsh", model: null, prompt: null, promptExists: true, limit: 3 },
      { name: "reviewer", adapter: "claude", model: "claude-x", prompt: null, promptExists: true, limit: 5 },
    ],
    limits: { coder: 3, reviewer: 5 },
    error: null,
  };
  let status = {
    repos: [{
      repo: "/tmp/hive-usability",
      state: "running",
      roles: [
        { role: "coder", limit: 3, inFlight: 2, queued: 0 },
        { role: "reviewer", limit: 5, inFlight: 2, queued: 0 },
      ],
    }],
  };
  let confirmation = "";
  let actionUrl = "";
  let actionBody = null;
  const panel = mount(harness.root, {
    fetch: async (url, init = {}) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/hive-runner")) return response(status);
      if (textUrl.includes("name=roles-remove")) {
        actionUrl = textUrl;
        actionBody = JSON.parse(init.body || "{}");
        snapshot.roles.list = snapshot.roles.list.filter((role) => role.name !== "reviewer");
        snapshot.roles.limits = { coder: 3 };
        status = {
          repos: [{
            repo: "/tmp/hive-usability",
            state: "running",
            roles: [{ role: "coder", limit: 3, inFlight: 2, queued: 0 }],
          }],
        };
        return response({ ok: true, code: 0, stdout: "removed role reviewer", stderr: "" });
      }
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      throw new Error("unexpected url: " + textUrl);
    },
    actionsUrl: "/api/hive?op=action&name={name}&sessionId=s1",
    intervalMs: 60000,
    confirm: (message) => {
      confirmation = message;
      return true;
    },
    t: (key) => messages.zh[key] ?? key,
  });
  await settle();
  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  let dialog = byClass(harness.root, "hive-dialog")[0];
  const removeButtons = byClass(dialog, "hive-role-remove");
  assert.equal(removeButtons.length, 3, "task roles are also listed");
  const reviewerButton = removeButtons.find((button) => button.attributes.title === "删除角色 reviewer");
  assert.ok(reviewerButton);
  assert.equal(reviewerButton.attributes["aria-label"], "删除角色 reviewer");

  reviewerButton.dispatch("click");
  await settle();
  assert.ok(confirmation.includes("确定删除角色 reviewer？已创建的任务不会删除。"));
  assert.ok(confirmation.includes("该角色已有 2 个任务在跑"), "an in-flight role warns with its count");
  assert.equal(actionUrl, "/api/hive?op=action&name=roles-remove&sessionId=s1");
  assert.deepEqual(actionBody, { name: "reviewer" });
  dialog = byClass(harness.root, "hive-dialog")[0];
  assert.ok(!collectText(dialog).includes("reviewer"), "the deleted role disappears from the list: " + collectText(dialog));
  assert.ok(collectText(harness.root).includes("reviewer"), "success toast names the removed role");
  panel.destroy();
});

test("a refused role delete keeps the row and shows stderr", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.roles = {
    list: [{ name: "coder", adapter: "dsh", model: null, prompt: null, promptExists: true, limit: 3 }],
    limits: { coder: 3 },
    error: null,
  };
  const status = {
    repos: [{ repo: "/tmp/hive-usability", state: "running", roles: [{ role: "coder", limit: 3, inFlight: 0, queued: 0 }] }],
  };
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/hive-runner")) return response(status);
      if (textUrl.includes("name=roles-remove")) {
        return response({ ok: false, code: 2, stdout: "", stderr: "hive roles: role \"coder\" not found in .hive/roles.yaml" });
      }
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      throw new Error("unexpected url: " + textUrl);
    },
    actionsUrl: "/api/hive?op=action&name={name}&sessionId=s1",
    intervalMs: 60000,
    confirm: () => true,
    t: (key) => messages.zh[key] ?? key,
  });
  await settle();
  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  byClass(dialog, "hive-role-remove")[0].dispatch("click");
  await settle();
  assert.equal(byClass(harness.root, "hive-dialog").length, 1, "a failure keeps the settings dialog open");
  assert.ok(collectText(harness.root).includes("role \"coder\" not found in .hive/roles.yaml"));
  assert.equal(byClass(harness.root, "hive-role-remove").length, 2, "the role rows remain after a failure");
  panel.destroy();
});

test("all dialogs share one close button", async () => {
  const harness = createHarness();
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();

  function assertClose(label) {
    const buttons = byClass(harness.root, "hive-dialog-close");
    assert.equal(buttons.length, 1, label + " should have one shared close button");
    assert.equal(buttons[0].textContent, "×");
    assert.equal(buttons[0].attributes.title, messages.en["dialog.closeAria"]);
    assert.equal(buttons[0].attributes["aria-label"], messages.en["dialog.closeAria"]);
    buttons[0].dispatch("click");
  }

  buttonByText(harness.root, "New task").dispatch("click");
  assertClose("new task");
  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  assertClose("settings");
  buttonByText(harness.root, "Set the Queen a goal").dispatch("click");
  assertClose("plan");
  byClass(harness.root, "hive-card")[0].dispatch("click");
  assertClose("card details");
  assert.equal(byClass(harness.root, "hive-dialog").length, 0);
  panel.destroy();
});

test("run output grows with the dialog scroll and long lines wrap", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.tasks[0].state = "done";
  snapshot.tasks[0].lastRun = {
    cardId: "t-1",
    agent: "dsh",
    status: "done",
    output: Array.from({ length: 120 }, (_, index) => "line " + String(index + 1)).join("\n"),
  };
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-card")
    .find((card) => collectText(card).includes("First task"))
    .dispatch("click");
  await settle();

  const dialog = byClass(harness.root, "hive-card-dialog")[0];
  const body = byClass(dialog, "hive-card-body")[0];
  const footer = byClass(dialog, "hive-dialog-foot")[0];
  const output = byClass(dialog, "hive-card-run-output")[0];
  assert.ok(dialog && body && footer && output);
  assert.equal(body.parentNode, dialog);
  assert.equal(footer.parentNode, dialog, "the footer is a direct child of the dialog, not inside the scroll body");
  assert.ok(byClass(body, "hive-card-run-output")[0], "the output stays inside the scrolling body");
  assert.equal(footer.children.some((child) => child.className.includes("hive-card-run-copy")), true);
  assert.ok(byClass(dialog, "hive-card-run-output")[0].className.includes("hive-card-run-output"));
  assert.ok(collectText(output).includes("line 120"), "all output lines are in the DOM");

  const style = harness.doc.querySelector("style[data-hive-panel-overlays]");
  assert.ok(style.textContent.includes(".hive-card-run-output"));
  assert.equal(style.textContent.includes("max-height: 20lh"), false, "the output has no nested vertical cap");
  assert.equal(style.textContent.includes(".hive-card-run-output { max-height"), false);
  assert.ok(style.textContent.includes("overflow-wrap: anywhere"));
  assert.ok(style.textContent.includes("word-break: break-word"));
  assert.ok(style.textContent.includes(".hive-md-code-block"));
  assert.ok(style.textContent.includes("overflow-x: auto"));
  assert.match(style.textContent, /dialog\.hive-dialog \.hive-dialog-body \{[^}]*overflow: auto/);
  panel.destroy();
});

test("5000 cards render a bounded virtual window and reach the last card", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.tasks = Array.from({ length: 5000 }, (_, index) => ({
    id: "t-" + String(index + 1),
    title: "Task " + String(index + 1),
    state: "pending",
    role: "coder",
    owner: "",
    scope: ["src/a.js"],
    reason: "",
    stateChangedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
  }));
  snapshot.stats = { total: 5000, byState: { pending: 5000 }, byRole: { coder: 5000 }, oldestPending: null };
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();

  const cards = byClass(harness.root, "hive-card");
  assert.ok(cards.length < 200, "only the virtual window is rendered, got " + String(cards.length));
  assert.equal(collectText(cards[0]), "Task 5000", "the newest card is first and shows only its title");
  assert.equal(cards[0].children.length, 2, "the card has a selection checkbox and its title");
  const emptyLane = byClass(harness.root, "hive-lane-done")[0];
  assert.equal(byClass(emptyLane, "hive-empty").length, 0, "empty lanes render no placeholder card");
  const firstNode = cards[0];
  panel.setSnapshot(snapshot);
  await settle();
  assert.equal(byClass(harness.root, "hive-card")[0], firstNode, "cards are diffed by id and reused");

  const list = byClass(harness.root, "hive-lane-cards")[0];
  list.clientHeight = 480;
  list.scrollTop = 5000 * 28;
  list.dispatch("scroll");
  await settle();
  const tail = byClass(harness.root, "hive-card");
  assert.ok(tail.length < 200);
  assert.ok(collectText(tail[tail.length - 1]).includes("Task 1"), "the oldest card is last");
  panel.destroy();
});

test("polling pauses while the document is hidden", async () => {
  const harness = createHarness();
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  assert.equal(harness.intervals.length, 1);
  harness.doc.hidden = true;
  dispatchDocument(harness.doc, "visibilitychange");
  assert.equal(harness.cleared.length, 1, "hiding the page clears the poll timer");
  harness.doc.hidden = false;
  dispatchDocument(harness.doc, "visibilitychange");
  await settle();
  assert.ok(harness.intervals.length > 1, "visibility restores the poll timer");
  panel.destroy();
});

test("lanes sort by stateChangedAt with updatedAt and createdAt fallbacks", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.tasks = [
    { id: "t-old", title: "Old", state: "pending", stateChangedAt: "2026-01-01T00:00:00.000Z" },
    { id: "t-new", title: "New", state: "pending", stateChangedAt: "2026-01-04T00:00:00.000Z" },
    { id: "t-upd", title: "Updated", state: "pending", updatedAt: "2026-01-03T00:00:00.000Z" },
    { id: "t-created", title: "Created", state: "pending", createdAt: "2026-01-02T00:00:00.000Z" },
  ];
  snapshot.stats = { total: 4, byState: { pending: 4 }, byRole: {}, oldestPending: null };
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  const titles = byClass(harness.root, "hive-card").map((card) => collectText(card));
  assert.deepEqual(titles, ["New", "Updated", "Created", "Old"]);
  panel.destroy();
});

test("top bar has stats, queen and supervisor but no agent chip", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.queen = { active: true, source: "auto", repo: snapshot.repo };
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  const bar = byClass(harness.root, "hive-bar")[0];
  assert.ok(bar.children.some((child) => child.className.includes("hive-stats")));
  assert.ok(bar.children.some((child) => child.className.includes("hive-queen-badge")));
  assert.ok(bar.children.some((child) => child.className.includes("hive-supervisor-inline")));
  assert.equal(byClass(harness.root, "hive-agent-count").length, 0, "the agent chip is gone");
  assert.equal(byClass(harness.root, "hive-agents-empty").length, 0);
  panel.destroy();
});

test("retry disables the actions once and ignores a double click", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.tasks = [{ ...snapshot.tasks[0], state: "failed" }];
  snapshot.stats = { total: 1, byState: { failed: 1 }, byRole: { coder: 1 }, oldestPending: null };
  let actionCalls = 0;
  let resolveAction;
  const actionGate = new Promise((resolve) => {
    resolveAction = resolve;
  });
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("name=retry")) {
        actionCalls += 1;
        return actionGate;
      }
      throw new Error("unexpected url: " + textUrl);
    },
    actionsUrl: "/api/hive?op=action&name={name}&sessionId=s1",
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-card")[0].dispatch("click");
  const dialog = byClass(harness.root, "hive-card-dialog")[0];
  const retry = buttonByText(dialog, "retry");
  retry.dispatch("click");
  retry.dispatch("click");
  assert.equal(actionCalls, 1, "a double click sends one request");
  assert.equal(retry.disabled, true);
  assert.equal(retry.textContent, "Working…");
  assert.equal(byClass(dialog, "hive-btn-danger")[0].disabled, true, "other actions are disabled in flight");
  resolveAction(response({ ok: true, code: 0, stdout: "", stderr: "" }));
  await settle();
  assert.equal(byClass(harness.root, "hive-card-dialog").length, 0);
  assert.ok(collectText(harness.root).includes("Task requeued"));
  panel.destroy();
});

test("a failed retry stays open and maps not-failed errors", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.tasks = [{ ...snapshot.tasks[0], state: "failed" }];
  snapshot.stats = { total: 1, byState: { failed: 1 }, byRole: { coder: 1 }, oldestPending: null };
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("name=retry")) {
        return response({ ok: false, code: 1, stdout: "", stderr: "hive-tasks: task t-1 is done, not failed" });
      }
      throw new Error("unexpected url: " + textUrl);
    },
    actionsUrl: "/api/hive?op=action&name={name}&sessionId=s1",
    intervalMs: 60000,
    t: (key) => messages.zh[key] ?? key,
  });
  await settle();
  byClass(harness.root, "hive-card")[0].dispatch("click");
  const dialog = byClass(harness.root, "hive-card-dialog")[0];
  const retry = buttonByText(dialog, "重试");
  retry.dispatch("click");
  await settle();
  assert.equal(byClass(harness.root, "hive-card-dialog").length, 1, "failure keeps the dialog open");
  assert.ok(collectText(harness.root).includes("任务已不在失败状态，可能已被重新派发"));
  assert.equal(retry.disabled, false);
  assert.equal(collectText(byClass(dialog, "hive-dialog-foot")[0]).includes("处理中"), false);
  panel.destroy();
});

test("supervisor heartbeat drives normal and unresponsive semantics", async () => {
  async function mountSupervisor(lastCheckAt) {
    const harness = createHarness();
    const snapshot = createSnapshot();
    snapshot.repo = "/repo/a";
    const status = {
      repos: [{
        repo: "/repo/a",
        state: "running",
        running: 2,
        lastCheckAt,
        backlog: { queued: 4 },
        lastError: "boom",
      }],
    };
    const panel = mount(harness.root, {
      fetch: async (url) => {
        const textUrl = String(url);
        if (textUrl.includes("/api/hive-runner")) return response(status);
        if (textUrl.endsWith("/snapshot")) return response(snapshot);
        throw new Error("unexpected url: " + textUrl);
      },
      intervalMs: 60000,
    });
    await settle();
    return { harness, panel };
  }

  const fresh = await mountSupervisor(new Date().toISOString());
  let inline = byClass(fresh.harness.root, "hive-supervisor-inline")[0];
  assert.ok(collectText(inline).includes("Normal"));
  assert.equal(byClass(inline, "is-normal").length, 1);
  const label = collectText(inline);
  assert.equal(/idle|backoff|running/i.test(label), false, "the visible label only uses semantic words");
  assert.ok(inline.attributes.title.includes("Last check"));
  assert.ok(inline.attributes.title.includes("Running 2"));
  assert.ok(inline.attributes.title.includes("Queued 4"));
  assert.ok(inline.attributes.title.includes("Last error: boom"));
  fresh.panel.destroy();

  const stale = await mountSupervisor(new Date(Date.now() - 120_000).toISOString());
  inline = byClass(stale.harness.root, "hive-supervisor-inline")[0];
  assert.ok(collectText(inline).includes("Unresponsive"));
  assert.equal(byClass(inline, "is-unresponsive").length, 1);
  stale.panel.destroy();
});

test("supervisor health prefers the top-level tick over a stale repo check", async () => {
  async function mountStatus(status) {
    const harness = createHarness();
    const snapshot = createSnapshot();
    snapshot.repo = "/repo/a";
    const panel = mount(harness.root, {
      fetch: async (url) => {
        const textUrl = String(url);
        if (textUrl.includes("/api/hive-runner")) return response(status);
        if (textUrl.endsWith("/snapshot")) return response(snapshot);
        throw new Error("unexpected url: " + textUrl);
      },
      intervalMs: 60000,
    });
    await settle();
    return { harness, panel, inline: byClass(harness.root, "hive-supervisor-inline")[0] };
  }

  const freshTick = new Date().toISOString();
  const staleCheck = new Date(Date.now() - 5 * 60_000).toISOString();
  const preferred = await mountStatus({
    lastTickAt: freshTick,
    repos: [{ repo: "/repo/a", state: "running", running: 2, lastCheckAt: staleCheck }],
  });
  assert.ok(collectText(preferred.inline).includes("Normal"));
  assert.equal(byClass(preferred.inline, "is-normal").length, 1);
  assert.ok(preferred.inline.attributes.title.includes("Last tick"));
  assert.equal(preferred.inline.attributes.title.includes("Last check"), false);
  preferred.panel.destroy();

  const fallback = await mountStatus({
    repos: [{ repo: "/repo/a", state: "running", lastCheckAt: new Date().toISOString() }],
  });
  assert.ok(collectText(fallback.inline).includes("Normal"));
  assert.ok(fallback.inline.attributes.title.includes("Last check"));
  fallback.panel.destroy();

  const oldTick = new Date(Date.now() - 5 * 60_000).toISOString();
  const bothOld = await mountStatus({
    lastTickAt: oldTick,
    repos: [{ repo: "/repo/a", state: "running", lastCheckAt: new Date(Date.now() - 6 * 60_000).toISOString() }],
  });
  assert.ok(collectText(bothOld.inline).includes("Unresponsive"));
  assert.equal(byClass(bothOld.inline, "is-unresponsive").length, 1);
  bothOld.panel.destroy();
});



test("last-run markdown renders safe readable blocks", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.tasks[0].state = "done";
  snapshot.tasks[0].lastRun = {
    cardId: "t-1",
    agent: "dsh",
    status: "done",
    output: [
      "## 结果",
      "- 第一条",
      "- **粗体** 和 *斜体* 和 `inline`",
      "",
      "> 引用一行",
      "",
      "```js",
      "const value = \"fence\";",
      "```",
      "",
      "[文档](https://example.com/docs)",
      "",
      "<b>raw html</b>",
      "",
      "普通日志第一行",
      "普通日志第二行",
    ].join("\n"),
  };
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-card")
    .find((card) => collectText(card).includes("First task"))
    .dispatch("click");
  await settle();
  const markdown = byClass(harness.root, "hive-markdown")[0];
  const tags = (root, tag) => {
    const found = [];
    (function walk(node) {
      if (node.tagName === tag) found.push(node);
      for (const child of node.children) walk(child);
    })(root);
    return found;
  };
  assert.ok(markdown, "the run output is rendered as markdown");
  assert.equal(byClass(markdown, "hive-md-heading")[0].tagName, "H2");
  assert.equal(byClass(markdown, "hive-md-list").length, 1);
  assert.equal(byClass(markdown, "hive-md-list")[0].children.length, 2);
  assert.equal(tags(markdown, "STRONG").length, 1);
  assert.equal(tags(markdown, "EM").length, 1);
  assert.equal(byClass(markdown, "hive-md-code-inline").length, 1);
  assert.equal(byClass(markdown, "hive-md-quote").length, 1);
  const anchor = byClass(markdown, "hive-md-link")[0];
  assert.equal(anchor.attributes.href, "https://example.com/docs");
  const pre = byClass(markdown, "hive-md-code-block")[0];
  assert.ok(pre, "fenced code renders as a code block");
  assert.ok(collectText(pre).includes("const value"));
  assert.equal(tags(markdown, "B").length, 0, "raw HTML is not interpreted");
  assert.ok(collectText(markdown).includes("<b>raw html</b>"), "raw HTML is escaped as text");
  assert.ok(collectText(markdown).includes("普通日志第一行"));
  assert.ok(collectText(markdown).includes("普通日志第二行"));

  const style = harness.doc.querySelector("style[data-hive-panel-overlays]");
  assert.ok(style.textContent.includes(".hive-md-code-block"));
  assert.ok(style.textContent.includes("overflow-x: auto"));
  assert.ok(style.textContent.includes("white-space: pre"));

  const empty = createHarness();
  const emptySnapshot = createSnapshot();
  emptySnapshot.tasks[0].state = "done";
  emptySnapshot.tasks[0].lastRun = { cardId: "t-1", agent: "dsh", status: "done", output: "" };
  const emptyPanel = mount(empty.root, {
    fetch: snapshotFetch(emptySnapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  byClass(empty.root, "hive-card")
    .find((card) => collectText(card).includes("First task"))
    .dispatch("click");
  await settle();
  assert.equal(collectText(byClass(empty.root, "hive-markdown")[0]), "(no output)");
  panel.destroy();
  emptyPanel.destroy();
});

test("first paint shows real chrome with list skeletons until data arrives", async () => {
  const harness = createHarness();
  let fetchSawCompleteChrome = false;
  const panel = mount(harness.root, {
    fetch: () => {
      fetchSawCompleteChrome = byClass(harness.root, "hive-lane").length === 4
        && byClass(harness.root, "hive-events-drawer").length === 1
        && byClass(harness.root, "hive-actions")[0].children.length > 0;
      return new Promise(() => {});
    },
    intervalMs: 60000,
  });
  assert.equal(fetchSawCompleteChrome, true, "the first fetch runs only after the complete shell exists");
  assert.equal(byClass(harness.root, "hive-lane").length, 4, "the real lanes exist immediately");
  assert.equal(byClass(harness.root, "hive-lane-head").length, 4);
  assert.equal(byClass(harness.root, "hive-events-drawer").length, 1);
  assert.equal(byClass(harness.root, "hive-events-head").length, 1);
  assert.equal(byClass(harness.root, "hive-card").length, 0);
  for (const lane of byClass(harness.root, "hive-lane")) {
    assert.equal(byClass(lane, "hive-lane-initial-row").length, 3, "each lane list has skeleton rows");
  }
  assert.equal(byClass(harness.root, "hive-events-initial-row").length, 3);
  assert.equal(byClass(harness.root, "hive-skeleton")[0].className.includes("is-hidden"), true, "no full-page skeleton");
  assert.ok(collectText(byClass(harness.root, "hive-stats")[0]).includes("—"), "topbar counts are placeholders");
  assert.ok(collectText(byClass(harness.root, "hive-events-count")[0]).includes("—"));
  assert.equal(byClass(harness.root, "hive-loading")[0].className.includes("is-hidden"), true);
  assert.ok(byClass(harness.root, "hive-actions")[0].children.length >= 3, "toolbar buttons exist before data");
  assert.ok(byClass(harness.root, "hive-events-menu-button").length > 0, "event controls exist before data");
  assert.ok(byClass(harness.root, "hive-lane-menu-button").length === 4, "lane controls exist before data");

  panel.setSnapshot(createSnapshot());
  assert.equal(byClass(harness.root, "hive-card").length, 2);
  assert.equal(byClass(harness.root, "hive-lane-initial-row").length, 0, "skeletons are replaced by data");
  assert.equal(byClass(harness.root, "hive-events-initial-row").length, 0);
  panel.destroy();
});

test("slow loading does not show an automatic retry prompt", async () => {
  const harness = createHarness();
  const panel = mount(harness.root, {
    fetch: () => new Promise(() => {}),
    intervalMs: 60000,
  });
  assert.equal(byClass(harness.root, "hive-loading")[0].className.includes("is-hidden"), true);
  panel.destroy();
});

test("a failed first load offers a retry", async () => {
  const harness = createHarness();
  const panel = mount(harness.root, {
    fetch: async () => {
      throw new Error("network down");
    },
    intervalMs: 60000,
  });
  await settle();
  const loading = byClass(harness.root, "hive-loading")[0];
  assert.ok(collectText(loading).includes("Could not load"));
  assert.ok(collectText(loading).includes("network down"));
  assert.ok(buttonByText(loading, "Retry"));
  assert.equal(byClass(harness.root, "hive-skeleton")[0].className.includes("is-hidden"), true, "failure never brings back the full-page skeleton");
  panel.destroy();
});

test("the card dialog labels scopes and folds more than five paths", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.tasks[0].scope = [
    "apps/server/src/channels/xiaohongshu/",
    "apps/server/src/channels/wechat/",
    "apps/server/src/channels/douyin/",
    "apps/server/src/channels/kuaishou/",
    "apps/server/src/channels/bilibili/",
    "apps/server/src/channels/weibo/",
    "docs/channels.md",
  ];
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-card")[0].dispatch("click");
  await settle();
  const dialog = byClass(harness.root, "hive-card-dialog")[0];
  assert.ok(collectText(dialog).includes("Work scope"));
  assert.ok(collectText(dialog).includes("Directories/files this task changes."));
  assert.equal(byClass(dialog, "hive-scope-path").length, 5);
  const more = byClass(dialog, "hive-scope-more")[0];
  assert.ok(more);
  assert.equal(collectText(more), "+2 items");
  more.dispatch("click");
  assert.equal(byClass(dialog, "hive-scope-path").length, 7);
  panel.destroy();
});

test("card dependencies render both directions and jump to the task", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.tasks = [
    { id: "t-0", title: "Root", state: "done", role: "coder", owner: "", scope: [], after: [], reason: "" },
    { id: "t-1", title: "First task", state: "pending", role: "coder", owner: "", scope: [], after: ["t-0"], reason: "" },
    { id: "t-2", title: "Second task", state: "claimed", role: "tester", owner: "w1", scope: [], after: ["t-1"], reason: "" },
    { id: "t-3", title: "Failed child", state: "failed", role: "tester", owner: "", scope: [], after: ["t-1"], reason: "" },
    { id: "t-4", title: "Isolated", state: "pending", role: "coder", owner: "", scope: [], after: [], reason: "" },
  ];
  snapshot.stats = { total: 5, byState: { done: 1, pending: 2, claimed: 1, failed: 1 }, byRole: {}, oldestPending: null };
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  const first = byClass(harness.root, "hive-card").find((card) => collectText(card).includes("First task"));
  first.dispatch("click");
  await settle();
  let dialog = byClass(harness.root, "hive-card-dialog")[0];
  assert.ok(collectText(dialog).includes("Depends on"));
  assert.ok(collectText(dialog).includes("Required by"));
  const rootItem = byClass(dialog, "hive-dep-item").find((item) => collectText(item).includes("Root"));
  assert.ok(rootItem);
  const done = byClass(rootItem, "hive-dep-status")[0];
  assert.equal(done.className.includes("is-done"), true);
  assert.equal(collectText(done), "✓");
  const failedItem = byClass(dialog, "hive-dep-item").find((item) => collectText(item).includes("Failed child"));
  assert.equal(byClass(failedItem, "hive-dep-status")[0].className.includes("is-failed"), true);
  rootItem.dispatch("click");
  dialog = byClass(harness.root, "hive-card-dialog")[0];
  assert.equal(byClass(dialog, "hive-dialog-title")[0].textContent, "Root");

  panel.destroy();
});
test("a task without dependencies omits the block", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.tasks = [{ id: "t-9", title: "Isolated", state: "pending", role: "coder", owner: "", scope: [], after: [], reason: "" }];
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-card")[0].dispatch("click");
  await settle();
  assert.equal(byClass(harness.root, "hive-deps").length, 0);
  panel.destroy();
});

test("dialog sections share one heading, hint, surface and fold interaction", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.tasks = [
    { id: "t-0", title: "Root", state: "done", role: "coder", owner: "", scope: [], after: [], reason: "" },
    { id: "t-1", title: "First task", state: "done", role: "coder", owner: "", scope: ["src/a.js"], after: ["t-0"], reason: "" },
    { id: "t-2", title: "Second task", state: "claimed", role: "tester", owner: "w1", scope: [], after: ["t-1"], reason: "" },
  ];
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => ({ ok: true, json: async () => ({ ok: true, stdout: "", stderr: "" }) })),
    intervalMs: 60000,
  });
  await settle();
  const first = byClass(harness.root, "hive-card").find((card) => collectText(card).includes("First task"));
  first.dispatch("click");
  await settle();
  const dialog = byClass(harness.root, "hive-card-dialog")[0];
  const sections = byClass(dialog, "hive-section");
  assert.ok(sections.length >= 3);
  for (const section of sections) {
    assert.equal(section.children.length, 2, "every section is exactly head + body");
    assert.equal(byClass(section, "hive-section-title").length, 1);
    assert.equal(byClass(section, "hive-section-content").length, 1);
    assert.equal(byClass(section, "hive-section-head").length, 1);
  }
  const style = harness.doc.querySelector("style[data-hive-panel-overlays]");
  const runSection = byClass(dialog, "hive-card-run")[0];
  assert.equal(byClass(runSection, "hive-section-content").length, 1, "the run content uses the shared inner surface");
  assert.ok(style.textContent.includes(".hive-card-run { display: block"), "the old run box keeps no outer styling");
  assert.equal(collectText(byClass(dialog, "hive-scope-block")[0]).includes("Directories/files this task changes."), true);
  for (const rule of ["font-size: 14px", "font-size: 12px", "border-radius: var(--hive-radius-md)", "margin: 0 0 12px"]) {
    assert.ok(style.textContent.includes(rule), "missing section rule " + rule);
  }
  const head = byClass(dialog, "hive-section-head")[0];
  const body = byClass(dialog, "hive-section-body")[0];
  head.dispatch("click");
  assert.equal(body.className.includes("is-hidden"), true);
  assert.equal(head.attributes["aria-expanded"], "false");
  head.dispatch("click");
  assert.equal(body.className.includes("is-hidden"), false);
  panel.destroy();
});

test("a one-way dependency has a distinct title and no duplicate row heading", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.tasks = [
    { id: "t-0", title: "Root", state: "done", role: "coder", owner: "", scope: [], after: [], reason: "" },
    { id: "t-1", title: "First task", state: "pending", role: "coder", owner: "", scope: [], after: ["t-0"], reason: "" },
  ];
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  const first = byClass(harness.root, "hive-card").find((card) => collectText(card).includes("First task"));
  first.dispatch("click");
  await settle();
  const deps = byClass(harness.root, "hive-deps")[0];
  assert.equal(byClass(deps, "hive-section-title")[0].textContent, "Dependency relationships");
  assert.ok(collectText(deps).includes("What this task depends on, and what depends on it."));
  const rows = byClass(deps, "hive-dep-row");
  assert.equal(rows.length, 1);
  assert.equal(byClass(rows[0], "hive-dep-label")[0].textContent, "Depends on");
  assert.equal(collectText(deps).includes("Required by"), false);
  assert.equal(collectText(deps).includes("Dependencies |"), false);
  panel.destroy();
});

test("the execution section follows pending, claimed, done and failed state", async () => {
  async function openWith(tasks, title) {
    const harness = createHarness();
    const snapshot = createSnapshot();
    snapshot.tasks = tasks;
    const panel = mount(harness.root, {
      fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
      intervalMs: 60000,
    });
    await settle();
    byClass(harness.root, "hive-card").find((card) => collectText(card).includes(title)).dispatch("click");
    await settle();
    return { panel, root: harness.root };
  }

  const pending = await openWith([
    { id: "t-1", title: "Pending task", state: "pending", role: "coder", owner: "", scope: [], after: [], reason: "" },
  ], "Pending task");
  assert.equal(byClass(pending.root, "hive-card-run").length, 0);
  pending.panel.destroy();

  const claimed = await openWith([
    { id: "t-1", title: "Claimed task", state: "claimed", role: "coder", owner: "w1", scope: [], after: [], reason: "" },
  ], "Claimed task");
  let section = byClass(claimed.root, "hive-card-run")[0];
  assert.ok(section);
  assert.equal(byClass(section, "hive-section-title")[0].textContent, "Running");
  assert.ok(collectText(section).includes("Claimed; waiting for the first heartbeat"));
  claimed.panel.destroy();

  const done = await openWith([
    {
      id: "t-1",
      title: "Done task",
      state: "done",
      role: "coder",
      owner: "",
      scope: [],
      after: [],
      reason: "",
      lastRun: { agent: "dsh", status: "done", startedAt: "2026-12-04T01:00:00.000Z", endedAt: "2026-12-04T01:05:00.000Z", commit: "abcdef1234567890", output: "finished" },
    },
  ], "Done task");
  section = byClass(done.root, "hive-card-run")[0];
  assert.equal(byClass(section, "hive-section-title")[0].textContent, "Execution result");
  assert.ok(collectText(section).includes("Status done"));
  assert.ok(collectText(section).includes("Commit abcdef1"));
  assert.ok(collectText(section).includes("finished"));
  done.panel.destroy();

  const failed = await openWith([
    {
      id: "t-1",
      title: "Failed task",
      state: "failed",
      role: "coder",
      owner: "",
      scope: [],
      after: [],
      reason: "tests failed",
      lastRun: { agent: "dsh", status: "failed", output: "boom" },
    },
  ], "Failed task");
  section = byClass(failed.root, "hive-card-run")[0];
  assert.equal(byClass(section, "hive-section-title")[0].textContent, "Execution result");
  assert.ok(collectText(section).includes("Failure reason"));
  assert.ok(collectText(section).includes("tests failed"));
  failed.panel.destroy();
});

test("lanes fill the panel and only their lists scroll", async () => {
  const harness = createHarness();
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  const lane = byClass(harness.root, "hive-lane")[0];
  const head = byClass(lane, "hive-lane-head")[0];
  const list = byClass(lane, "hive-lane-cards")[0];
  assert.equal(head.parentNode, lane);
  assert.equal(list.parentNode, lane);
  assert.equal(byClass(lane, "hive-card").length > 0, true);

  const style = harness.doc.querySelector("style[data-hive-panel-overlays]");
  for (const rule of [
    ".hive-viewport { height: 100%; max-height: 100dvh; min-height: 0; overflow: hidden;",
    ".hive { height: 100%; max-height: 100dvh; min-height: 0; overflow: hidden;",
    ".hive-main { display: flex; flex: 1 1 0; flex-direction: column; min-height: 420px; overflow: hidden;",
    ".hive-board { display: flex; flex: 1 1 auto; flex-direction: column; height: 100%; min-height: 0; overflow: hidden;",
    ".hive-stage { display: flex; flex: 1 1 auto; flex-direction: column; height: 100%; min-height: 0; overflow: hidden;",
    ".hive-lanes { flex: 1 1 auto; align-items: stretch; height: 100%; min-height: 420px; overflow: hidden;",
    ".hive-lane { display: flex; flex-direction: column; min-height: 420px; max-height: 100%; overflow: hidden;",
    ".hive-lane-head { flex: 0 0 auto;",
    ".hive-lane-cards { flex: 1 1 auto; height: auto; min-height: 224px; max-height: 100%; padding: 7px 7px 12px; overflow-x: hidden; overflow-y: auto;",
    ".hive-skeleton { flex: 1 1 auto; min-height: 0;",
  ]) {
    assert.ok(style.textContent.includes(rule), "missing lane layout rule " + rule);
  }
  assert.equal(style.textContent.includes("min-height: 640px"), false, "the panel does not force page scrolling");
  assert.ok(style.textContent.includes("flex-direction: column"), "narrow screens stack the lanes");
  assert.ok(style.textContent.includes("min-height: 100dvh"), "stacked narrow layouts may scroll the page");
  panel.destroy();
});

test("a collapsed lane viewport never renders fewer than eight rows", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const tasks = Array.from({ length: 24 }, (_, index) => ({
    id: "s-" + String(index + 1), title: "Row " + String(index + 1), state: "pending", role: "coder",
  }));
  snapshot.tasks = tasks;
  snapshot.stats = { total: 24, byState: { pending: 24 }, byRole: { coder: 24 }, oldestPending: null };
  snapshot.lanePages = {
    pending: { total: 24, cursor: "c-24", hasMore: false },
    claimed: { total: 0, cursor: "", hasMore: false },
    done: { total: 0, cursor: "", hasMore: false },
    failed: { total: 0, cursor: "", hasMore: false },
  };
  const panel = mount(harness.root, {
    fetch: async (url) => {
      if (String(url).endsWith("/snapshot")) return response(snapshot);
      throw new Error("unexpected url: " + String(url));
    },
    intervalMs: 60000,
  });
  await settle();
  let lane = byClass(harness.root, "hive-lane-pending")[0];
  assert.ok(byClass(lane, "hive-card").length >= 8, "the first frame renders at least eight rows");
  let list = byClass(lane, "hive-lane-cards")[0];
  list.clientHeight = 0;
  list.getBoundingClientRect = () => ({ height: 0 });
  list.dispatch("scroll");
  await settle();
  lane = byClass(harness.root, "hive-lane-pending")[0];
  list = byClass(lane, "hive-lane-cards")[0];
  list.clientHeight = 0;
  list.getBoundingClientRect = () => ({ height: 0 });
  list.dispatch("scroll");
  await settle();
  assert.ok(byClass(lane, "hive-card").length >= 8, "a zero-height container falls back to eight rows");
  panel.destroy();
});

test("the events strip follows the board in normal flow", async () => {
  const harness = createHarness();
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  const main = byClass(harness.root, "hive-main")[0];
  const events = byClass(harness.root, "hive-events-drawer")[0];
  assert.ok(main && events, "both regions exist");
  assert.equal(main.parentNode, events.parentNode, "the board and events share the vertical flow");
  const siblings = main.parentNode.children;
  assert.ok(Array.prototype.indexOf.call(siblings, main) < Array.prototype.indexOf.call(siblings, events), "events follow the board");
  const style = harness.doc.querySelector("style[data-hive-panel-overlays]");
  assert.ok(style.textContent.includes(".hive-events-drawer { display: flex; flex: 0 0 auto; flex-direction: column; height: max(400px, 45vh); min-height: 400px; overflow: hidden; }"));
  assert.ok(style.textContent.includes(".hive-main { display: flex; flex: 1 1 0; flex-direction: column; min-height: 420px; overflow: hidden; }"));
  assert.ok(style.textContent.includes("padding: 7px 7px 12px"), "the last lane row keeps an 8–12px bottom gap");
  panel.destroy();
});

test("a paginated lane caps the first page and appends pages", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const firstPage = Array.from({ length: 200 }, (_, index) => ({
    id: "t-" + String(index + 1),
    title: "Paged " + String(index + 1),
    state: "pending",
    role: "coder",
    owner: "",
    scope: [],
    after: [],
    reason: "",
  }));
  snapshot.tasks = firstPage;
  snapshot.stats = { total: 50000, byState: { pending: 50000 }, byRole: {}, oldestPending: null };
  snapshot.lanePages = {
    pending: { total: 50000, cursor: 200, hasMore: true },
    claimed: { total: 0, cursor: 0, hasMore: false },
    done: { total: 0, cursor: 0, hasMore: false },
    failed: { total: 0, cursor: 0, hasMore: false },
  };
  let pageCalls = 0;
  let detailCalls = 0;
  const nextPage = Array.from({ length: 200 }, (_, index) => ({
    id: "t-" + String(index + 201),
    title: "Paged " + String(index + 201),
    state: "pending",
    role: "coder",
    owner: "",
    scope: [],
    after: [],
    reason: "",
  }));
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("/api/tasks?state=pending&cursor=200")) {
        pageCalls += 1;
        return response({ ok: true, items: nextPage, total: 50000, cursor: 400, hasMore: true });
      }
      if (textUrl.startsWith("/api/tasks/")) {
        detailCalls += 1;
        return response({ ok: true, task: { id: "t-1", title: "Detail title", state: "pending" } });
      }
      throw new Error("unexpected url: " + textUrl);
    },
    intervalMs: 60000,
  });
  await settle();
  let pendingLane = byClass(harness.root, "hive-lane-pending")[0];
  assert.ok(collectText(byClass(pendingLane, "hive-count")[0]).includes("200 / 50000"));
  assert.ok(byClass(harness.root, "hive-card").length < 200, "virtual DOM stays bounded");
  assert.ok(collectText(pendingLane).includes("Load more"));
  byClass(pendingLane, "hive-lane-more")[0].dispatch("click");
  await settle();
  pendingLane = byClass(harness.root, "hive-lane-pending")[0];
  assert.ok(collectText(byClass(pendingLane, "hive-count")[0]).includes("400 / 50000"));
  assert.equal(pageCalls, 1);

  const laneList = byClass(harness.root, "hive-lane-cards")[0];
  laneList.clientHeight = 480;
  laneList.scrollHeight = 6000;
  laneList.scrollTop = 280;
  laneList.dispatch("scroll");
  assert.ok(
    collectText(byClass(harness.root, "hive-lane-pending")[0]).includes("400 / 50000"),
    "scrolling the virtual window keeps the loaded / total count",
  );

  const firstCard = byClass(harness.root, "hive-card")[0];
  firstCard.dispatch("click");
  await settle();
  assert.equal(detailCalls, 1, "the detail is fetched by id");
  assert.equal(byClass(harness.root, "hive-dialog-title")[0].textContent, "Detail title");
  panel.destroy();
});

test("lane pagination keeps scroll position and stays inside the list", async () => {
  async function mountPaged({ atBottom = false, auto = false } = {}) {
    const harness = createHarness();
    const snapshot = createSnapshot();
    const firstPage = Array.from({ length: 200 }, (_, index) => ({
      id: "t-" + String(index + 1), title: "Paged " + String(index + 1), state: "pending", role: "coder",
    }));
    snapshot.tasks = firstPage;
    snapshot.stats = { total: 400, byState: { pending: 400 }, byRole: {}, oldestPending: null };
    snapshot.lanePages = {
      pending: { total: 400, cursor: 200, hasMore: true },
      claimed: { total: 0, cursor: 0, hasMore: false },
      done: { total: 0, cursor: 0, hasMore: false },
      failed: { total: 0, cursor: 0, hasMore: false },
    };
    let pageCalls = 0;
    let pageHeight = 5600;
    const nextPage = Array.from({ length: 200 }, (_, index) => ({
      id: "t-" + String(index + 201), title: "Paged " + String(index + 201), state: "pending", role: "coder",
    }));
    const panel = mount(harness.root, {
      fetch: async (url) => {
        const textUrl = String(url);
        if (textUrl.endsWith("/snapshot")) return response(snapshot);
        if (textUrl.includes("/api/tasks?state=pending&cursor=200")) {
          pageCalls += 1;
          pageHeight = 6000;
          return response({ ok: true, items: nextPage, total: 400, cursor: 400, hasMore: false });
        }
        if (textUrl.startsWith("/api/tasks/")) return response({ ok: true, task: { ...firstPage[0], title: "Detail" } });
        throw new Error("unexpected url: " + textUrl);
      },
      intervalMs: 60000,
    });
    await settle();
    const lane = byClass(harness.root, "hive-lane-pending")[0];
    const list = byClass(lane, "hive-lane-cards")[0];
    list.clientHeight = 200;
    list.scrollTop = atBottom ? 5400 : 50;
    Object.defineProperty(list, "scrollHeight", { configurable: true, get: () => pageHeight });
    if (auto) {
      list.scrollTop = 5450;
      list.dispatch("scroll");
      await settle();
    }
    return { harness, panel, lane, list, pageCalls: () => pageCalls };
  }

  const buttonCase = await mountPaged();
  assert.equal(byClass(buttonCase.lane, "hive-lane-more-top").length, 0, "the lane header has no load-more entry");
  const bottomMore = byClass(buttonCase.lane, "hive-lane-more")[0];
  assert.ok(bottomMore, "the load-more control lives at the bottom of the list");
  bottomMore.dispatch("click");
  await settle();
  assert.equal(buttonCase.pageCalls(), 1);
  assert.equal(buttonCase.list.scrollTop, 50, "appending leaves scrollTop completely unchanged");
  assert.notEqual(buttonCase.list.scrollTop, 0, "appending never jumps to the absolute top");
  assert.equal(byClass(buttonCase.lane, "hive-lane-latest").length, 0, "Back to latest is gone");
  assert.ok(byClass(buttonCase.lane, "hive-lane-menu-button")[0], "the lane header has a more menu");
  assert.ok(collectText(byClass(buttonCase.lane, "hive-count")[0]).includes("400"));
  assert.ok(collectText(byClass(buttonCase.harness.root, "hive-lane-claimed")[0]).includes("0"), "other lanes are untouched");
  buttonCase.panel.destroy();

  const bottomCase = await mountPaged({ atBottom: true });
  byClass(bottomCase.lane, "hive-lane-more")[0].dispatch("click");
  await settle();
  assert.equal(bottomCase.list.scrollTop, 5400, "even a bottom-sticky list does not move after append");
  bottomCase.panel.destroy();

  const autoCase = await mountPaged({ auto: true });
  assert.equal(autoCase.pageCalls(), 1, "only the lane list scroll triggers the next page");
  const doc = autoCase.harness.doc;
  dispatchDocument(doc, "scroll");
  byClass(autoCase.harness.root, "hive-event-list")[0].dispatch("scroll");
  await settle();
  assert.equal(autoCase.pageCalls(), 1, "window and events scrolling do not paginate tasks");
  autoCase.panel.destroy();
});

test("the lane loading row sits at the list bottom without hiding loaded rows", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const firstPage = Array.from({ length: 200 }, (_, index) => ({
    id: "t-" + String(index + 1), title: "Paged " + String(index + 1), state: "pending", role: "coder",
  }));
  snapshot.tasks = firstPage;
  snapshot.stats = { total: 400, byState: { pending: 400 }, byRole: {}, oldestPending: null };
  snapshot.lanePages = {
    pending: { total: 400, cursor: 200, hasMore: true },
    claimed: { total: 0, cursor: 0, hasMore: false },
    done: { total: 0, cursor: 0, hasMore: false },
    failed: { total: 0, cursor: 0, hasMore: false },
  };
  let resolvePage;
  const gate = new Promise((resolve) => { resolvePage = resolve; });
  let pageCalls = 0;
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("/api/tasks?state=pending")) { pageCalls += 1; return gate; }
      if (textUrl.startsWith("/api/tasks/")) return response({ ok: true, task: firstPage[0] });
      throw new Error("unexpected url: " + textUrl);
    },
    intervalMs: 60000,
  });
  await settle();
  const lane = byClass(harness.root, "hive-lane-pending")[0];
  const list = byClass(lane, "hive-lane-cards")[0];
  const loadedBefore = byClass(harness.root, "hive-card").length;
  byClass(lane, "hive-lane-more")[0].dispatch("click");
  const loading = byClass(lane, "hive-lane-loading")[0];
  assert.equal(loading.className.includes("is-hidden"), false);
  assert.equal(byClass(harness.root, "hive-card").length, loadedBefore);
  assert.equal(pageCalls, 1);
  resolvePage(response({ ok: true, items: [], total: 400, cursor: 200, hasMore: true }));
  await settle();
  assert.equal(loading.className.includes("is-hidden"), true);
  panel.destroy();
});

test("changing repository or filter resets lanes to the top", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.startsWith("/api/tasks/")) return response({ ok: true, task: createSnapshot().tasks[0] });
      throw new Error("unexpected url: " + textUrl);
    },
    intervalMs: 60000,
  });
  await settle();
  let list = byClass(byClass(harness.root, "hive-lane-pending")[0], "hive-lane-cards")[0];
  list.scrollTop = 120;
  const pendingChip = byClass(harness.root, "hive-stage-chip").find((chip) => collectText(chip).startsWith("pending"));
  pendingChip.dispatch("click");
  list = byClass(byClass(harness.root, "hive-lane-pending")[0], "hive-lane-cards")[0];
  assert.equal(list.scrollTop, 0, "filter changes reset lane scroll");

  list.scrollTop = 120;
  panel.setSnapshot({ ...snapshot, repo: "/repo/other" });
  list = byClass(byClass(harness.root, "hive-lane-pending")[0], "hive-lane-cards")[0];
  assert.equal(list.scrollTop, 0, "repository changes reset lane scroll");
  panel.destroy();
});

test("load more requests 50 rows and appends only that page", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const allTasks = Array.from({ length: 213 }, (_, index) => ({
    id: "t-" + String(index + 1),
    title: "Paged " + String(index + 1),
    state: "pending",
    role: "coder",
  }));
  snapshot.tasks = allTasks.slice(0, 50);
  snapshot.stats = { total: 213, byState: { pending: 213 }, byRole: { coder: 213 }, oldestPending: null };
  snapshot.lanePages = {
    pending: { total: 213, cursor: "c-50", hasMore: true },
    claimed: { total: 0, cursor: "", hasMore: false },
    done: { total: 0, cursor: "", hasMore: false },
    failed: { total: 0, cursor: "", hasMore: false },
  };
  const urls = [];
  let pageCalls = 0;
  const fetch = async (url) => {
    const textUrl = String(url);
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl.includes("/api/tasks?")) {
      urls.push(textUrl);
      pageCalls += 1;
      const start = pageCalls * 50;
      const items = allTasks.slice(start, start + 50);
      return response({
        ok: true,
        items,
        total: 213,
        cursor: "c-" + String(start + items.length),
        hasMore: start + items.length < 213,
      });
    }
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, intervalMs: 60000 });
  await settle();
  let lane = byClass(harness.root, "hive-lane-pending")[0];
  let list = byClass(lane, "hive-lane-cards")[0];
  assert.ok(collectText(byClass(lane, "hive-count")[0]).includes("50 / 213"));
  list.clientHeight = 400;
  const heightBefore = list.clientHeight;
  byClass(lane, "hive-lane-more")[0].dispatch("click");
  await settle();
  assert.equal(pageCalls, 1);
  assert.ok(urls[0].includes("limit=50"), "the request asks the server for one 50-row page");
  lane = byClass(harness.root, "hive-lane-pending")[0];
  list = byClass(lane, "hive-lane-cards")[0];
  assert.ok(collectText(byClass(lane, "hive-count")[0]).includes("100 / 213"), "only the returned 50 rows are appended");
  assert.equal(list.clientHeight, heightBefore, "appending a page never changes the lane height");

  list.scrollHeight = 1600;
  list.clientHeight = 400;
  list.scrollTop = 1200;
  list.dispatch("scroll");
  await settle();
  assert.equal(pageCalls, 2, "scrolling to the bottom loads the next page");
  const lastLane = byClass(harness.root, "hive-lane-pending")[0];
  assert.ok(collectText(byClass(lastLane, "hive-count")[0]).includes("150 / 213"));

  const style = harness.doc.querySelector("style[data-hive-panel-overlays]");
  const rules = [...style.textContent.matchAll(/\.hive-lane-cards\s*\{([^}]*)\}/g)].map((match) => match[1]);
  assert.ok(rules.some((rule) => /overflow-y:\s*auto/.test(rule)), "the lane list owns its vertical scrollbar");
  assert.ok(rules.some((rule) => /min-height:\s*224px/.test(rule) && /flex:\s*1 1 auto/.test(rule)), "the list is a fixed flex viewport, not content height");
  panel.destroy();
});

test("a 50k lane keeps bounded DOM data and recycles old pages", async () => {
  const harness = createHarness();
  const firstPage = Array.from({ length: 200 }, (_, index) => ({
    id: "t-" + String(index + 1), title: "Task " + String(index + 1), state: "pending", role: "coder",
  }));
  const snapshot = createSnapshot();
  snapshot.tasks = firstPage;
  snapshot.stats = { total: 50000, byState: { pending: 50000 }, byRole: {}, oldestPending: null };
  snapshot.lanePages = {
    pending: { total: 50000, cursor: 200, hasMore: true },
    claimed: { total: 0, cursor: 0, hasMore: false },
    done: { total: 0, cursor: 0, hasMore: false },
    failed: { total: 0, cursor: 0, hasMore: false },
  };
  const nextPage = Array.from({ length: 200 }, (_, index) => ({
    id: "n-" + String(index + 1), title: "Next " + String(index + 1), state: "pending", role: "coder",
  }));
  let pageCalls = 0;
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("/api/tasks?state=pending&cursor=0")) return response({ ok: true, items: firstPage, total: 50000, cursor: 200, hasMore: true });
      if (textUrl.includes("/api/tasks?state=pending&cursor=5000")) {
        pageCalls += 1;
        return response({ ok: true, items: nextPage, total: 50000, cursor: 5200, hasMore: true });
      }
      if (textUrl.startsWith("/api/tasks/")) return response({ ok: true, task: firstPage[0] });
      throw new Error("unexpected url: " + textUrl);
    },
    intervalMs: 60000,
  });
  const started = Date.now();
  await settle();
  assert.ok(Date.now() - started < 3000, "the first page paints quickly");
  assert.ok(byClass(harness.root, "hive-card").length <= 80, "the initial DOM is bounded");
  const lane = byClass(harness.root, "hive-lane-pending")[0];
  assert.ok(collectText(byClass(lane, "hive-count")[0]).includes("200 / 50000"));

  // Pretend 25 pages were already loaded: the per-lane data cap still applies.
  const loaded = Array.from({ length: 5000 }, (_, index) => ({
    id: "loaded-" + String(index + 1), title: "Loaded " + String(index + 1), state: "pending", role: "coder",
  }));
  panel.setSnapshot({
    ...snapshot,
    tasks: loaded,
    lanePages: { ...snapshot.lanePages, pending: { total: 50000, cursor: 5000, hasMore: true } },
  });
  assert.ok(byClass(harness.root, "hive-card").length <= 80, "the DOM stays bounded for 5000 loaded rows");
  const loadedLane = byClass(harness.root, "hive-lane-pending")[0];
  assert.ok(collectText(byClass(loadedLane, "hive-count")[0]).includes("5000 / 50000"));
  byClass(loadedLane, "hive-lane-more")[0].dispatch("click");
  await settle();
  assert.equal(pageCalls, 1);
  const afterLane = byClass(harness.root, "hive-lane-pending")[0];
  assert.ok(collectText(byClass(afterLane, "hive-count")[0]).includes("5000 / 50000"), "the loaded data cap stays at 5000");
  assert.ok(byClass(harness.root, "hive-card").length <= 80, "appending a page does not grow the DOM");
  assert.ok(collectText(byClass(afterLane, "hive-lane-recycle")[0]).includes("Recycled 200 older tasks"));
  const reload = byClass(afterLane, "hive-lane-recycle-reload")[0];
  reload.dispatch("click");
  await settle();
  const reloadedLane = byClass(harness.root, "hive-lane-pending")[0];
  assert.ok(collectText(byClass(reloadedLane, "hive-count")[0]).includes("200 / 50000"), "reload brings the newest page back");
  assert.equal(byClass(reloadedLane, "hive-lane-cards")[0].scrollTop, 0);
  assert.equal(byClass(reloadedLane, "hive-lane-recycle")[0].className.includes("is-hidden"), true);
  panel.destroy();
});

test("a task detail dialog is a single reused instance", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.startsWith("/api/tasks/")) return response({ ok: true, task: snapshot.tasks[0] });
      throw new Error("unexpected url: " + textUrl);
    },
    intervalMs: 60000,
  });
  await settle();
  const card = byClass(harness.root, "hive-card").find((node) => collectText(node).includes("First task"));
  card.dispatch("click");
  card.dispatch("click");
  await settle();
  let dialogs = byClass(harness.root, "hive-card-dialog");
  assert.equal(dialogs.length, 1, "rapid clicks keep one dialog instance");
  const dialog = dialogs[0];
  assert.equal(dialog.className.includes("is-entering"), true);
  assert.equal(byClass(harness.root, "is-entering").length, 1);

  const refreshed = createSnapshot();
  refreshed.tasks[0].title = "Updated title";
  panel.setSnapshot(refreshed);
  await settle();
  dialogs = byClass(harness.root, "hive-card-dialog");
  assert.equal(dialogs.length, 1, "snapshot refresh does not create a second dialog");
  assert.equal(dialogs[0], dialog, "snapshot refresh reuses the dialog node");
  assert.equal(byClass(dialogs[0], "hive-dialog-title")[0].textContent, "First task", "fixed tasks are not re-rendered by polling");
  assert.equal(byClass(harness.root, "is-entering").length, 1, "the enter animation class is not replayed");

  byClass(dialog, "hive-dialog-close")[0].dispatch("click");
  assert.equal(byClass(harness.root, "hive-card-dialog").length, 0, "closing removes the node");
  panel.destroy();
});

function wheelEvent(deltaY, deltaMode = 0) {
  const event = { deltaY, deltaMode, defaultPrevented: false };
  event.preventDefault = () => { event.defaultPrevented = true; };
  return event;
}

test("lane pagination failure renders a retry row at the list bottom", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const firstPage = Array.from({ length: 200 }, (_, index) => ({
    id: "p-" + String(index + 1),
    title: "Paged " + String(index + 1),
    state: "pending",
    role: "coder",
  }));
  snapshot.tasks = firstPage;
  snapshot.stats = { total: 400, byState: { pending: 400 }, byRole: { coder: 400 }, oldestPending: null };
  snapshot.lanePages = {
    pending: { total: 400, cursor: "200", hasMore: true },
    claimed: { total: 0, cursor: "", hasMore: false },
    done: { total: 0, cursor: "", hasMore: false },
    failed: { total: 0, cursor: "", hasMore: false },
  };
  const fail = true;
  const fetch = async (url) => {
    const textUrl = String(url);
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl.includes("/api/tasks?")) {
      if (fail) return { ok: false, status: 500, headers: { get: () => "text/plain" }, text: async () => "boom", json: async () => ({}) };
      return response({ ok: true, items: [], total: 400, cursor: "", hasMore: false });
    }
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, intervalMs: 60000 });
  await settle();
  const lane = byClass(harness.root, "hive-lane-pending")[0];
  assert.equal(collectText(byClass(lane, "hive-lane-head")[0]).includes("Load more"), false, "the lane title has no load-more entry");
  byClass(lane, "hive-lane-more")[0].dispatch("click");
  await settle();
  const currentLane = byClass(harness.root, "hive-lane-pending")[0];
  const paging = byClass(currentLane, "hive-lane-paging")[0];
  const errorRow = byClass(currentLane, "hive-lane-page-error")[0];
  assert.ok(errorRow, "a failed page keeps a bottom retry row");
  assert.equal(errorRow.parentNode, paging, "the retry row is the lane's bottom paging row");
  assert.ok(collectText(errorRow).includes("Could not load more · Retry"));
  assert.equal(byClass(currentLane, "hive-lane-more")[0].className.includes("is-hidden"), true);
  panel.destroy();
});

test("lane and event wheels only consume scrolling they can perform", async () => {
  const harness = createHarness();
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  const lane = byClass(harness.root, "hive-lane-pending")[0];
  const list = byClass(lane, "hive-lane-cards")[0];
  list.clientHeight = 200;
  list.scrollHeight = 1000;
  list.scrollTop = 100;
  let event = wheelEvent(100);
  list.dispatch("wheel", event);
  assert.equal(event.defaultPrevented, true);
  assert.equal(list.scrollTop, 200, "an overflowing list scrolls itself");

  list.scrollTop = 800;
  event = wheelEvent(100);
  list.dispatch("wheel", event);
  assert.equal(event.defaultPrevented, false, "the bottom edge lets the wheel bubble to the window");
  assert.equal(list.scrollTop, 800);

  list.scrollTop = 0;
  event = wheelEvent(-100);
  list.dispatch("wheel", event);
  assert.equal(event.defaultPrevented, false, "the top edge lets the wheel bubble to the window");

  list.clientHeight = 1000;
  list.scrollHeight = 1000;
  event = wheelEvent(100);
  list.dispatch("wheel", event);
  assert.equal(event.defaultPrevented, false, "a list without a scrollbar never consumes the wheel");

  const claimedList = byClass(byClass(harness.root, "hive-lane-claimed")[0], "hive-lane-cards")[0];
  claimedList.clientHeight = 200;
  claimedList.scrollHeight = 1000;
  claimedList.scrollTop = 0;
  event = wheelEvent(-100);
  claimedList.dispatch("wheel", event);
  assert.equal(event.defaultPrevented, false, "other lanes keep the same edge behavior");

  const events = byClass(harness.root, "hive-event-list")[0];
  events.clientHeight = 100;
  events.scrollHeight = 500;
  events.scrollTop = 100;
  event = wheelEvent(80);
  events.dispatch("wheel", event);
  assert.equal(event.defaultPrevented, true, "the event list scrolls itself");
  events.scrollTop = 400;
  event = wheelEvent(80);
  events.dispatch("wheel", event);
  assert.equal(event.defaultPrevented, false, "the event list also bubbles at its edge");
  panel.destroy();
});

test("the events strip is fixed, paginated, capped and filterable", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const first = Array.from({ length: 80 }, (_, index) => ({
    ts: new Date(Date.UTC(2026, 11, 4, 2, 0, index)).toISOString(),
    kind: index % 2 === 0 ? "task_run" : "board",
    task: "t-" + index,
    actor: "w1",
  }));
  snapshot.events = first;
  snapshot.eventTotal = 5000;
  snapshot.eventKinds = [{ kind: "task_run", count: 4000 }, { kind: "board", count: 1000 }];
  let eventCalls = 0;
  let lastUrl = "";
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      lastUrl = textUrl;
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("/api/events?")) {
        eventCalls += 1;
        return response({ ok: true, items: Array.from({ length: 80 }, (_, index) => ({
          ts: new Date(Date.UTC(2026, 11, 3, 2, 0, index)).toISOString(),
          kind: "old-" + index, task: "old-" + index, actor: "w2",
        })), total: 5000, cursor: 160, hasMore: true });
      }
      if (textUrl.startsWith("/api/tasks/")) return response({ ok: true, task: snapshot.tasks[0] });
      throw new Error("unexpected url: " + textUrl);
    },
    intervalMs: 60000,
  });
  await settle();
  const drawer = byClass(harness.root, "hive-events-drawer")[0];
  const list = byClass(drawer, "hive-event-list")[0];
  assert.equal(byClass(harness.root, "hive-events-toggle").length, 0);
  assert.ok(collectText(byClass(drawer, "hive-events-count")[0]).includes("80 / 5000"));
  list.clientHeight = 200;
  list.scrollHeight = 800;
  list.scrollTop = 600;
  list.dispatch("scroll");
  await settle();
  assert.equal(eventCalls, 1);
  assert.ok(collectText(byClass(drawer, "hive-events-count")[0]).includes("160 / 5000"));
  assert.equal(list.scrollTop, 600, "appending events keeps scrollTop unchanged");

  const filter = byClass(drawer, "hive-events-filter")[0];
  filter.value = "task_run";
  filter.dispatch("change");
  await settle();
  assert.equal(eventCalls, 2);
  assert.ok(lastUrl.includes("kind=task_run"), "filtering happens on the server");
  assert.equal(list.scrollTop, 0, "filter changes return to the top");

  panel.destroy();
});

test("event data is capped at 5000 with a recycle notice", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.events = Array.from({ length: 80 }, (_, index) => ({
    ts: new Date(Date.UTC(2026, 11, 4, 2, 0, index)).toISOString(),
    kind: "task_run", task: "new-" + index, actor: "w1",
  }));
  snapshot.eventTotal = 5040;
  snapshot.eventKinds = [{ kind: "task_run", count: 5040 }];
  let pageCalls = 0;
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("/api/events?")) {
        const match = /cursor=(\d+)/.exec(textUrl);
        const cursor = match ? Number(match[1]) : 0;
        pageCalls += 1;
        const items = Array.from({ length: 80 }, (_, index) => ({
          ts: new Date(Date.UTC(2026, 10, 1, 2, 0, cursor + index)).toISOString(),
          kind: "task_run", task: "old-" + String(cursor + index), actor: "w2",
        }));
        return response({ ok: true, items, total: 5040, cursor: cursor + items.length, hasMore: cursor + items.length < 5040 });
      }
      if (textUrl.startsWith("/api/tasks/")) return response({ ok: true, task: snapshot.tasks[0] });
      throw new Error("unexpected url: " + textUrl);
    },
    intervalMs: 60000,
  });
  await settle();
  const list = byClass(harness.root, "hive-event-list")[0];
  list.clientHeight = 200;
  list.scrollHeight = 100000;
  list.scrollTop = 99900;
  for (let page = 0; page < 62; page += 1) {
    list.dispatch("scroll");
    await settle();
  }
  assert.equal(pageCalls, 62);
  assert.ok(collectText(byClass(harness.root, "hive-events-count")[0]).includes("5000 / 5040"));
  assert.ok(collectText(byClass(harness.root, "hive-events-recycle")[0]).includes("Recycled 40 older events"));
  assert.equal(list.scrollTop, 99900, "event appends keep scrollTop fixed");
  panel.destroy();
});

test("focus and visibility refresh immediately without a full snapshot reload", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  let statusCalls = 0;
  let snapshotCalls = 0;
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/status")) { statusCalls += 1; return response(snapshot); }
      if (textUrl.endsWith("/snapshot")) { snapshotCalls += 1; return actionStarted ? heldSnapshot.promise : response(snapshot); }
      if (textUrl.includes("/api/hive-runner")) return response({ repos: [] });
      throw new Error("unexpected url: " + textUrl);
    },
    supervisorUrl: "/api/hive-runner",
    intervalMs: 60000,
  });
  await settle();
  const statusBefore = statusCalls;
  const snapshotBefore = snapshotCalls;
  harness.view.dispatch("focus");
  await settle();
  assert.ok(statusCalls > statusBefore, "focus refreshes the status immediately");
  assert.equal(snapshotCalls, snapshotBefore, "focus does not force a full snapshot reload");

  harness.doc.hidden = true;
  dispatchDocument(harness.doc, "visibilitychange", {});
  const visibleStatus = statusCalls;
  harness.doc.hidden = false;
  dispatchDocument(harness.doc, "visibilitychange", {});
  await settle();
  assert.ok(statusCalls > visibleStatus, "returning to visible refreshes immediately");
  assert.equal(snapshotCalls, snapshotBefore, "returning to visible does not force a full snapshot reload");
  panel.destroy();
});

test("visible polling keeps a fixed five-second interval and pauses while hidden", async () => {
  const harness = createHarness();
  let statusCalls = 0;
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/status")) { statusCalls += 1; return response(createSnapshot()); }
      if (textUrl.endsWith("/snapshot")) return response(createSnapshot());
      throw new Error("unexpected url: " + textUrl);
    },
  });
  await settle();
  assert.equal(harness.intervals.length, 1);
  assert.equal(harness.intervals[0].delay, 5000);
  const before = statusCalls;
  harness.intervals[0].handler();
  await settle();
  assert.ok(statusCalls > before, "the visible poll refreshes status");
  harness.doc.hidden = true;
  dispatchDocument(harness.doc, "visibilitychange", {});
  const visibleTimer = harness.intervals.length;
  assert.ok(harness.cleared.length > 0, "hiding the page stops the timer");
  assert.equal(harness.intervals.length, visibleTimer, "hiding does not schedule a new poll");
  panel.destroy();
});

test("a stale status response cannot overwrite a newer one", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  let statusCalls = 0;
  const pending = [];
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/status")) {
        statusCalls += 1;
        if (statusCalls === 1) return response(snapshot);
        const wait = deferred();
        pending.push(wait);
        return wait.promise;
      }
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      throw new Error("unexpected url: " + textUrl);
    },
    intervalMs: 60000,
  });
  await settle();
  harness.view.dispatch("focus");
  await settle();
  harness.view.dispatch("focus");
  await settle();
  assert.equal(pending.length, 2, "both focus polls issued a status request");
  const newer = { ...snapshot, stats: { ...snapshot.stats, total: 7 } };
  const older = { ...snapshot, stats: { ...snapshot.stats, total: 1 } };
  pending[1].resolve(response(newer));
  await settle();
  const totalNode = () => byClass(harness.root, "hive-stat").find((node) => node.className.includes("is-total"));
  assert.ok(collectText(totalNode()).includes("7"));
  pending[0].resolve(response(older));
  await settle();
  assert.ok(collectText(totalNode()).includes("7"), "the older response is discarded");
  panel.destroy();
});

test("a successful task action moves the card before the server refresh lands", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.tasks = [{ id: "f-1", title: "Failed task", state: "failed", role: "coder" }];
  snapshot.stats = { total: 1, byState: { failed: 1 }, byRole: { coder: 1 }, oldestPending: null };
  snapshot.lanePages = {
    pending: { total: 0, cursor: "", hasMore: false },
    claimed: { total: 0, cursor: "", hasMore: false },
    done: { total: 0, cursor: "", hasMore: false },
    failed: { total: 1, cursor: "1", hasMore: false },
  };
  const action = deferred();
  const heldSnapshot = deferred();
  let actionStarted = false;
  let snapshotCalls = 0;
  let statusCalls = 0;
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/actions/retry")) { actionStarted = true; return action.promise; }
      if (textUrl.includes("/api/status")) { statusCalls += 1; return response(snapshot); }
      if (textUrl.endsWith("/snapshot")) { snapshotCalls += 1; return actionStarted ? heldSnapshot.promise : response(snapshot); }
      if (textUrl.includes("/api/hive-runner")) return response({ repos: [] });
      throw new Error("unexpected url: " + textUrl);
    },
    supervisorUrl: "/api/hive-runner",
    intervalMs: 60000,
  });
  await settle();
  byClass(byClass(harness.root, "hive-lane-failed")[0], "hive-card")[0].dispatch("click");
  const drawer = byClass(harness.root, "hive-drawer")[0];
  buttonByText(drawer, "retry").dispatch("click");
  action.resolve(response({ ok: true, code: 0, stdout: "", stderr: "" }));
  await settle();
  const pendingLane = byClass(harness.root, "hive-lane-pending")[0];
  const failedLane = byClass(harness.root, "hive-lane-failed")[0];
  assert.ok(collectText(pendingLane).includes("Failed task"), "the card moves to pending immediately");
  assert.equal(collectText(failedLane).includes("Failed task"), false, "the old lane drops it immediately");
  assert.ok(snapshotCalls > 0, "the server refresh is already in flight");
  heldSnapshot.resolve(response(snapshot));
  await settle();
  panel.destroy();
});

test("the first data frame uses the real lane viewport and does not repaint", async () => {
  const harness = createHarness();
  let rectHeight = 560;
  const originalCreate = harness.doc.createElement.bind(harness.doc);
  harness.doc.createElement = (tag) => {
    const node = originalCreate(tag);
    if (String(tag).toLowerCase() === "div") {
      node.getBoundingClientRect = () => ({ x: 0, y: 0, width: 240, height: rectHeight, top: 0, left: 0, right: 240, bottom: rectHeight });
    }
    return node;
  };
  const observers = [];
  harness.view.ResizeObserver = class {
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe() {}
    disconnect() {}
  };
  const snapshot = createSnapshot();
  snapshot.tasks = Array.from({ length: 40 }, (_, index) => ({
    id: "t-" + String(index + 1),
    title: "Task " + String(index + 1),
    state: "pending",
    role: "coder",
  }));
  snapshot.stats = { total: 40, byState: { pending: 40 }, byRole: {}, oldestPending: null };
  let resolveSnapshot;
  const pending = new Promise((resolve) => { resolveSnapshot = resolve; });
  const panel = mount(harness.root, {
    fetch: () => pending,
    intervalMs: 60000,
  });
  assert.equal(byClass(harness.root, "hive-card").length, 0);
  panel.setSnapshot(snapshot);
  const lane = byClass(harness.root, "hive-lane-pending")[0];
  assert.equal(byClass(lane, "hive-card").length, 24, "the first synchronized frame renders the viewport plus overscan");
  assert.equal(byClass(harness.root, "hive-skeleton")[0].className.includes("is-hidden"), true);
  const firstNode = byClass(lane, "hive-card")[0];
  for (const observer of observers) observer.callback();
  assert.equal(byClass(lane, "hive-card").length, 24, "a same-size resize callback does not repaint");
  assert.equal(byClass(lane, "hive-card")[0], firstNode);

  rectHeight = 280;
  for (const observer of observers) observer.callback();
  assert.equal(byClass(lane, "hive-card").length, 14, "a real resize recalculates the visible rows");
  void resolveSnapshot;
  panel.destroy();
});


test("task detail is a static one-shot snapshot", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const task = snapshot.tasks[0];
  task.state = "claimed";
  task.lastRun = {
    cardId: "t-1",
    agent: "dsh",
    status: "running",
    startedAt: new Date(Date.now() - 60_000).toISOString(),
    lastHeartbeat: new Date().toISOString(),
    output: "snapshot output",
  };
  let detailCalls = 0;
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
      if (textUrl.startsWith("/api/tasks/")) {
        detailCalls += 1;
        return response({ ok: true, task });
      }
      throw new Error("unexpected url: " + textUrl);
    },
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-card").find((card) => collectText(card).includes("First task")).dispatch("click");
  await settle();
  assert.equal(detailCalls, 1, "opening the dialog fetches the task once");
  assert.equal(harness.intervals.some((entry) => entry.delay === 3000), false, "the detail dialog never starts a poll timer");
  const dialog = byClass(harness.root, "hive-card-dialog")[0];
  assert.equal(byClass(dialog, "hive-dialog-refresh").length, 0, "there is no refresh control");
  const body = byClass(dialog, "hive-card-body")[0];
  task.lastRun.output = "changed after open";
  panel.setSnapshot(snapshot);
  assert.equal(byClass(harness.root, "hive-card-body")[0], body, "snapshot refresh does not touch the static detail");
  assert.equal(detailCalls, 1, "snapshot refresh does not fetch the detail again");

  byClass(dialog, "hive-dialog-close")[0].dispatch("click");
  byClass(harness.root, "hive-card").find((card) => collectText(card).includes("First task")).dispatch("click");
  await settle();
  assert.equal(detailCalls, 2, "reopening fetches the latest task again");
  panel.destroy();
});

test("a dependency outside the loaded page renders its id placeholder", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.tasks[0].after = ["missing-dep"];
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
      if (textUrl.startsWith("/api/tasks/")) return response({ ok: true, task: snapshot.tasks[0] });
      throw new Error("unexpected url: " + textUrl);
    },
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-card").find((card) => collectText(card).includes("First task")).dispatch("click");
  await settle();
  const dialog = byClass(harness.root, "hive-card-dialog")[0];
  assert.ok(collectText(dialog).includes("Dependency relationships"), "the dependency section is not silently dropped");
  assert.ok(collectText(dialog).includes("missing-dep"), "an unloaded dependency keeps its id");
  panel.destroy();
});

test("events are rendered as human sentences with collapsed raw details", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.tasks[0].title = "实现背景音乐生成";
  snapshot.events = [
    { ts: "2026-12-04T06:03:00.000Z", kind: "task_claim", actor: "dsh", task: "t-1" },
    { ts: "2026-12-04T06:10:00.000Z", kind: "commit_announce", actor: "dsh", paths: ["apps/web/a.ts", "apps/web/b.ts", "apps/web/c.ts"] },
    { ts: "2026-12-04T06:12:00.000Z", kind: "arch_review", actor: "女王", card: "t-1", verdict: "reject", findings: ["x.ts 需要修改"] },
    { ts: "2026-12-04T06:14:00.000Z", kind: "task_add", actor: "dsh", task: "missing-id" },
    { ts: "2026-12-04T06:16:00.000Z", kind: "service_started", actor: "hive-runner", service: "web" },
    { ts: "2026-12-04T06:18:00.000Z", kind: "mystery_kind", actor: "dsh" },
  ];
  snapshot.eventTotal = 6;
  snapshot.eventKinds = [];
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
    t: (key) => messages.zh[key] ?? key,
  });
  await settle();
  const rows = byClass(harness.root, "hive-event");
  assert.equal(rows.length, 6);
  const all = collectText(byClass(harness.root, "hive-event-list")[0]);
  assert.ok(all.includes("认领了任务《实现背景音乐生成》"));
  assert.ok(all.includes("提交了 3 个文件（apps/web/a.ts…）"));
  assert.ok(all.includes("驳回了任务《实现背景音乐生成》的评审"));
  assert.ok(all.includes("要求修改 x.ts 需要修改"));
  assert.ok(all.includes("创建了任务《未知任务》"), "an unknown task never exposes its id");
  assert.ok(all.includes("服务启动：web"));
  assert.ok(all.includes("其它事件：mystery_kind"));
  for (const row of rows) {
    const details = byClass(row, "hive-event-raw")[0];
    assert.ok(details);
    assert.equal(details.attributes.open, undefined, "details are collapsed by default");
    const detailText = collectText(byClass(row, "hive-event-details")[0]);
    assert.ok(detailText.length > 0);
    assert.ok(!detailText.includes("{") && !detailText.includes('"kind"'), "details contain human fields, not raw JSON");
  }
  panel.destroy();
});

test("task events show board titles without exposing task ids", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.tasks = [{ id: "t-1", title: "Named task", state: "pending", role: "coder" }];
  snapshot.stats = { total: 1, byState: { pending: 1 }, byRole: { coder: 1 }, oldestPending: null };
  snapshot.lanePages = {
    pending: { total: 1, cursor: "1", hasMore: false },
    claimed: { total: 0, cursor: "", hasMore: false },
    done: { total: 0, cursor: "", hasMore: false },
    failed: { total: 0, cursor: "", hasMore: false },
  };
  snapshot.events = [
    { ts: "2026-12-04T06:04:00.000Z", kind: "task_add", actor: "queen", task: "t-1" },
    { ts: "2026-12-04T06:03:00.000Z", kind: "task_done", actor: "dsh", task: "gone-unknown" },
    { ts: "2026-12-04T06:02:00.000Z", kind: "task_done", actor: "dsh", task: "gone-archived", archived: true },
    { ts: "2026-12-04T06:01:00.000Z", kind: "task_done", actor: "dsh", task: "gone-archived-named", archived: true, title: "Archived name" },
  ];
  snapshot.eventTotal = 4;
  snapshot.eventKinds = [];
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  const rows = byClass(harness.root, "hive-event");
  const sentenceOf = (row) => collectText(byClass(row, "hive-event-sentence")[0]);
  const named = rows.find((row) => sentenceOf(row).includes("created task"));
  assert.ok(named);
  assert.ok(sentenceOf(named).includes("Named task"), "the board title is primary");
  assert.equal(byClass(named, "hive-event-task-id").length, 0, "no separate task id is rendered");
  assert.equal(collectText(named).includes("t-1"), false, "the id never appears anywhere in the row");

  const unknown = rows.find((row) => sentenceOf(row).includes("Unknown task"));
  assert.ok(unknown, "a missing title shows the unknown-task label");
  assert.equal(collectText(unknown).includes("gone-unknown"), false, "the fallback id is never shown");

  const archived = rows.find((row) => sentenceOf(row).includes("Archived task") && !sentenceOf(row).includes("Archived name"));
  assert.ok(archived, "an archived task without a title still has a label");
  assert.equal(collectText(archived).includes("gone-archived"), false, "the archived id is never shown");

  const archivedNamed = rows.find((row) => sentenceOf(row).includes("Archived task") && sentenceOf(row).includes("Archived name"));
  assert.ok(archivedNamed, "an archived task keeps its title when known");
  assert.equal(collectText(archivedNamed).includes("gone-archived-named"), false, "the archived id is never shown");
  panel.destroy();
});



test("event actors render roles verbatim and translate system components", async () => {
  function actorsSnapshot() {
    const snapshot = createSnapshot();
    const actors = ["queen", "supervisor", "worker:coder", "worker:custom-role", "dsh", "worker"];
    snapshot.events = actors.map((actor, index) => ({
      ts: new Date(Date.UTC(2026, 11, 4, 6, index)).toISOString(),
      kind: "task_add",
      actor,
      task: "t-1",
    }));
    snapshot.eventTotal = actors.length;
    snapshot.eventKinds = [];
    return snapshot;
  }
  async function sentencesFor(translate) {
    const harness = createHarness();
    const panel = mount(harness.root, {
      fetch: snapshotFetch(actorsSnapshot(), async () => response({ ok: true, stdout: "", stderr: "" })),
      intervalMs: 60000,
      ...(translate ? { t: translate } : {}),
    });
    await settle();
    const sentences = byClass(harness.root, "hive-event").map((row) =>
      collectText(byClass(row, "hive-event-sentence")[0]));
    panel.destroy();
    return sentences;
  }
  const zh = await sentencesFor((key) => messages.zh[key] ?? key);
  assert.ok(zh.some((text) => text.includes("· 女王 ·")));
  assert.ok(zh.some((text) => text.includes("· 监督器 ·")));
  assert.ok(zh.some((text) => text.includes("· coder ·")));
  assert.ok(zh.some((text) => text.includes("· custom-role ·")));
  assert.ok(zh.some((text) => text.includes("· worker ·")));
  assert.ok(zh.some((text) => text.includes("· 智能体 ·")));

  const en = await sentencesFor(null);
  assert.ok(en.some((text) => text.includes("· Queen ·")));
  assert.ok(en.some((text) => text.includes("· Supervisor ·")));
  assert.ok(en.some((text) => text.includes("· coder ·")));
  assert.ok(en.some((text) => text.includes("· custom-role ·")));
  assert.ok(en.some((text) => text.includes("· Agent ·")));
});

test("event drawer fits at least twelve fixed-height rows at 900px", () => {
  const css = readFileSync(new URL("../public/panel.css", import.meta.url), "utf8");
  const drawer = /\.hive-events-drawer \{([^}]*)\}/.exec(css)[1];
  assert.match(drawer, /height:\s*max\(400px,\s*45vh\)/);
  assert.match(drawer, /min-height:\s*400px/);
  assert.doesNotMatch(drawer, /max-height:\s*420px/);
  const row = [...css.matchAll(/\.hive-event \{([^}]*)\}/g)].at(-1)[1];
  assert.match(row, /height:\s*28px/);
  assert.match(row, /min-height:\s*28px/);
  const drawerHeight = Math.max(400, 900 * 0.45);
  const capacity = Math.floor((drawerHeight - 31 - 16) / 28);
  assert.ok(capacity >= 12, "the 900px viewport shows " + String(capacity) + " event rows");
});

test("event refresh keeps the anchored row, scroll and open details", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const makeEvents = (count) => Array.from({ length: count }, (_, index) => ({
    ts: new Date(Date.UTC(2026, 11, 4, 2, 0, index)).toISOString(),
    kind: "task_add",
    actor: "dsh",
    task: "t-1",
  }));
  snapshot.events = makeEvents(30);
  snapshot.eventTotal = 30;
  snapshot.eventKinds = [];
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  const list = byClass(harness.root, "hive-event-list")[0];
  let rows = byClass(list, "hive-event");
  assert.equal(rows.length, 30);
  const anchorRow = rows[10];
  const anchorDetails = byClass(anchorRow, "hive-event-raw")[0];
  anchorDetails.open = true;
  anchorDetails.dispatch("toggle");
  list.scrollTop = 280;
  assert.equal(anchorRow.getBoundingClientRect, undefined);

  snapshot.events = makeEvents(32);
  snapshot.eventTotal = 32;
  panel.setSnapshot(snapshot);
  rows = byClass(list, "hive-event");
  assert.equal(rows.length, 32);
  assert.equal(rows[12], anchorRow, "the same row stays under the viewport anchor");
  assert.equal(list.scrollTop, 336, "the anchor offset is restored after prepending events");
  assert.equal(anchorDetails.open, true, "expanded details survive the refresh");
  assert.equal(byClass(anchorRow, "hive-event-raw")[0], anchorDetails);

  list.scrollTop = 0;
  snapshot.events = makeEvents(34);
  snapshot.eventTotal = 34;
  panel.setSnapshot(snapshot);
  assert.equal(list.scrollTop, 0, "a list already at the top follows new events");
  assert.equal(byClass(list, "hive-event").length, 34);
  assert.equal(anchorDetails.open, true, "prepending new events never folds open details");

  anchorDetails.open = false;
  anchorDetails.dispatch("toggle");
  snapshot.events = makeEvents(36);
  snapshot.eventTotal = 36;
  panel.setSnapshot(snapshot);
  assert.equal(byClass(anchorRow, "hive-event-raw")[0].open, false, "closing details clears the remembered state");
  panel.destroy();
});

test("the event strip CSS keeps a fixed internally scrolling viewport", async () => {
  const harness = createHarness();
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  const style = harness.doc.querySelector("style[data-hive-panel-overlays]");
  const drawer = cssRule(style.textContent, ".hive-events-drawer");
  assert.equal(drawer.height, "max(400px, 45vh)");
  assert.equal(drawer["min-height"], "400px");
  assert.equal(drawer.overflow, "hidden");
  const list = cssRule(style.textContent, ".hive-event-list");
  assert.equal(list["overflow-y"], "auto");
  assert.equal(list["max-height"], "none");
  assert.equal(list["min-height"], "0");
  panel.destroy();
});

test("expanding an event row stays in flow and pushes the following rows", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.events = Array.from({ length: 6 }, (_, index) => ({
    ts: new Date(Date.UTC(2026, 11, 4, 2, 0, index)).toISOString(),
    kind: "task_add", actor: "dsh", task: "t-1",
  }));
  snapshot.eventTotal = 6;
  snapshot.eventKinds = [];
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  const list = byClass(harness.root, "hive-event-list")[0];
  const rows = byClass(list, "hive-event");
  const first = rows[0];
  const second = rows[1];
  const firstDetails = byClass(first, "hive-event-raw")[0];
  const rowHeight = (row) => (byClass(row, "hive-event-raw")[0].open ? 200 : 28);
  const contentTop = (target) => {
    let top = 0;
    for (const child of list.children) {
      if (child === target) break;
      if (String(child.className).includes("hive-event")) top += rowHeight(child);
    }
    return top;
  };
  list.getBoundingClientRect = () => ({ top: 0, height: 400, bottom: 400 });
  for (const row of rows) {
    row.getBoundingClientRect = () => ({
      top: contentTop(row) - list.scrollTop,
      height: rowHeight(row),
      bottom: contentTop(row) - list.scrollTop + rowHeight(row),
    });
  }
  list.scrollTop = 28;
  assert.equal(second.getBoundingClientRect().top, 0);
  assert.equal(list.scrollTop, 28);

  firstDetails.open = true;
  firstDetails.dispatch("toggle");
  assert.equal(first.parentNode, list, "the expanded row stays in the list");
  assert.equal(second.parentNode, list, "following rows stay in the list");
  assert.ok(first.className.includes("is-expanded"));
  assert.equal(firstDetails.open, true);
  assert.ok(collectText(byClass(first, "hive-event-summary")[0]).toLowerCase().includes("details"));
  assert.ok(byClass(first, "hive-event-details")[0], "the detail fields are rendered");
  assert.equal(second.getBoundingClientRect().top, 200 - 28, "the following row moves down by the expanded content");
  assert.equal(list.scrollTop, 28, "expanding a row does not jump the scroll");

  const style = harness.doc.querySelector("style[data-hive-panel-overlays]");
  const expanded = cssRule(style.textContent, ".hive-event.is-expanded");
  assert.equal(expanded.height, "auto");
  assert.equal(expanded.overflow, "visible");
  const detailFields = cssRule(style.textContent, ".hive-event-details");
  assert.equal(detailFields.position, undefined, "detail fields are not absolutely positioned");
  assert.equal(detailFields.display, "flex");
  assert.equal(detailFields.padding, "7px 10px 7px 20px");
  assert.equal(detailFields["border-left"], "3px solid color-mix(in srgb, var(--hive-accent) 68%, transparent)");
  assert.equal(detailFields.background, "var(--hive-bg-layer-1)");

  const secondDetails = byClass(second, "hive-event-raw")[0];
  secondDetails.open = true;
  secondDetails.dispatch("toggle");
  assert.ok(first.className.includes("is-expanded"));
  assert.ok(second.className.includes("is-expanded"), "multiple rows can stay expanded");

  firstDetails.open = false;
  firstDetails.dispatch("toggle");
  firstDetails.open = true;
  firstDetails.dispatch("toggle");
  firstDetails.open = false;
  firstDetails.dispatch("toggle");
  assert.equal(first.className, "hive-event", "closing removes the expanded class");
  assert.equal(byClass(first, "hive-event-summary")[0].parentNode, firstDetails, "the Details control remains visible");
  assert.equal(list.scrollTop, 28);
  panel.destroy();
});

test("event details whitelist human fields and unknown kinds render three lines", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.tasks[0].title = "实现背景音乐生成";
  snapshot.events = [
    { ts: "2026-12-04T06:01:00.000Z", kind: "task_add", actor: "queen", task: "t-1", mystery_key: "另一个秘密字段" },
    { ts: "2026-12-04T06:02:00.000Z", kind: "commit_announce", actor: "dsh", paths: ["a.ts", "b.ts", "c.ts", "d.ts", "e.ts", "f.ts", "g.ts"] },
    { ts: "2026-12-04T06:03:00.000Z", kind: "arch_review", actor: "queen", card: "t-1", verdict: "reject", findings: ["x.ts 需要修改"] },
    { ts: "2026-12-04T06:04:00.000Z", kind: "task_fail", actor: "dsh", task: "t-1", reason: "测试失败" },
    { ts: "2026-12-04T06:05:00.000Z", kind: "service_started", actor: "supervisor", service: "web" },
    { ts: "2026-12-04T06:06:00.000Z", kind: "mystery_kind", actor: "dsh", task: "t-1", reason: "内部原因", mystery_key: "秘密字段" },
  ];
  snapshot.eventTotal = 6;
  snapshot.eventKinds = [];
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
    t: (key) => messages.zh[key] ?? key,
  });
  await settle();
  const rows = byClass(harness.root, "hive-event");
  const rowFor = (text) => rows.find((row) => collectText(byClass(row, "hive-event-sentence")[0]).includes(text));
  const open = (row) => {
    const details = byClass(row, "hive-event-raw")[0];
    details.open = true;
    details.dispatch("toggle");
    return collectText(byClass(row, "hive-event-details")[0]);
  };

  const taskText = open(rowFor("创建了任务"));
  assert.ok(taskText.includes("任务") && taskText.includes("实现背景音乐生成"));
  assert.ok(!taskText.includes("另一个秘密字段"), "unknown payload keys are not rendered");

  const commitText = open(rowFor("提交了 7 个文件"));
  assert.ok(commitText.includes("涉及文件"));
  assert.ok(commitText.includes("a.ts、b.ts、c.ts、d.ts、e.ts +2"));
  assert.ok(!commitText.includes("f.ts") && !commitText.includes("g.ts"));

  const reviewText = open(rowFor("驳回了任务"));
  assert.ok(reviewText.includes("结果或原因"));
  assert.ok(reviewText.includes("驳回"));
  assert.ok(reviewText.includes("x.ts 需要修改"));

  const failText = open(rowFor("任务失败"));
  assert.ok(failText.includes("结果或原因") && failText.includes("测试失败"));

  const serviceText = open(rowFor("服务启动"));
  assert.ok(serviceText.includes("服务启动：web"));

  const unknownRow = rowFor("其它事件：mystery_kind");
  const unknownText = open(unknownRow);
  const fields = byClass(unknownRow, "hive-event-detail");
  assert.equal(fields.length, 3, "unknown kinds render only time, who and what");
  assert.deepEqual(fields.map((field) => collectText(byClass(field, "hive-event-label")[0])), ["时间", "谁", "做了什么"]);
  assert.ok(!unknownText.includes("内部原因"));
  assert.ok(!unknownText.includes("任务"));
  assert.ok(!unknownText.includes("秘密字段"), "unknown payload keys are not rendered");
  assert.ok(!unknownText.includes("mystery_key"), "unknown field names are not rendered");
  for (const text of [taskText, commitText, reviewText, failText, serviceText, unknownText]) {
    assert.ok(!text.includes("{") && !text.includes('"kind"'), "no raw JSON keys are shown");
  }
  panel.destroy();
});

test("the other settings tab enables stealth mode after confirmation and shows its result", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  let confirmation = "";
  const actionBodies = [];
  const actionUrls = [];
  const panel = mount(harness.root, {
    fetch: async (url, init = {}) => {
      const textUrl = String(url);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("/api/actions/init")) {
        actionUrls.push(textUrl);
        actionBodies.push(JSON.parse(init.body || "{}"));
        return response({
          ok: true,
          code: 0,
          stdout: JSON.stringify({ excluded: ["vendor/generated.js", "dist/out.js"], skipped: ["tracked/keep.js"] }),
          stderr: "",
        });
      }
      if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
      throw new Error("unexpected url: " + textUrl);
    },
    confirm: (message) => { confirmation = message; return true; },
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  const tabLabels = byClass(dialog, "hive-settings-tab").map((tab) => tab.textContent);
  assert.deepEqual(tabLabels, ["Concurrency limit", "Add role", "Other"], "the other tab follows roles and concurrency");
  buttonByText(dialog, "Other").dispatch("click");
  assert.ok(collectText(dialog).includes(messages.en["settings.stealthDesc"]), "the stealth description is shown verbatim");
  assert.ok(messages.en["settings.stealthDesc"].includes("AGENTS.md"));
  assert.equal(messages.en["settings.stealthDesc"].includes(".AGENT.md"), false, "the copy must not use .AGENT.md");
  assert.ok(messages.en["settings.stealthDesc"].includes("without touching the upstream .gitignore"), "the copy states that upstream .gitignore is untouched");
  assert.ok(messages.zh["settings.stealthDesc"].includes("不修改上游 .gitignore"), "the Chinese copy states that upstream .gitignore is untouched");
  buttonByText(dialog, "One-click stealth mode").dispatch("click");
  await settle();
  assert.equal(confirmation, "Enable stealth mode for this repository? This writes .git/info/exclude and skips tracked files.");
  assert.deepEqual(actionUrls, ["/api/actions/init"]);
  assert.deepEqual(actionBodies, [{ mode: "stealth" }]);
  const result = byClass(dialog, "hive-stealth-result")[0];
  assert.ok(result && !result.className.includes("is-hidden"));
  const text = collectText(result);
  assert.ok(text.includes("Excluded (2)"));
  assert.ok(text.includes("vendor/generated.js"));
  assert.ok(text.includes("Skipped tracked (1)"));
  assert.ok(text.includes("tracked/keep.js"));
  panel.destroy();
});

test("stealth mode failures stay in the other tab and surface the reason", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  let calls = 0;
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("/api/actions/init")) {
        calls += 1;
        return response({ ok: false, code: 1, stdout: "", stderr: "git exclude is not writable" }, 400);
      }
      if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
      throw new Error("unexpected url: " + textUrl);
    },
    confirm: () => true,
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  buttonByText(dialog, "Other").dispatch("click");
  buttonByText(dialog, "One-click stealth mode").dispatch("click");
  await settle();
  assert.equal(calls, 1);
  const result = byClass(dialog, "hive-stealth-result")[0];
  assert.ok(result.className.includes("is-error"));
  const text = collectText(result);
  assert.ok(text.includes("Could not enable stealth mode"));
  assert.ok(text.includes("git exclude is not writable"));
  assert.ok(collectText(byClass(harness.root, "hive-toast")[0]).includes("Could not enable stealth mode"));
  panel.destroy();
});

test("the other settings tab archives completed tasks after confirmation and shows its result", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  let confirmation = "";
  const actionUrls = [];
  const actionBodies = [];
  const panel = mount(harness.root, {
    fetch: async (url, init = {}) => {
      const textUrl = String(url);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("/api/actions/gc")) {
        actionUrls.push(textUrl);
        actionBodies.push(JSON.parse(init.body || "{}"));
        return response({ ok: true, code: 0, stdout: JSON.stringify({ archivedTasks: 7, archivedEventsBytes: 4096 }), stderr: "" });
      }
      if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
      throw new Error("unexpected url: " + textUrl);
    },
    confirm: (message) => { confirmation = message; return true; },
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  buttonByText(dialog, "Other").dispatch("click");
  const archiveButton = buttonByText(dialog, "Archive completed tasks");
  assert.ok(archiveButton, "the archive action follows the stealth action");
  assert.ok(byClass(dialog, "hive-settings-gc")[0]);
  assert.ok(messages.en["settings.gcConfirm"].replace("{days}", "90").includes("90 days ago"), "the confirmation defaults to 90 days");
  archiveButton.dispatch("click");
  await settle();
  assert.equal(confirmation, "Archive tasks finished more than 90 days ago and compact old events, keeping the latest 4 MB; running and claimed tasks are untouched.");
  assert.deepEqual(actionUrls, ["/api/actions/gc"]);
  assert.deepEqual(actionBodies, [{ beforeDays: 90 }]);
  const result = byClass(dialog, "hive-gc-result")[0];
  assert.ok(result && !result.className.includes("is-hidden"));
  const text = collectText(result);
  assert.ok(text.includes("Archived tasks: 7"));
  assert.ok(text.includes("Compacted event bytes: 4096"));
  panel.destroy();
});

test("archive claimed errors are explained in human terms", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("/api/actions/gc")) {
        return response({ ok: false, code: 2, stdout: "", stderr: "claimed task c-1 prevents gc" }, 400);
      }
      if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
      throw new Error("unexpected url: " + textUrl);
    },
    confirm: () => true,
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  buttonByText(dialog, "Other").dispatch("click");
  buttonByText(dialog, "Archive completed tasks").dispatch("click");
  await settle();
  const result = byClass(dialog, "hive-gc-result")[0];
  assert.ok(result.className.includes("is-error"));
  const text = collectText(result);
  assert.ok(text.includes("Running or claimed tasks cannot be archived"));
  assert.equal(text.includes("claimed task c-1 prevents gc"), false, "the raw claimed error is replaced by human copy");
  assert.ok(collectText(byClass(harness.root, "hive-toast")[0]).includes("Running or claimed tasks cannot be archived"));
  panel.destroy();
});

test("the other tab renders cross-repo watches and their empty state", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const status = {
    repos: [{ repo: snapshot.repo, state: "running", lastCheckAt: new Date().toISOString() }],
    watches: [{
      name: "upstream",
      repo: "/repo/upstream",
      ref: "main",
      paths: ["src/**", "docs/**"],
      createTasks: true,
      lastCheckAt: "2026-12-07T10:00:00.000Z",
      lastChangeAt: "2026-12-07T11:00:00.000Z",
      error: "",
    }],
  };
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/hive-runner")) return response(status);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      throw new Error("unexpected url: " + textUrl);
    },
    supervisorUrl: "/api/hive-runner",
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  buttonByText(dialog, "Other").dispatch("click");
  const rows = byClass(dialog, "hive-watch-row");
  assert.equal(rows.length, 2, "one header and one watch row");
  const row = rows[1];
  const text = collectText(row);
  assert.ok(text.includes("upstream"));
  assert.ok(text.includes("/repo/upstream"));
  assert.ok(text.includes("src/**"));
  assert.ok(text.includes("yes"));
  assert.ok(text.includes("2026-12-07"));
  assert.equal(byClass(dialog, "hive-watches-empty").length, 1);
  assert.equal(byClass(dialog, "hive-watches-empty")[0].attributes.hidden, "");
  panel.destroy();

  const emptyHarness = createHarness();
  const emptyPanel = mount(emptyHarness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/hive-runner")) return response({ repos: [{ repo: createSnapshot().repo, lastCheckAt: new Date().toISOString() }], watches: [] });
      if (textUrl.endsWith("/snapshot")) return response(createSnapshot());
      throw new Error("unexpected url: " + textUrl);
    },
    supervisorUrl: "/api/hive-runner",
    intervalMs: 60000,
  });
  await settle();
  byClass(emptyHarness.root, "hive-settings-trigger")[0].dispatch("click");
  const emptyDialog = byClass(emptyHarness.root, "hive-dialog")[0];
  buttonByText(emptyDialog, "Other").dispatch("click");
  assert.equal(byClass(emptyDialog, "hive-watch-row").length, 0);
  assert.ok(collectText(byClass(emptyDialog, "hive-watches-empty")[0]).includes("No cross-repo subscriptions."));
  emptyPanel.destroy();
});

test("a cross-repo watch is added with paths and createTasks", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  let status = { repos: [{ repo: snapshot.repo, lastCheckAt: new Date().toISOString() }], watches: [] };
  const bodies = [];
  const urls = [];
  const panel = mount(harness.root, {
    fetch: async (url, init = {}) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/hive-runner")) return response(status);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("/api/actions/watch-add")) {
        urls.push(textUrl);
        bodies.push(JSON.parse(init.body || "{}"));
        status = { ...status, watches: [{ name: "upstream", repo: "/repo/upstream", ref: "main", paths: ["src/**", "docs/**"], createTasks: true }] };
        return response({ ok: true, code: 0, stdout: "", stderr: "" });
      }
      throw new Error("unexpected url: " + textUrl);
    },
    supervisorUrl: "/api/hive-runner",
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  buttonByText(dialog, "Other").dispatch("click");
  byClass(dialog, "hive-watch-name-input")[0].value = "upstream";
  byClass(dialog, "hive-watch-repo-input")[0].value = "/repo/upstream";
  byClass(dialog, "hive-watch-ref-input")[0].value = "main";
  byClass(dialog, "hive-watch-paths-input")[0].value = "src/**, docs/**";
  byClass(dialog, "hive-watch-create-input")[0].checked = true;
  buttonByText(dialog, "Subscribe").dispatch("click");
  await settle();
  assert.deepEqual(urls, ["/api/actions/watch-add"]);
  assert.deepEqual(bodies, [{ name: "upstream", repo: "/repo/upstream", ref: "main", paths: ["src/**", "docs/**"], createTasks: true }]);
  assert.ok(collectText(byClass(dialog, "hive-watch-row")[1]).includes("upstream"));
  panel.destroy();
});

test("a cross-repo watch is removed after confirmation and errors are surfaced", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const watch = { name: "upstream", repo: "/repo/upstream", ref: "main", paths: ["src/**"], createTasks: false };
  let status = { repos: [{ repo: snapshot.repo, lastCheckAt: new Date().toISOString() }], watches: [watch] };
  let confirmation = "";
  const bodies = [];
  const panel = mount(harness.root, {
    fetch: async (url, init = {}) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/hive-runner")) return response(status);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("/api/actions/watch-rm")) {
        bodies.push(JSON.parse(init.body || "{}"));
        status = { ...status, watches: [] };
        return response({ ok: true, code: 0, stdout: "", stderr: "" });
      }
      if (textUrl.includes("/api/actions/watch-add")) {
        return response({ ok: false, code: 2, stdout: "", stderr: "repo is not allowed" }, 400);
      }
      throw new Error("unexpected url: " + textUrl);
    },
    supervisorUrl: "/api/hive-runner",
    confirm: (message) => { confirmation = message; return true; },
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  buttonByText(dialog, "Other").dispatch("click");
  buttonByText(byClass(dialog, "hive-watch-row")[1], "Delete").dispatch("click");
  await settle();
  assert.equal(confirmation, "Delete the subscription upstream?");
  assert.deepEqual(bodies, [{ name: "upstream" }]);
  assert.equal(byClass(dialog, "hive-watch-row").length, 0);

  byClass(dialog, "hive-watch-name-input")[0].value = "bad";
  byClass(dialog, "hive-watch-repo-input")[0].value = "/repo/bad";
  buttonByText(dialog, "Subscribe").dispatch("click");
  await settle();
  assert.ok(collectText(byClass(dialog, "hive-watches-error")[0]).includes("repo is not allowed"));
  panel.destroy();
});

test("settings merge task roles and show effective limit sources", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.repo = "/repo/a";
  snapshot.tasks = [{ id: "w-1", title: "Worker task", state: "pending", role: "worker", owner: "", scope: [], reason: "" }];
  snapshot.stats = { total: 1, byState: { pending: 1 }, byRole: { worker: 1 }, oldestPending: null };
  snapshot.roles = {
    list: [{ name: "coder", adapter: "dsh", model: null, prompt: null, promptExists: true, limit: 3 }],
    limits: { coder: 3 },
    error: null,
  };
  let status = {
    repos: [{ repo: "/repo/a", state: "running", roles: [
      { role: "coder", limit: 3, inFlight: 0, queued: 0, source: "limits.json" },
      { role: "reviewer", limit: 2, inFlight: 0, queued: 0, source: "config" },
      { role: "tester", limit: 5, inFlight: 0, queued: 0, source: "default" },
    ] }],
  };
  let limitsBody = null;
  const panel = mount(harness.root, {
    fetch: async (url, init = {}) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/hive-runner")) {
        if (textUrl.includes("op=limits")) {
          limitsBody = JSON.parse(init.body || "{}");
          return response({ ok: true });
        }
        return response(status);
      }
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      throw new Error("unexpected url: " + textUrl);
    },
    supervisorUrl: "/api/hive-runner",
    intervalMs: 60000,
  });
  await settle();
  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  let dialog = byClass(harness.root, "hive-dialog")[0];
  const rows = () => byClass(dialog, "hive-limits-row").filter((row) => !row.className.includes("is-head"));
  const rowFor = (name) => rows().find((row) => collectText(byClass(row, "hive-limits-role")[0]) === name);
  const workerRow = rowFor("worker");
  assert.ok(workerRow, "a role used by tasks but absent from roles.yaml is listed");
  const workerInput = byClass(workerRow, "hive-limits-input")[0];
  assert.equal(workerInput.value, "", "an unconfigured role shows no hardcoded default");
  assert.equal(collectText(byClass(workerRow, "hive-limits-source")[0]), "Default");
  assert.equal(collectText(byClass(rowFor("coder"), "hive-limits-source")[0]), "limits.json");
  assert.equal(collectText(byClass(rowFor("reviewer"), "hive-limits-source")[0]), "Config");
  assert.equal(byClass(rowFor("reviewer"), "hive-limits-input")[0].value, "2");
  assert.ok(collectText(dialog).includes(messages.en["limits.description"]), "the settings explain the cap");
  assert.equal(byClass(harness.root, "hive-limits-runtime").length, 0, "no runtime row without a supervisor runtime");
  assert.equal(collectText(byClass(rowFor("tester"), "hive-limits-source")[0]), "Default", "the supervisor's declared source wins over guessing");
  assert.equal(byClass(rowFor("tester"), "hive-limits-input")[0].value, "5");

  workerInput.value = "20";
  buttonByText(dialog, "Save limits").dispatch("click");
  await settle();
  assert.deepEqual(limitsBody.roleLimits, { worker: 20 }, "only the edited role is written to limits.json");

  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  dialog = byClass(harness.root, "hive-dialog")[0];
  const refreshedWorker = byClass(dialog, "hive-limits-row").filter((row) => !row.className.includes("is-head"))
    .find((row) => collectText(byClass(row, "hive-limits-role")[0]) === "worker");
  assert.equal(byClass(refreshedWorker, "hive-limits-input")[0].value, "20");
  assert.equal(collectText(byClass(refreshedWorker, "hive-limits-source")[0]), "limits.json");
  assert.equal(byClass(rowFor("coder"), "hive-limits-input")[0].value, "3", "untouched limits keep their effective value");
  assert.equal(byClass(rowFor("reviewer"), "hive-limits-input")[0].value, "2", "untouched config limits keep their effective value");
  panel.destroy();
});

test("settings show the cap and the supervisor runtime without an editor", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.repo = "/repo/a";
  snapshot.tasks = [{ id: "w-1", title: "Worker task", state: "pending", role: "worker", owner: "", scope: [], reason: "" }];
  snapshot.stats = { total: 1, byState: { pending: 1 }, byRole: { worker: 1 }, oldestPending: null };
  snapshot.roles = { list: [], limits: {}, error: null };
  let limitsBody = null;
  const status = {
    repos: [{
      repo: "/repo/a",
      state: "running",
      roles: [{ role: "worker", limit: 20, runtime: 6, inFlight: 3, queued: 0, source: "limits.json" }],
      limits: { base: { worker: 20 }, effective: { worker: 20 }, override: null },
    }],
  };
  const panel = mount(harness.root, {
    fetch: async (url, init = {}) => {
      const textUrl = String(url);
      if (textUrl.includes("/api/hive-runner")) {
        if (textUrl.includes("op=limits")) {
          limitsBody = JSON.parse(init.body || "{}");
          return response({ ok: true });
        }
        return response(status);
      }
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      throw new Error("unexpected url: " + textUrl);
    },
    supervisorUrl: "/api/hive-runner",
    intervalMs: 60000,
    t: (key) => messages.zh[key] ?? key,
  });
  await settle();
  byClass(harness.root, "hive-settings-trigger")[0].dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  assert.ok(collectText(dialog).includes("上限"), "the settings copy says this is a cap");
  assert.equal(byClass(dialog, "hive-limits-input").length, 1, "there is no separate runtime editor");
  assert.equal(byClass(dialog, "hive-limits-input")[0].value, "20", "the editable value is the cap");
  const runtime = byClass(dialog, "hive-limits-runtime")[0];
  assert.ok(runtime, "the supervisor runtime is visible");
  assert.ok(collectText(runtime).includes("上限 20 · 当前 6"));
  assert.equal(collectText(dialog).includes("临时调整"), false, "the settings no longer describe temporary overrides");

  byClass(dialog, "hive-limits-input")[0].value = "19";
  buttonByText(dialog, "保存").dispatch("click");
  await settle();
  assert.deepEqual(limitsBody.roleLimits, { worker: 19 }, "saving still sends only the edited cap");
  panel.destroy();
});

test("a 56-card lane virtualizes by viewport and stays scrollable", async () => {
  const harness = createHarness();
  const buildTasks = (count) => Array.from({ length: count }, (_, index) => ({
    id: "d-" + String(index + 1),
    title: "Done " + String(index + 1),
    state: "done",
    role: "coder",
  }));
  const snapshot = createSnapshot();
  snapshot.tasks = buildTasks(56);
  snapshot.stats = { total: 56, byState: { done: 56 }, byRole: { coder: 56 }, oldestPending: null };
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  const lane = byClass(harness.root, "hive-lane-done")[0];
  const list = byClass(lane, "hive-lane-cards")[0];
  list.clientHeight = 600;
  list.dispatch("scroll");
  const expectedRows = Math.ceil(600 / 28) + 4;
  const cards = byClass(lane, "hive-card");
  assert.equal(cards.length, expectedRows, "the DOM contains the viewport rows plus overscan");
  assert.ok(cards.length < 56, "the lane remains virtualized");
  assert.equal(byClass(lane, "hive-lane-virtual")[0].style.height, "1568px");

  const style = harness.doc.querySelector("style[data-hive-panel-overlays]");
  const laneRules = [...style.textContent.matchAll(/\.hive-lane-cards\s*\{([^}]*)\}/g)].map((match) => match[1]);
  assert.ok(laneRules.some((rule) => /overflow-y:\s*auto/.test(rule)), "lane lists expose a scrollbar");
  assert.ok(laneRules.some((rule) => /min-height:\s*0/.test(rule)));
  assert.ok(laneRules.some((rule) => /flex:\s*1 1 auto/.test(rule)));

  list.scrollHeight = 1568;
  list.scrollTop = 1568 - 600;
  list.dispatch("scroll");
  assert.ok(byClass(lane, "hive-card").some((card) => collectText(card).includes("Done 1")), "the oldest row is reachable at the bottom");
  assert.equal(list.scrollTop, 968);

  snapshot.tasks = buildTasks(80);
  snapshot.stats = { total: 80, byState: { done: 80 }, byRole: { coder: 80 }, oldestPending: null };
  list.scrollTop = 0;
  panel.setSnapshot(snapshot);
  assert.equal(byClass(lane, "hive-lane-virtual")[0].style.height, String(80 * 28) + "px", "data changes recompute the virtual height");
  assert.equal(byClass(lane, "hive-card").length, expectedRows, "data changes refresh the viewport window");
  panel.destroy();
});

test("status paints first while task lanes and events load independently", async () => {
  const harness = createHarness();
  const lanes = {
    pending: deferred(),
    claimed: deferred(),
    done: deferred(),
    failed: deferred(),
  };
  const events = deferred();
  const status = {
    at: "2026-12-04T02:00:00.000Z",
    repo: "/tmp/hive-status",
    initialised: true,
    writable: true,
    mode: "free",
    partial: true,
    board: [],
    tasks: [],
    events: [],
    eventTotal: 2,
    eventKinds: [],
    stats: { total: 7, byState: { pending: 2, claimed: 1, done: 3, failed: 1 }, byRole: {}, oldestPending: null },
    lanePages: {
      pending: { total: 2, cursor: 0, hasMore: true },
      claimed: { total: 1, cursor: 0, hasMore: true },
      done: { total: 3, cursor: 0, hasMore: true },
      failed: { total: 1, cursor: 0, hasMore: true },
    },
  };
  const task = (id, state, title) => ({ id, title, state, role: "coder", scope: [], reason: "" });
  const pendingPage = deferred();
  const fetch = async (url) => {
    const textUrl = String(url);
    if (textUrl.endsWith("/api/status")) return response(status);
    if (textUrl.includes("/api/tasks?")) {
      const match = /state=(pending|claimed|done|failed)/.exec(textUrl);
      const lane = match ? match[1] : "pending";
      if (lane === "pending") return pendingPage.promise;
      return response({ ok: true, items: [task(lane + "-1", lane, lane + " task")], total: 1, cursor: 1, hasMore: false });
    }
    if (textUrl.includes("/api/events?") && textUrl.includes("after=")) {
      return response({ ok: true, items: [{ ts: "2026-12-04T06:00:00.000Z", kind: "task_add", actor: "queen" }], total: 2, cursor: 2, hasMore: false });
    }
    if (textUrl.includes("/api/events?")) return events.promise;
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, intervalMs: 60000 });
  assert.equal(byClass(harness.root, "hive-card").length, 0);
  assert.ok(collectText(byClass(harness.root, "hive-stats")[0]).includes("—"));
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(collectText(byClass(harness.root, "hive-stats")[0]).includes("7"), "status updates topbar counts");
  assert.equal(byClass(harness.root, "hive-card").length, 3, "finished lanes paint independently");
  assert.equal(byClass(byClass(harness.root, "hive-lane-pending")[0], "hive-lane-initial-row").length, 3, "the slow lane keeps its skeleton");
  assert.equal(byClass(harness.root, "hive-lane-initial-row").length, 3);
  assert.equal(byClass(harness.root, "hive-events-initial-row").length, 3);

  pendingPage.resolve(response({ ok: true, items: [task("p-1", "pending", "Pending task")], total: 1, cursor: 1, hasMore: false }));
  await settle();
  assert.equal(byClass(harness.root, "hive-card").length, 4, "a fast task lane paints before events");
  assert.equal(byClass(harness.root, "hive-events-initial-row").length, 3, "events remain independently loading");
  events.resolve(response({ ok: true, items: [
    { ts: "2026-12-04T05:00:00.000Z", kind: "task_add", actor: "dsh", task: "p-1" },
    { ts: "2026-12-04T06:00:00.000Z", kind: "task_done", actor: "dsh", task: "p-1" },
  ], total: 2, cursor: 2 }));
  await settle();
  assert.equal(byClass(harness.root, "hive-events-initial-row").length, 0);
  assert.equal(byClass(harness.root, "hive-event").length, 2, "events paint when their request arrives");
  panel.destroy();
});

test("polling pauses while hidden and merges new events incrementally", async () => {
  const harness = createHarness();
  let statusCalls = 0;
  let afterUrl = "";
  let afterCalls = 0;
  const status = {
    at: "2026-12-04T02:00:00.000Z",
    repo: "/tmp/hive-poll",
    initialised: true,
    writable: true,
    mode: "free",
    partial: true,
    board: [],
    tasks: [],
    events: [],
    eventTotal: 2,
    eventKinds: [],
    stats: { total: 2, byState: { pending: 2, claimed: 0, done: 0, failed: 0 }, byRole: {}, oldestPending: null },
    lanePages: {
      pending: { total: 2, cursor: 0, hasMore: false },
      claimed: { total: 0, cursor: 0, hasMore: false },
      done: { total: 0, cursor: 0, hasMore: false },
      failed: { total: 0, cursor: 0, hasMore: false },
    },
  };
  const fetch = async (url) => {
    const textUrl = String(url);
    if (textUrl.endsWith("/api/status")) {
      statusCalls += 1;
      return response(status);
    }
    if (textUrl.includes("/api/tasks?")) {
      const match = /state=(pending|claimed|done|failed)/.exec(textUrl);
      const lane = match ? match[1] : "pending";
      const items = lane === "pending"
        ? [{ id: "p-1", title: "Pending", state: "pending", role: "coder", scope: [], reason: "" }]
        : [];
      return response({ ok: true, items, total: items.length, cursor: items.length, hasMore: false });
    }
    if (textUrl.includes("/api/events?") && textUrl.includes("after=")) {
      afterCalls += 1;
      afterUrl = textUrl;
      return response({ ok: true, items: [{ ts: "2026-12-04T07:00:00.000Z", kind: "task_add", actor: "queen" }], total: 2, cursor: 2, hasMore: false });
    }
    if (textUrl.includes("/api/events?")) {
      return response({ ok: true, items: [
        { ts: "2026-12-04T05:00:00.000Z", kind: "task_add", actor: "dsh", task: "p-1" },
        { ts: "2026-12-04T06:00:00.000Z", kind: "task_done", actor: "dsh", task: "p-1" },
      ], total: 2, cursor: 2 });
    }
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, intervalMs: 3000 });
  await settle();
  const poll = harness.intervals.find((entry) => entry.delay === 3000);
  assert.ok(poll);
  assert.equal(byClass(harness.root, "hive-event").length, 2);
  assert.equal(statusCalls, 1);
  poll.handler();
  await settle();
  assert.equal(statusCalls, 2, "poll reads lightweight status");
  assert.ok(afterUrl.includes("after="), "poll asks for events after the cursor");
  assert.equal(afterCalls, 1);
  assert.equal(byClass(harness.root, "hive-event").length, 3, "new events merge instead of replacing the list");
  assert.ok(collectText(byClass(harness.root, "hive-event-list")[0]).includes("created task"));
  assert.ok(collectText(byClass(harness.root, "hive-event-list")[0]).includes("completed task"));

  const callsBeforeHidden = statusCalls;
  harness.doc.hidden = true;
  dispatchDocument(harness.doc, "visibilitychange", {});
  poll.handler();
  await settle();
  assert.equal(statusCalls, callsBeforeHidden, "no polling while the page is hidden");

  harness.doc.hidden = false;
  dispatchDocument(harness.doc, "visibilitychange", {});
  await settle();
  assert.ok(statusCalls > callsBeforeHidden, "returning to the page refreshes once");
  panel.destroy();
});

test("a dropped incremental event cursor reloads the tail and warns", async () => {
  const harness = createHarness();
  let eventPageCalls = 0;
  let afterCalls = 0;
  const status = {
    at: "2026-12-04T02:00:00.000Z",
    repo: "/tmp/hive-drop",
    initialised: true,
    writable: true,
    mode: "free",
    partial: true,
    board: [],
    tasks: [],
    events: [],
    eventTotal: 2,
    eventKinds: [],
    stats: { total: 0, byState: {}, byRole: {}, oldestPending: null },
    lanePages: { pending: { total: 0, cursor: 0, hasMore: false }, claimed: { total: 0, cursor: 0, hasMore: false }, done: { total: 0, cursor: 0, hasMore: false }, failed: { total: 0, cursor: 0, hasMore: false } },
  };
  const events = [
    { ts: "2026-12-04T06:00:00.000Z", kind: "task_add", actor: "dsh", task: "t-1", key: "1:bbbbbbbbbbbbbbbb" },
    { ts: "2026-12-04T05:00:00.000Z", kind: "task_add", actor: "dsh", task: "t-1", key: "0:aaaaaaaaaaaaaaaa" },
  ];
  const fetch = async (url) => {
    const textUrl = String(url);
    if (textUrl.endsWith("/api/status")) return response(status);
    if (textUrl.includes("/api/tasks?")) return response({ ok: true, items: [], total: 0, cursor: "", hasMore: false });
    if (textUrl.includes("/api/events?") && textUrl.includes("after=")) {
      afterCalls += 1;
      return response({ ok: true, dropped: true, items: [], total: 6000, cursor: "5999:cccccccccccccccc" });
    }
    if (textUrl.includes("/api/events?")) {
      eventPageCalls += 1;
      return response({ ok: true, items: events, total: 2, cursor: 2 });
    }
    if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, intervalMs: 3000 });
  await settle();
  assert.equal(eventPageCalls, 1);
  const poll = harness.intervals.find((entry) => entry.delay === 3000);
  poll.handler();
  await settle();
  assert.equal(afterCalls, 1);
  assert.equal(eventPageCalls, 2, "a dropped cursor forces a tail reload");
  assert.ok(collectText(byClass(harness.root, "hive-toast")[0]).includes("Event stream gap"));
  panel.destroy();
});

test("lane counts are inline and batch selection deletes selected tasks", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.tasks[1].state = "pending";
  snapshot.stats = { total: 2, byState: { pending: 2, claimed: 0 }, byRole: {}, oldestPending: null };
  const batchBodies = [];
  let confirmation = "";
  const fetch = async (url, init = {}) => {
    const textUrl = String(url);
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl === "/api/action") {
      const body = JSON.parse(init.body || "{}");
      batchBodies.push(body);
      return response({ ok: true, results: body.ids.map((id, index) => ({ id, ok: index === 0, error: index === 0 ? "" : "locked" })) });
    }
    if (textUrl.includes("/api/tasks?")) return response({ ok: true, items: [], total: 0, cursor: 0, hasMore: false });
    if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, intervalMs: 60000, confirm: (message) => { confirmation = message; return true; } });
  await settle();
  const style = harness.doc.querySelector("style[data-hive-panel-overlays]");
  const countRule = cssRule(style.textContent, ".hive-lane-head .hive-count");
  assert.equal(countRule["margin-left"], "4px");
  assert.equal(countRule["background"], "none");
  assert.equal(countRule.color, "var(--hive-fg-faint)");
  assert.equal(byClass(harness.root, "hive-lane-latest").length, 0, "Back to latest is gone");
  assert.equal(byClass(harness.root, "hive-lane-menu-button").length, 4);

  byClass(byClass(harness.root, "hive-lane-pending")[0], "hive-lane-menu-button")[0].dispatch("click");
  const menu = byClass(harness.root, "hive-lane-menu").find((node) => !node.className.includes("is-hidden"));
  assert.ok(collectText(menu).includes("Select all"));
  assert.ok(!collectText(menu).includes("Move selected"));
  buttonByText(menu, "Select all").dispatch("click");
  await settle();
  const pendingChecks = byClass(byClass(harness.root, "hive-lane-pending")[0], "hive-card-check");
  assert.ok(pendingChecks.length > 0);
  assert.ok(pendingChecks.every((check) => check.checked === true), "select all checks the lane rows");
  byClass(byClass(harness.root, "hive-lane-pending")[0], "hive-lane-menu-button")[0].dispatch("click");
  const reopen = byClass(harness.root, "hive-lane-menu").find((node) => !node.className.includes("is-hidden"));
  buttonByText(reopen, "Delete selected").dispatch("click");
  await settle();
  assert.ok(confirmation.includes("Delete 2 selected tasks"));
  assert.deepEqual(batchBodies[0].op, "tasks-rm");
  assert.deepEqual(batchBodies[0].ids, ["t-2", "t-1"]);
  const toast = byClass(harness.root, "hive-toast")[0];
  assert.ok(collectText(toast).includes("Succeeded 1, failed 1"));
  assert.ok(collectText(toast).includes("locked"));
  panel.destroy();
});

test("event menu deletes selected events and prunes before a confirmed time", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.events = [
    { ts: "2026-12-04T02:00:00.000Z", kind: "task_add", actor: "dsh", task: "t-1" },
    { ts: "2026-12-04T03:00:00.000Z", kind: "task_done", actor: "dsh", task: "t-1" },
    { ts: "2026-12-04T04:00:00.000Z", kind: "task_add", actor: "queen", task: "t-2" },
  ];
  snapshot.eventTotal = 3;
  snapshot.eventKinds = [];
  const batchBodies = [];
  let confirmation = "";
  const fetch = async (url, init = {}) => {
    const textUrl = String(url);
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl === "/api/action") {
      const body = JSON.parse(init.body || "{}");
      batchBodies.push(body);
      if (body.op === "event-prune") return response({ ok: true, results: [{ key: "before", ok: true, deleted: 1 }] });
      return response({ ok: true, results: body.keys.map((key) => ({ key, ok: true })) });
    }
    if (textUrl.includes("/api/events?") && textUrl.includes("before=")) return response({ ok: true, count: 7 });
    if (textUrl.includes("/api/events?")) return response({ ok: true, items: snapshot.events, total: 3, cursor: 3 });
    if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, intervalMs: 60000, confirm: (message) => { confirmation = message; return true; } });
  await settle();
  const checks = byClass(harness.root, "hive-event-check");
  assert.equal(checks.length, 3);
  checks[0].dispatch("click");
  byClass(harness.root, "hive-events-menu-button")[0].dispatch("click");
  let menu = byClass(harness.root, "hive-events-menu").find((node) => !node.className.includes("is-hidden"));
  buttonByText(menu, "Delete selected events").dispatch("click");
  await settle();
  assert.equal(batchBodies[0].op, "events-delete");
  assert.equal(batchBodies[0].keys.length, 1);
  assert.ok(confirmation.includes("Delete 1 selected events"));

  byClass(harness.root, "hive-events-menu-button")[0].dispatch("click");
  menu = byClass(harness.root, "hive-events-menu").find((node) => !node.className.includes("is-hidden"));
  buttonByText(menu, "Delete events before").dispatch("click");
  const prune = byClass(harness.root, "hive-event-prune")[0];
  assert.equal(prune.className.includes("is-hidden"), false);
  const cutoff = new Date(Date.UTC(2026, 11, 4, 3, 0));
  const pad = (value) => String(value).padStart(2, "0");
  const localCutoff = cutoff.getFullYear() + "-" + pad(cutoff.getMonth() + 1) + "-" + pad(cutoff.getDate()) + "T" + pad(cutoff.getHours()) + ":" + pad(cutoff.getMinutes());
  const input = byClass(prune, "hive-event-prune-input")[0];
  input.value = localCutoff;
  input.dispatch("input");
  await settle();
  assert.ok(collectText(prune).includes("7"), "the prune panel shows the server count, not only loaded rows");
  byClass(prune, "hive-event-prune-confirm")[0].dispatch("click");
  await settle();
  assert.equal(batchBodies[1].op, "events-prune");
  assert.ok(batchBodies[1].before);
  assert.ok(confirmation.includes("Delete 7 events"), "the confirmation count comes from the server, not only loaded rows");
  panel.destroy();
});

test("event kind filter is built dynamically and filters on the server", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.events = [
    { ts: "2026-12-04T02:00:00.000Z", kind: "task_add", actor: "dsh", task: "t-1" },
    { ts: "2026-12-04T03:00:00.000Z", kind: "task_add", actor: "queen", task: "t-1" },
    { ts: "2026-12-04T04:00:00.000Z", kind: "mystery_kind", actor: "dsh" },
  ];
  snapshot.eventTotal = 3;
  snapshot.eventKinds = [];
  let lastUrl = "";
  const fetch = async (url) => {
    const textUrl = String(url);
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl.includes("/api/events?")) {
      lastUrl = textUrl;
      return response({ ok: true, items: [snapshot.events[0]], total: 1, cursor: 1 });
    }
    if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, intervalMs: 60000, t: (key) => messages.zh[key] ?? key });
  await settle();
  const filter = byClass(harness.root, "hive-events-filter")[0];
  assert.equal(filter.disabled, false, "the filter is enabled once events exist");
  const labels = filter.children.map((option) => option.textContent);
  assert.equal(labels.length, 3);
  assert.ok(labels[0].includes("全部事件"));
  assert.ok(labels.some((label) => label.includes("task_add (2)")));
  assert.ok(labels.some((label) => label.includes("其它 (1)")));
  const list = byClass(harness.root, "hive-event-list")[0];
  list.scrollTop = 40;
  filter.value = "task_add";
  filter.dispatch("change");
  await settle();
  assert.ok(lastUrl.includes("kind=task_add"), "filtering happens on the server");
  assert.equal(list.scrollTop, 0, "changing the filter returns to the top");
  assert.equal(filter.value, "task_add");
  const otherOption = filter.children.find((option) => option.textContent.includes("其它"));
  assert.ok(otherOption, "unknown kinds are shown as Other");
  assert.equal(otherOption.getAttribute("value"), "mystery_kind", "the unknown kind stays selectable");
  filter.value = "mystery_kind";
  filter.dispatch("change");
  await settle();
  assert.ok(lastUrl.includes("kind=mystery_kind"));
  assert.equal(filter.value, "mystery_kind");

  const emptyHarness = createHarness();
  const emptySnapshot = createSnapshot();
  emptySnapshot.events = [];
  emptySnapshot.eventTotal = 0;
  emptySnapshot.eventKinds = [];
  const emptyPanel = mount(emptyHarness.root, {
    fetch: snapshotFetch(emptySnapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  const options = byClass(emptyHarness.root, "hive-events-filter")[0].children;
  assert.equal(options.length, 1, "an empty event list only offers all");
  assert.ok(options[0].textContent.includes("All kinds"));
  emptyPanel.destroy();
  panel.destroy();
});

test("task and event checkboxes toggle, keep state and support select-all counts", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.events = [
    { ts: "2026-12-04T02:00:00.000Z", kind: "task_add", actor: "dsh", task: "t-1" },
    { ts: "2026-12-04T03:00:00.000Z", kind: "task_done", actor: "dsh", task: "t-1" },
    { ts: "2026-12-04T04:00:00.000Z", kind: "task_add", actor: "queen", task: "t-2" },
  ];
  snapshot.eventTotal = 3;
  snapshot.eventKinds = [];
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  const taskCheck = byClass(byClass(harness.root, "hive-lane-pending")[0], "hive-card-check")[0];
  taskCheck.dispatch("click");
  assert.equal(taskCheck.checked, true, "click toggles the task checkbox on");
  assert.equal(byClass(harness.root, "hive-card-dialog").length, 0, "clicking the checkbox does not open the card");
  panel.setSnapshot(snapshot);
  const taskCheckAfter = byClass(byClass(harness.root, "hive-lane-pending")[0], "hive-card-check")[0];
  assert.equal(taskCheckAfter.checked, true, "selection survives a redraw");
  taskCheckAfter.dispatch("click");
  assert.equal(taskCheckAfter.checked, false, "click toggles the task checkbox off");
  taskCheckAfter.checked = true;
  taskCheckAfter.dispatch("change");
  panel.setSnapshot(snapshot);
  assert.equal(byClass(byClass(harness.root, "hive-lane-pending")[0], "hive-card-check")[0].checked, true, "change events update selection");

  const taskBrowserCheck = byClass(byClass(harness.root, "hive-lane-pending")[0], "hive-card-check")[0];
  taskBrowserCheck.dispatch("click");
  taskBrowserCheck.checked = true;
  taskBrowserCheck.dispatch("click");
  assert.equal(taskBrowserCheck.checked, true, "a browser toggle is not inverted by the click handler");
  taskBrowserCheck.dispatch("keydown", { key: " " });
  assert.equal(byClass(harness.root, "hive-card-dialog").length, 0, "space on a checkbox does not open the card");

  const eventCheck = byClass(harness.root, "hive-event-check")[0];
  eventCheck.dispatch("click");
  assert.equal(eventCheck.checked, true);
  snapshot.events.push({ ts: "2026-12-04T05:00:00.000Z", kind: "task_done", actor: "dsh", task: "t-2" });
  snapshot.eventTotal = 4;
  panel.setSnapshot(snapshot);
  assert.ok(byClass(harness.root, "hive-event-check").some((check) => check.checked === true), "event selection survives a row refresh");

  byClass(harness.root, "hive-events-menu-button")[0].dispatch("click");
  let menu = byClass(harness.root, "hive-events-menu").find((node) => !node.className.includes("is-hidden"));
  const selectionText = () => collectText(byClass(menu, "hive-menu-selection")[0]);
  assert.ok(selectionText().includes("Selected 1"));
  const deleteEvent = buttonByText(menu, "Delete selected events");
  assert.equal(deleteEvent.disabled, false);
  buttonByText(menu, "Clear selection").dispatch("click");
  assert.ok(selectionText().includes("Selected 0"));
  assert.equal(deleteEvent.disabled, true, "delete is disabled with no selection");
  byClass(harness.root, "hive-events-menu-button")[0].dispatch("click");
  menu = byClass(harness.root, "hive-events-menu").find((node) => !node.className.includes("is-hidden"));
  buttonByText(menu, "Select all").dispatch("click");
  assert.ok(selectionText().includes("Selected 4"), "select all covers the current loaded events");
  assert.ok(byClass(harness.root, "hive-event-check").every((check) => check.checked === true));
  assert.equal(buttonByText(menu, "Delete selected events").disabled, false);
  byClass(harness.root, "hive-events-menu-button")[0].dispatch("click");
  menu = byClass(harness.root, "hive-events-menu").find((node) => !node.className.includes("is-hidden"));
  buttonByText(menu, "Clear selection").dispatch("click");
  assert.ok(selectionText().includes("Selected 0"));
  panel.destroy();
});

test("batch falls back to per-item actions when the batch route is missing", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const actionUrls = [];
  const fetch = async (url) => {
    const textUrl = String(url);
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl === "/api/action") {
      return { ok: false, status: 404, headers: { get: () => "text/plain" }, text: async () => "not found", json: async () => { throw new SyntaxError("not JSON"); } };
    }
    if (textUrl.includes("/api/actions/remove")) {
      actionUrls.push(textUrl);
      return response({ ok: true, stdout: "", stderr: "" });
    }
    if (textUrl.includes("/api/tasks?")) return response({ ok: true, items: [], total: 0, cursor: 0, hasMore: false });
    if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, intervalMs: 60000, confirm: () => true });
  await settle();
  byClass(byClass(harness.root, "hive-lane-pending")[0], "hive-lane-menu-button")[0].dispatch("click");
  let menu = byClass(harness.root, "hive-lane-menu").find((node) => !node.className.includes("is-hidden"));
  buttonByText(menu, "Select all").dispatch("click");
  byClass(byClass(harness.root, "hive-lane-pending")[0], "hive-lane-menu-button")[0].dispatch("click");
  menu = byClass(harness.root, "hive-lane-menu").find((node) => !node.className.includes("is-hidden"));
  buttonByText(menu, "Delete selected").dispatch("click");
  await settle();
  assert.equal(actionUrls.length, 1, "the missing batch route falls back to the existing action route");
  const toast = byClass(harness.root, "hive-toast")[0];
  assert.ok(collectText(toast).includes("Succeeded 1, failed 0"));
  panel.destroy();
});

test("an empty 204 batch response never replays task deletes", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  let removeCalls = 0;
  const fetch = async (url) => {
    const textUrl = String(url);
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl === "/api/action") {
      return { ok: true, status: 204, headers: { get: () => "" }, text: async () => "", json: async () => { throw new SyntaxError("no body"); } };
    }
    if (textUrl.includes("/api/actions/remove")) {
      removeCalls += 1;
      return response({ ok: true, stdout: "", stderr: "" });
    }
    if (textUrl.includes("/api/tasks?")) return response({ ok: true, items: [], total: 0, cursor: "", hasMore: false });
    if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, intervalMs: 60000, confirm: () => true });
  await settle();
  byClass(byClass(harness.root, "hive-lane-pending")[0], "hive-lane-menu-button")[0].dispatch("click");
  let menu = byClass(harness.root, "hive-lane-menu").find((node) => !node.className.includes("is-hidden"));
  buttonByText(menu, "Select all").dispatch("click");
  byClass(byClass(harness.root, "hive-lane-pending")[0], "hive-lane-menu-button")[0].dispatch("click");
  menu = byClass(harness.root, "hive-lane-menu").find((node) => !node.className.includes("is-hidden"));
  buttonByText(menu, "Delete selected").dispatch("click");
  await settle();
  assert.equal(removeCalls, 0, "a successful empty batch response is not replayed as per-task deletes");
  assert.ok(collectText(byClass(harness.root, "hive-toast")[0]).includes("0"));
  panel.destroy();
});

test("a non-JSON action response reports an unavailable API instead of crashing", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.events = [{ ts: "2026-12-04T02:00:00.000Z", kind: "task_add", actor: "dsh", task: "t-1" }];
  snapshot.eventTotal = 1;
  snapshot.eventKinds = [];
  const fetch = async (url) => {
    const textUrl = String(url);
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl === "/api/action") {
      return { ok: false, status: 404, headers: { get: () => "text/plain" }, text: async () => "not found", json: async () => JSON.parse("not found") };
    }
    if (textUrl.includes("/api/events?")) return response({ ok: true, items: snapshot.events, total: 1, cursor: 1 });
    if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, intervalMs: 60000, confirm: () => true });
  await settle();
  byClass(harness.root, "hive-event-check")[0].dispatch("click");
  byClass(harness.root, "hive-events-menu-button")[0].dispatch("click");
  const menu = byClass(harness.root, "hive-events-menu").find((node) => !node.className.includes("is-hidden"));
  buttonByText(menu, "Delete selected events").dispatch("click");
  await settle();
  const toast = byClass(harness.root, "hive-toast")[0];
  const text = collectText(toast);
  assert.ok(text.includes("API unavailable (404)"), "non-JSON errors become a readable unavailable message");
  assert.ok(!text.includes("Unexpected token"), "parse errors never reach the user");
  panel.destroy();
});

test("the event list keeps bottom clearance while loading older rows", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.events = Array.from({ length: 80 }, (_, index) => ({
    ts: new Date(Date.UTC(2026, 11, 4, 2, 0, index)).toISOString(),
    kind: "task_run", task: "old-" + index, actor: "w2",
  }));
  snapshot.eventTotal = 5000;
  snapshot.eventKinds = [];
  let eventCalls = 0;
  const panel = mount(harness.root, {
    fetch: async (url) => {
      const textUrl = String(url);
      if (textUrl.endsWith("/snapshot")) return response(snapshot);
      if (textUrl.includes("/api/events?")) {
        eventCalls += 1;
        return response({
          ok: true,
          items: Array.from({ length: 80 }, (_, index) => ({
            ts: new Date(Date.UTC(2026, 11, 3, 2, 0, index)).toISOString(),
            kind: "task_run", task: "older-" + index, actor: "w2",
          })),
          total: 5000,
          cursor: 160,
          hasMore: true,
        });
      }
      throw new Error("unexpected url: " + textUrl);
    },
    intervalMs: 60000,
  });
  await settle();
  const list = byClass(harness.root, "hive-event-list")[0];
  const style = harness.doc.querySelector("style[data-hive-panel-overlays]");
  const rules = [...style.textContent.matchAll(/\.hive-event-list\s*\{([^}]*)\}/g)].map((match) => match[1]);
  assert.ok(rules.some((rule) => /overflow-y:\s*auto/.test(rule) && /min-height:\s*0/.test(rule)), "the event list scrolls itself");
  assert.ok(rules.some((rule) => /padding-bottom:\s*56px/.test(rule) || /padding:\s*8px 10px 56px/.test(rule)), "the list reserves at least 56px below the last row");
  list.clientHeight = 300;
  list.scrollHeight = 1000;
  list.scrollTop = 700;
  list.dispatch("scroll");
  await settle();
  assert.equal(eventCalls, 1);
  assert.equal(list.scrollTop, 700, "loading older events does not jump the scroll position");
  const afterRules = [...style.textContent.matchAll(/\.hive-event-list\s*\{([^}]*)\}/g)].map((match) => match[1]);
  assert.ok(afterRules.some((rule) => /padding-bottom:\s*56px/.test(rule) || /padding:\s*8px 10px 56px/.test(rule)), "the bottom clearance survives appending rows");
  panel.destroy();
});

test("event pagination failures keep loaded rows and retry at the bottom", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const makeEvents = (start, count) => Array.from({ length: count }, (_, index) => ({
    ts: new Date(Date.UTC(2026, 11, 4, 2, 0, start + index)).toISOString(),
    kind: "task_add", actor: "dsh", task: "t-1",
  }));
  snapshot.events = makeEvents(0, 80);
  snapshot.eventTotal = 160;
  snapshot.eventKinds = [];
  let pageCalls = 0;
  let lastUrl = "";
  let failMode = "http";
  const fetch = async (url) => {
    const textUrl = String(url);
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl.includes("/api/events?")) {
      pageCalls += 1;
      lastUrl = textUrl;
      if (failMode === "http") {
        return { ok: false, status: 500, headers: { get: () => "text/plain" }, text: async () => "server oops", json: async () => JSON.parse("server oops") };
      }
      return response({ ok: true, items: makeEvents(80, 80), total: 160, cursor: 160, hasMore: false });
    }
    if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, intervalMs: 60000, t: (key) => messages.zh[key] ?? key });
  await settle();
  const list = byClass(harness.root, "hive-event-list")[0];
  list.clientHeight = 200;
  list.scrollHeight = 800;
  list.scrollTop = 600;
  list.dispatch("scroll");
  await settle();
  assert.equal(pageCalls, 1);
  assert.ok(lastUrl.includes("cursor=80"), "the next page cursor is sent encoded");
  assert.equal(byClass(harness.root, "hive-event").length, 80, "a page failure never clears loaded events");
  assert.equal(byClass(harness.root, "hive-event-error").length, 0);
  const errorRow = byClass(harness.root, "hive-events-page-error")[0];
  assert.ok(errorRow, "the failed page shows a bottom error row");
  assert.equal(errorRow.parentNode, list, "the event retry row belongs to the bottom of the event list");
  assert.equal(collectText(byClass(harness.root, "hive-events-head")[0]).includes("Load more"), false, "the event header has no load-more entry");
  assert.ok(collectText(errorRow).includes("更早的事件加载失败"));
  assert.ok(collectText(errorRow).includes("重试"));
  assert.ok(collectText(errorRow).includes("500"), "the HTTP status is explained");
  list.dispatch("scroll");
  await settle();
  assert.equal(pageCalls, 1, "a persistent failure does not auto-retry on scroll");

  failMode = "success";
  byClass(harness.root, "hive-events-page-retry")[0].dispatch("click");
  await settle();
  assert.equal(pageCalls, 2);
  assert.equal(byClass(harness.root, "hive-event").length, 160, "retry appends the missing page");
  assert.equal(byClass(harness.root, "hive-events-page-error").length, 0);
  list.dispatch("scroll");
  await settle();
  assert.equal(pageCalls, 2, "no-more data does not trigger another request");
  panel.destroy();
});

test("event pagination dedupes rows by stable key", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const rows = [
    { ts: "2026-12-04T04:00:00.000Z", kind: "task_add", actor: "dsh", task: "t-1", key: "2:aaaaaaaaaaaaaaaa" },
    { ts: "2026-12-04T03:00:00.000Z", kind: "task_add", actor: "dsh", task: "t-1", key: "1:bbbbbbbbbbbbbbbb" },
  ];
  snapshot.events = rows;
  snapshot.eventTotal = 3;
  snapshot.eventKinds = [];
  const more = [
    { ts: "2026-12-04T03:00:00.000Z", kind: "task_add", actor: "dsh", task: "t-1", key: "1:bbbbbbbbbbbbbbbb" },
    { ts: "2026-12-04T02:00:00.000Z", kind: "task_add", actor: "dsh", task: "t-1", key: "0:cccccccccccccccc" },
  ];
  const fetch = async (url) => {
    const textUrl = String(url);
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl.includes("/api/events?") && textUrl.includes("cursor=2")) return response({ ok: true, items: more, total: 2, cursor: 2, hasMore: false });
    if (textUrl.includes("/api/events?")) return response({ ok: true, items: rows, total: 3, cursor: 2, hasMore: true });
    if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, intervalMs: 60000 });
  await settle();
  const list = byClass(harness.root, "hive-event-list")[0];
  list.clientHeight = 200;
  list.scrollHeight = 800;
  list.scrollTop = 600;
  list.dispatch("scroll");
  await settle();
  assert.equal(byClass(harness.root, "hive-event").length, 3, "a repeated page row is not rendered twice");
  panel.destroy();
});

test("retry selected is disabled with no selection and retries only selected failed tasks", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const failed = ["f-1", "f-2", "f-3"].map((id) => ({ id, title: "Failed " + id, state: "failed", role: "coder" }));
  snapshot.tasks = failed;
  snapshot.stats = { total: 3, byState: { failed: 3 }, byRole: { coder: 3 }, oldestPending: null };
  snapshot.lanePages = {
    pending: { total: 0, cursor: "", hasMore: false },
    claimed: { total: 0, cursor: "", hasMore: false },
    done: { total: 0, cursor: "", hasMore: false },
    failed: { total: 3, cursor: "", hasMore: false },
  };
  const retryBodies = [];
  let confirmation = "";
  const fetch = async (url, init = {}) => {
    const textUrl = String(url);
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl.includes("/api/tasks?")) {
      const state = /state=(pending|claimed|done|failed)/.exec(textUrl)?.[1] || "";
      const items = state === "failed" ? failed : [];
      return response({ ok: true, items, total: items.length, cursor: "", hasMore: false });
    }
    if (textUrl.includes("/actions/retry")) {
      const body = JSON.parse(init.body || "{}");
      retryBodies.push(body);
      if (body.id === "f-2") return response({ ok: false, code: 2, stdout: "", stderr: "locked task" }, 400);
      return response({ ok: true, stdout: "", stderr: "" });
    }
    if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, {
    fetch,
    confirm: (message) => { confirmation = message; return true; },
    intervalMs: 60000,
  });
  await settle();
  const failedLane = byClass(harness.root, "hive-lane-failed")[0];
  const menuButton = byClass(failedLane, "hive-lane-menu-button")[0];
  menuButton.dispatch("click");
  let menu = byClass(harness.root, "hive-lane-menu").find((node) => !node.className.includes("is-hidden"));
  assert.equal(buttonByText(menu, "Retry selected").disabled, true, "empty selection disables retry selected");
  menuButton.dispatch("click");

  const cardFor = (id) => byClass(failedLane, "hive-card").find((card) => collectText(card).includes("Failed " + id));
  byClass(cardFor("f-1"), "hive-card-check")[0].dispatch("click");
  byClass(cardFor("f-2"), "hive-card-check")[0].dispatch("click");
  menuButton.dispatch("click");
  menu = byClass(harness.root, "hive-lane-menu").find((node) => !node.className.includes("is-hidden"));
  const retrySelected = buttonByText(menu, "Retry selected");
  assert.equal(retrySelected.disabled, false, "selected tasks enable retry selected");
  retrySelected.dispatch("click");
  await settle();
  assert.equal(confirmation, "Retry 2 selected failed tasks?");
  assert.deepEqual(retryBodies.map((body) => body.id), ["f-1", "f-2"], "only the selected failed tasks are retried");
  const toast = byClass(harness.root, "hive-toast")[0];
  assert.ok(collectText(toast).includes("Retried 1 selected failed tasks; 1 could not be retried."));
  assert.ok(collectText(toast).includes("locked task"), "each retry failure is reported");
  panel.destroy();
});

test("retry selected honours select all for the failed lane", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const failed = ["f-1", "f-2", "f-3"].map((id) => ({ id, title: "Failed " + id, state: "failed", role: "coder" }));
  snapshot.tasks = failed;
  snapshot.stats = { total: 3, byState: { failed: 3 }, byRole: { coder: 3 }, oldestPending: null };
  snapshot.lanePages = {
    pending: { total: 0, cursor: "", hasMore: false },
    claimed: { total: 0, cursor: "", hasMore: false },
    done: { total: 0, cursor: "", hasMore: false },
    failed: { total: 3, cursor: "", hasMore: false },
  };
  const retryBodies = [];
  let confirmation = "";
  const fetch = async (url, init = {}) => {
    const textUrl = String(url);
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl.includes("/api/tasks?")) {
      const state = /state=(pending|claimed|done|failed)/.exec(textUrl)?.[1] || "";
      const items = state === "failed" ? failed : [];
      return response({ ok: true, items, total: items.length, cursor: "", hasMore: false });
    }
    if (textUrl.includes("/actions/retry")) {
      retryBodies.push(JSON.parse(init.body || "{}"));
      return response({ ok: true, stdout: "", stderr: "" });
    }
    if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, {
    fetch,
    confirm: (message) => { confirmation = message; return true; },
    intervalMs: 60000,
  });
  await settle();
  const failedLane = byClass(harness.root, "hive-lane-failed")[0];
  const menuButton = byClass(failedLane, "hive-lane-menu-button")[0];
  menuButton.dispatch("click");
  let menu = byClass(harness.root, "hive-lane-menu").find((node) => !node.className.includes("is-hidden"));
  buttonByText(menu, "Select all").dispatch("click");
  menuButton.dispatch("click");
  menu = byClass(harness.root, "hive-lane-menu").find((node) => !node.className.includes("is-hidden"));
  buttonByText(menu, "Retry selected").dispatch("click");
  await settle();
  assert.equal(confirmation, "Retry 3 selected failed tasks?");
  assert.equal(retryBodies.length, 3);
  assert.deepEqual(retryBodies.map((body) => body.id).sort(), ["f-1", "f-2", "f-3"]);
  panel.destroy();
});

test("retry selected only exists in the failed lane and requires an all-failed selection", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const pending = { id: "p-1", title: "Pending", state: "pending", role: "coder" };
  const failed = { id: "f-1", title: "Failed", state: "failed", role: "coder" };
  snapshot.tasks = [pending, failed];
  snapshot.stats = { total: 2, byState: { pending: 1, failed: 1 }, byRole: { coder: 2 }, oldestPending: { id: "p-1", createdAt: snapshot.at } };
  snapshot.lanePages = {
    pending: { total: 1, cursor: "", hasMore: false },
    claimed: { total: 0, cursor: "", hasMore: false },
    done: { total: 0, cursor: "", hasMore: false },
    failed: { total: 1, cursor: "", hasMore: false },
  };
  const retryBodies = [];
  const fetch = async (url, init = {}) => {
    const textUrl = String(url);
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl.includes("/api/tasks?")) {
      const state = /state=(pending|claimed|done|failed)/.exec(textUrl)?.[1] || "";
      const items = state === "failed" ? [failed] : state === "pending" ? [pending] : [];
      return response({ ok: true, items, total: items.length, cursor: "", hasMore: false });
    }
    if (textUrl.includes("/actions/retry")) {
      retryBodies.push(JSON.parse(init.body || "{}"));
      return response({ ok: true, stdout: "", stderr: "" });
    }
    if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, { fetch, confirm: () => true, intervalMs: 60000 });
  await settle();
  const pendingLane = byClass(harness.root, "hive-lane-pending")[0];
  byClass(pendingLane, "hive-lane-menu-button")[0].dispatch("click");
  let menu = byClass(harness.root, "hive-lane-menu").find((node) => !node.className.includes("is-hidden"));
  assert.equal(buttonByText(menu, "Retry selected"), undefined, "non-failed lanes do not show retry selected");

  byClass(pendingLane, "hive-card-check")[0].dispatch("click");
  const failedLane = byClass(harness.root, "hive-lane-failed")[0];
  byClass(failedLane, "hive-card-check")[0].dispatch("click");
  byClass(failedLane, "hive-lane-menu-button")[0].dispatch("click");
  menu = byClass(harness.root, "hive-lane-menu").find((node) => !node.className.includes("is-hidden"));
  const retrySelected = buttonByText(menu, "Retry selected");
  assert.ok(retrySelected, "the failed lane owns the retry entry");
  assert.equal(retrySelected.disabled, true, "a mixed selection disables retry selected");
  assert.equal(retrySelected.attributes.title, "Only failed tasks can be retried.");
  assert.equal(retryBodies.length, 0);
  panel.destroy();
});




test("claimed tasks cannot be selected or batch-deleted", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  const batchBodies = [];
  const fetch = async (url, init = {}) => {
    const textUrl = String(url);
    if (textUrl.endsWith("/snapshot")) return response(snapshot);
    if (textUrl === "/api/action") {
      batchBodies.push(JSON.parse(init.body || "{}"));
      return response({ ok: true, results: batchBodies[batchBodies.length - 1].ids.map((id) => ({ id, ok: true })) });
    }
    if (textUrl.includes("/api/tasks?")) return response({ ok: true, items: [], total: 0, cursor: 0, hasMore: false });
    if (textUrl.includes("/api/hive-runner")) throw new Error("no supervisor");
    throw new Error("unexpected url: " + textUrl);
  };
  const panel = mount(harness.root, {
    fetch,
    intervalMs: 60000,
    confirm: () => true,
    t: (key) => messages.zh[key] ?? key,
  });
  await settle();
  const claimedLane = byClass(harness.root, "hive-lane-claimed")[0];
  const claimedCheck = byClass(claimedLane, "hive-card-check")[0];
  assert.equal(claimedCheck.disabled, true, "a claimed row checkbox is disabled");
  assert.equal(claimedCheck.attributes.title, "进行中的任务不能删除，请先中止或等它完成");
  assert.equal(claimedCheck.attributes["aria-label"], "进行中的任务不能删除，请先中止或等它完成");

  byClass(byClass(harness.root, "hive-lane-pending")[0], "hive-lane-menu-button")[0].dispatch("click");
  let menu = byClass(harness.root, "hive-lane-menu").find((node) => !node.className.includes("is-hidden"));
  buttonByText(menu, "全选").dispatch("click");
  byClass(claimedLane, "hive-lane-menu-button")[0].dispatch("click");
  menu = byClass(harness.root, "hive-lane-menu").find((node) => !node.className.includes("is-hidden"));
  buttonByText(menu, "全选").dispatch("click");
  byClass(byClass(harness.root, "hive-lane-pending")[0], "hive-lane-menu-button")[0].dispatch("click");
  menu = byClass(harness.root, "hive-lane-menu").find((node) => !node.className.includes("is-hidden"));
  buttonByText(menu, "删除所选").dispatch("click");
  await settle();
  assert.deepEqual(batchBodies[0].ids, ["t-1"], "the claimed id is filtered out of the delete request");
  const toast = byClass(harness.root, "hive-toast")[0];
  assert.ok(collectText(toast).includes("1 条进行中被跳过"));

  batchBodies.length = 0;
  byClass(claimedLane, "hive-lane-menu-button")[0].dispatch("click");
  menu = byClass(harness.root, "hive-lane-menu").find((node) => !node.className.includes("is-hidden"));
  buttonByText(menu, "全选").dispatch("click");
  byClass(claimedLane, "hive-lane-menu-button")[0].dispatch("click");
  menu = byClass(harness.root, "hive-lane-menu").find((node) => !node.className.includes("is-hidden"));
  buttonByText(menu, "删除所选").dispatch("click");
  await settle();
  assert.equal(batchBodies.length, 0, "an all-claimed selection sends no delete request");
  assert.ok(collectText(byClass(harness.root, "hive-toast")[0]).includes("1 条进行中被跳过"));
  panel.destroy();
});

test("queen mode off consumes the exit summary and announces it", async () => {
  const harness = createHarness();
  const snapshot = createSnapshot();
  snapshot.queen = { active: true, source: "auto", repo: snapshot.repo, exit: null };
  const panel = mount(harness.root, {
    fetch: snapshotFetch(snapshot, async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();
  assert.equal(byClass(harness.root, "hive-toast").length, 0, "the first active snapshot is not an exit");

  const off = createSnapshot();
  off.queen = {
    active: false,
    source: null,
    repo: off.repo,
    exit: {
      at: "2026-12-06T02:10:00.000Z",
      supervisor: { cleared: true, method: "clearQueenSession", stoppedDelivery: true, error: null },
      interrupted: true,
      interruptSupported: true,
      messageDelivered: true,
      notices: [],
    },
  };
  panel.setSnapshot(off);
  const toast = byClass(harness.root, "hive-toast")[0];
  assert.ok(toast, "active→off shows a toast");
  const text = collectText(toast);
  assert.ok(text.includes("Queen mode is off"));
  assert.ok(text.includes("Supervisor queen: cleared"));
  assert.ok(text.includes("Current turn: interrupted"));
  assert.ok(text.includes("Stop message: delivered"));

  panel.setSnapshot(off);
  assert.equal(byClass(harness.root, "hive-toast").length, 1, "the same exit summary is not announced twice");
  panel.destroy();
});
