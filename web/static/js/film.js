import { field } from "./boot.js";
import { drawBacteriumClose, drawPhageClose, PHAGE_LONG, phagesInside, sideOf } from "./closeup.js";
import { drawBacterium, drawBurst, drawPhage, drawWhiteCell, noise, phageSprites } from "./sprites.js";

const TAU = 2 * Math.PI;
const BURST_MINUTES = 1.6;
const ATTACH_MINUTES = 1.2;
const MEAL_MINUTES = 6;
const SWALLOW_MINUTES = 0.8;
const CLOSE = 30;
const CROWD = 1500;
const PHAGE_PIXELS = 9;
const PHAGE_PIXELS_CROWDED = 6.5;
const MOST_ZOOM = 14;
const LENS_POWERS = [2, 40];
const FOOD_TINT = [126, 104, 226];
const FOOD_CONTRAST = 0.32;
const fold = (value, size) => value - size * Math.floor(value / size);
const nearest = (raw, size) => raw - size * Math.round(raw / size);
const mix = (from, to, share, size) => from + share * nearest(to - from, size);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const placeX = (place) => ((place & 0xffff) / 65536) * field.width;
const placeY = (place) => ((place >>> 16) / 65536) * field.height;

function frame(cells, ends, index, width) {
  return cells.subarray(width * (index ? ends[index - 1] : 0), width * ends[index]);
}

function lastBefore(events, minute) {
  let [low, high] = [0, events.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (events[middle].minute <= minute) low = middle + 1;
    else high = middle;
  }
  return low;
}

export class Film {
  constructor(canvas, { fixed = false } = {}) {
    Object.assign(this, { canvas, fixed, ratio: 1, lens: null, power: 8 });
    this.pen = canvas.getContext("2d");
    this.tint = document.createElement("canvas");
    this.reset();
  }

  still(share, width, height) {
    const canvas = document.createElement("canvas");
    Object.assign(canvas, { width, height });
    const copy = new Film(canvas, { fixed: true });
    for (const name of ["data", "medium", "burst", "events", "bursts", "caught", "gone", "foodSize"]) copy[name] = this[name];
    copy.pairs = {};
    copy.draw(share, 0);
    return canvas;
  }

  load({ arrays, meta }, { medium, burst }) {
    Object.assign(this, { data: arrays, medium, burst, pairs: {}, foodSize: meta.food_map, drawn: null, tinted: null });
    const { event_names: names, event_places: places } = arrays;
    this.events = Array.from({ length: names.length / 3 }, (_, i) => ({
      kind: names[3 * i],
      subject: names[3 * i + 1],
      actor: names[3 * i + 2],
      minute: 60 * places[3 * i],
      x: places[3 * i + 1],
      y: places[3 * i + 2],
      seed: i,
    }));
    this.bursts = this.events.filter(({ kind }) => kind === 0);
    this.caught = new Map(this.events.filter(({ kind }) => kind === 2).map((event) => [event.actor, event]));
    this.gone = new Map(this.events.filter(({ kind }) => kind < 2).map((event) => [event.subject, event.minute]));
  }

  clear() {
    this.data = null;
    this.drawn = null;
  }

  reset() {
    this.centre = { x: field.width / 2, y: field.height / 2 };
    this.zoom = 1;
  }

  get whole() {
    return this.zoom === 1;
  }

  resize() {
    if (this.fixed) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const [wide, tall] = [Math.round(width * ratio), Math.round(height * ratio)];
    if (this.canvas.width !== wide || this.canvas.height !== tall) Object.assign(this.canvas, { width: wide, height: tall });
    this.ratio = ratio;
  }

  get scales() {
    return [this.canvas.width / field.width, this.canvas.height / field.height];
  }

  get unit() {
    return this.zoom * Math.min(...this.scales);
  }

  get visible() {
    const [across, down] = this.scales.map((scale) => Math.min(1, scale / this.unit));
    return across * down;
  }

  get phageSize() {
    return Math.max(1, (PHAGE_PIXELS * this.ratio) / (PHAGE_LONG * this.unit));
  }

  holds(clientX, clientY) {
    const box = this.canvas.getBoundingClientRect();
    const reach = this.unit / this.ratio / 2;
    return Math.abs(clientX - box.left - box.width / 2) <= reach * field.width && Math.abs(clientY - box.top - box.height / 2) <= reach * field.height;
  }

  toField(clientX, clientY) {
    const box = this.canvas.getBoundingClientRect();
    const x = this.centre.x + ((clientX - box.left - box.width / 2) * this.ratio) / this.unit;
    const y = this.centre.y + ((clientY - box.top - box.height / 2) * this.ratio) / this.unit;
    return { x: fold(x, field.width), y: fold(y, field.height) };
  }

  zoomBy(factor, clientX, clientY) {
    const before = this.toField(clientX, clientY);
    this.zoom = clamp(this.zoom * factor, 1, MOST_ZOOM);
    if (this.zoom < 1.02) return this.reset();
    const after = this.toField(clientX, clientY);
    this.centre.x = fold(this.centre.x + nearest(before.x - after.x, field.width), field.width);
    this.centre.y = fold(this.centre.y + nearest(before.y - after.y, field.height), field.height);
  }

  pan(dx, dy) {
    if (this.whole) return;
    this.centre.x = fold(this.centre.x - (dx * this.ratio) / this.unit, field.width);
    this.centre.y = fold(this.centre.y - (dy * this.ratio) / this.unit, field.height);
  }

  point(clientX, clientY) {
    const box = this.canvas.getBoundingClientRect();
    this.lens = this.holds(clientX, clientY) ? { x: clientX - box.left, y: clientY - box.top, clientX, clientY } : null;
  }

  magnify(factor) {
    this.power = clamp(this.power * factor, ...LENS_POWERS);
  }

  get lensRadius() {
    return clamp(0.21 * Math.min(this.canvas.width, this.canvas.height * 1.3), 70 * this.ratio, 190 * this.ratio);
  }

  partner(kind, index, width) {
    const key = `${kind}${index}`;
    if (this.pairs[kind]?.key !== key) {
      const cells = frame(this.data[`${kind}_cells`], this.data[`${kind}_ends`], index, width);
      const found = new Map();
      for (let i = 0; i < cells.length; i += width) found.set(cells[i], i);
      this.pairs[kind] = { key, cells, found };
    }
    return this.pairs[kind];
  }

  cells(kind, at) {
    const last = this.data.time.length - 1;
    const index = Math.min(last, Math.floor(at));
    const share = at - index;
    const cells = frame(this.data[`${kind}_cells`], this.data[`${kind}_ends`], index, 3);
    const next = index < last && share > 0 ? this.partner(kind, index + 1, 3) : null;
    const found = [];
    for (let i = 0; i < cells.length; i += 3) {
      let x = placeX(cells[i + 1]);
      let y = placeY(cells[i + 1]);
      const j = next?.found.get(cells[i]);
      if (j !== undefined) {
        x = mix(x, placeX(next.cells[j + 1]), share, field.width);
        y = mix(y, placeY(next.cells[j + 1]), share, field.height);
      }
      found.push({ id: cells[i], x, y, look: cells[i + 2], ahead: j === undefined ? undefined : next.cells[j + 2], share });
    }
    return found;
  }

  swarm(at) {
    const { phage_cells: all, phage_ends: ends, time } = this.data;
    const last = time.length - 1;
    const index = Math.min(last, Math.floor(at));
    const share = at - index;
    const now = frame(all, ends, index, 2);
    const next = index < last ? frame(all, ends, index + 1, 2) : now;
    const [from, to] = [60 * time[index], 60 * time[Math.min(last, index + 1)]];
    const minute = from + share * (to - from);
    const places = new Float32Array(now.length * 1.5 + next.length * 1.5);
    let count = 0;
    const add = (id, x, y) => {
      places[count] = id;
      places[count + 1] = x;
      places[count + 2] = y;
      count += 3;
    };
    let j = 0;
    const freed = (limit) => {
      while (j < next.length && next[j] < limit) {
        const event = share > 0 ? this.burstOf(next[j], from, to) : null;
        if (event && event.minute <= minute) {
          const flown = (minute - event.minute) / Math.max(1e-6, to - event.minute);
          add(next[j], mix(event.x, placeX(next[j + 1]), flown, field.width), mix(event.y, placeY(next[j + 1]), flown, field.height));
        }
        j += 2;
      }
    };
    for (let i = 0; i < now.length; i += 2) {
      freed(now[i]);
      const [x, y] = [placeX(now[i + 1]), placeY(now[i + 1])];
      if (j < next.length && next[j] === now[i]) {
        add(now[i], mix(x, placeX(next[j + 1]), share, field.width), mix(y, placeY(next[j + 1]), share, field.height));
        j += 2;
        continue;
      }
      const event = this.caught.get(now[i]);
      if (!event) add(now[i], x, y);
      else if (event.minute > minute) {
        const near = (minute - from) / Math.max(1e-6, event.minute - from);
        add(now[i], mix(x, event.x, near, field.width), mix(y, event.y, near, field.height));
      }
    }
    freed(Infinity);
    return places.subarray(0, count);
  }

  burstOf(id, from, to) {
    let [low, high] = [0, this.bursts.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.bursts[middle].actor <= id) low = middle + 1;
      else high = middle;
    }
    const event = this.bursts[low - 1];
    return event && event.minute >= from - 0.2 && event.minute <= to && id - event.actor <= this.burst ? event : null;
  }

  sceneAt(progress) {
    const at = progress * (this.data.time.length - 1);
    const minute = 60 * this.data.time[this.data.time.length - 1] * progress;
    const meals = new Map();
    const recent = [];
    const landed = [];
    for (let i = lastBefore(this.events, minute) - 1; i >= 0; i -= 1) {
      const event = this.events[i];
      const age = minute - event.minute;
      if (age >= MEAL_MINUTES) break;
      if (event.kind === 0 && age < BURST_MINUTES) recent.push({ ...event, age: age / BURST_MINUTES });
      if (event.kind === 2 && age < ATTACH_MINUTES) landed.push({ ...event, age: age / ATTACH_MINUTES });
      if (event.kind === 1) {
        if (!meals.has(event.actor)) meals.set(event.actor, []);
        meals.get(event.actor).push({ age: age / MEAL_MINUTES, seed: event.seed, event, since: age });
      }
    }
    const swallowed = [];
    const immune = this.cells("immune", at).map((cell) => {
      const from = ((cell.look & 255) / 256) * TAU;
      const to = cell.ahead === undefined ? from : ((cell.ahead & 255) / 256) * TAU;
      const eaten = meals.get(cell.id) ?? [];
      eaten.filter(({ since }) => since < SWALLOW_MINUTES).forEach((meal) => swallowed.push({ ...meal, to: cell }));
      return { ...cell, heading: mix(from, to, cell.share, TAU), meals: eaten.filter(({ since }) => since >= SWALLOW_MINUTES) };
    });
    const bacteria = [];
    for (const cell of this.cells("bacteria", at)) {
      if (this.gone.get(cell.id) <= minute) continue;
      const { look, ahead, share } = cell;
      const from = ((look & 255) / 256) * TAU;
      const to = ahead === undefined ? from : ((ahead & 255) / 256) * TAU;
      const first = (look >>> 8) & 255;
      const state = (look >>> 16) & 255;
      const began = (look >>> 24) / 255;
      const ends = ahead === undefined ? 1 : (ahead >>> 24) / 255;
      bacteria.push({
        id: cell.id,
        x: cell.x,
        y: cell.y,
        angle: mix(from, to, share, TAU),
        length: (ahead === undefined ? first : first + share * (((ahead >>> 8) & 255) - first)) / 40,
        state,
        progress: state === 1 ? began + share * Math.max(0, ends - began) : 0,
      });
    }
    return { progress, immune, bacteria, swallowed, recent, landed, phages: this.swarm(at) };
  }

  tally(from, to) {
    const found = { lysed: 0, eaten: 0, attached: 0 };
    for (let i = lastBefore(this.events, to) - 1; i >= 0 && this.events[i].minute > from; i -= 1) {
      const name = ["lysed", "eaten", "attached"][this.events[i].kind];
      if (name) found[name] += 1;
    }
    return found;
  }

  screen(view, x, y, margin, draw) {
    const { unit, centre, left, top, box } = view;
    const px = left + nearest(x - centre.x, field.width) * unit;
    const py = top + nearest(y - centre.y, field.height) * unit;
    const [stepX, stepY] = [field.width * unit, field.height * unit];
    for (let i = 0; i < 3; i += 1) {
      const sx = i ? px + (i === 1 ? -stepX : stepX) : px;
      if (sx < box[0] - margin || sx > box[2] + margin) continue;
      for (let j = 0; j < 3; j += 1) {
        const sy = j ? py + (j === 1 ? -stepY : stepY) : py;
        if (sy >= box[1] - margin && sy <= box[3] + margin) draw(sx, sy);
      }
    }
  }

  tintFood(progress) {
    const { food, food_map: map } = this.data ?? {};
    if (!food?.length) return this.data ? null : this.plainTint();
    const index = Math.round(progress * (food.length - 1));
    if (this.tinted === index) return this.tint;
    const [columns, rows] = this.foodSize;
    const values = map.subarray(index * columns * rows, (index + 1) * columns * rows);
    let widest = 0;
    for (const value of values) widest = Math.max(widest, Math.abs(value));
    const level = food[index] / food[0];
    this.paintTint(columns, rows, (i) => level * (1 - FOOD_CONTRAST + (widest ? (FOOD_CONTRAST * values[i]) / widest : 0)));
    this.tinted = index;
    return this.tint;
  }

  plainTint() {
    this.tinted = null;
    this.paintTint(2, 2, () => 1 - FOOD_CONTRAST);
    return this.tint;
  }

  paintTint(columns, rows, strength) {
    Object.assign(this.tint, { width: columns, height: rows });
    const pen = this.tint.getContext("2d");
    const image = pen.createImageData(columns, rows);
    for (let i = 0; i < columns * rows; i += 1) {
      image.data.set(FOOD_TINT, 4 * i);
      image.data[4 * i + 3] = 100 * strength(i);
    }
    pen.putImageData(image, 0, 0);
  }

  ground(view, progress) {
    const { pen } = this;
    const { box, unit } = view;
    pen.fillStyle = "#0a1120";
    pen.fillRect(box[0], box[1], box[2] - box[0], box[3] - box[1]);
    const tint = this.tintFood(progress);
    if (tint) {
      pen.imageSmoothingEnabled = true;
      const [wide, tall] = [field.width * unit, field.height * unit];
      this.screen(view, field.width / 2, field.height / 2, Math.max(wide, tall), (x, y) => pen.drawImage(tint, x - wide / 2, y - tall / 2, wide, tall));
    }
    if (this.medium !== "gel") return;
    pen.strokeStyle = "rgb(190 205 240 / .08)";
    pen.lineWidth = 0.3 * Math.min(unit, 40);
    for (let i = 0; i < 46; i += 1) {
      const [x, y, turn] = [noise(i) * field.width, noise(i + 40) * field.height, noise(i + 80) * TAU];
      this.screen(view, x, y, 14 * unit, (px, py) => {
        pen.beginPath();
        pen.moveTo(px - 9 * unit * Math.cos(turn), py - 9 * unit * Math.sin(turn));
        pen.quadraticCurveTo(px + 4 * unit * Math.sin(turn), py - 4 * unit * Math.cos(turn), px + 9 * unit * Math.cos(turn), py + 9 * unit * Math.sin(turn));
        pen.stroke();
      });
    }
  }

  paint(view, scene, clock) {
    const { pen, ratio } = this;
    const { unit } = view;
    const close = unit / ratio >= CLOSE;
    this.ground(view, scene.progress);
    const { phages } = scene;
    const shown = (phages.length / 3 > CROWD ? PHAGE_PIXELS_CROWDED : PHAGE_PIXELS) * ratio;
    const long = Math.max(PHAGE_LONG * unit, shown);
    const vivid = PHAGE_LONG * unit > 14 * ratio;
    const sprites = vivid ? null : phageSprites(long);
    const [left, top, right, bottom] = [view.box[0] - long, view.box[1] - long, view.box[2] + long, view.box[3] + long];
    const [stepX, stepY] = [field.width * unit, field.height * unit];
    for (let i = 0; i < phages.length; i += 3) {
      const id = phages[i];
      let x = view.left + nearest(phages[i + 1] - view.centre.x, field.width) * unit;
      let y = view.top + nearest(phages[i + 2] - view.centre.y, field.height) * unit;
      if (x < left && x + stepX < right) x += stepX;
      else if (x > right && x - stepX > left) x -= stepX;
      if (y < top && y + stepY < bottom) y += stepY;
      else if (y > bottom && y - stepY > top) y -= stepY;
      if (x < left || x > right || y < top || y > bottom) continue;
      const angle = noise(id) * TAU + 0.6 * Math.sin(0.8 * clock + id);
      if (vivid) drawPhageClose(pen, unit, x, y, angle);
      else drawPhage(pen, sprites, x, y, angle);
    }
    for (const cell of scene.immune) {
      this.screen(view, cell.x, cell.y, 9 * unit, (x, y) => drawWhiteCell(pen, unit, { id: cell.id, x, y, heading: cell.heading, clock: 1.4 * clock, meals: cell.meals }));
    }
    const swims = this.medium === "liquid" && unit > 5 * ratio;
    for (const cell of scene.bacteria) {
      const tail = swims ? 9 * clock + cell.id : null;
      this.screen(view, cell.x, cell.y, (close ? 6 : 4) * unit, (x, y) => {
        if (close) {
          drawBacteriumClose(pen, unit, { ...cell, x, y, tail, burst: this.burst });
          return;
        }
        drawBacterium(pen, unit, { ...cell, x, y, tail });
        if (cell.state === 1) this.rider(cell, unit, x, y, Math.max(shown * 1.25, long));
      });
    }
    for (const { event, since, to } of scene.swallowed) {
      const share = since / SWALLOW_MINUTES;
      const x = mix(event.x, to.x, share, field.width);
      const y = mix(event.y, to.y, share, field.height);
      pen.globalAlpha = 1 - 0.6 * share;
      this.screen(view, x, y, 4 * unit, (px, py) => drawBacterium(pen, Math.min(unit, 40 * ratio) * (1 - 0.35 * share), { x: px, y: py, angle: event.seed + 2 * share, length: 2.2 }));
      pen.globalAlpha = 1;
    }
    for (const { x, y, age } of scene.landed) {
      this.screen(view, x, y, 5 * unit, (px, py) => {
        pen.strokeStyle = `rgb(255 216 120 / ${0.95 * (1 - age)})`;
        pen.lineWidth = 2 * ratio;
        pen.beginPath();
        pen.arc(px, py, (3.6 - 1.9 * age) * unit, 0, TAU);
        pen.stroke();
      });
    }
    for (const { x, y, age, seed } of scene.recent) this.screen(view, x, y, 9 * unit, (px, py) => drawBurst(pen, unit, px, py, age, seed));
  }

  rider(cell, unit, x, y, long) {
    const { along, side } = sideOf(cell.id, cell.length);
    const out = side * (0.55 * unit + 0.42 * long);
    const px = x + along * unit * Math.cos(cell.angle) - out * Math.sin(cell.angle);
    const py = y + along * unit * Math.sin(cell.angle) + out * Math.cos(cell.angle);
    drawPhage(this.pen, phageSprites(long), px, py, cell.angle + (side > 0 ? Math.PI : 0));
  }

  draw(progress, clock) {
    this.resize();
    const { pen, canvas, unit, lens } = this;
    if (!canvas.width || !canvas.height) return;
    const key = [this.data ? progress : "empty", clock, canvas.width, canvas.height, this.zoom, this.centre.x, this.centre.y, this.lensOn && lens ? `${lens.x},${lens.y},${this.power}` : ""].join();
    if (this.drawn === key) return;
    this.drawn = key;
    const [wide, tall] = [Math.min(canvas.width, field.width * unit), Math.min(canvas.height, field.height * unit)];
    const corner = [(canvas.width - wide) / 2, (canvas.height - tall) / 2];
    const box = [...corner, corner[0] + wide, corner[1] + tall];
    pen.clearRect(0, 0, canvas.width, canvas.height);
    pen.save();
    pen.beginPath();
    pen.rect(...corner, wide, tall);
    pen.clip();
    const view = { unit, centre: this.centre, left: canvas.width / 2, top: canvas.height / 2, box };
    const scene = this.data ? this.sceneAt(progress) : null;
    if (scene) this.paint(view, scene, clock);
    else this.ground(view, 0);
    pen.restore();
    pen.strokeStyle = "#3a4a68";
    pen.lineWidth = this.ratio;
    pen.strokeRect(corner[0] + 0.5, corner[1] + 0.5, wide - 1, tall - 1);
    this.seen = null;
    if (this.lensOn && lens && scene) this.drawLens(scene, clock);
  }

  drawLens(scene, clock) {
    const { pen, ratio, lens, power, canvas } = this;
    const [left, top] = [lens.x * ratio, lens.y * ratio];
    const radius = this.lensRadius;
    const centre = this.toField(lens.clientX, lens.clientY);
    pen.save();
    pen.shadowColor = "#000";
    pen.shadowBlur = 18 * ratio;
    pen.fillStyle = "#0a1120";
    pen.beginPath();
    pen.arc(left, top, radius, 0, TAU);
    pen.fill();
    pen.shadowBlur = 0;
    pen.clip();
    const unit = this.unit * power;
    this.paint({ unit, centre, left, top, box: [left - radius, top - radius, left + radius, top + radius] }, scene, clock);
    pen.restore();
    pen.strokeStyle = "#dfe8f7";
    pen.lineWidth = 3 * ratio;
    pen.beginPath();
    pen.arc(left, top, radius, 0, TAU);
    pen.stroke();
    this.seen = this.under(scene, centre);
    const size = [10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05].find((s) => s * unit <= 1.1 * radius) ?? 0.05;
    const words = `${power.toFixed(power < 10 ? 1 : 0)}×   ${size >= 1 ? `${size} µm` : `${1000 * size} nm`}`;
    pen.font = `600 ${12 * ratio}px "Segoe UI", Inter, system-ui, sans-serif`;
    const wide = Math.max(pen.measureText(words).width, size * unit) + 20 * ratio;
    const below = top + radius + 44 * ratio < canvas.height;
    const y = below ? top + radius + 8 * ratio : top - radius - 42 * ratio;
    pen.fillStyle = "rgb(11 15 24 / .88)";
    pen.beginPath();
    pen.roundRect(left - wide / 2, y, wide, 34 * ratio, 6 * ratio);
    pen.fill();
    pen.fillStyle = "#e8edf5";
    pen.textAlign = "center";
    pen.fillText(words, left, y + 15 * ratio);
    pen.fillRect(left - (size * unit) / 2, y + 23 * ratio, size * unit, 2 * ratio);
    pen.textAlign = "left";
  }

  under(scene, { x, y }) {
    const away = (thing) => Math.hypot(nearest(thing.x - x, field.width), nearest(thing.y - y, field.height));
    const cell = scene.bacteria.filter((one) => away(one) < one.length / 2 + 0.3).sort((a, b) => away(a) - away(b))[0];
    if (cell) return { kind: ["susceptible", "infected", "resistant", "rival"][cell.state], progress: cell.progress, inside: phagesInside(cell.progress, this.burst), length: cell.length };
    const eater = scene.immune.find((one) => away(one) < 6);
    if (eater) return { kind: "immune", eaten: eater.look >>> 8 };
    for (let i = 0; i < scene.phages.length; i += 3) {
      if (away({ x: scene.phages[i + 1], y: scene.phages[i + 2] }) < 0.3) return { kind: "phages" };
    }
    return null;
  }
}
