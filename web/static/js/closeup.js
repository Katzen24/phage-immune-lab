import { boot } from "./boot.js";
import { KINDS } from "./colours.js";
import { noise, shade } from "./sprites.js";

const TAU = 2 * Math.PI;
const STATES = ["susceptible", "infected", "resistant", "rival"];
const HEAD_LONG = 0.12;
const HEAD_WIDE = 0.086;
const TAIL_LONG = 0.0925;
const TAIL_WIDE = 0.024;
const TAIL_SHORT = 0.042;
const SHEATH_SHORT_WIDE = 0.033;
const FIBRE = 0.144;
const RIBOSOME = 0.02;
const RIBOSOMES_DRAWN = 260;
const RADIUS = 0.55;
const ENVELOPE = 0.032;
const MOST_HEADS = 260;
const DISRUPTED = 0.12;
const STRAND_STEPS = 34;
export const PHAGE_LONG = HEAD_LONG + TAIL_LONG;
export const ECLIPSE = boot.lens.eclipse;

export const phagesInside = (progress, burst) => Math.round((burst * Math.max(0, progress - ECLIPSE)) / (1 - ECLIPSE));

function head(pen, x, y, turn) {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const [long, wide] = [HEAD_LONG / 2, HEAD_WIDE / 2];
  const corners = [[0, -long], [wide, -0.5 * long], [wide, 0.5 * long], [0, long], [-wide, 0.5 * long], [-wide, -0.5 * long]];
  corners.forEach(([cx, cy], i) => pen[i ? "lineTo" : "moveTo"](x + cx * cos - cy * sin, y + cx * sin + cy * cos));
  pen.closePath();
}

export function drawPhageClose(pen, unit, x, y, angle, { spent = 0, attached = false } = {}) {
  const { colour } = KINDS.phages;
  const sheath = attached ? TAIL_SHORT : TAIL_LONG;
  const foot = attached ? TAIL_SHORT : TAIL_LONG + 0.012;
  pen.save();
  pen.translate(x, y);
  pen.rotate(angle);
  pen.scale(unit, unit);
  pen.lineCap = "round";
  pen.lineJoin = "round";
  pen.strokeStyle = shade(colour, 0.35);
  pen.lineWidth = 0.005;
  pen.beginPath();
  for (const side of [-1, 1]) {
    for (const reach of attached ? [0.075, 0.105] : [0.045, 0.085]) {
      const knee = attached ? -0.035 : -0.06;
      pen.moveTo(side * 0.018, foot - 0.01);
      pen.lineTo(side * reach * 0.62, foot + knee);
      pen.lineTo(side * reach, foot + knee + Math.sqrt(Math.max(0, (FIBRE / 2) ** 2 - (0.38 * reach) ** 2)) * (attached ? 0.62 : 0.9));
    }
  }
  pen.stroke();
  pen.strokeStyle = shade(colour, 0.6);
  pen.lineWidth = 0.009;
  pen.beginPath();
  pen.moveTo(0, 0);
  pen.lineTo(0, attached ? TAIL_LONG : foot);
  pen.stroke();
  pen.fillStyle = shade(colour, -0.15);
  const wide = attached ? SHEATH_SHORT_WIDE : TAIL_WIDE;
  pen.fillRect(-wide / 2, 0, wide, sheath);
  pen.strokeStyle = shade(colour, -0.5);
  pen.lineWidth = 0.003;
  pen.beginPath();
  for (let ring = 0.008; ring < sheath; ring += 0.008) {
    pen.moveTo(-wide / 2, ring);
    pen.lineTo(wide / 2, ring);
  }
  pen.stroke();
  pen.fillStyle = shade(colour, 0.15);
  pen.fillRect(-0.026, foot - 0.012, 0.052, 0.014);
  pen.beginPath();
  head(pen, 0, -HEAD_LONG / 2, 0);
  const skin = pen.createLinearGradient(-HEAD_WIDE / 2, -HEAD_LONG, HEAD_WIDE / 2, 0);
  skin.addColorStop(0, shade(colour, 0.6));
  skin.addColorStop(1, shade(colour, -0.2));
  pen.globalAlpha = 1 - 0.75 * spent;
  pen.fillStyle = skin;
  pen.fill();
  pen.globalAlpha = 1;
  pen.strokeStyle = shade(colour, 0.7);
  pen.lineWidth = 0.004;
  pen.stroke();
  pen.restore();
}

function capsule(pen, length, radius) {
  const half = Math.max(0, length / 2 - radius);
  pen.beginPath();
  pen.arc(-half, 0, radius, Math.PI / 2, 1.5 * Math.PI);
  pen.arc(half, 0, radius, -Math.PI / 2, Math.PI / 2);
  pen.closePath();
}

function strand(pen, seed, { left, right, tall, turns }) {
  pen.beginPath();
  const steps = turns * STRAND_STEPS;
  for (let i = 0; i <= steps; i += 1) {
    const share = i / steps;
    const bend = 0.75 * Math.sin(share * turns * TAU + 5 * noise(seed)) + 0.25 * Math.sin(share * turns * 2.7 * TAU + 9 * noise(seed + 1));
    const narrow = Math.sqrt(Math.max(0, 1 - (2 * share - 1) ** 4));
    pen.lineTo(left + (right - left) * share + 0.05 * Math.cos(share * turns * TAU * 1.6 + seed), tall * narrow * bend);
  }
  pen.stroke();
}

function nucleoid(pen, id, length, colour) {
  const parts = length > 2.6 ? 2 : 1;
  const reach = (length - 2 * RADIUS + 0.5) / parts;
  pen.strokeStyle = shade(colour, 0.72);
  pen.lineWidth = 0.014;
  pen.globalAlpha = 0.6;
  for (let part = 0; part < parts; part += 1) {
    const middle = (part - (parts - 1) / 2) * reach;
    for (let line = 0; line < 3; line += 1) {
      strand(pen, id + 10 * part + line, { left: middle - 0.42 * reach, right: middle + 0.42 * reach, tall: 0.27, turns: 7 + 2 * line });
    }
  }
  pen.globalAlpha = 1;
}

function hostDnaPushedAside(pen, length, fade, colour) {
  const inner = RADIUS - ENVELOPE - 0.05;
  pen.strokeStyle = shade(colour, 0.7);
  pen.lineWidth = 0.045;
  pen.globalAlpha = 0.65 * fade;
  pen.setLineDash([0.16, 0.1]);
  capsule(pen, length - 2 * (RADIUS - inner), inner);
  pen.stroke();
  pen.setLineDash([]);
  pen.globalAlpha = 1;
}

function ribosomes(pen, id, length, colour, spread) {
  const half = length / 2 - RADIUS;
  const inner = RADIUS - ENVELOPE - RIBOSOME;
  const total = Math.round(RIBOSOMES_DRAWN * length);
  pen.fillStyle = shade(colour, 0.35);
  pen.globalAlpha = 0.75;
  pen.beginPath();
  for (let i = 0; i < total; i += 1) {
    const x = (2 * noise(id + 3 * i) - 1) * (half + inner);
    const beyond = Math.max(0, Math.abs(x) - half);
    const tall = Math.sqrt(Math.max(0, inner * inner - beyond * beyond));
    const y = (2 * noise(id + 3 * i + 1) - 1) * tall;
    const crowded = Math.abs(x) < half + 0.12 && Math.abs(y) < 0.27;
    if (!spread && crowded && noise(id + 3 * i + 2) > 0.18) continue;
    pen.moveTo(x + RIBOSOME / 2, y);
    pen.arc(x, y, RIBOSOME / 2, 0, TAU);
  }
  pen.fill();
  pen.globalAlpha = 1;
}

function assembly(pen, id, length, progress, burst) {
  const { colour } = KINDS.phages;
  const half = length / 2 - RADIUS;
  const pool = Math.min(1, Math.max(0, (progress - 0.2) / 0.25));
  if (pool > 0) {
    pen.strokeStyle = shade(colour, 0.6);
    pen.lineWidth = 0.01;
    pen.globalAlpha = 0.55 * pool;
    for (let line = 0; line < 3; line += 1) strand(pen, id + 70 + line, { left: -(half + 0.2) * pool, right: (half + 0.2) * pool, tall: 0.24 * pool, turns: 8 + line });
    pen.globalAlpha = 1;
  }
  const made = Math.min(MOST_HEADS, phagesInside(progress, burst));
  const inner = RADIUS - ENVELOPE - HEAD_LONG / 2;
  const bodies = new Path2D();
  const tails = new Path2D();
  for (let i = 0; i < made; i += 1) {
    const x = (2 * noise(id + 7 * i + 0.3) - 1) * (half + inner);
    const beyond = Math.max(0, Math.abs(x) - half);
    const y = (2 * noise(id + 7 * i + 1.3) - 1) * Math.sqrt(Math.max(0, inner * inner - beyond * beyond));
    const turn = noise(id + 7 * i + 2.3) * TAU;
    head(bodies, x, y, turn);
    const [across, down] = [-Math.sin(turn), Math.cos(turn)];
    tails.moveTo(x + (across * HEAD_LONG) / 2, y + (down * HEAD_LONG) / 2);
    tails.lineTo(x + across * (HEAD_LONG / 2 + TAIL_LONG), y + down * (HEAD_LONG / 2 + TAIL_LONG));
  }
  pen.strokeStyle = shade(colour, -0.1);
  pen.lineWidth = TAIL_WIDE;
  pen.stroke(tails);
  pen.fillStyle = shade(colour, 0.3);
  pen.fill(bodies);
  pen.strokeStyle = shade(colour, -0.55);
  pen.lineWidth = 0.006;
  pen.stroke(bodies);
}

function flagella(pen, length, beat, colour) {
  pen.strokeStyle = shade(colour, 0.4);
  pen.lineWidth = 0.02;
  pen.globalAlpha = 0.7;
  for (const side of [-0.22, 0, 0.22]) {
    pen.beginPath();
    for (let i = 0; i <= 46; i += 1) {
      const back = i * 0.09;
      const grown = Math.min(1, back / 0.8);
      pen.lineTo(-length / 2 - back + 0.04, side * (1 - 0.7 * grown) + 0.19 * grown * Math.sin((TAU * back) / 2.3 - beat + side));
    }
    pen.stroke();
  }
  pen.globalAlpha = 1;
}

export function sideOf(id, length) {
  const along = (noise(id + 0.7) - 0.5) * Math.max(0, length - 2 * RADIUS);
  return { along, side: noise(id + 0.2) < 0.5 ? -1 : 1 };
}

export function drawBacteriumClose(pen, unit, { id, x, y, angle, length, state, progress, tail, burst }) {
  const colour = KINDS[STATES[state]].colour;
  const infected = state === 1;
  pen.save();
  pen.translate(x, y);
  pen.rotate(angle);
  pen.scale(unit, unit);
  pen.lineCap = "round";
  if (tail !== null) flagella(pen, length, tail, colour);
  capsule(pen, length, RADIUS);
  const body = pen.createLinearGradient(0, -RADIUS, 0, RADIUS);
  body.addColorStop(0, shade(colour, -0.35));
  body.addColorStop(0.45, shade(colour, -0.58));
  body.addColorStop(1, shade(colour, -0.72));
  pen.fillStyle = body;
  pen.fill();
  pen.save();
  pen.clip();
  ribosomes(pen, id, length, colour, infected && progress > DISRUPTED);
  if (!infected || progress < DISRUPTED) nucleoid(pen, id, length, colour);
  else if (progress < 0.55) hostDnaPushedAside(pen, length, 1 - (progress - DISRUPTED) / (0.55 - DISRUPTED), colour);
  if (infected) assembly(pen, id, length, progress, burst);
  pen.restore();
  pen.lineWidth = 0.012;
  pen.strokeStyle = shade(colour, 0.25);
  capsule(pen, length - 2 * ENVELOPE, RADIUS - ENVELOPE);
  pen.stroke();
  pen.lineWidth = 0.016;
  pen.strokeStyle = shade(colour, 0.6);
  capsule(pen, length, RADIUS);
  pen.stroke();
  if (state === 0) {
    pen.beginPath();
    const half = length / 2 - RADIUS;
    for (let i = 0; i < 34; i += 1) {
      const side = i % 2 ? 1 : -1;
      const along = -half + ((i + noise(id + i)) / 34) * 2 * half;
      pen.moveTo(along, side * RADIUS);
      pen.lineTo(along, side * (RADIUS + 0.022));
    }
    pen.strokeStyle = shade(colour, 0.75);
    pen.stroke();
  }
  pen.restore();
  if (!infected) return;
  const { along, side } = sideOf(id, length);
  const out = (RADIUS + TAIL_SHORT) * side;
  const px = x + unit * (along * Math.cos(angle) - out * Math.sin(angle));
  const py = y + unit * (along * Math.sin(angle) + out * Math.cos(angle));
  drawPhageClose(pen, unit, px, py, angle + (side > 0 ? Math.PI : 0), { attached: true, spent: Math.min(1, progress / 0.08) });
}
