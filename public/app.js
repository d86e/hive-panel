// The page is a thin host: panel.js owns rendering, polling and the actions.
import { mount } from "/panel.js";

const panel = mount(document.getElementById("hive"), {
  snapshotUrl: "/api/snapshot",
  actionsUrl: "/api/actions",
  onError: (error) => console.error("[hive-panel]", error),
});

// Kept for debugging from the console.
window.hivePanel = panel;
