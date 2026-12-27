const KEY = "phage-lab-layout";
const SHORT = 760;
const byId = (id) => document.getElementById(id);

function remembered() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
}

export class Layout {
  constructor() {
    const { left = "open", strip = window.innerHeight < SHORT ? "closed" : "open", drop = "closed" } = remembered();
    this.strips = { drop, curves: strip };
    this.show("left", left === "open");
    this.fit("drop");
    this.show("info", false);
    byId("left-toggle").addEventListener("click", () => this.toggle("left"));
    byId("strip-toggle").addEventListener("click", () => this.toggle("strip"));
    byId("info").addEventListener("click", () => this.toggle("info"));
    document.addEventListener("fullscreenchange", () => {
      if (!document.fullscreenElement) this.focus(false);
    });
  }

  fit(mode) {
    this.kind = mode === "drop" ? "drop" : "curves";
    this.show("strip", this.strips[this.kind] === "open");
  }

  get focused() {
    return document.body.dataset.focus === "true";
  }

  isOpen(part) {
    return document.body.dataset[part] === "open";
  }

  show(part, open) {
    document.body.dataset[part] = open ? "open" : "closed";
    const button = byId({ left: "left-toggle", strip: "strip-toggle", info: "info" }[part]);
    button.setAttribute(part === "info" ? "aria-pressed" : "aria-expanded", open);
    if (part === "strip") button.textContent = open ? "Hide the curves" : "Show the curves";
  }

  toggle(part) {
    if (this.focused) this.leave();
    this.show(part, !this.isOpen(part));
    if (part === "info") return;
    if (part === "strip") this.strips[this.kind] = document.body.dataset.strip;
    try {
      localStorage.setItem(KEY, JSON.stringify({ left: document.body.dataset.left, strip: this.strips.curves, drop: this.strips.drop }));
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
