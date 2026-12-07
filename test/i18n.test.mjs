import assert from "node:assert/strict";
import test from "node:test";
import { messages, mount } from "../public/panel.js";

/**
 * Minimal DOM shim: enough of createElement / appendChild / textContent to
 * drive the renderer without a browser or jsdom.
 */
function createDocument() {
  const doc = {
    defaultView: {
      setInterval: () => 1,
      clearInterval: () => {},
    },
    addEventListener() {},
    removeEventListener() {},
    createElement(tag) {
      return createNode(doc, tag);
    },
  };
  return doc;
}

function createNode(doc, tag) {
  const node = {
    ownerDocument: doc,
    tagName: String(tag).toUpperCase(),
    className: "",
    children: [],
    attributes: {},
    listeners: new Map(),
    parentNode: null,
    _text: "",
    appendChild(child) {
      this.children.push(child);
      child.parentNode = this;
      return child;
    },
    removeChild(child) {
      const index = this.children.indexOf(child);
      if (index >= 0) this.children.splice(index, 1);
      child.parentNode = null;
      return child;
    },
    setAttribute(name, value) {
      this.attributes[name] = String(value);
    },
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = this.listeners.get(type);
      if (!list) return;
      const index = list.indexOf(fn);
      if (index >= 0) list.splice(index, 1);
    },
  };
  Object.defineProperty(node, "textContent", {
    get() {
      return this._text + this.children.map((child) => child.textContent).join("");
    },
    set(value) {
      this._text = value === null || value === undefined ? "" : String(value);
      this.children.length = 0;
    },
  });
  return node;
}

function collectText(node) {
  const parts = [];
  (function walk(current) {
    if (current._text) parts.push(current._text);
    for (const child of current.children) walk(child);
  })(node);
  return parts.join(" | ");
}

function findClass(node, wanted) {
  if (String(node.className).split(/\s+/).includes(wanted)) return node;
  for (const child of node.children) {
    const found = findClass(child, wanted);
    if (found) return found;
  }
  return null;
}

const SNAPSHOT = {
  at: new Date().toISOString(),
  repo: "/tmp/hive-repo",
  mode: "free",
  writable: true,
  tasks: [
    { id: "t-1", title: "First card", state: "pending", role: "coder" },
    { id: "t-2", title: "Second card", state: "done", role: "coder" },
  ],
  board: [{ agent: "w1", state: "idle", task: "t-1" }],
  events: [{ ts: new Date().toISOString(), kind: "task_add", task: "t-1", actor: "w1" }],
  stats: {},
};

function okFetch(snapshot) {
  return async () => ({ ok: true, json: async () => snapshot });
}

function failFetch() {
  return async () => {
    throw new Error("offline");
  };
}

/** A stand-in for ctx.locale: bind + subscribe + a settable active language. */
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
    get listenerCount() {
      return listeners.size;
    },
  };
}

async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

test("en and zh dictionaries carry the same keys", () => {
  const enKeys = Object.keys(messages.en).sort();
  const zhKeys = Object.keys(messages.zh).sort();
  assert.deepEqual(zhKeys, enKeys);
  assert.equal(messages.zh["pane.board"], "任务看板");
  assert.equal(messages.en["pane.board"], "Task board");
  assert.equal(messages.zh["pane.events"], "事件");
  assert.equal(messages.zh["lane.pending"], "待办");
  assert.equal(messages.zh["lane.claimed"], "进行中");
  assert.equal(messages.en["lane.claimed"], "In progress");
  assert.equal(messages.zh["lane.done"], "已完成");
  assert.equal(messages.zh["lane.failed"], "失败");
  assert.equal(messages.zh["action.add"], "新建任务");
  assert.equal(messages.zh["init.queen"], "本会话输入框已接入女王模式（女王只拆解任务，不亲自干活）。");
  assert.equal(messages.zh["queen.dismissAria"], "关闭提示，不影响女王状态");
  assert.equal(messages.zh["help.action.remove"], "永久删除这张任务；已认领的任务需要先释放或重开。");
  assert.equal(messages.zh["toast.pickupHint"], "supervisor 会自动接任务。");
  assert.ok(!messages.en["help.action.remove"].toLowerCase().includes("card"));
  assert.ok(!/lease/i.test(messages.en["help.action.claim"]), "the claim help must not describe a lease");
  assert.equal(messages.zh["help.action.claim"], "认领：以某个智能体的名义接取一条待办任务，认领有效期 5 分钟。");
  assert.ok(!/租/.test(messages.zh["help.action.claim"]), "the zh claim help must not describe a lease");
  assert.equal(messages.zh["help.queen"], "女王模式");
  assert.equal(messages.zh["help.queenDesc"], "在对话框输入 /queen off 退出女王模式，退出后本会话恢复普通编码模式。");
  assert.equal(messages.en["help.queenDesc"], "Type /queen off in the chat box to leave Queen mode; this session then returns to normal coding mode.");
  assert.equal(messages.zh["limits.open"], "设置");
  assert.equal(messages.zh["settings.tabLimits"], "并发上限");
  assert.equal(messages.en["settings.stealthDesc"], "Use Hive locally in someone else's repository without polluting upstream: .git/info/exclude keeps .hive/, AGENTS.md and .claude/settings.local.json out of commits, without touching the upstream .gitignore; tracked files are never modified.");
  assert.equal(messages.zh["settings.stealthDesc"], "参与别人的仓库时，在本地启用 Hive，不污染上游：用 .git/info/exclude 让 .hive/、AGENTS.md、.claude/settings.local.json 等本地文件不被提交，不修改上游 .gitignore，已跟踪的文件也不做修改。");
  assert.equal(messages.zh["settings.watchesRef"], "分支");
  assert.equal(messages.zh["settings.watchesCreateTasks"], "自动建任务");
  assert.equal(messages.en["settings.watchesCreateTasks"], "Create tasks");
  assert.equal(messages.en["settings.watchesCreateTasks"].toLowerCase().includes("card"), false);
  assert.equal(messages.zh["settings.tabRole"], "添加角色");
  assert.equal(messages.en["settings.tabLimits"], "Concurrency limit");
  assert.equal(messages.en["settings.tabRole"], "Add role");
  assert.equal(messages.zh["limits.title"], "智能体的并发上限");
  assert.equal(messages.zh["limits.description"], "按角色设置并发上限；女王会在这个上限内调度实际运行并发。0 表示暂停该角色。");
  assert.equal(messages.zh["limits.limit"], "并发上限");
  assert.equal(messages.zh["limits.inFlight"], "运行");
  assert.equal(messages.zh["limits.queued"], "等待");
  assert.equal(messages.en["limits.inFlight"], "Running");
  assert.equal(messages.en["limits.queued"], "Waiting");
  assert.equal(messages.zh["limits.save"], "保存");
  assert.equal(messages.en["action.add"], "New task");
  assert.equal(messages.zh["help.readOnly"], "面板以只读启动，加 --write 才有写操作按钮。");
  assert.equal(messages.zh["action.plan"], "给女王设目标");
  assert.equal(messages.zh["queen.takeover"], "让女王接管");
  assert.equal(messages.zh["action.run"], undefined);
  assert.equal(messages.zh["help.action.run"], undefined);
  assert.equal(messages.zh["action.retry"], "重试");
  assert.equal(messages.zh["status.disconnected"], "连接断开");
  const zhText = Object.values(messages.zh).join("\n");
  assert.ok(!zhText.includes("工蜂"), "zh copy must not use 工蜂");
  assert.ok(!zhText.includes("代理"), "zh copy must not use 代理");
  assert.ok(!zhText.includes("蜂皇"), "zh copy must not use 蜂皇");
  const enText = Object.values(messages.en).join("\n");
  assert.ok(/agent/i.test(enText), "en copy must use Agent");
  assert.ok(!/worker/i.test(enText), "en copy must not use Worker");
  assert.equal(messages.zh["drawer.lastRun"], "最近一次执行");
  assert.equal(messages.zh["drawer.noRuns"], "还没有执行记录");
  assert.equal(messages.zh["drawer.copyOutput"], "复制输出");
  assert.equal(messages.zh["drawer.openChat"], "打开智能体对话");
  assert.equal(messages.en["drawer.lastRun"], "Last run");
  assert.equal(messages.en["drawer.noRuns"], "No runs yet");
  assert.equal(messages.en["drawer.copyOutput"], "Copy output");
  assert.equal(messages.en["drawer.openChat"], "Open agent chat");
  assert.equal(messages.zh["drawer.runOverlaps"], "同时写入");
  assert.equal(messages.en["drawer.runOverlaps"], "Also writing");
  assert.equal(messages.zh["drawer.runLessons"], "读取了 {count} 条经验");
  assert.equal(messages.en["drawer.runLessons"], "Read {count} lessons");
  assert.equal(messages.zh["drawer.runNoLessons"], "没有可读取的经验");
  assert.equal(messages.en["drawer.runNoLessons"], "No lessons to read");
});

test("without a translator the panel stays on the built-in English copy", async () => {
  const doc = createDocument();
  const root = doc.createElement("div");
  const panel = mount(root, { fetch: okFetch(SNAPSHOT), intervalMs: 60000 });
  await settle();
  const text = collectText(root);
  assert.ok(text.includes("board"), "board pane label");
  assert.ok(text.includes("events"), "events pane label");
  assert.ok(text.includes("New task"), "toolbar action label");
  assert.ok(text.includes("First card"), "card title");
  assert.ok(text.includes("pending"), "lane label");
  panel.destroy();
});

test("a locale subscription re-renders the whole panel and its drawer", async () => {
  const locale = createLocale();
  const doc = createDocument();
  const root = doc.createElement("div");
  const snapshot = {
    ...SNAPSHOT,
    tasks: SNAPSHOT.tasks.map((task) => (task.id === "t-1" ? { ...task, state: "done" } : task)),
  };
  const panel = mount(root, {
    fetch: okFetch(snapshot),
    intervalMs: 60000,
    t: locale.t,
    subscribeLocale: locale.subscribeLocale,
  });
  await settle();
  assert.equal(locale.listenerCount, 1);
  assert.ok(collectText(root).includes("New task"));

  locale.set("zh");
  const text = collectText(root);
  for (const phrase of ["任务", "事件", "待办", "进行中", "已完成", "新建任务"]) {
    assert.ok(text.includes(phrase), "zh copy is missing: " + phrase);
  }

  const card = findClass(root, "hive-card");
  assert.ok(card, "a card should render");
  assert.equal(typeof card.listeners.get("click")?.[0], "function");
  card.listeners.get("click")[0]();
  assert.ok(collectText(root).includes("执行结果"), "drawer copy switches to zh");
  assert.ok(collectText(root).includes("还没有执行记录"), "a card without a run shows the zh empty line");

  locale.set("en");
  const back = collectText(root);
  assert.ok(back.includes("Execution result"), "open drawer follows the locale back to en");
  assert.ok(back.includes("No runs yet"), "a card without a run shows the en empty line");
  const close = findClass(root, "hive-dialog-close");
  assert.ok(close, "card modal has a close button");
  assert.equal(close.attributes["aria-label"], messages.en["dialog.closeAria"]);

  panel.destroy();
  assert.equal(locale.listenerCount, 0, "destroy releases the locale subscription");
});

test("the disconnected status follows the active language", async () => {
  const locale = createLocale();
  const doc = createDocument();
  const root = doc.createElement("div");
  const panel = mount(root, {
    fetch: failFetch(),
    intervalMs: 60000,
    t: locale.t,
    subscribeLocale: locale.subscribeLocale,
  });
  await settle();
  assert.ok(collectText(root).includes("disconnected"));
  locale.set("zh");
  assert.ok(collectText(root).includes("连接断开"));
  panel.destroy();
});

test("the last-run overlaps and lessons rows follow the locale", async () => {
  const locale = createLocale();
  const doc = createDocument();
  const root = doc.createElement("div");
  const snapshot = {
    ...SNAPSHOT,
    tasks: [
      {
        id: "t-1",
        title: "First card",
        state: "done",
        role: "coder",
        experience: {
          read: { count: 2, items: [{ scope: "docs/a.md", text: "Use A" }] },
          written: { count: 1, items: [{ scope: "docs/a.md", text: "Write A" }] },
        },
        lastRun: {
          agent: "agent-a",
          status: "done",
          output: "",
          overlaps: [
            { key: "src/a.ts", agent: "agent-b", task: "t-2", expiresAt: "2026-12-04T07:00:00.000Z" },
            { key: "src/a.ts", agent: "agent-b", task: "t-3", expiresAt: "2026-12-04T07:00:00.000Z" },
            { key: "src/a.ts", agent: "agent-c", task: "t-4", expiresAt: "2026-12-04T07:00:00.000Z" },
          ],
          lessons: { count: 2, scopes: ["docs/a.md"] },
        },
      },
    ],
  };
  const panel = mount(root, {
    fetch: okFetch(snapshot),
    intervalMs: 60000,
    t: locale.t,
    subscribeLocale: locale.subscribeLocale,
  });
  await settle();
  const card = findClass(root, "hive-card");
  assert.ok(card, "a card should render");
  card.listeners.get("click")[0]();

  const english = collectText(root);
  assert.ok(english.includes("Also writing: agent-b, agent-c"), "the en row lists each unique writer");
  assert.ok(english.includes("Read 2"), "the en read count is rendered");
  assert.ok(english.includes("Wrote 1"), "the en write count is rendered");

  locale.set("zh");
  const chinese = collectText(root);
  assert.ok(chinese.includes("同时写入：agent-b, agent-c"), "the zh row lists each unique writer");
  assert.ok(chinese.includes("读取 2 条"), "the zh read count is rendered");
  assert.ok(chinese.includes("写入 1 条"), "the zh write count is rendered");
  panel.destroy();
});

test("a task without shared experience omits the experience section", async () => {
  const locale = createLocale();
  locale.set("zh");
  const doc = createDocument();
  const root = doc.createElement("div");
  const snapshot = {
    ...SNAPSHOT,
    tasks: [
      {
        id: "t-1",
        title: "First card",
        state: "pending",
        role: "coder",
        lastRun: { agent: "agent-a", status: "done", output: "" },
      },
    ],
  };
  const panel = mount(root, {
    fetch: okFetch(snapshot),
    intervalMs: 60000,
    t: locale.t,
    subscribeLocale: locale.subscribeLocale,
  });
  await settle();
  const card = findClass(root, "hive-card");
  assert.ok(card, "a card should render");
  card.listeners.get("click")[0]();
  assert.equal(findClass(root, "hive-experience"), null, "zero experience hides the whole section");
  panel.destroy();
});

