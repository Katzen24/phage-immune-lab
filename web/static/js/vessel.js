import { drawBacterium, drawPhage, drawWhiteCell, noise, phageSprites } from "./sprites.js";

const TAU = 2 * Math.PI;
const FULL = 34;

const crowd = (value, floor) => (value <= floor ? 0 : Math.min(FULL, Math.max(1, Math.round(3.4 * Math.log10(value / floor)))));

function wander(seed, clock, pace) {
  const x = 0.5 + 0.5 * Math.sin(TAU * noise(seed) + pace * clock * (0.4 + noise(seed + 1)));
  const y = 0.5 + 0.5 * Math.sin(TAU * noise(seed + 2) + pace * clock * (0.4 + noise(seed + 3)) + 1);
  const spread = (value, other) => 0.5 + (value - 0.5) * 0.55 + (other - 0.5) * 0.45;
  return [spread(x, noise(seed + 4)), spread(y, noise(seed + 5))];
}

function flask(pen, w, h) {
  const neck = 0.13 * w;
  const [top, shoulder, bottom] = [0.1 * h, 0.3 * h, 0.9 * h];
  pen.beginPath();
  pen.moveTo(w / 2 - neck, top);
  pen.lineTo(w / 2 - neck, shoulder);
  pen.lineTo(0.1 * w, bottom - 0.07 * h);
  pen.quadraticCurveTo(0.07 * w, bottom, 0.18 * w, bottom);
  pen.lineTo(0.82 * w, bottom);
  pen.quadraticCurveTo(0.93 * w, bottom, 0.9 * w, bottom - 0.07 * h);
  pen.lineTo(w / 2 + neck, shoulder);
  pen.lineTo(w / 2 + neck, top);
}

function halfWidth(y, w, h) {
  const share = Math.min(1, Math.max(0, (y - 0.3 * h) / (0.55 * h)));
  return 0.13 * w + share * 0.25 * w;
}

export class Vessel {
  constructor(canvas, { fixed = false } = {}) {
    Object.assign(this, { canvas, fixed });
    this.pen = canvas.getContext("2d");
  }

  still(kind, levels, width, height) {
    const canvas = document.createElement("canvas");
    Object.assign(canvas, { width, height });
    new Vessel(canvas, { fixed: true }).draw(kind, levels, 0);
    return canvas;
  }

  resize() {
    if (this.fixed) return true;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const [width, height] = [Math.round(this.canvas.clientWidth * ratio), Math.round(this.canvas.clientHeight * ratio)];
    if (this.canvas.width !== width || this.canvas.height !== height) Object.assign(this.canvas, { width, height });
    return width > 0;
  }

  draw(kind, levels, clock) {
    if (!this.resize()) return;
    const { width, height } = this.canvas;
    this.pen.clearRect(0, 0, width, height);
    const size = Math.min(width, (kind === "culture" ? 0.86 : 1) * height);
    this.pen.save();
    this.pen.translate((width - size) / 2, (height - size * 1.12) / 2);
    if (kind === "culture") this.culture(size, 1.12 * size, levels, clock);
    else if (kind === "body") this.sheet(size, 1.12 * size, levels, clock);
    else this.tissue(size, 1.12 * size, levels, clock);
    this.pen.restore();
  }

  sprites(place, unit, levels, clock) {
    const { pen } = this;
    const floor = levels.floor;
    ["susceptible", "infected", "resistant", "rival"].forEach((name, state) => {
      for (let i = 0; i < crowd(levels[name], floor); i += 1) {
        const seed = 100 * state + i;
        const spot = place(...wander(seed, clock, 0.35));
        if (!spot) continue;
        const angle = TAU * noise(seed + 9) + 0.6 * Math.sin(0.5 * clock + i);
        drawBacterium(pen, unit, { x: spot[0], y: spot[1], angle, length: 2 + noise(seed + 6), state, progress: 0.3 + 0.7 * noise(seed + 8), tail: state === 1 ? null : 8 * clock + i });
      }
    });
    for (let i = 0; i < 1.6 * crowd(levels.phages, floor); i += 1) {
      const spot = place(...wander(500 + i, clock, 0.6));
      if (spot) drawPhage(pen, phageSprites(1.7 * unit), spot[0], spot[1], TAU * noise(i) + 0.4 * Math.sin(clock + i));
    }
  }

  culture(w, h, levels, clock) {
    const { pen } = this;
    const surface = 0.4 * h;
    pen.save();
    flask(pen, w, h);
    pen.closePath();
    pen.fillStyle = "rgb(150 190 255 / .05)";
    pen.fill();
    pen.clip();
    const alive = levels.susceptible + levels.infected + levels.resistant;
    const cloudy = Math.min(1, Math.max(0, Math.log10(Math.max(1, alive)) / 9));
    const food = Math.min(1, levels.food);
    const liquid = pen.createLinearGradient(0, surface, 0, h);
    liquid.addColorStop(0, `rgb(${70 + 120 * food} ${110 + 50 * food} ${150 - 60 * food} / ${0.22 + 0.4 * cloudy})`);
    liquid.addColorStop(1, `rgb(${40 + 90 * food} ${70 + 40 * food} ${120 - 50 * food} / ${0.36 + 0.45 * cloudy})`);
    pen.fillStyle = liquid;
    pen.beginPath();
    pen.moveTo(0, h);
    pen.lineTo(0, surface);
    for (let i = 0; i <= 20; i += 1) pen.lineTo((i / 20) * w, surface + 0.004 * h * Math.sin(0.9 * i + 2 * clock));
    pen.lineTo(w, h);
    pen.fill();
    if (levels.flow > 0) {
      const beat = (clock * (0.6 + 2 * levels.flow)) % 1;
      pen.fillStyle = `rgb(214 178 96 / ${0.9})`;
      pen.beginPath();
      pen.arc(0.5 * w, 0.14 * h + (surface - 0.14 * h) * beat ** 2, 0.011 * w, 0, TAU);
      pen.fill();
    }
    for (let i = 0; i < 9; i += 1) {
      const rise = (0.12 * clock * (0.6 + noise(i)) + noise(i + 5)) % 1;
      const y = 0.88 * h - rise * (0.88 * h - surface);
      pen.strokeStyle = "rgb(210 226 255 / .22)";
      pen.lineWidth = 0.003 * w;
      pen.beginPath();
      pen.arc(0.5 * w + (noise(i + 20) - 0.5) * 1.4 * halfWidth(y, w, h), y, (0.006 + 0.007 * noise(i + 40)) * w, 0, TAU);
      pen.stroke();
    }
    const place = (x, y) => {
      const down = surface + (0.05 + 0.88 * y) * (0.9 * h - surface);
      return [0.5 * w + (2 * x - 1) * 0.92 * halfWidth(down, w, h), down];
    };
    this.sprites(place, 0.021 * w, levels, clock);
    pen.restore();
    flask(pen, w, h);
    pen.lineWidth = 0.009 * w;
    pen.strokeStyle = "rgb(190 212 248 / .75)";
    pen.stroke();
    pen.beginPath();
    pen.ellipse(0.5 * w, 0.1 * h, 0.145 * w, 0.014 * h, 0, 0, TAU);
    pen.stroke();
    pen.strokeStyle = "rgb(255 255 255 / .2)";
    pen.lineWidth = 0.014 * w;
    pen.beginPath();
    pen.moveTo(0.38 * w, 0.36 * h);
    pen.lineTo(0.2 * w, 0.78 * h);
    pen.stroke();
    if (levels.flow <= 0) return;
    pen.strokeStyle = "rgb(163 176 197 / .9)";
    pen.lineWidth = 0.014 * w;
    pen.beginPath();
    pen.moveTo(0.16 * w, 0.02 * h);
    pen.lineTo(0.46 * w, 0.02 * h);
    pen.quadraticCurveTo(0.5 * w, 0.02 * h, 0.5 * w, 0.055 * h);
    pen.lineTo(0.5 * w, 0.13 * h);
    pen.stroke();
    pen.beginPath();
    pen.moveTo(0.58 * w, surface + 0.03 * h);
    pen.lineTo(0.58 * w, 0.055 * h);
    pen.quadraticCurveTo(0.58 * w, 0.02 * h, 0.62 * w, 0.02 * h);
    pen.lineTo(0.88 * w, 0.02 * h);
    pen.stroke();
  }

  sheet(w, h, levels, clock) {
    const { pen } = this;
    const [cx, cy, radius] = [0.5 * w, 0.5 * h, 0.46 * w];
    pen.save();
    pen.beginPath();
    pen.arc(cx, cy, radius, 0, TAU);
    pen.fillStyle = "rgb(22 30 46)";
    pen.fill();
    pen.clip();
    const step = 0.155 * w;
    const places = [];
    for (let row = -4; row <= 4; row += 1) {
      for (let column = -4; column <= 4; column += 1) {
        const seed = 31 * row + column + 7;
        const x = cx + (column + (row & 1) / 2) * step;
        const y = cy + 0.86 * row * step;
        if (Math.hypot(x - cx, y - cy) > radius + 0.3 * step) continue;
        places.push({ x, y, seed, order: noise(seed + 3) });
      }
    }
    places.sort((a, b) => a.order - b.order);
    const dead = Math.round(levels.deadShare * places.length);
    const sick = Math.round(Math.min(1, levels.infectedShare) * places.length);
    places.forEach((spot, index) => {
      const state = index < dead ? "dead" : index < dead + sick ? "sick" : "well";
      const beat = 1 + 0.03 * Math.sin(1.2 * clock + spot.seed);
      pen.beginPath();
      pen.ellipse(spot.x, spot.y, 0.44 * step * beat, 0.42 * step * beat, 2.6 * noise(spot.seed), 0, TAU);
      if (state === "dead") {
        pen.fillStyle = "rgb(30 22 28 / .85)";
        pen.strokeStyle = "rgb(120 90 100 / .35)";
      } else if (state === "sick") {
        pen.fillStyle = "rgb(231 102 36 / .5)";
        pen.strokeStyle = "rgb(255 160 100 / .8)";
      } else {
        pen.fillStyle = "rgb(51 140 237 / .28)";
        pen.strokeStyle = "rgb(120 180 255 / .6)";
      }
      pen.lineWidth = 0.016 * w;
      pen.fill();
      pen.stroke();
      if (state === "well") return;
      pen.beginPath();
      pen.arc(spot.x, spot.y, 0.13 * step, 0, TAU);
      pen.fillStyle = state === "dead" ? "rgb(90 70 80 / .6)" : "rgb(255 196 120 / .9)";
      pen.fill();
    });
    const inside = (x, y) => {
      const turn = TAU * x;
      const reach = 0.95 * radius * Math.sqrt(y);
      return [cx + reach * Math.cos(turn), cy + reach * Math.sin(turn)];
    };
    for (let i = 0; i < 2.2 * crowd(levels.virus, levels.floor); i += 1) {
      const spot = inside(...wander(300 + i, clock, 0.7));
      drawPhage(pen, phageSprites(1.1 * 0.021 * w), spot[0], spot[1], TAU * noise(i) + 0.5 * Math.sin(clock + i));
    }
    const guards = levels.defenceShare > 0 ? Math.max(1, Math.round(5 * levels.defenceShare)) : 0;
    for (let i = 0; i < guards; i += 1) {
      const turn = 2.3 * i + 0.3 * Math.sin(0.2 * clock + i);
      const reach = radius * (0.3 + 0.12 * i);
      drawWhiteCell(pen, 0.011 * w, { id: i, x: cx + reach * Math.cos(turn), y: cy + reach * Math.sin(turn), heading: turn + 1.6, clock: 1.3 * clock });
    }
    pen.restore();
    pen.beginPath();
    pen.arc(cx, cy, radius, 0, TAU);
    pen.lineWidth = 0.014 * w;
    pen.strokeStyle = "rgb(190 212 248 / .55)";
    pen.stroke();
  }

  tissue(w, h, levels, clock) {
    const { pen } = this;
    const [cx, cy, radius] = [0.5 * w, 0.5 * h, 0.46 * w];
    pen.save();
    pen.beginPath();
    pen.arc(cx, cy, radius, 0, TAU);
    const alive = levels.susceptible + levels.infected + levels.resistant;
    const sick = Math.min(1, Math.max(0, (Math.log10(Math.max(1, alive)) - 5) / 5));
    const flesh = pen.createRadialGradient(cx, cy, 0, cx, cy, radius);
    flesh.addColorStop(0, `rgb(${74 + 50 * sick} ${38 - 8 * sick} ${58 - 14 * sick})`);
    flesh.addColorStop(1, `rgb(${36 + 24 * sick} 18 34)`);
    pen.fillStyle = flesh;
    pen.fill();
    pen.clip();
    const breath = 1 + 0.018 * Math.sin(1.1 * clock);
    const step = 0.17 * w * breath;
    pen.lineWidth = 0.02 * w;
    for (let row = -4; row <= 4; row += 1) {
      for (let column = -4; column <= 4; column += 1) {
        const seed = 13 * row + column;
        const x = cx + (column + (row & 1) / 2 + 0.24 * (noise(seed) - 0.5)) * step;
        const y = cy + (0.87 * row + 0.24 * (noise(seed + 70) - 0.5)) * step;
        pen.strokeStyle = `rgb(224 132 148 / ${0.13 + 0.07 * noise(seed + 30)})`;
        pen.fillStyle = "rgb(12 9 22 / .42)";
        pen.beginPath();
        pen.ellipse(x, y, (0.4 + 0.07 * noise(seed + 11)) * step, (0.38 + 0.07 * noise(seed + 17)) * step, noise(seed) * 3, 0, TAU);
        pen.fill();
        pen.stroke();
      }
    }
    const inside = (x, y) => {
      const turn = TAU * x;
      const reach = 0.9 * radius * Math.sqrt(y);
      return [cx + reach * Math.cos(turn), cy + reach * Math.sin(turn)];
    };
    const cells = levels.immuneShare > 0 ? Math.max(1, Math.round(6 * levels.immuneShare)) : 0;
    for (let i = 0; i < cells; i += 1) {
      const turn = 2.4 * i + 0.3 * Math.sin(0.2 * clock + i);
      const reach = radius * (0.24 + 0.1 * i) + 0.03 * w * Math.sin(0.3 * clock + 2 * i);
      drawWhiteCell(pen, 0.0125 * w, { id: i, x: cx + reach * Math.cos(turn), y: cy + reach * Math.sin(turn), heading: turn + 1.6 + 0.5 * Math.sin(0.4 * clock + i), clock: 1.4 * clock });
    }
    this.sprites(inside, 0.019 * w, levels, clock);
    pen.restore();
    pen.beginPath();
    pen.arc(cx, cy, radius, 0, TAU);
    pen.lineWidth = 0.014 * w;
    pen.strokeStyle = "rgb(190 212 248 / .55)";
    pen.stroke();
    const shine = pen.createLinearGradient(cx - radius, cy - radius, cx, cy);
    shine.addColorStop(0, "rgb(255 255 255 / .14)");
    shine.addColorStop(1, "rgb(255 255 255 / 0)");
    pen.fillStyle = shine;
    pen.beginPath();
    pen.arc(cx, cy, 0.97 * radius, 0, TAU);
    pen.fill();
  }
}
