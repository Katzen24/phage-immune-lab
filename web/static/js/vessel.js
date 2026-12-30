import { drawBacterium, drawHumanCell, drawKiller, drawPhage, drawVirion, drawWhiteCell, noise, phageSprites } from "./sprites.js";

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
    this.pen.save();
    if (kind === "airway" || kind === "blood" || kind === "skin") this[kind](width, height, levels, clock);
    else {
      const size = Math.min(width, (kind === "culture" ? 0.86 : 1) * height);
      this.pen.translate((width - size) / 2, (height - size * 1.12) / 2);
      if (kind === "culture") this.culture(size, 1.12 * size, levels, clock);
      else this.tissue(size, 1.12 * size, levels, clock);
    }
    this.pen.restore();
  }

  order(count, seed) {
    return Array.from({ length: count }, (_, i) => i).sort((a, b) => noise(a + seed) - noise(b + seed));
  }

  states(count, shares, seed) {
    const places = this.order(count, seed);
    const taken = [];
    let next = 0;
    for (const [state, share] of shares) {
      const many = Math.round(Math.min(1, Math.max(0, share)) * count);
      for (let i = 0; i < many && next < count; i += 1, next += 1) taken[places[next]] = state;
    }
    return Array.from({ length: count }, (_, i) => taken[i] ?? 0);
  }

  virions(count, kind, place, size, clock, seed) {
    for (let i = 0; i < count; i += 1) {
      const [x, y] = place(...wander(seed + i, clock, 0.7));
      drawVirion(this.pen, size, kind, x, y, TAU * noise(seed + i) + 0.5 * Math.sin(clock + i), seed + i);
    }
  }

  airway(w, h, levels, clock) {
    const { pen } = this;
    const lumen = pen.createLinearGradient(0, 0, 0, 0.44 * h);
    lumen.addColorStop(0, "rgb(38 62 104 / .55)");
    lumen.addColorStop(1, "rgb(16 24 40 / .1)");
    pen.fillStyle = lumen;
    pen.fillRect(0, 0, w, 0.44 * h);
    for (let i = 0; i < 7; i += 1) {
      const y = 0.05 * h + 0.3 * h * noise(i + 3);
      pen.strokeStyle = "rgb(150 190 255 / .08)";
      pen.lineWidth = 0.012 * h;
      pen.beginPath();
      pen.moveTo(0, y);
      for (let x = 0; x <= w; x += w / 12) pen.lineTo(x, y + 0.012 * h * Math.sin(0.02 * x + clock * (0.2 + noise(i))));
      pen.stroke();
    }
    const columns = Math.min(40, Math.max(8, Math.round(w / (0.11 * h))));
    const step = w / columns;
    const wide = 0.94 * step;
    const top = 0.46 * h;
    const tall = 0.42 * h;
    const middle = top + tall / 2;
    const kind = levels.virusKind;
    const states = this.states(columns, [[3, levels.deadShare], [2, levels.sheddingShare], [1, levels.exposedShare]], 17);
    for (let column = 0; column < columns; column += 1) {
      const seed = 31 * column + 5;
      const x = (column + 0.5) * step;
      if (states[column] !== 3) {
        pen.strokeStyle = "rgb(150 190 255 / .35)";
        pen.lineWidth = Math.max(0.6, 0.02 * wide);
        for (let hair = 0; hair < 5; hair += 1) {
          const hx = x - 0.3 * wide + (hair / 4) * 0.6 * wide;
          pen.beginPath();
          pen.moveTo(hx, top + 0.02 * tall);
          pen.lineTo(hx + 0.06 * wide * Math.sin(1.6 * clock + hair + column), top - 0.07 * tall);
          pen.stroke();
        }
      }
      drawHumanCell(pen, { x, y: middle, wide, high: tall, state: states[column], clock, seed, kind });
    }
    pen.beginPath();
    pen.moveTo(0, 0.9 * h);
    pen.lineTo(w, 0.9 * h);
    pen.lineWidth = 0.012 * h;
    pen.strokeStyle = "rgb(190 212 248 / .5)";
    pen.stroke();
    const place = (x, y) => [0.02 * w + x * 0.96 * w, 0.03 * h + y * 0.36 * h];
    this.virions(Math.round(2.2 * crowd(levels.virus, levels.floor)), kind, place, 0.013 * h, clock, 300);
    const guards = levels.defenceShare > 0 ? Math.max(1, Math.round(8 * levels.defenceShare)) : 0;
    for (let i = 0; i < guards; i += 1) {
      const x = ((i + 0.5) / guards) * w + 0.01 * w * Math.sin(0.5 * clock + i);
      drawKiller(pen, 0.013 * h, { id: i, x, y: 0.955 * h, clock });
    }
  }

  blood(w, h, levels, clock) {
    const { pen } = this;
    const plasma = pen.createLinearGradient(0, 0, 0, h);
    plasma.addColorStop(0, "rgb(32 52 88 / .45)");
    plasma.addColorStop(1, "rgb(18 28 48 / .3)");
    pen.fillStyle = plasma;
    pen.fillRect(0, 0, w, h);
    const columns = Math.min(22, Math.max(4, Math.round(w / (0.19 * h))));
    const rows = Math.max(2, Math.round((h / w) * columns));
    const step = w / columns;
    const down = h / rows;
    const kept = this.order(columns * rows, 7).slice(0, Math.max(1, Math.round(columns * rows * Math.min(1, levels.crowd))));
    const states = this.states(kept.length, [[2, levels.sheddingShare], [1, levels.exposedShare]], 29);
    const kind = levels.virusKind;
    for (let spot = 0; spot < kept.length; spot += 1) {
      const index = kept[spot];
      const [column, row] = [index % columns, Math.floor(index / columns)];
      const seed = 13 * index + 2;
      const x = (column + 0.5 + 0.28 * (noise(seed) - 0.5) + (row % 2) / 2) * step + 0.03 * step * Math.sin(0.4 * clock + index);
      const y = (row + 0.5 + 0.28 * (noise(seed + 4) - 0.5)) * down;
      const size = 0.72 * Math.min(step, down);
      drawHumanCell(pen, { x, y, wide: size, high: size, state: states[spot], clock, seed, kind });
    }
    const place = (x, y) => [x * w, y * h];
    this.virions(Math.round(2.4 * crowd(levels.virus, levels.floor)), kind, place, 0.011 * h, clock, 500);
    const guards = levels.defenceShare > 0 ? Math.max(1, Math.round(6 * levels.defenceShare)) : 0;
    for (let i = 0; i < guards; i += 1) {
      const [x, y] = wander(600 + i, clock, 0.25);
      drawKiller(pen, 0.014 * h, { id: i, x: 0.06 * w + x * 0.88 * w, y: 0.08 * h + y * 0.84 * h, clock });
    }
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

  skin(w, h, levels, clock) {
    const { pen } = this;
    const kind = levels.virusKind;
    const bands = [
      { share: levels.surfaceShare, top: 0.14, bottom: 0.3, rows: 2, flat: 0.3 },
      { share: levels.middleShare, top: 0.3, bottom: 0.55, rows: 3, flat: 0.52 },
      { share: levels.parabasalShare, top: 0.55, bottom: 0.74, rows: 3, flat: 0.78 },
      { share: levels.basalShare, top: 0.74, bottom: 0.88, rows: 2, flat: 1 },
    ];
    const lumen = pen.createLinearGradient(0, 0, 0, 0.14 * h);
    lumen.addColorStop(0, "rgb(38 62 104 / .5)");
    lumen.addColorStop(1, "rgb(16 24 40 / .05)");
    pen.fillStyle = lumen;
    pen.fillRect(0, 0, w, 0.14 * h);
    for (const band of bands) {
      const top = band.top * h;
      const tall = (band.bottom - band.top) * h;
      const high = (0.42 * tall) / band.rows;
      const wide = high / band.flat;
      const across = Math.max(4, Math.round((0.5 * w) / wide));
      for (let row = 0; row < band.rows; row += 1) {
        for (let column = 0; column < across; column += 1) {
          const seed = 97 * Math.round(100 * band.top) + 11 * row + column;
          const x = ((column + 0.5 + 0.26 * (noise(seed) - 0.5) + (row & 1) / 2) / across) * w;
          const y = top + ((row + 0.5) / band.rows) * tall;
          const sick = noise(seed + 9) < Math.min(1, Math.max(0, band.share));
          const jiggle = 0.85 + 0.3 * noise(seed + 3);
          drawHumanCell(pen, { x, y, wide: 2 * wide * jiggle, high: 2 * high * jiggle, state: sick ? 2 : 0, clock, seed, kind });
        }
      }
    }
    pen.beginPath();
    pen.moveTo(0, 0.895 * h);
    pen.lineTo(w, 0.895 * h);
    pen.lineWidth = 0.012 * h;
    pen.strokeStyle = "rgb(190 212 248 / .6)";
    pen.stroke();
    const place = (x, y) => [x * w, 0.015 * h + y * 0.1 * h];
    this.virions(Math.round(2.2 * crowd(levels.virus, levels.floor)), kind, place, 0.011 * h, clock, 700);
    const guards = levels.defenceShare > 0 ? Math.max(1, Math.round(8 * levels.defenceShare)) : 0;
    for (let i = 0; i < guards; i += 1) {
      const x = ((i + 0.5) / guards) * w + 0.01 * w * Math.sin(0.4 * clock + i);
      drawKiller(pen, 0.012 * h, { id: i, x, y: 0.955 * h, clock });
    }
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
