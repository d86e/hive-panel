(function () {
  "use strict";

  var lanes = ["pending", "claimed", "done", "blocked", "failed"];
  var last = null;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function short(iso) {
    if (!iso) return "";
    var date = new Date(iso);
    if (isNaN(date.getTime())) return "";
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function post(path, payload) {
    return fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload || {}) })
      .then(function (response) { return response.json(); })
      .then(function () { poll(); });
  }

  function drawer(card) {
    var old = document.getElementById("drawer");
    if (old) old.remove();
    var box = el("aside");
    box.id = "drawer";
    var head = el("div", "drawer-head");
    head.appendChild(el("strong", null, card.title));
    var close = el("button", "chip", "close");
    close.onclick = function () { box.remove(); };
    head.appendChild(close);
    box.appendChild(head);
    var pre = el("pre");
    pre.textContent = JSON.stringify(card, null, 2);
    box.appendChild(pre);
    document.body.appendChild(box);
  }

  function render(snapshot) {
    last = snapshot;
    document.getElementById("meta").textContent = snapshot.repo + "  ·  " + short(snapshot.at);

    var mode = snapshot.mode && snapshot.mode.mode ? snapshot.mode.mode : "free";
    var modeNode = document.getElementById("mode");
    modeNode.textContent = mode;
    modeNode.className = "badge" + (mode === "freeze" ? " freeze" : "");

    var actions = document.getElementById("actions");
    actions.textContent = "";
    if (snapshot.writable) {
      var toggle = el("button", "chip", mode === "freeze" ? "unfreeze" : "freeze");
      toggle.onclick = function () { post("/api/mode", { mode: mode === "freeze" ? "free" : "freeze" }); };
      actions.appendChild(toggle);

      var add = el("button", "chip", "new card");
      add.onclick = function () {
        var title = window.prompt("Card title");
        if (!title) return;
        var role = window.prompt("Role", "coder") || "coder";
        var scope = window.prompt("Scope (comma separated, optional)", "") || "";
        post("/api/actions/add", { title: title, role: role, scope: scope ? scope.split(",").map(function (s) { return s.trim(); }).filter(Boolean) : [] });
      };
      actions.appendChild(add);

      var runRound = el("button", "chip", "run round");
      runRound.onclick = function () { post("/api/actions/run", { concurrency: 3, timeout: "15m" }); };
      actions.appendChild(runRound);
    }

    var stats = snapshot.stats || { total: 0, byState: {} };
    var states = stats.byState || {};
    var summary = Object.keys(states).map(function (key) { return key + " " + states[key]; });
    document.getElementById("stats").textContent = stats.total + " cards  ·  " + summary.join("  ·  ");

    var agents = (snapshot.board || []).map(function (entry) {
      if (entry && entry.value && typeof entry.value === "object") entry = entry.value;
      return entry;
    }).filter(function (entry) { return entry && (entry.agent || entry.key); });
    var agentBox = document.getElementById("agents");
    agentBox.textContent = "";
    document.getElementById("agent-count").textContent = String(agents.length);
    if (agents.length === 0) agentBox.appendChild(el("div", "empty", "No agents on the board."));
    agents.forEach(function (agent) {
      var name = agent.agent || String(agent.key).split("/").pop();
      var box = el("div", "card");
      box.onclick = function () { drawer(agent); };
      var head = el("div", "title");
      head.appendChild(el("span", "dot " + (agent.state || "idle")));
      head.appendChild(document.createTextNode(name));
      box.appendChild(head);
      box.appendChild(el("div", "row", agent.task ? "task " + agent.task : "idle"));
      if (agent.files && agent.files.length) box.appendChild(el("div", "row", agent.files.join(", ")));
      if (agent.updatedAt) box.appendChild(el("div", "row", "seen " + short(agent.updatedAt)));
      agentBox.appendChild(box);
    });

    var tasks = snapshot.tasks || [];
    document.getElementById("task-count").textContent = String(tasks.length);
    var lanesBox = document.getElementById("lanes");
    lanesBox.textContent = "";
    lanes.forEach(function (lane) {
      var column = el("div", "lane" + (lane === "failed" ? " lane-failed" : ""));
      var items = tasks.filter(function (task) { return task.state === lane; });
      column.appendChild(el("h3", null, lane + " (" + items.length + ")"));
      if (items.length === 0) column.appendChild(el("div", "empty", "—"));
      items.forEach(function (task) {
        var box = el("div", "card");
        box.onclick = function () { drawer(task); };
        box.appendChild(el("div", "title", task.title));
        box.appendChild(el("div", "row", task.role + (task.owner ? " · " + task.owner : "")));
        if (task.scope && task.scope.length) box.appendChild(el("div", "row", task.scope.join(", ")));
        if (task.reason) box.appendChild(el("div", "row", task.reason));
        box.appendChild(el("div", "row", task.id));
        if (snapshot.writable && (task.state === "failed" || task.state === "blocked")) {
          var retry = el("button", "chip", "retry");
          retry.onclick = function (event) { event.stopPropagation(); post("/api/retry", { id: task.id }); };
          box.appendChild(retry);
        }
        column.appendChild(box);
      });
      lanesBox.appendChild(column);
    });

    var eventsBox = document.getElementById("events");
    eventsBox.textContent = "";
    var events = snapshot.events || [];
    if (events.length === 0) eventsBox.appendChild(el("div", "empty", "No events yet."));
    events.forEach(function (event) {
      var box = el("div", "card");
      box.appendChild(el("span", "ts", short(event.ts)));
      box.appendChild(el("span", "kind", event.kind || "event"));
      box.appendChild(el("span", null, event.task || event.conflict || event.actor || ""));
      eventsBox.appendChild(box);
    });
  }

  function poll() {
    fetch("/api/snapshot", { cache: "no-store" })
      .then(function (response) { return response.json(); })
      .then(render)
      .catch(function () { document.getElementById("meta").textContent = "disconnected"; });
  }

  poll();
  setInterval(poll, 3000);
})();
