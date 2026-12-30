import { KINDS } from "./colours.js";

const TAU = 2 * Math.PI;
const STATES = ["susceptible", "infected", "resistant", "rival"];
const cache = new Map();
export const noise = (seed) => {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
};

export function shade(hex, light) {
  const parts = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const goal = light > 0 ? 255 : 0;
  return `rgb(${parts.map((part) => Math.round(part + (goal - part) * Math.abs(light))).join(" ")})`;
}

function sheet(width, height, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(2, Math.ceil(width));
  canvas.height = Math.max(2, Math.ceil(height));
  const pen = canvas.getContext("2d");
  pen.translate(canvas.width / 2, canvas.height / 2);
  paint(pen);
  return canvas;
}

function remember(key, make) {
  if (!cache.has(key)) {
    if (cache.size > 900) cache.clear();
    cache.set(key, make());
  }
  return cache.get(key);
}

function rod(pen, length, radius) {
  const half = Math.max(0, length / 2 - radius);
  pen.beginPath();
  pen.arc(-half, 0, radius, Math.PI / 2, 1.5 * Math.PI);
  pen.arc(half, 0, radius, -Math.PI / 2, Math.PI / 2);
  pen.closePath();
}

function bacterium(unit, length, state, stage) {
  const colour = KINDS[STATES[state]].colour;
  const radius = 0.56 * unit;
  const long = length * unit;
  const glow = 0.9 * unit;
  return sheet(long + 4 * glow, 2 * radius + 4 * glow, (pen) => {
    pen.shadowColor = colour;
    pen.shadowBlur = (state === 1 ? 0.7 + 0.12 * stage : 0.6) * unit;
    rod(pen, long, radius);
    pen.fillStyle = shade(colour, -0.35);
    pen.fill();
    pen.shadowBlur = 0;
    const body = pen.createLinearGradient(0, -radius, 0, radius);
    body.addColorStop(0, shade(colour, 0.5));
    body.addColorStop(0.35, shade(colour, 0.08));
    body.addColorStop(1, shade(colour, -0.5));
    rod(pen, long, radius);
    pen.fillStyle = body;
    pen.fill();
    pen.save();
    pen.clip();
    if (state === 1) {
      const heads = stage < 5 ? 0 : 14 * (stage - 4);
      pen.fillStyle = "#ffe2a0";
      pen.globalAlpha = 0.9;
      for (let i = 0; i < heads; i += 1) {
        pen.beginPath();
        pen.arc((noise(i) - 0.5) * (long - radius), (noise(i + 50) - 0.5) * 1.5 * radius, 0.08 * unit, 0, TAU);
        pen.fill();
      }
    } else {
      pen.fillStyle = shade(colour, 0.55);
      pen.globalAlpha = 0.3;
      pen.beginPath();
      pen.ellipse(0, 0.1 * radius, 0.3 * long, 0.42 * radius, 0, 0, TAU);
      pen.fill();
    }
    pen.restore();
    rod(pen, long, radius);
    pen.lineWidth = Math.max(0.6, 0.09 * unit);
    pen.strokeStyle = shade(colour, 0.6);
    pen.globalAlpha = 0.8;
    pen.stroke();
    if (state === 2) {
      rod(pen, long + 0.55 * unit, radius + 0.28 * unit);
      pen.setLineDash([0.4 * unit, 0.25 * unit]);
      pen.lineWidth = 0.14 * unit;
      pen.strokeStyle = shade(colour, 0.35);
      pen.stroke();
    }
  });
}

export function drawBacterium(pen, unit, { x, y, angle, length, state = 0, progress = 0, tail = null }) {
  const size = Math.round(length * 6) / 6;
  const stage = state === 1 ? Math.min(6, Math.floor(progress * 7)) : 0;
  const key = Math.round(unit * 4);
  const image = remember(`b${key}:${size}:${state}:${stage}`, () => bacterium(key / 4, size, state, stage));
  pen.save();
  pen.translate(x, y);
  pen.rotate(angle);
  if (tail !== null) {
    pen.strokeStyle = shade(KINDS[STATES[state]].colour, 0.3);
    pen.globalAlpha = 0.45;
    pen.lineWidth = Math.max(0.5, 0.08 * unit);
    const from = (-length / 2) * unit;
    for (const side of [-0.22, 0.22]) {
      pen.beginPath();
      pen.moveTo(from, side * unit);
      for (let i = 1; i <= 7; i += 1) {
        pen.lineTo(from - i * 0.36 * unit, (side + 0.2 * Math.sin(i * 1.1 - tail + side * 4) * Math.min(1, i / 3)) * unit);
      }
      pen.stroke();
    }
    pen.globalAlpha = 1;
  }
  pen.drawImage(image, -image.width / 2, -image.height / 2);
  pen.restore();
}

function phage(unit) {
  const { colour } = KINDS.phages;
  return sheet(3.4 * unit, 3.4 * unit, (pen) => {
    pen.shadowColor = colour;
    pen.shadowBlur = 0.3 * unit;
    pen.strokeStyle = shade(colour, 0.25);
    pen.lineWidth = Math.max(0.7, 0.13 * unit);
    pen.lineCap = "round";
    pen.beginPath();
    pen.moveTo(0, -0.1 * unit);
    pen.lineTo(0, 0.7 * unit);
    for (const side of [-1, 1]) {
      pen.moveTo(0, 0.68 * unit);
      pen.lineTo(side * 0.38 * unit, 0.42 * unit);
      pen.lineTo(side * 0.56 * unit, 0.95 * unit);
    }
    pen.stroke();
    pen.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const turn = (i / 6) * TAU + Math.PI / 6;
      pen.lineTo(0.42 * unit * Math.cos(turn), -0.5 * unit + 0.5 * unit * Math.sin(turn));
    }
    pen.closePath();
    const skin = pen.createLinearGradient(-0.4 * unit, -unit, 0.4 * unit, 0);
    skin.addColorStop(0, shade(colour, 0.65));
    skin.addColorStop(1, shade(colour, -0.1));
    pen.fillStyle = skin;
    pen.fill();
  });
}

const TURNS = 48;

export function phageSprites(long) {
  const key = Math.max(4, Math.round(long * 2));
  return remember(`p${key}`, () => {
    const upright = phage(key / 4);
    const size = Math.ceil(upright.width * 1.1);
    return Array.from({ length: TURNS }, (_, i) =>
      sheet(size, size, (pen) => {
        pen.rotate((i / TURNS) * TAU);
        pen.drawImage(upright, -upright.width / 2, -upright.height / 2);
      }),
    );
  });
}

export function drawPhage(pen, sprites, x, y, angle) {
  const image = sprites[((Math.round((angle / TAU) * TURNS) % TURNS) + TURNS) % TURNS];
  pen.drawImage(image, Math.round(x - image.width / 2), Math.round(y - image.height / 2));
}

export function drawWhiteCell(pen, unit, { id, x, y, heading, clock, meals = [], alpha = 1 }) {
  const radius = 5.7 * unit;
  const { colour } = KINDS.immune;
  const outline = (scale) => {
    pen.beginPath();
    for (let i = 0; i <= 40; i += 1) {
      const turn = (i / 40) * TAU;
      const ahead = Math.max(0, Math.cos(turn)) ** 3;
      const wave =
        0.07 * Math.sin(3 * turn + 1.3 * clock + id) + 0.05 * Math.sin(5 * turn - 1.9 * clock + 2 * id) + 0.03 * Math.sin(8 * turn + clock);
      const reach = radius * scale * (1 + wave + 0.2 * ahead);
      pen.lineTo(reach * Math.cos(turn), reach * Math.sin(turn));
    }
    pen.closePath();
  };
  pen.save();
  pen.translate(x, y);
  pen.rotate(heading);
  pen.globalAlpha = alpha;
  const body = pen.createRadialGradient(-0.2 * radius, -0.3 * radius, 0.1 * radius, 0, 0, 1.25 * radius);
  body.addColorStop(0, "rgb(120 240 214 / .62)");
  body.addColorStop(0.55, "rgb(0 168 136 / .5)");
  body.addColorStop(1, "rgb(0 96 84 / .62)");
  pen.shadowColor = colour;
  pen.shadowBlur = Math.min(24, 1.6 * unit);
  outline(1);
  pen.fillStyle = body;
  pen.fill();
  pen.shadowBlur = 0;
  pen.lineWidth = Math.max(0.8, 0.16 * unit);
  pen.strokeStyle = "rgb(150 248 226 / .85)";
  pen.stroke();
  pen.fillStyle = "rgb(190 255 240 / .38)";
  for (let i = 0; i < 34; i += 1) {
    const turn = noise(id + i) * TAU + 0.12 * Math.sin(clock + i);
    const reach = radius * 0.86 * Math.sqrt(noise(id + i + 99));
    pen.beginPath();
    pen.arc(reach * Math.cos(turn), reach * Math.sin(turn), 0.16 * unit, 0, TAU);
    pen.fill();
  }
  const lobes = [[-1.9, -1.7], [-2.5, 0.5], [-0.9, 2.1]];
  pen.lineCap = "round";
  pen.strokeStyle = "#3a2c78";
  pen.lineWidth = 0.9 * unit;
  pen.beginPath();
  lobes.forEach(([lx, ly]) => pen.lineTo(lx * unit, ly * unit));
  pen.stroke();
  for (const [lx, ly] of lobes) {
    const lobe = pen.createRadialGradient((lx - 0.4) * unit, (ly - 0.5) * unit, 0.1 * unit, lx * unit, ly * unit, 1.7 * unit);
    lobe.addColorStop(0, "#9b8cf0");
    lobe.addColorStop(1, "#3a2c78");
    pen.fillStyle = lobe;
    pen.beginPath();
    pen.ellipse(lx * unit, ly * unit, 1.45 * unit, 1.25 * unit, lx, 0, TAU);
    pen.fill();
  }
  for (const { age, seed } of meals) {
    const mx = (1.2 + 1.6 * noise(seed)) * unit;
    const my = (noise(seed + 7) - 0.5) * 5 * unit;
    pen.globalAlpha = alpha * 0.85 * (1 - age);
    pen.fillStyle = "rgb(6 40 46 / .75)";
    pen.beginPath();
    pen.arc(mx, my, 1.05 * unit, 0, TAU);
    pen.fill();
    pen.fillStyle = "#7db8f3";
    pen.beginPath();
    pen.ellipse(mx, my, 0.75 * (1 - 0.6 * age) * unit, 0.3 * unit, seed, 0, TAU);
    pen.fill();
  }
  pen.restore();
}

export function drawBurst(pen, unit, x, y, age, seed) {
  const ease = 1 - (1 - age) ** 3;
  pen.save();
  pen.translate(x, y);
  pen.globalCompositeOperation = "lighter";
  const reach = (1.2 + 6 * ease) * unit;
  const flash = pen.createRadialGradient(0, 0, 0, 0, 0, reach);
  flash.addColorStop(0, `rgb(255 214 130 / ${0.75 * (1 - age) ** 2})`);
  flash.addColorStop(0.6, `rgb(231 102 36 / ${0.35 * (1 - age)})`);
  flash.addColorStop(1, "rgb(231 102 36 / 0)");
  pen.fillStyle = flash;
  pen.beginPath();
  pen.arc(0, 0, reach, 0, TAU);
  pen.fill();
  pen.strokeStyle = `rgb(255 196 120 / ${0.8 * (1 - age)})`;
  pen.lineWidth = 0.14 * unit;
  for (let i = 0; i < 9; i += 1) {
    const turn = noise(seed + i) * TAU;
    const from = (0.8 + 3.6 * ease * (0.5 + noise(seed + i + 20))) * unit;
    pen.beginPath();
    pen.arc(from * Math.cos(turn), from * Math.sin(turn), 0.45 * unit, turn, turn + 1.8);
    pen.stroke();
  }
  pen.restore();
}

const VIRION = {
  influenza: { spikes: 11, core: null, colour: "#d28e05" },
  hiv: { spikes: 9, core: "cone", colour: "#d6a23a" },
  hpv: { spikes: 0, core: "facets", colour: "#e0b24a" },
};

export function drawVirion(pen, size, kind, x, y, angle, seed = 0) {
  const look = VIRION[kind] ?? VIRION.influenza;
  pen.save();
  pen.translate(x, y);
  pen.rotate(angle);
  for (let i = 0; i < look.spikes; i += 1) {
    const turn = (i / look.spikes) * TAU + 0.3 * noise(seed + i);
    pen.strokeStyle = shade(look.colour, 0.25);
    pen.lineWidth = Math.max(0.6, 0.22 * size);
    pen.beginPath();
    pen.moveTo(0.85 * size * Math.cos(turn), 0.85 * size * Math.sin(turn));
    pen.lineTo(1.45 * size * Math.cos(turn), 1.45 * size * Math.sin(turn));
    pen.stroke();
  }
  const body = pen.createRadialGradient(-0.3 * size, -0.3 * size, 0.1 * size, 0, 0, size);
  body.addColorStop(0, shade(look.colour, 0.45));
  body.addColorStop(1, shade(look.colour, -0.25));
  pen.fillStyle = body;
  pen.beginPath();
  if (look.core === "facets") {
    for (let i = 0; i <= 8; i += 1) {
      const turn = (i / 8) * TAU;
      pen.lineTo(size * Math.cos(turn), size * Math.sin(turn));
    }
  } else pen.arc(0, 0, size, 0, TAU);
  pen.fill();
  if (look.core === "cone") {
    pen.fillStyle = "rgb(40 28 10 / .85)";
    pen.beginPath();
    pen.moveTo(-0.5 * size, -0.45 * size);
    pen.lineTo(0.55 * size, 0);
    pen.lineTo(-0.5 * size, 0.45 * size);
    pen.closePath();
    pen.fill();
  }
  pen.restore();
}

export function drawKiller(pen, unit, { id, x, y, clock, alpha = 1 }) {
  const radius = 3.4 * unit;
  pen.save();
  pen.translate(x, y);
  pen.globalAlpha = alpha;
  const beat = 1 + 0.05 * Math.sin(1.4 * clock + id);
  const body = pen.createRadialGradient(-0.3 * radius, -0.3 * radius, 0.1 * radius, 0, 0, radius);
  body.addColorStop(0, "rgb(126 240 216 / .75)");
  body.addColorStop(1, "rgb(0 128 108 / .7)");
  pen.fillStyle = body;
  pen.beginPath();
  pen.arc(0, 0, radius * beat, 0, TAU);
  pen.fill();
  pen.strokeStyle = "rgb(0 168 136 / .9)";
  pen.lineWidth = Math.max(0.7, 0.16 * unit);
  pen.stroke();
  pen.fillStyle = "rgb(9 32 40 / .78)";
  pen.beginPath();
  pen.arc(-0.12 * radius, -0.06 * radius, 0.62 * radius, 0, TAU);
  pen.fill();
  pen.restore();
}

const CELL_LOOK = [
  { fill: "rgb(51 140 237 / .30)", edge: "rgb(120 180 255 / .75)", core: "rgb(150 190 255 / .55)" },
  { fill: "rgb(184 199 224 / .34)", edge: "rgb(205 218 240 / .8)", core: "rgb(226 234 247 / .7)" },
  { fill: "rgb(231 102 36 / .52)", edge: "rgb(255 170 110 / .9)", core: "rgb(255 196 120 / .95)" },
  { fill: "rgb(96 78 88 / .5)", edge: "rgb(168 140 152 / .7)", core: "rgb(150 126 136 / .5)" },
];

export function drawHumanCell(pen, { x, y, wide, high, state, clock, seed, kind = "influenza" }) {
  const look = CELL_LOOK[state];
  const beat = 1 + 0.025 * Math.sin(1.1 * clock + seed);
  const shrink = state === 3 ? 0.76 : 1;
  const [rx, ry] = [0.5 * wide * beat * shrink, 0.5 * high * beat * shrink];
  pen.beginPath();
  pen.ellipse(x, y, rx, ry, 0.14 * (noise(seed + 7) - 0.5), 0, TAU);
  pen.fillStyle = look.fill;
  pen.strokeStyle = look.edge;
  pen.lineWidth = Math.max(0.8, 0.055 * Math.min(wide, high));
  pen.fill();
  pen.stroke();
  pen.beginPath();
  pen.arc(x, y + 0.08 * ry, 0.3 * Math.min(rx, ry), 0, TAU);
  pen.fillStyle = look.core;
  pen.fill();
  if (state !== 2) return;
  const size = Math.max(1, 0.1 * Math.min(wide, high));
  for (let i = 0; i < 3; i += 1) {
    const turn = TAU * noise(seed + 3 * i) + 0.4 * clock;
    drawVirion(pen, size, kind, x + 0.45 * rx * Math.cos(turn), y + 0.45 * ry * Math.sin(turn), turn, seed + i);
  }
}
