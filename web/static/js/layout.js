const KEY = "phage-lab-layout";
const byId = (id) => document.getElementById(id);
const TABS = ["view", "info"];

function remembered() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
}

export class Layout {
  constructor({ onReset }) {
    const { left = "open" } = remembered();
    this.onReset = onReset;
    this.setup();
    this.show("left", left === "open");
    byId("left-toggle").addEventListener("click", () => this.toggle("left"));
    byId("settings-toggle").addEventListener("click", () => this.toggle("left"));
    byId("info").addEventListener("click", () => this.showTab(this.tab === "info" ? "view" : "info"));
    byId("back-to-setup").addEventListener("click", () => this.onReset());
    for (const button of document.querySelectorAll("#tabs button")) {
      button.addEventListener("click", () => this.showTab(button.dataset.tab));
    }
    document.addEventListener("fullscreenchange", () => {
      if (!document.fullscreenElement) this.focus(false);
    });
  }

  get tab() {
    return document.body.dataset.tab;
  }

  get running() {
    return document.body.dataset.stage === "running";
  }

  setup() {
    document.body.dataset.stage = "setup";
    this.showTab(document.body.dataset.learning === "true" ? "info" : "view");
    this.show("left", true);
  }

  run() {
    document.body.dataset.stage = "running";
    this.showTab(document.body.dataset.learning === "true" ? "info" : "view");
    this.show("left", false);
  }

  showTab(name) {
    const wanted = TABS.includes(name) ? name : "view";
    document.body.dataset.tab = wanted;
    for (const button of document.querySelectorAll("#tabs button")) {
      button.setAttribute("aria-selected", button.dataset.tab === wanted);
    }
    byId("info").setAttribute("aria-pressed", wanted === "info");
  }

  get focused() {
    return document.body.dataset.focus === "true";
  }

  isOpen(part) {
    return document.body.dataset[part] === "open";
  }

  show(part, open) {
    document.body.dataset[part] = open ? "open" : "closed";
    byId("left-toggle").setAttribute("aria-expanded", open);
    byId("settings-toggle").setAttribute("aria-expanded", open);
  }

  toggle(part) {
    if (this.focused) this.leave();
    if (this.running && this.tab !== "view") this.showTab("view");
    this.show(part, !this.isOpen(part));
    try {
      localStorage.setItem(KEY, JSON.stringify({ left: document.body.dataset.left }));
    } catch {
      return;
    }
  }

  focus(on) {
    document.body.dataset.focus = on;
    for (const button of document.querySelectorAll(".transport .focus")) button.textContent = on ? "Exit" : "Full screen";
  }

  enter() {
    this.focus(true);
    document.documentElement.requestFullscreen?.().catch(() => {});
  }

  leave() {
    this.focus(false);
    if (document.fullscreenElement) document.exitFullscreen();
  }

  toggleFocus() {
    if (this.focused) this.leave();
    else this.enter();
  }
}

export function listenToKeys(actions) {
  let byKeyboard = false;
  document.addEventListener("pointerdown", () => (byKeyboard = false), true);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Tab") byKeyboard = true;
    if (event.ctrlKey || event.metaKey || event.altKey || document.querySelector("dialog[open]")) return;
    const { target } = event;
    if (target.closest('select, textarea, input[type="text"], .slider')) return;
    if (event.key === " " && byKeyboard && target.closest("button, summary, input")) return;
    const action = actions[event.key.length === 1 ? event.key.toLowerCase() : event.key];
    if (!action || (event.repeat && !event.key.startsWith("Arrow"))) return;
    event.preventDefault();
    if (event.key === " ") target.blur?.();
    action(event);
  });
}
