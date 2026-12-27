import { AgentFeed } from "./agent.js";
import { getJson } from "./api.js";
import { defaults, mostTaps, tapLimits } from "./boot.js";
import { Controls } from "./controls.js";
import { comparison, explain } from "./explain.js";
import { prepareExport } from "./export.js";
import { element, scientific } from "./format.js";
import { Layout, listenToKeys } from "./layout.js";
import { Lessons } from "./lessons.js";
import { calm, Pane, viewTitle } from "./pane.js";
import { Saved } from "./saved.js";
import { prepareShare } from "./share.js";
import { applyLink, hashOf, readHash, readTaps, tidy, viewParams, writeTaps } from "./state.js";

const byId = (id) => document.getElementById(id);
const layout = new Layout();
const app = { ...readHash(location.hash), active: 0, learning: false, tool: "p", lens: false };
const panes = [];
const current = () => app.states[app.active];
const shownPanes = () => panes.slice(0, app.compare ? 2 : 1);
const currentHash = () => hashOf(app.states, app.compare, app.sameScale);

function transport({ playing, share }) {
  for (const pane of shownPanes()) {
    pane.playing = playing;
    pane.setShare(share);
  }
}

function addPane() {
  panes.push(
    new Pane(byId("viewports"), byId("plots"), {
      onActivate: (chosen) => activate(panes.indexOf(chosen)),
      onTap: tap,
      onPick: (chosen, picked) => {
        activate(panes.indexOf(chosen));
        edit((state) => Object.assign(state[state.mode], picked));
        start();
      },
      onChange: loaded,
      onTransport: transport,
      onSpeed: (speed) => relook((state) => (state.look.speed = speed)),
      onFocus: () => layout.toggleFocus(),
      onStart: start,
      onReset: prepareAll,
      onLens: toggleLens,
    }),
  );
  setLens(app.lens);
}

function setLens(on) {
  app.lens = on;
  for (const pane of panes) {
    pane.film.lensOn = on;
    pane.lens.setAttribute("aria-pressed", on);
    pane.box.dataset.lens = on;
  }
}

const toggleLens = () => setLens(!app.lens);

function prepareAll() {
  sync();
  panes.forEach((pane, index) => pane.prepare(app.states[index]));
  document.body.dataset.busy = "false";
  describe();
  sync();
}

async function start() {
  const visible = shownPanes();
  await Promise.all(visible.map((_, index) => load(index)));
  if (visible.every((pane) => pane.result)) transport({ playing: !calm, share: opening() });
  sync();
}

function tap(pane, { x, y }) {
  activate(panes.indexOf(pane));
  if (current().mode !== "drop" || !pane.result || pane.stale) return;
  const count = Math.min(tapLimits[app.tool], { p: 20, b: 10, w: 1 }[app.tool]);
  edit(({ drop }) => {
    const minute = Number(Math.min(drop.minutes - 0.5, pane.share * drop.minutes).toFixed(1));
    const taps = readTaps(drop.taps);
    if (taps.length < mostTaps) taps.push({ kind: app.tool, minute, x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), count });
    drop.taps = writeTaps(taps);
  });
  const share = pane.share >= 1 ? 0 : pane.share;
  load(app.active).then(() => transport({ playing: !calm, share }));
}

function activate(index) {
  if (!app.compare || index === app.active) return;
  app.active = index;
  sync();
  describe();
}

function sync() {
  app.states.forEach(tidy);
  const state = current();
  document.body.dataset.mode = state.mode;
  document.body.dataset.compare = app.compare;
  for (const button of document.querySelectorAll(".modes button")) button.setAttribute("aria-pressed", button.dataset.mode === state.mode);
  byId("compare").setAttribute("aria-pressed", app.compare);
  for (const button of document.querySelectorAll("#sides button")) button.setAttribute("aria-pressed", Number(button.dataset.side) === app.active);
  for (const button of document.querySelectorAll("#tools button")) button.setAttribute("aria-pressed", button.dataset.tool === app.tool);
  panes.forEach((pane, index) => {
    const visible = index === 0 || app.compare;
    pane.box.hidden = pane.plots.hidden = !visible;
    pane.box.classList.toggle("active", app.compare && index === app.active);
  });
  byId("versus").hidden = !app.compare;
  byId("same-scale").checked = app.sameScale;
  panes.forEach((pane, index) => pane.markStale(app.states[index]));
  if (layout.kind !== (state.mode === "drop" ? "drop" : "curves")) layout.fit(state.mode);
  byId("export").disabled = !panes[app.active]?.result;
  controls.sync();
  history.replaceState(null, "", `#${currentHash()}`);
}

async function load(index) {
  document.body.dataset.busy = "true";
  await panes[index].load(app.states[index]);
}

const opening = () => (calm ? 1 : 0);

function edit(change) {
  change(current());
  controls.markExample(null);
  sync();
  const pane = panes[app.active];
  if (!pane.waiting && pane.mode === current().mode) return;
  pane.prepare(current());
  sync();
  describe();
}

function relook(change) {
  change(current());
  sync();
  panes.forEach((pane, index) => pane.relook(app.states[index].look));
  matchScales();
}

function matchScales() {
  const visible = shownPanes();
  const ready = visible.every((pane) => pane.result && pane.mode === pane.state?.mode);
  const comparable = app.compare && ready && visible[0].mode === visible[1].mode && visible[0].mode !== "drop";
  byId("same-scale").disabled = !comparable;
  const shared = comparable && app.sameScale ? { peak: Math.max(...visible.map((pane) => pane.peak)), hours: Math.max(...visible.map((pane) => pane.hours)) } : null;
  for (const pane of visible) {
    if (!pane.result || pane.mode !== pane.state?.mode || pane.mode === "drop") continue;
    if (pane.mode === "body") pane.showBody(shared);
    else pane.showCurves(shared);
  }
}

function loaded() {
  matchScales();
  describe();
  if (shownPanes().every((pane) => pane.box.dataset.busy === "false")) document.body.dataset.busy = "false";
}

function describe() {
  const pane = panes[app.active];
  if (!pane?.state) return;
  explain(byId("explanation"), pane);
  if (app.compare) comparison(byId("versus-table"), panes);
}

function setCompare(on) {
  if (on && !app.compare) applyLink(app.states[1], hashOf([app.states[0]], false, true));
  if (!on) {
    if (app.active === 1) applyLink(app.states[0], hashOf([app.states[1]], false, true));
    app.active = 0;
  }
  app.compare = on;
  if (on && panes.length < 2) addPane();
  if (on) app.active = 1;
}

function openAll(link) {
  const saved = readHash(link);
  const { look } = app.states[0];
  app.states.forEach((state, index) => {
    Object.assign(state, saved.states[index]);
    state.look = look;
  });
  app.compare = saved.compare;
  app.active = 0;
  app.sameScale = saved.sameScale;
  if (app.compare && panes.length < 2) addPane();
  controls.markExample(link);
  prepareAll();
}

function openInActive(link) {
  applyLink(current(), `${link}&${new URLSearchParams(lookOf(current()))}`);
  controls.markExample(link);
  prepareAll();
}

const lookOf = (state) => Object.fromEntries(Object.entries(viewParams(state)).filter(([key]) => key in defaults.look));

function showTab(name) {
  document.body.dataset.tab = name;
  for (const button of document.querySelectorAll("#tabs button")) button.setAttribute("aria-selected", button.dataset.tab === name);
}

function setLearning(on) {
  if (on && !app.learning) app.infoBefore = layout.isOpen("info");
  if (on !== app.learning) layout.show("info", on || app.infoBefore);
  app.learning = on;
  document.body.dataset.learning = on;
  byId("learn").setAttribute("aria-pressed", on);
  if (!on) return;
  showTab("explain");
  lessons.start(0);
}

const controls = new Controls({ getState: current, edit, relook, openLink: openInActive });
const lessons = new Lessons(byId("lesson"), { open: openAll, close: () => setLearning(false) });
new Saved({
  current: currentHash,
  suggest: () => viewTitle(current()),
  open: openAll,
  compare: (link) => {
    const only = hashOf([readHash(link).states[0]], false, true);
    if (!app.compare) setCompare(true);
    app.active = 1;
    applyLink(app.states[1], only);
    prepareAll();
  },
});

document.querySelector(".modes").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (button && button.dataset.mode !== current().mode) edit((state) => (state.mode = button.dataset.mode));
});
byId("compare").addEventListener("click", () => {
  setCompare(!app.compare);
  prepareAll();
});
byId("sides").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (button) activate(Number(button.dataset.side));
});
byId("same-scale").addEventListener("change", (event) => {
  app.sameScale = event.target.checked;
  sync();
  matchScales();
});
byId("tools").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  app.tool = button.dataset.tool;
  sync();
});
byId("undo-tap").addEventListener("click", () => edit(({ drop }) => (drop.taps = writeTaps(readTaps(drop.taps).slice(0, -1)))));
byId("clear-taps").addEventListener("click", () => edit(({ drop }) => (drop.taps = "")));
byId("another").addEventListener("click", () => {
  edit(({ drop }) => (drop.seed = (drop.seed % 9999) + 1));
  start();
});
byId("reset-values").addEventListener("click", () => edit((state) => Object.assign(state[state.mode], defaults[state.mode])));
byId("info-close").addEventListener("click", () => (app.learning ? setLearning(false) : layout.show("info", false)));
byId("learn").addEventListener("click", () => setLearning(!app.learning));
byId("tabs").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (button) showTab(button.dataset.tab);
});
for (const button of document.querySelectorAll("dialog .close")) button.addEventListener("click", () => button.closest("dialog").close());
for (const dialog of document.querySelectorAll("dialog")) {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}
byId("accuracy").addEventListener("click", async () => {
  byId("accuracy-dialog").showModal();
  const body = byId("checks").querySelector("tbody");
  const message = (text) => {
    const cell = element("td", text);
    cell.colSpan = 5;
    const row = element("tr");
    row.append(cell);
    body.replaceChildren(row);
  };
  message("Computing");
  try {
    const checks = await getJson("api/validation");
    body.replaceChildren(
      ...checks.map(({ group, name, error, limit, passes }) => {
        const row = element("tr");
        const cells = [group, name, scientific(error), scientific(limit), passes ? "Pass" : "Fail"];
        row.append(...cells.map((text) => element("td", text)));
        return row;
      }),
    );
  } catch (error) {
    message(error.message);
  }
});
prepareShare(currentHash);
prepareExport(() => ({ pane: panes[app.active], state: panes[app.active].state }), transport);
new AgentFeed((link) => {
  if (app.learning) setLearning(false);
  openInActive(link);
  return start();
}, () => viewTitle(current()));

window.addEventListener("hashchange", () => {
  const saved = readHash(location.hash);
  Object.assign(app, saved, { active: 0 });
  if (app.compare && panes.length < 2) addPane();
  prepareAll();
});

function step(direction, event) {
  const pane = panes[app.active];
  if (!pane.result) return;
  const size = pane.mode === "drop" ? 1 / pane.state.drop.minutes : 0.01;
  transport({ playing: false, share: Math.min(1, Math.max(0, pane.share + direction * size * (event.shiftKey ? 10 : 1))) });
}

listenToKeys({
  " ": () => panes[0].play.click(),
  ArrowLeft: (event) => step(-1, event),
  ArrowRight: (event) => step(1, event),
  Home: () => transport({ playing: false, share: 0 }),
  End: () => transport({ playing: false, share: 1 }),
  m: () => panes[app.active].mark(),
  f: () => layout.toggleFocus(),
  r: () => !panes[0].waiting && prepareAll(),
  l: toggleLens,
  c: () => layout.toggle("left"),
  i: () => layout.toggle("info"),
  p: () => layout.toggle("strip"),
  Escape: () => (layout.focused ? layout.leave() : layout.show("info", app.learning)),
});

let before = performance.now();
function tick(now) {
  const elapsed = Math.min(0.1, (now - before) / 1000);
  before = now;
  const visible = shownPanes();
  const [lead] = visible;
  if (lead.playing && lead.result && lead.mode === lead.state.mode && document.body.dataset.busy === "false") {
    const share = lead.advance(elapsed);
    transport({ playing: share < 1, share });
  }
  visible.forEach((pane) => pane.render(elapsed));
  requestAnimationFrame(tick);
}

addPane();
if (app.compare) addPane();
showTab("controls");
prepareAll();
requestAnimationFrame(tick);
