import { execFile } from "node:child_process";

const exec = (file, args, cwd) => new Promise((resolve) => {
  execFile(file, args, { cwd, maxBuffer: 16 * 1024 * 1024, timeout: 30 * 60 * 1000 }, (error, stdout, stderr) => {
    resolve({ ok: !error, code: error ? (error.code || 1) : 0, stdout: stdout || "", stderr: stderr || "" });
  });
});

const list = (value) => (Array.isArray(value) ? value : value ? [value] : []);

/** One action name -> argv builder. Every write goes through here; nothing else is callable. */
const ACTIONS = {
  init: (p) => ["init", ...(p.mode === "stealth" || p.stealth === true ? ["--stealth"] : []), ...(p.force ? ["--force"] : [])],
  add: (p) => {
    const args = ["add", "--title", String(p.title || "")];
    if (p.role) args.push("--role", p.role);
    for (const scope of list(p.scope)) args.push("--scope", scope);
    for (const after of list(p.after)) args.push("--after", after);
    if (p.acceptance) args.push("--acceptance", p.acceptance);
    if (p.priority) args.push("--priority", String(p.priority));
    return args;
  },
  // maxCards 0 means unlimited; it must reach argv unchanged, so no truthiness default.
  plan: (p) => ["plan", "--goal", String(p.goal || ""), "--max-cards", String(p.maxCards ?? 50), ...(p.apply ? ["--apply"] : [])],
  claim: (p) => ["claim", String(p.id), "--agent", String(p.agent || "panel"), "--ttl", String(p.ttl || "5m")],
  done: (p) => ["done", String(p.id), ...(p.sha ? ["--sha", String(p.sha)] : []), ...(p.verdict ? ["--verdict", String(p.verdict)] : [])],
  fail: (p) => ["fail", String(p.id), "--reason", String(p.reason || "failed from panel")],
  retry: (p) => ["retry", String(p.id)],
  remove: (p) => ["rm", String(p.id || "")],
  renew: (p) => ["renew", String(p.id), "--ttl", String(p.ttl || "5m"), ...(p.agent ? ["--agent", String(p.agent)] : [])],
  mode: (p) => ["mode", p.mode === "freeze" ? "freeze" : "free", "--reason", String(p.reason || "panel")],
  learn: (p) => ["lesson", "add", "--scope", String(p.scope || ""), String(p.text || "")],
  recall: (p) => ["recall", String(p.scope || ""), ...(p.limit ? ["--limit", String(p.limit)] : [])],
  verdict: (p) => ["verdict", String(p.sha || "HEAD"), "--result", String(p.result || "pass"), ...(p.note ? ["--note", String(p.note)] : [])],
  run: (p) => ["run", "--once", "--agent", String(p.agent || "panel"), "--concurrency", String(p.concurrency || 3), ...(p.budget ? ["--budget", String(p.budget)] : []), ...(p.timeout ? ["--timeout", String(p.timeout)] : [])],
  commit: (p) => ["commit", "-m", String(p.message || "panel commit"), ...list(p.set).flatMap((entry) => ["--set", String(entry)])],
  doctor: () => ["doctor"],
  gc: (p) => ["gc", "--before-days", String(p.beforeDays ?? 90)],
  "watch-add": (p) => [
    "watch", "add", "--name", String(p.name || ""), "--repo", String(p.repo || ""),
    ...(p.ref ? ["--ref", String(p.ref)] : []),
    ...list(p.paths).flatMap((entry) => ["--path", String(entry)]),
    ...(p.createTasks ? ["--create-tasks"] : []),
  ],
  "watch-rm": (p) => ["watch", "rm", String(p.name || "")],
};

const BIN = {
  init: "HIVE_BIN", add: "HIVE_TASKS_BIN", plan: "HIVE_RUN_BIN", claim: "HIVE_TASKS_BIN",
  done: "HIVE_TASKS_BIN", fail: "HIVE_TASKS_BIN", retry: "HIVE_TASKS_BIN",
  remove: "HIVE_TASKS_BIN",
  renew: "HIVE_TASKS_BIN", mode: "HIVE_BIN", learn: "HIVE_BIN", recall: "HIVE_BIN",
  verdict: "HIVE_BIN", run: "HIVE_RUN_BIN", commit: "MOC_BIN", doctor: "HIVE_BIN", gc: "HIVE_BIN", "watch-add": "HIVE_BIN", "watch-rm": "HIVE_BIN",
};

const FALLBACK = {
  HIVE_BIN: "hive", HIVE_TASKS_BIN: "hive-tasks", HIVE_RUN_BIN: "hive-run", MOC_BIN: "moc",
};

export function listActions() {
  return Object.keys(ACTIONS);
}

export async function runAction(name, payload, { cwd, env = process.env }) {
  const build = ACTIONS[name];
  if (!build) return { ok: false, code: 2, stdout: "", stderr: "unknown action: " + name };
  const file = env[BIN[name]] || FALLBACK[BIN[name]];
  return exec(file, build(payload || {}), cwd);
}
