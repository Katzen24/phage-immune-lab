import { Board, planOf } from "./board.js";
import { getBuffers, latestOnly } from "./api.js";
import { field, viruses } from "./boot.js";
import { CurveChart, fateLine, PhasePlot } from "./chart.js";
import { CELL_FATES, DROP_RIVAL, FATES, KINDS, OUTCOMES } from "./colours.js";
import { Film } from "./film.js";
import { amount, duration, element, swatch, whole } from "./format.js";
import { OutcomeMap } from "./map.js";
import { viewParams } from "./state.js";
import { fill } from "./text.js";
import { Vessel } from "./vessel.js";

const SECONDS = { drop: 40, culture: 16, rivals: 16, infection: 14, body: 16 };
const ORDER = ["susceptible", "infected", "immune", "phages", "resistant", "rival"];
const BODY_ORDER = ["target", "exposed", "shedding", "virus", "defence"];
const SPEEDS = ["0.1", "0.25", "0.5", "1", "2", "4"];
const SPEED_NAMES = { 0.1: "1/10", 0.25: "1/4", 0.5: "1/2" };
const MOST_MARKS = 12;
const PAPER = { drop: [1400, 980], vessel: [1000, 1000] };
const FLOORS = { culture: 0.1, rivals: 0.1, infection: 1, body: 1e-3 };
const LEVEL_TITLES = {
  caution: "Read this result with caution",
  unreliable: "This result is probably wrong",
};
export const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function viewTitle(state) {
  const own = state[state.mode];
  if (state.mode === "drop") {
    if (own.rival) return own.phages ? "Two species, one meal, and phages" : "Two species, one meal";
    if (own.phages && own.cells) return "Phages and white cells against bacteria";
    if (own.phages) return "Phages against bacteria";
    if (own.cells) return "White cells against bacteria";
    return "Bacteria alone";
  }
  if (state.mode === "culture") {
    if (own.flow) return own.phages ? "Chemostat with phages" : "Chemostat without phages";
    return own.phages ? "Closed flask with phages" : "Closed flask without phages";
  }
  if (state.mode === "rivals") {
    if (own.phages) return "Two species, and phages against one of them";
    if (own.toxin || own.toxin_back) return "Two species with poisons";
    return own.flow ? "Two species sharing one food supply" : "Two species in a closed flask";
  }
  if (state.mode === "body") {
    const name = (viruses[own.virus] ?? {}).name ?? own.virus;
    if (own.blocks > 0) return fill("{virus}, with treatment", { virus: name });
    return own.defence ? fill("{virus}, with killer cells", { virus: name }) : name;
  }
  if (own.phages && own.defence) return "Infection treated with phages";
  if (own.phages) return "Phages without white cells";
  return own.defence ? "Infection without treatment" : "Infection without any defence";
}

export function endingOf(mode, { meta, arrays }) {
  if (mode === "drop" && meta.outcome === "rival") return DROP_RIVAL;
  if (mode !== "rivals") return OUTCOMES[meta.outcome];
  const alive = (...names) => names.some((name) => arrays[name][arrays[name].length - 1] > 0);
  const [first, rival] = [alive("susceptible", "infected", "resistant"), alive("rival")];
  return OUTCOMES[first && rival ? "together" : first ? "first" : rival ? "rival" : "nobody"];
}

const at = (values, share) => {
  const place = share * (values.length - 1);
  const index = Math.min(values.length - 2, Math.floor(place));
  return values[index] + (place - index) * (values[index + 1] - values[index]);
};

const keyOf = (state) => JSON.stringify(viewParams(state, { look: false }));

export class Pane {
  constructor(viewports, plots, { onActivate, onTap, onPick, onChange, onTransport, onSpeed, onFocus, onStart, onReset, onLens }) {
    Object.assign(this, { onTap, onChange, share: 0, playing: false, stale: false, elapsed: 0, marks: [], run: latestOnly() });
    this.box = element("div", undefined, "viewport");
    this.warning = element("details", undefined, "warning");
    this.warning.setAttribute("role", "status");
    this.view = element("div", undefined, "view");
    this.canvas = element("canvas", undefined, "film");
    this.canvas.setAttribute("aria-label", "The drop seen from above. Click to add something, scroll or pinch to zoom, or turn on the magnifier.");
    this.scene = element("div", undefined, "scene");
    this.vesselCanvas = element("canvas", undefined, "vessel");
    this.mainChart = element("div", undefined, "main-chart");
    this.scene.append(this.vesselCanvas, this.mainChart);
    this.head = element("div", undefined, "view-title");
    this.verdict = element("div", undefined, "verdict");
    this.legend = element("div", undefined, "legend");
    this.scale = element("div", undefined, "scale");
    this.caption = element("p", undefined, "caption");
    this.problem = element("div", undefined, "problem");
    this.problem.setAttribute("role", "alert");
    this.problem.hidden = true;
    const foot = element("div", undefined, "view-foot");
    foot.append(this.legend, this.scale, this.caption);
    this.board = new Board();
    const stage = element("div", undefined, "stage");
    this.ready = element("div", undefined, "ready");
    this.plan = element("ul");
    const begin = element("button", "Start", "primary");
    begin.type = "button";
    begin.addEventListener("click", onStart);
    this.ready.append(element("h3", "Nothing is running yet"), this.plan, begin, element("p", "Change anything in the controls first. It starts when you press Start."));
    stage.append(this.canvas, this.scene, this.head, this.verdict, this.board.host, foot, this.ready, this.problem);
    this.view.append(stage);
    this.transport = element("div", undefined, "transport");
    const button = (label, title, className, action) => {
      const made = element("button", label, className);
      Object.assign(made, { type: "button", title });
      made.addEventListener("click", action);
      return made;
    };
    this.play = button("Start", "Start, pause or go on (Space)", "play", () => (this.waiting || this.stale ? onStart() : onTransport({ playing: !this.playing, share: !this.playing && this.share >= 1 ? 0 : this.share })));
    this.reset = button("Reset", "Stop and clear the run. The settings stay (R)", "reset", onReset);
    this.speed = button("1×", "Speed", "speed", () => onSpeed(SPEEDS[(SPEEDS.indexOf(this.state.look.speed) + 1) % SPEEDS.length]));
    this.marker = button("Mark moment", "Keep this moment for the PDF (M)", "mark", () => this.mark());
    this.whole = button("Whole drop", "Zoom out until the whole drop fits", "whole", () => this.film.reset());
    this.lens = button("Magnifier", "A magnifying glass that follows the mouse. The wheel changes its power (L)", "lens", onLens);
    this.focus = button("Full screen", "Only the simulation, on the full screen (F)", "focus", onFocus);
    this.slider = element("input");
    Object.assign(this.slider, { type: "range", min: 0, max: 1000, step: 1 });
    this.slider.setAttribute("aria-label", "Moment of the experiment");
    this.clock = element("output");
    const timeline = element("div", undefined, "timeline");
    this.ticks = element("div", undefined, "ticks");
    timeline.append(this.slider, this.ticks);
    const tools = element("div", undefined, "transport-tools");
    tools.append(this.lens, this.whole, this.speed, this.marker, this.focus);
    this.transport.append(this.play, this.reset, timeline, this.clock, tools);
    this.box.append(this.warning, this.view, this.transport);
    viewports.append(this.box);
    this.plots = element("div", undefined, "plot-row");
    plots.append(this.plots);
    this.film = new Film(this.canvas);
    this.vessel = new Vessel(this.vesselCanvas);
    this.curves = new CurveChart(this.mainChart);
    this.slider.addEventListener("input", () => onTransport({ playing: false, share: this.slider.valueAsNumber / 1000 }));
    this.jump = (share) => onTransport({ playing: false, share });
    this.box.addEventListener("pointerdown", () => onActivate(this));
    this.buildPlots(onPick);
    this.watchPointer();
  }

  buildPlots(onPick) {
    const figure = (name, title, note, ...content) => {
      const box = element("figure", undefined, name);
      const caption = element("figcaption");
      caption.append(element("b", title), element("span", note));
      box.append(caption, ...content);
      return box;
    };
    this.countBox = element("div");
    this.countChart = new CurveChart(this.countBox);
    this.fateBox = element("div", undefined, "fate-line");
    const figures = element("div", undefined, "figures");
    this.phaseBox = element("div");
    this.phase = new PhasePlot(this.phaseBox);
    this.mapBox = element("div");
    const legend = element("div", undefined, "legend");
    this.map = new OutcomeMap(this.mapBox, legend, (picked) => onPick(this, picked));
    figures.append(
      figure("counts", "Bacteria in the drop", "Line: this drop. Band: 8 out of 10 repeats. Dashes: the equations", this.countBox),
      figure("phase", "Hunter and prey", "Each loop is one cycle", this.phaseBox),
      figure("outcome", "Map of endings", "Every square is a full simulation. Click one", this.mapBox, legend),
    );
    this.plots.append(this.fateBox, figures);
  }

  watchPointer() {
    const fingers = new Map();
    let moved = 0;
    this.canvas.addEventListener("wheel", (event) => {
      event.preventDefault();
      const factor = Math.exp(-0.0016 * event.deltaY);
      if (this.film.lensOn) this.film.magnify(factor);
      else this.film.zoomBy(factor, event.clientX, event.clientY);
    }, { passive: false });
    this.canvas.addEventListener("pointerdown", (event) => {
      if (!fingers.size) moved = 0;
      this.film.point(event.clientX, event.clientY);
      fingers.set(event.pointerId, [event.clientX, event.clientY]);
      this.canvas.setPointerCapture(event.pointerId);
    });
    this.canvas.addEventListener("pointerleave", () => {
      if (!fingers.size) this.film.lens = null;
    });
    this.canvas.addEventListener("pointermove", (event) => {
      this.film.point(event.clientX, event.clientY);
      const before = fingers.get(event.pointerId);
      if (!before) return;
      const now = [event.clientX, event.clientY];
      const other = [...fingers.entries()].find(([id]) => id !== event.pointerId)?.[1];
      moved += Math.hypot(now[0] - before[0], now[1] - before[1]);
      if (other) {
        const reach = (point) => Math.max(20, Math.hypot(point[0] - other[0], point[1] - other[1]));
        if (this.film.lensOn) this.film.magnify(reach(now) / reach(before));
        else this.film.zoomBy(reach(now) / reach(before), (now[0] + other[0]) / 2, (now[1] + other[1]) / 2);
        moved += 10;
      } else if (moved > 5 && !this.film.lensOn) this.film.pan(now[0] - before[0], now[1] - before[1]);
      fingers.set(event.pointerId, now);
    });
    const lift = (event) => {
      if (!fingers.delete(event.pointerId) || event.type === "pointercancel") return;
      if (moved < 6 && !fingers.size && this.result && this.film.holds(event.clientX, event.clientY)) this.onTap(this, this.film.toField(event.clientX, event.clientY));
    };
    this.canvas.addEventListener("pointerup", lift);
    this.canvas.addEventListener("pointercancel", lift);
  }

  mark() {
    if (!this.result) return;
    const step = 1 / 1000;
    if (this.marks.length < MOST_MARKS && !this.marks.some((share) => Math.abs(share - this.share) < step)) this.marks.push(this.share);
    this.marks.sort((a, b) => a - b);
    this.showMarks();
  }

  unmark(share) {
    this.marks = this.marks.filter((mark) => mark !== share);
    this.showMarks();
  }

  showMarks() {
    this.marker.textContent = this.marks.length ? `Mark moment (${this.marks.length})` : "Mark moment";
    this.marker.disabled = this.waiting || this.marks.length >= MOST_MARKS;
    this.ticks.replaceChildren(
      ...this.marks.map((share) => {
        const tick = element("button");
        const name = this.clockAt(share);
        Object.assign(tick, { type: "button", title: `Marked: ${name}` });
        tick.setAttribute("aria-label", `Go to the marked moment, ${name}`);
        tick.style.setProperty("--at", share);
        tick.addEventListener("click", () => this.jump(share));
        return tick;
      }),
    );
  }

  clockAt(share) {
    const now = share * this.hours;
    if (this.mode === "drop") return `${Math.round(60 * now)} min`;
    if (this.mode === "body") return `day ${now.toFixed(this.hours < 20 ? 1 : 0)}`;
    if (now === 0) return "0 h";
    return this.hours > 240 ? duration(now) : `${now.toFixed(this.hours < 10 ? 1 : 0)} h`;
  }

  get waiting() {
    return !this.result;
  }

  prepare(state) {
    this.run(async () => null);
    this.state = structuredClone(state);
    Object.assign(this, { result: null, key: null, story: null, mode: state.mode, share: 0, playing: false, stale: false, marks: [], elapsed: 0 });
    this.film.clear();
    this.film.reset();
    this.film.medium = state.drop.medium;
    this.problem.hidden = true;
    this.box.dataset.busy = "false";
    this.box.dataset.waiting = "true";
    this.box.dataset.kind = this.plots.dataset.kind = state.mode;
    this.head.textContent = viewTitle(state);
    this.plan.replaceChildren(...(state.mode === "drop" ? planOf(state.drop) : []).map((row) => element("li", row)));
    this.showWarning();
    this.showSpeed();
    this.showMarks();
    this.verdict.hidden = true;
    this.legend.replaceChildren();
    this.board.host.replaceChildren();
    this.fateBox.replaceChildren();
    this.caption.textContent = "";
    this.clock.textContent = "";
    this.slider.value = 0;
    this.showPlay();
  }

  showPlay() {
    const { waiting, stale } = this;
    this.play.textContent = waiting ? "Start" : stale ? "Start again" : this.playing ? "Pause" : this.share >= 1 ? "Replay" : this.share > 0 ? "Go on" : "Play";
    this.reset.disabled = this.slider.disabled = this.marker.disabled = waiting;
    this.box.dataset.stale = stale && !waiting;
  }

  markStale(state) {
    if (this.waiting) return;
    this.stale = this.key !== keyOf(state);
    if (this.stale) this.playing = false;
    this.showPlay();
  }

  relook(look) {
    if (!this.state) return;
    this.state.look = { ...look };
    this.showSpeed();
    if (this.result) this.present(this.state);
  }

  showSpeed() {
    const { speed } = this.state.look;
    this.speed.textContent = `${SPEED_NAMES[speed] ?? speed}×`;
  }

  async load(state) {
    this.box.dataset.busy = "true";
    const wanted = structuredClone(state);
    const key = keyOf(state);
    try {
      if (key !== this.key) {
        const result = await this.run((signal) => getBuffers("api/run", viewParams(wanted, { look: false }), signal));
        if (!result) return;
        const story = JSON.stringify({ ...viewParams(wanted, { look: false }), taps: "" });
        if (story !== this.story) this.marks = [];
        this.story = story;
        this.result = result;
        this.mode = wanted.mode;
        this.key = key;
        if (this.mode === "drop") {
          this.film.load(result, wanted.drop);
          this.board.build(result);
        }
      }
      this.problem.hidden = true;
    } catch (error) {
      this.result = null;
      this.key = null;
      this.film.clear();
      this.problem.textContent = error.message;
      this.problem.hidden = false;
    }
    this.stale = false;
    this.box.dataset.waiting = this.waiting;
    this.present(wanted);
    this.showPlay();
    this.box.dataset.busy = "false";
    this.onChange(this);
  }

  present(state) {
    this.state = state;
    this.box.dataset.kind = state.mode;
    this.plots.dataset.kind = state.mode;
    this.head.textContent = viewTitle(state);
    this.showWarning();
    if (!this.result || this.mode !== state.mode) return;
    this.labels = null;
    if (state.mode === "drop") this.showCounts();
    else if (state.mode === "body") this.showBody();
    else {
      this.showCurves();
      this.map.load(state).catch(() => {});
    }
    this.caption.textContent = this.captionText();
    this.showSpeed();
    this.showMarks();
    this.setShare(this.share);
  }

  get hours() {
    const { time, day } = this.result.arrays;
    const steps = time ?? day;
    return steps[steps.length - 1];
  }

  get peak() {
    const { arrays } = this.result;
    const names = this.mode === "body" ? BODY_ORDER : ["susceptible", "infected", "resistant", "rival", "phages", ...(this.mode === "infection" ? ["immune"] : [])];
    return Math.max(...names.filter((name) => arrays[name]).map((name) => arrays[name].reduce((a, b) => Math.max(a, b), 0)));
  }

  showBody(shared = this.shared) {
    this.shared = shared;
    const { arrays } = this.result;
    const floor = FLOORS.body;
    const series = BODY_ORDER.filter((name) => arrays[name].some((v) => v >= floor)).map((name) => ({
      label: KINDS[name].name,
      colour: KINDS[name].colour,
      values: Array.from(arrays[name]),
      width: name === "virus" ? 2.8 : 2.2,
    }));
    const own = this.state.body;
    const facts = viruses[own.virus] ?? {};
    this.curves.show({
      times: Array.from(arrays.day),
      series,
      logarithmic: this.state.look.scale === "log",
      floor,
      top: shared?.peak,
      end: shared?.hours,
      days: true,
      marks: own.blocks > 0 ? [{ time: own.treat_day, label: "treatment" }] : [],
      unit: facts.virus_unit ?? "",
    });
  }

  showCounts() {
    const { arrays } = this.result;
    const total = Array.from(arrays.time, (_, i) => arrays.susceptible[i] + arrays.infected[i] + arrays.resistant[i] + arrays.rival[i]);
    const list = (name) => ({ label: KINDS[name].name, colour: KINDS[name].colour, values: Array.from(arrays[name]), width: 1.6 });
    const series = [{ label: "All bacteria", colour: "#e8edf5", values: total, width: 2.6 }];
    for (const name of ["infected", "resistant", "rival"]) if (arrays[name].some((v) => v > 0)) series.push(list(name));
    if (this.state.look.theory) series.push({ label: "Equations", colour: "#8494ad", values: Array.from(arrays.theory), dash: "5 5", width: 1.6 });
    const band = this.state.look.theory ? { times: Array.from(arrays.band_time), low: Array.from(arrays.band_low), high: Array.from(arrays.band_high), colour: "#b8c7e0" } : null;
    this.countChart.show({ times: Array.from(arrays.time), series, band, logarithmic: false });
  }

  showCurves(shared = this.shared) {
    this.shared = shared;
    const { arrays, meta } = this.result;
    const own = this.state[this.mode];
    const floor = FLOORS[this.mode];
    const series = ORDER.filter((name) => arrays[name].some((v) => v >= floor)).map((name) => ({
      label: this.mode === "rivals" && name === "susceptible" ? "First species" : KINDS[name].name,
      colour: KINDS[name].colour,
      values: Array.from(arrays[name]),
      width: name === "phages" ? 2.8 : 2.2,
    }));
    const lines = [];
    if (own.phages > 0 && meta.thresholds.proliferation) lines.push({ at: meta.thresholds.proliferation, label: "Bacteria that phages need to multiply", colour: KINDS.phages.colour });
    const doses = own.phages > 0 ? Array.from({ length: own.doses ?? 1 }, (_, i) => own.start + i * (own.every ?? 0)) : [];
    this.curves.show({
      times: Array.from(arrays.time),
      series,
      logarithmic: this.state.look.scale === "log",
      floor,
      top: shared?.peak,
      end: shared?.hours,
      lines,
      marks: doses.map((time, i) => ({ time, label: i ? "" : "phages in" })),
      unit: this.mode === "infection" ? "per gram of lung" : "per mL",
    });
    const bacteria = Array.from(arrays.time, (_, i) => arrays.susceptible[i] + arrays.infected[i] + arrays.resistant[i]);
    this.phase.show({ x: bacteria, y: Array.from(arrays.phages), floor, colour: KINDS.phages.colour });
  }

  captionText() {
    if (this.mode === "drop") {
      const { thinning } = this.result.meta;
      const times = Math.round(this.film.phageSize);
      const parts = [fill("The whole drop: {w} by {h} µm, {d} µm deep. What leaves on one side comes back on the other.", { w: field.width, h: field.height, d: field.depth })];
      if (this.result.arrays.phages.some((value) => value > 0)) parts.push(times > 1 ? fill("Every gold speck is a phage of the simulation, drawn about {n} times larger than it is.", { n: times }) : "Phages are drawn at their real size.");
      if (thinning > 1) parts.push(fill("Only 1 phage in {n} is drawn.", { n: thinning }));
      return parts.join(" ");
    }
    if (this.mode === "body") return "The patch of tissue follows the curves: every cell drawn stands for a share of the cells in the model.";
    return "The drawing follows the curves on a logarithmic scale: ten times more means a few more dots.";
  }

  showWarning() {
    const { level = "ok", reasons = [] } = this.result?.meta ?? {};
    this.box.dataset.level = level;
    this.warning.hidden = level === "ok";
    const key = level + reasons.join();
    if (level === "ok" || this.warned === key) {
      if (level === "ok") this.warned = null;
      return;
    }
    this.warned = key;
    const summary = element("summary");
    summary.dataset.why = "Why?";
    summary.dataset.hide = "Hide";
    summary.append(element("b", "!", "sign"), element("strong", LEVEL_TITLES[level]));
    const list = element("ul");
    list.append(...reasons.map((reason) => element("li", reason)));
    this.warning.className = `warning ${level}`;
    this.warning.replaceChildren(summary, list);
  }

  setShare(share) {
    this.share = Math.min(1, Math.max(0, share));
    if (!this.result) return;
    if (this.mode === "body") return this.setBodyShare();
    const { arrays, meta } = this.result;
    const now = this.share * this.hours;
    if (document.activeElement !== this.slider || this.playing) this.slider.value = 1000 * this.share;
    this.clock.textContent = this.clockAt(this.share);
    (this.mode === "drop" ? this.countChart : this.curves).setTime(now);
    if (this.mode !== "drop") this.phase.setShare(this.share);
    const count = (name, share = this.share) => at(arrays[name], share);
    if (this.mode === "drop") this.board.show(this, count);
    const fates = { lysed: count("lysed"), eaten: count("eaten"), washed: arrays.washed ? count("washed") : 0, alive: count("susceptible") + count("infected") + count("resistant") + (arrays.rival ? count("rival") : 0) };
    const shown = this.mode === "culture" ? ["lysed", "washed", "alive"] : ["lysed", "eaten", "alive"];
    fateLine(this.fateBox, shown.map((name) => ({ label: FATES[name].name, colour: FATES[name].colour, value: fates[name] })));
    const present = ORDER.filter((name) => arrays[name].some((v) => v > 0) && !(this.mode === "culture" && name === "immune"));
    const write = this.mode === "drop" ? whole : amount;
    const tiny = this.mode === "drop" ? 0.5 : FLOORS[this.mode];
    this.legend.replaceChildren(
      ...present.map((name) => {
        const shown = this.mode === "rivals" && name === "susceptible" ? "First species" : KINDS[name].name;
        const item = swatch(KINDS[name].colour, `${shown} `);
        item.append(element("b", write(count(name) < tiny ? 0 : count(name))));
        return item;
      }),
    );
    const done = this.share >= 1 || (meta.sterile_at !== null && now >= meta.sterile_at);
    this.verdict.hidden = !done;
    const verdict = `${this.key}:${meta.outcome}`;
    if (done && this.verdict.dataset.name !== verdict) {
      const outcome = endingOf(this.mode, this.result);
      const text = meta.sterile_at !== null && this.mode !== "rivals" ? fill("Bacteria gone after {time}", { time: duration(meta.sterile_at) }) : outcome.name;
      this.verdict.replaceChildren(swatch(outcome.colour, text));
      this.verdict.dataset.name = verdict;
    }
    this.showPlay();
  }

  setBodyShare() {
    const { arrays, meta } = this.result;
    const now = this.share * this.hours;
    if (document.activeElement !== this.slider || this.playing) this.slider.value = 1000 * this.share;
    this.clock.textContent = this.clockAt(this.share);
    this.curves.setTime(now);
    const count = (name) => at(arrays[name], this.share);
    const start = this.state.body.target;
    const rows = { died: count("died"), shedding: count("shedding") + count("exposed"), healthy: Math.max(0, start - count("caught")) };
    fateLine(this.fateBox, ["died", "shedding", "healthy"].map((name) => ({ label: CELL_FATES[name].name, colour: CELL_FATES[name].colour, value: rows[name] })));
    const present = BODY_ORDER.filter((name) => arrays[name].some((v) => v > 0));
    this.legend.replaceChildren(
      ...present.map((name) => {
        const item = swatch(KINDS[name].colour, `${KINDS[name].name} `);
        item.append(element("b", amount(count(name) < FLOORS.body ? 0 : count(name))));
        return item;
      }),
    );
    const done = this.share >= 1 || (meta.cleared_at !== null && now >= meta.cleared_at);
    this.verdict.hidden = !done;
    const name = `${this.key}:${meta.cleared_at}`;
    if (done && this.verdict.dataset.name !== name) {
      const text = meta.cleared_at !== null ? fill("Virus gone on day {n}", { n: Math.round(meta.cleared_at) }) : "Virus still there";
      this.verdict.replaceChildren(swatch(KINDS.virus.colour, text));
      this.verdict.dataset.name = name;
    }
    this.showPlay();
  }

  advance(seconds) {
    const pace = Number(this.state.look.speed) / SECONDS[this.mode];
    return Math.min(1, this.share + seconds * pace);
  }

  render(seconds) {
    if (!this.state || this.box.hidden || this.mode !== this.state.mode) return;
    if (this.playing) this.elapsed += seconds;
    const clock = calm ? 0 : this.elapsed;
    if (this.mode === "drop") {
      this.film.draw(this.share, clock);
      if (this.result) this.board.look(this.film);
      this.showScale();
      return;
    }
    if (!this.result) return;
    const { kind, levels } = this.levels(this.share);
    this.vessel.draw(kind, levels, clock);
  }

  still(share) {
    if (this.mode === "drop") return this.film.still(share, ...PAPER.drop);
    const { kind, levels } = this.levels(share);
    const picture = this.vessel.still(kind, levels, ...PAPER.vessel);
    const pen = picture.getContext("2d");
    pen.globalCompositeOperation = "destination-over";
    const glow = pen.createRadialGradient(500, 500, 0, 500, 500, 700);
    glow.addColorStop(0, "#182234");
    glow.addColorStop(1, "#070a11");
    pen.fillStyle = glow;
    pen.fillRect(0, 0, picture.width, picture.height);
    return picture;
  }

  levels(share) {
    const { arrays } = this.result;
    const own = this.state[this.mode];
    const count = (name) => at(arrays[name], share);
    if (this.mode === "body") {
      const start = Math.max(own.target, 1e-9);
      return { kind: "body", levels: {
        floor: FLOORS.body,
        infectedShare: (count("shedding") + count("exposed")) / start,
        deadShare: Math.min(1, count("died") / start),
        virus: count("virus"),
        defence: count("defence"),
        defenceShare: own.defence ? Math.min(1, count("defence") / 1e4) : 0,
      } };
    }
    return { kind: this.mode === "rivals" ? "culture" : this.mode, levels: {
      floor: FLOORS[this.mode],
      susceptible: count("susceptible"),
      infected: count("infected"),
      resistant: count("resistant"),
      rival: arrays.rival ? count("rival") : 0,
      phages: count("phages"),
      immuneShare: this.mode === "infection" ? count("immune") / 2.4e7 : 0,
      food: arrays.nutrient ? count("nutrient") / Math.max(own.glucose, 1e-9) : 0,
      flow: own.flow ?? 0,
    } };
  }

  showScale() {
    const { unit, ratio } = this.film;
    if (!unit) return;
    const size = [50, 20, 10, 5, 2, 1].find((s) => (s * unit) / ratio <= 150) ?? 1;
    const seen = Math.round(100 * this.film.visible);
    const key = `${size}:${unit.toFixed(2)}:${seen}`;
    if (this.scaled === key) return;
    this.scaled = key;
    const bar = element("b");
    bar.style.width = `${(size * unit) / ratio}px`;
    this.whole.disabled = this.film.whole;
    if (this.result) this.caption.textContent = this.captionText();
    this.scale.replaceChildren(...(seen < 99 ? [element("span", `${seen}% of the drop in view`)] : []), bar, `${size} µm`);
  }

  async image() {
    const drop = this.mode === "drop";
    const top = drop ? 46 : 0;
    const width = drop ? this.canvas.clientWidth : this.view.clientWidth;
    const height = top + (drop ? this.canvas.clientHeight : this.view.clientHeight);
    const scale = Math.max(2, 1600 / width);
    const copy = element("canvas");
    Object.assign(copy, { width: Math.round(width * scale), height: Math.round((height + 40) * scale) });
    const pen = copy.getContext("2d");
    pen.scale(scale, scale);
    pen.fillStyle = "#0b0f18";
    pen.fillRect(0, 0, width, height + 40);
    if (drop) pen.drawImage(this.canvas, 0, top, width, height - top);
    else {
      const frame = this.view.getBoundingClientRect();
      const place = (node) => {
        const box = node.getBoundingClientRect();
        return [box.left - frame.left, box.top - frame.top, box.width, box.height];
      };
      if (this.vesselCanvas.clientWidth) pen.drawImage(this.vesselCanvas, ...place(this.vesselCanvas));
      const svg = this.mainChart.querySelector("svg");
      if (svg) pen.drawImage(await picture(svg), ...place(this.mainChart));
    }
    const write = (text, x, y, font, colour = "#e8edf5") => {
      pen.font = `${font} "Segoe UI", Inter, system-ui, sans-serif`;
      pen.fillStyle = colour;
      pen.fillText(text, x, y);
      return pen.measureText(text).width;
    };
    write(this.head.textContent, 18, 30, "600 18px");
    let x = 18;
    for (const item of this.legend.children) {
      pen.fillStyle = item.querySelector("i").style.background;
      pen.beginPath();
      pen.arc(x + 5, height + 19, 5, 0, 2 * Math.PI);
      pen.fill();
      x += 16 + write(item.textContent, x + 14, height + 24, "13px") + 18;
    }
    write(this.clock.textContent, width - 90, height + 24, "600 13px");
    const { level } = this.result.meta;
    if (level !== "ok") {
      pen.font = '600 14px "Segoe UI", Inter, system-ui, sans-serif';
      const text = `! ${LEVEL_TITLES[level]}`;
      const y = drop ? 10 : 42;
      const left = drop ? width - pen.measureText(text).width - 38 : 18;
      pen.fillStyle = level === "unreliable" ? "#b03034" : "#8a5c00";
      pen.fillRect(left, y, pen.measureText(text).width + 20, 26);
      write(text, left + 10, y + 18, "600 14px", "#ffffff");
    }
    return copy;
  }
}

async function picture(svg) {
  const copy = svg.cloneNode(true);
  const originals = [svg, ...svg.querySelectorAll("*")];
  [copy, ...copy.querySelectorAll("*")].forEach((node, i) => {
    const look = getComputedStyle(originals[i]);
    for (const name of ["fill", "stroke", "stroke-width", "stroke-linejoin", "paint-order", "stroke-dasharray", "font-size", "font-family", "font-weight", "opacity"]) {
      node.style.setProperty(name, look.getPropertyValue(name));
    }
  });
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
  await image.decode();
  return image;
}
