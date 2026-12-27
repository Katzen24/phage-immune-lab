import { choices, defaults, field, mostTaps, phages, ranges, tapLimits, viruses } from "./boot.js";

export function usualFor(mode, values) {
  const usual = { ...defaults[mode] };
  if (mode === "body") Object.assign(usual, viruses[values.virus]?.values ?? {});
  if (values.phage && values.phage !== "custom") Object.assign(usual, phages[values.phage]?.values ?? {});
  return usual;
}

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export function freshState() {
  return { mode: "drop", ...structuredClone(defaults) };
}

export function readTaps(text) {
  const taps = [];
  for (const chunk of text.split(";").filter(Boolean).slice(0, mostTaps)) {
    const [kind, ...numbers] = chunk.split(",");
    const [minute, x, y, count] = numbers.map(Number);
    const inside = minute >= 0 && minute <= 480 && x >= 0 && x < field.width && y >= 0 && y < field.height;
    if (tapLimits[kind] && inside && count >= 1) taps.push({ kind, minute, x, y, count: clamp(Math.round(count), 1, tapLimits[kind]) });
  }
  return taps;
}

export const writeTaps = (taps) => taps.map(({ kind, minute, x, y, count }) => [kind, minute, x, y, count].join(",")).join(";");

export function tidy(state) {
  for (const [group, limits] of Object.entries(ranges)) {
    for (const [key, [low, high]] of Object.entries(limits)) {
      const usual = defaults[group][key];
      const value = Number.isFinite(state[group][key]) ? clamp(state[group][key], low, high) : usual;
      state[group][key] = boundToWhole(group, key) ? Math.round(value) : Number(value.toPrecision(4));
    }
  }
  state.drop.taps = writeTaps(readTaps(state.drop.taps));
}

const WHOLE = {
  drop: ["bacteria", "phages", "cells", "resistant", "room", "burst", "minutes", "seed"],
  culture: ["burst", "cost", "hours"],
  rivals: ["burst", "hours"],
  body: ["days"],
  infection: ["defence", "doses", "burst", "cost", "hours"],
};
const boundToWhole = (group, key) => (WHOLE[group] ?? []).includes(key);

function readGroup(saved, group, target, usual) {
  const allowed = choices[group] ?? {};
  for (const [key, fallback] of Object.entries(usual)) {
    const text = saved.get(key);
    if (text === null) continue;
    if (allowed[key]) target[key] = allowed[key].includes(text) ? text : fallback;
    else if (typeof fallback === "boolean") target[key] = text === "true";
    else if (typeof fallback === "number") target[key] = text !== "" && Number.isFinite(Number(text)) ? Number(text) : fallback;
    else target[key] = text;
  }
}

export function applyLink(state, link) {
  const saved = new URLSearchParams(link);
  const usual = freshState();
  const mode = saved.get("mode");
  state.mode = ranges[mode] ? mode : "drop";
  Object.assign(state[state.mode], usual[state.mode]);
  readGroup(saved, state.mode, state[state.mode], defaults[state.mode]);
  const own = state[state.mode];
  for (const [key, value] of Object.entries(usualFor(state.mode, own))) {
    if (!saved.has(key)) own[key] = value;
  }
  readGroup(saved, "look", state.look, defaults.look);
  tidy(state);
}

export function viewParams(state, { look = true } = {}) {
  const saved = { mode: state.mode };
  for (const group of look ? [state.mode, "look"] : [state.mode]) {
    for (const [key, usual] of Object.entries(group === "look" ? defaults.look : usualFor(group, state[group]))) {
      if (state[group][key] !== usual) saved[key] = String(state[group][key]);
    }
  }
  return saved;
}

export function readHash(hash) {
  const first = freshState();
  const second = freshState();
  second.look = first.look;
  const own = new URLSearchParams();
  const other = new URLSearchParams();
  for (const [key, value] of new URLSearchParams(hash.replace(/^#/, ""))) {
    if (key.startsWith("b.")) other.set(key.slice(2), value);
    else own.set(key, value);
  }
  applyLink(second, other.toString());
  applyLink(first, own.toString());
  return { states: [first, second], compare: other.has("mode"), sameScale: own.get("scales") !== "own" };
}

export function hashOf(states, compare, sameScale) {
  const saved = new URLSearchParams(viewParams(states[0]));
  if (compare) {
    for (const [key, value] of Object.entries(viewParams(states[1], { look: false }))) saved.set(`b.${key}`, value);
    if (!sameScale) saved.set("scales", "own");
  }
  return saved.toString().replaceAll("%2C", ",").replaceAll("%3B", ";");
}
