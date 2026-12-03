(function () {
  "use strict";

  var lanes = ["pending", "claimed", "done", "blocked"];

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
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  function card(title, rows, id) {
    var box = el("div", "card");
    var heading = el("div", "title", title);
    box.appendChild(heading);
    for (var i = 0; i < rows.length; i++) {
      var row = el("div", "row");
      row.textContent = rows[i];
      box.appendChild(row);
    }
    if (id) {
      var link = el("div", "row");
      link.appendChild(el("span", "id", id));
      box.appendChild(link);
    }
    return box;
  }

  function normalizeBoard(entry) {
    if (!entry) return null;
    if (entry.value && typeof entry.value === "object") entry = entry.value;
    if (!entry.agent && !entry.key) return null;
    return {
      agent: entry.agent || String(entry.key).split("/").pop(),
      state: entry.state || "idle",
      task: entry.task || "",
      files: entry.files || [],
      updatedAt: entry.updatedAt || null,
    };
  }

  function render(snapshot) {
    document.getElementById("meta").textContent = snapshot.repo + "  ·  " + short(snapshot.at);
    var mode = snapshot.mode && snapshot.mode.mode ? snapshot.mode.mode : "free";
    var modeNode = document.getElementById("mode");
    modeNode.textContent = mode;
    modeNode.className = "badge" + (mode === "freeze" ? " freeze" : "");

    var stats = snapshot.stats || { total: 0, byState: {} };
    var summary = [];
    var states = stats.byState || {};
    for (var key in states) summary.push(key + " " + states[key]);
    document.getElementById("stats").textContent = stats.total + " cards  ·  " + summary.join("  ·  ");

    var agents = (snapshot.board || []).map(normalizeBoard).filter(Boolean);
    var agentBox = document.getElementById("agents");
    agentBox.textContent = "";
    document.getElementById("agent-count").textContent = String(agents.length);
    if (agents.length === 0) agentBox.appendChild(el("div", "empty", "No agents on the board."));
    agents.forEach(function (agent) {
      var box = el("div", "card");
      var head = el("div", "title");
      head.appendChild(el("span", "dot " + (agent.state || "idle")));
      head.appendChild(document.createTextNode(agent.agent));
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
      var column = el("div", "lane");
      var items = tasks.filter(function (task) { return task.state === lane; });
      column.appendChild(el("h3", null, lane + " (" + items.length + ")"));
      if (items.length === 0) column.appendChild(el("div", "empty", "—"));
      items.forEach(function (task) {
        var box = el("div", "card");
        box.appendChild(el("div", "title", task.title));
        var row = el("div", "row", task.role + (task.owner ? " · " + task.owner : ""));
        box.appendChild(row);
        if (task.scope && task.scope.length) box.appendChild(el("div", "row", task.scope.join(", ")));
        if (task.reason) box.appendChild(el("div", "row", task.reason));
        box.appendChild(el("div", "row", task.id));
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
      .catch(function () {
        document.getElementById("meta").textContent = "disconnected";
      });
  }

  poll();
  setInterval(poll, 3000);
})();
