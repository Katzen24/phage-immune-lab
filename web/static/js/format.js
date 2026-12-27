import { fill } from "./text.js";

const SUPERSCRIPTS = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const raised = (value) => String(value).replace("-", "⁻").replace(/\d/g, (digit) => SUPERSCRIPTS[digit]);

export const scientific = (value) => (value === 0 ? "0" : value.toExponential(1).replace("-", "−"));
export const whole = (value) => Math.round(value).toLocaleString("en-US");

export function amount(value) {
  if (!Number.isFinite(value)) return "∞";
  const size = Math.abs(value);
  if (size === 0) return "0";
  if (size >= 1e5 || size < 0.01) {
    const power = Math.floor(Math.log10(size) + 1e-9);
    const front = Number((value / 10 ** power).toPrecision(2));
    if (front === 10) return `10${raised(power + 1)}`;
    return front === 1 ? `10${raised(power)}` : `${front} × 10${raised(power)}`;
  }
  if (size >= 100) return whole(value);
  return String(Number(value.toPrecision(size >= 10 ? 3 : 2)));
}

export const power = (exponent) => (exponent === 0 ? "1" : exponent === 1 ? "10" : `10${raised(exponent)}`);

export function texNumber(value) {
  if (value === 0) return "0";
  const size = Math.abs(value);
  if (size < 1e4 && size >= 0.01) return String(Number(value.toPrecision(3)));
  const exponent = Math.floor(Math.log10(size) + 1e-9);
  const front = Number((value / 10 ** exponent).toPrecision(3));
  return front === 1 ? `10^{${exponent}}` : `${front}\\times 10^{${exponent}}`;
}

export function duration(hours) {
  const minutes = hours * 60;
  if (minutes < 1) return fill("{n} s", { n: Math.max(1, Math.round(minutes * 60)) });
  if (minutes < 120) return fill("{n} min", { n: minutes < 10 ? Number(minutes.toFixed(1)) : Math.round(minutes) });
  if (hours < 72) return fill("{n} h", { n: Number(hours.toFixed(hours < 10 ? 1 : 0)) });
  return fill("{n} days", { n: Number((hours / 24).toFixed(1)) });
}

export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function facts(entries) {
  const list = element("dl", undefined, "facts");
  for (const [name, value, note] of entries) {
    const box = element("div");
    const detail = element("dd", value);
    if (note) detail.append(element("small", note));
    box.append(element("dt", name), detail);
    list.append(box);
  }
  return list;
}

export function maths(tex, display = false) {
  const node = element(display ? "div" : "span", undefined, display ? "formula" : "tex");
  window.katex.render(tex, node, { displayMode: display, throwOnError: false });
  return node;
}

export function rich(text, tag = "p", className) {
  const node = element(tag, undefined, className);
  text.split("$").forEach((part, index) => {
    if (part) node.append(index % 2 ? maths(part) : part);
  });
  return node;
}

export function swatch(colour, text) {
  const item = element("span");
  const mark = element("i", undefined, "swatch");
  mark.style.background = colour;
  item.append(mark, text);
  return item;
}
