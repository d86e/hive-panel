import assert from "node:assert/strict";
import test from "node:test";

import { messages, mount } from "../public/panel.js";

/**
 * Minimal DOM shim: enough for the renderer, the card drawer and the toast
 * without a browser or jsdom (same shape the usability tests use).
 */
function createHarness() {
  const intervals = [];
  const docListeners = new Map();

  const view = {
    setInterval(handler, delay) {
      const id = intervals.length + 1;
      intervals.push({ id, handler, delay });
      return id;
    },
    clearInterval() {},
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
  const root = makeNode("div");
  return { doc, root, intervals };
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

function response(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return payload;
    },
  };
}

function createSnapshot(overrides = {}) {
  return {
    at: "2026-12-04T02:00:00.000Z",
    repo: "/tmp/hive-remove",
    mode: "free",
    writable: true,
    board: [],
    tasks: [
      { id: "t-1", title: "First task", state: "pending", role: "coder", owner: "", scope: ["src/a.js"], reason: "" },
      { id: "t-2", title: "Second task", state: "claimed", role: "tester", owner: "w1", scope: [], reason: "" },
    ],
    stats: { total: 2, byState: { pending: 1, claimed: 1 }, byRole: { coder: 1, tester: 1 }, oldestPending: null },
    events: [],
    ...overrides,
  };
}

function snapshotFetch(snapshot, action, counter) {
  return async (url, init = {}) => {
    const textUrl = String(url);
    if (textUrl.endsWith("/snapshot")) {
      if (counter) counter.snapshots += 1;
      return response(snapshot);
    }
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

async function openCard(harness, title) {
  const card = byClass(harness.root, "hive-card").find((node) => collectText(node).includes(title));
  assert.ok(card, "a card for " + title + " should render");
  card.dispatch("click");
  const drawer = byClass(harness.root, "hive-drawer")[0];
  assert.ok(drawer, "clicking a card should open the drawer");
  return drawer;
}

test("clicking delete asks for confirmation and calls actions/remove", async () => {
  const harness = createHarness();
  const calls = [];
  const confirms = [];
  const counter = { snapshots: 0 };
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async (name, body) => {
      calls.push({ name, body });
      return response({ ok: true, code: 0, stdout: "t-1  deleted  [pending]  First task\n", stderr: "" });
    }, counter),
    intervalMs: 60000,
    confirm(message) {
      confirms.push(message);
      return true;
    },
  });
  await settle();

  const drawer = await openCard(harness, "First task");
  const removeButton = buttons(drawer).find((button) => button.className.includes("hive-btn-danger"));
  assert.ok(removeButton, "the drawer should render a danger-coloured delete button");
  assert.equal(removeButton.textContent, messages.en["action.remove"]);
  assert.equal(removeButton.disabled, false);
  assert.equal(removeButton.attributes.title, messages.en["help.action.remove"]);
  assert.equal(removeButton.attributes["aria-label"], messages.en["help.action.remove"]);

  removeButton.dispatch("click");
  await settle();

  assert.equal(confirms.length, 1, "delete must ask once before running");
  assert.ok(confirms[0].includes("First task"), "the confirmation should name the task");
  assert.deepEqual(calls, [{ name: "remove", body: { id: "t-1" } }]);
  assert.ok(counter.snapshots > 1, "a successful delete must refresh the snapshot");
  assert.equal(byClass(harness.root, "hive-drawer").length, 0, "a successful delete must close the drawer");
  panel.destroy();
});

test("declining the confirmation leaves the card and calls nothing", async () => {
  const harness = createHarness();
  const calls = [];
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async (name, body) => {
      calls.push({ name, body });
      return response({ ok: true, code: 0, stdout: "", stderr: "" });
    }),
    intervalMs: 60000,
    confirm: () => false,
  });
  await settle();

  const drawer = await openCard(harness, "First task");
  const removeButton = buttons(drawer).find((button) => button.className.includes("hive-btn-danger"));
  removeButton.dispatch("click");
  await settle();

  assert.deepEqual(calls, [], "declining the confirmation must not call remove");
  assert.equal(byClass(harness.root, "hive-drawer").length, 1, "the drawer stays open when the delete is declined");
  panel.destroy();
});

test("a read-only panel renders no delete button", async () => {
  const harness = createHarness();
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot({ writable: false }), async () => response({ ok: true, code: 0 })),
    intervalMs: 60000,
    confirm: () => true,
  });
  await settle();

  const drawer = await openCard(harness, "First task");
  assert.equal(
    buttons(drawer).filter((button) => button.className.includes("hive-btn-danger")).length,
    0,
    "writable=false must hide the delete button",
  );
  assert.ok(collectText(drawer).includes(messages.en["drawer.readOnly"]), "the drawer should explain read-only");
  panel.destroy();
});

test("a claimed card renders the delete button disabled with the release hint", async () => {
  const harness = createHarness();
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async () => response({ ok: true, code: 0 })),
    intervalMs: 60000,
    confirm: () => true,
  });
  await settle();

  const drawer = await openCard(harness, "Second task");
  const removeButton = buttons(drawer).find((button) => button.className.includes("hive-btn-danger"));
  assert.ok(removeButton, "a claimed card still shows the delete control, disabled");
  assert.equal(removeButton.disabled, true);
  assert.equal(removeButton.attributes["aria-disabled"], "true");
  assert.equal(removeButton.attributes.title, messages.en["drawer.removeClaimed"]);
  assert.ok(messages.en["drawer.removeClaimed"].includes("released or reopened"));
  panel.destroy();
});

test("a refused delete keeps the drawer open and shows the stderr summary", async () => {
  const harness = createHarness();
  const stderr = "hive-tasks: task t-1 is claimed by w1; release or reopen it first, or use --force";
  const panel = mount(harness.root, {
    fetch: snapshotFetch(createSnapshot(), async () => response({ ok: false, code: 2, stdout: "", stderr }, 400)),
    intervalMs: 60000,
    confirm: () => true,
  });
  await settle();

  const drawer = await openCard(harness, "First task");
  const removeButton = buttons(drawer).find((button) => button.className.includes("hive-btn-danger"));
  removeButton.dispatch("click");
  await settle();

  assert.equal(byClass(harness.root, "hive-drawer").length, 1, "a failed delete keeps the drawer open");
  const toast = byClass(harness.root, "hive-toast")[0];
  assert.ok(toast, "a failed delete must show an error toast");
  assert.ok(collectText(toast).includes("is claimed by w1"), "the toast must surface the CLI stderr summary");
  panel.destroy();
});

test("both dictionaries carry the delete copy", () => {
  for (const key of ["action.remove", "confirm.remove", "help.action.remove", "drawer.removeClaimed"]) {
    assert.equal(typeof messages.en[key], "string", "English is missing " + key);
    assert.equal(typeof messages.zh[key], "string", "Chinese is missing " + key);
    assert.notEqual(messages.en[key], messages.zh[key], key + " should be translated");
  }
  assert.ok(messages.en["confirm.remove"].includes("{title}"));
});
