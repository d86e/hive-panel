import assert from "node:assert/strict";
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

  const view = {
    setInterval(handler, delay) {
      const id = intervals.length + 1;
      intervals.push({ id, handler, delay });
      return id;
    },
    clearInterval(id) {
      cleared.push(id);
    },
    addEventListener() {},
    removeEventListener() {},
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

  const root = makeNode("div");
  return { doc, root, intervals, cleared };
}

function collectText(node) {
  const parts = [];
  (function walk(current) {
    if (current._text) parts.push(current._text);
    for (const child of current.children) walk(child);
  })(node);
  return parts.join(" | ");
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

  const toolbar = byClass(harness.root, "hive-actions")[0];
  assert.ok(toolbar, "toolbar should render");
  const toolbarButtons = toolbar.children.filter((node) => node.tagName === "BUTTON");
  assert.equal(toolbarButtons.length, 6);
  for (const button of toolbarButtons) {
    assert.ok(button.attributes.title, "toolbar button is missing title: " + button.textContent);
    assert.ok(button.attributes["aria-label"], "toolbar button is missing aria-label: " + button.textContent);
  }
  assert.equal(buttonByText(harness.root, "New task").attributes.title, messages.en["help.action.add"]);

  const helpButton = byClass(harness.root, "hive-help-trigger")[0];
  assert.ok(helpButton, "help trigger should render");
  assert.equal(helpButton.textContent, "⋯");
  assert.ok(helpButton.className.includes("hive-menu-trigger"));
  assert.equal(helpButton.attributes.title, messages.en["menu.open"]);
  assert.equal(helpButton.attributes["aria-label"], messages.en["menu.open"]);
  assert.equal(helpButton.attributes["aria-expanded"], "false");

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
  assert.equal(byClass(harness.root, "hive-help-trigger")[0].attributes.title, messages.zh["menu.open"]);

  panel.destroy();
});

test("help popover explains actions, parameters and closes through scrim or Escape", async () => {
  const harness = createHarness();
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();

  const helpButton = byClass(harness.root, "hive-help-trigger")[0];
  helpButton.dispatch("click");
  const help = byClass(harness.root, "hive-help")[0];
  assert.ok(help, "help popover should open");
  assert.equal(helpButton.attributes["aria-expanded"], "true");
  const text = collectText(help);
  assert.ok(text.includes("Parameters:"), "help should explain parameters");
  assert.ok(text.includes("Give the Queen a goal"), "help should list the queen action");
  assert.ok(text.includes("Freeze:"), "help should explain freeze");
  assert.ok(text.includes("task actions"), "help should group task actions");
  assert.equal(byClass(harness.root, "hive-help-note").length, 0, "writable help has no read-only note");
  for (const button of buttons(help)) {
    assert.ok(button.attributes.title, "help button is missing title: " + button.textContent);
    assert.ok(button.attributes["aria-label"], "help button is missing aria-label: " + button.textContent);
  }

  const scrim = byClass(harness.root, "hive-help-scrim")[0];
  assert.ok(scrim, "help should have a scrim");
  scrim.dispatch("click");
  assert.equal(byClass(harness.root, "hive-help").length, 0, "scrim click should close help");
  assert.equal(helpButton.attributes["aria-expanded"], "false");

  helpButton.dispatch("click");
  dispatchDocument(harness.doc, "keydown", { key: "Escape" });
  assert.equal(byClass(harness.root, "hive-help").length, 0, "Escape should close help");

  panel.destroy();
});

test("read-only help explains why write buttons are absent", async () => {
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
  const helpButton = byClass(harness.root, "hive-help-trigger")[0];
  helpButton.dispatch("click");
  const help = byClass(harness.root, "hive-help")[0];
  assert.ok(help, "read-only help should still open");
  assert.ok(collectText(help).includes(messages.zh["help.readOnly"]));
  assert.ok(collectText(help).includes("给女王下目标"), "read-only help still documents the hidden actions");
  assert.equal(buttons(help).some((button) => button.textContent === "冻结"), false);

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

  byClass(harness.root, "hive-help-trigger")[0].dispatch("click");
  const help = byClass(harness.root, "hive-help")[0];
  const freeze = buttons(help).find((button) => button.textContent === "freeze");
  assert.ok(freeze, "the help guide should expose the freeze action");
  freeze.dispatch("click");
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

  buttonByText(harness.root, "Give the Queen a goal").dispatch("click");
  const dialog = byClass(harness.root, "hive-dialog")[0];
  assert.ok(dialog, "goal dialog should open");
  for (const button of buttons(dialog)) {
    assert.ok(button.attributes.title, "dialog button is missing title: " + button.textContent);
    assert.ok(button.attributes["aria-label"], "dialog button is missing aria-label: " + button.textContent);
  }
  const goal = byClass(harness.root, "hive-textarea")[0];
  const maxCards = byClass(harness.root, "hive-input")[0];
  assert.equal(maxCards.value, "8");
  goal.value = "Make auth refresh safe";
  maxCards.value = "8";

  buttonByText(harness.root, "Preview plan").dispatch("click");
  await settle();

  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "plan");
  assert.deepEqual(calls[0].body, { goal: "Make auth refresh safe", maxCards: 8 });
  const preview = byClass(harness.root, "hive-plan-list")[0];
  const previewText = collectText(preview);
  for (const expected of ["Guard the session", "Test the refresh", "coder", "src/auth.js", "T0"]) {
    assert.ok(previewText.includes(expected), "preview is missing " + expected);
  }
  const apply = buttonByText(harness.root, "Write tasks");
  assert.ok(apply, "write button should exist");
  assert.equal(apply.disabled, false, "write should be enabled after a preview");

  apply.dispatch("click");
  await settle();

  assert.equal(calls.length, 2);
  assert.equal(calls[1].name, "plan");
  assert.equal(calls[1].body.apply, true);
  assert.equal(calls[1].body.goal, "Make auth refresh safe");
  assert.equal(byClass(harness.root, "hive-dialog").length, 0, "dialog should close after writing");
  const toast = byClass(harness.root, "hive-toast")[0];
  assert.ok(toast, "success toast should appear");
  assert.ok(collectText(toast).includes("Tasks written"));
  assert.ok(collectText(toast).includes("You can run a round now."));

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

  buttonByText(harness.root, "Give the Queen a goal").dispatch("click");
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

test("mode uses a freeze warning bar and keeps freeze inside the help guide", async () => {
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
  assert.equal(buttonByText(harness.root, "冻结"), undefined, "freeze must leave the toolbar");

  byClass(harness.root, "hive-help-trigger")[0].dispatch("click");
  const help = byClass(harness.root, "hive-help")[0];
  const freezeButton = buttons(help).find((button) => button.textContent === "冻结");
  assert.ok(freezeButton, "the help guide should expose the freeze action");
  assert.equal(freezeButton.attributes.title, messages.zh["help.action.freeze"]);
  assert.equal(freezeButton.attributes["aria-label"], messages.zh["help.action.freeze"]);
  freezeButton.dispatch("click");
  await settle();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "mode");
  assert.deepEqual(calls[0].body, { mode: "freeze", reason: "panel" });
  assert.equal(byClass(harness.root, "hive-help").length, 0, "freezing closes the help guide");

  const frozen = createSnapshot();
  frozen.mode = "freeze";
  panel.setSnapshot(frozen);
  assert.equal(byClass(harness.root, "hive-badge").length, 0, "freeze mode uses a banner, not a badge");
  const banner = byClass(harness.root, "hive-freeze-banner")[0];
  assert.ok(banner, "freeze mode should show a warning banner");
  assert.ok(collectText(banner).includes(messages.zh["mode.freeze.banner"]));
  const unfreeze = buttons(banner).find((button) => button.textContent === "解冻");
  assert.ok(unfreeze, "freeze mode should show an unfreeze button");
  assert.equal(unfreeze.attributes.title, messages.zh["help.action.unfreeze"]);
  assert.equal(unfreeze.attributes["aria-label"], messages.zh["help.action.unfreeze"]);

  byClass(harness.root, "hive-help-trigger")[0].dispatch("click");
  const menu = byClass(harness.root, "hive-help")[0];
  const menuUnfreeze = buttons(menu).find((button) => button.textContent === "解冻");
  assert.ok(menuUnfreeze, "the menu should expose unfreeze while frozen");
  assert.equal(menuUnfreeze.attributes.title, messages.zh["help.action.unfreeze"]);

  panel.destroy();
});

test("agent pills open a raw agent drawer", async () => {
  const harness = createHarness();
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async () => response({ ok: true, stdout: "", stderr: "" })),
    intervalMs: 60000,
  });
  await settle();

  const pills = byClass(harness.root, "hive-agent-pill");
  assert.equal(pills.length, 1);
  assert.ok(pills[0].attributes.title.includes("w1"));
  assert.ok(pills[0].attributes["aria-label"].includes("w1"));
  pills[0].dispatch("click");
  const drawer = byClass(harness.root, "hive-drawer")[0];
  assert.ok(drawer, "clicking an agent pill should open the drawer");
  assert.ok(collectText(drawer).includes('"agent": "w1"'));
  assert.ok(collectText(drawer).includes('"task": "t-1"'));

  panel.destroy();
});

test("the event drawer starts with 3 events and expands to all", async () => {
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

  const toggle = byClass(harness.root, "hive-events-toggle")[0];
  assert.equal(byClass(harness.root, "hive-event").length, 3);
  assert.equal(toggle.attributes.title, messages.en["events.showAll"]);
  assert.equal(toggle.attributes["aria-expanded"], "false");
  toggle.dispatch("click");
  assert.equal(byClass(harness.root, "hive-event").length, 6);
  assert.equal(toggle.attributes.title, messages.en["events.collapse"]);
  assert.equal(toggle.attributes["aria-expanded"], "true");
  const text = collectText(byClass(harness.root, "hive-event-list")[0]);
  assert.ok(text.includes("event-5"));
  assert.ok(text.includes("t-5"));
  toggle.dispatch("click");
  assert.equal(byClass(harness.root, "hive-event").length, 3);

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
  assert.equal(chips.length, 6);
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
