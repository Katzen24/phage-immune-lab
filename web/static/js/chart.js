import { amount, element, power, swatch } from "./format.js";

const SPACE = "http://www.w3.org/2000/svg";
let made = 0;

export function shape(name, attributes, text) {
  const node = document.createElementNS(SPACE, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

function steps(high, count) {
  const raw = high / count;
  const base = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * base).find((s) => s >= raw);
  return Array.from({ length: Math.floor(high / step + 1e-9) + 1 }, (_, i) => i * step);
}

function timeAxis(end) {
  if (end <= 9) return { factor: 60, unit: "minutes" };
  if (end > 240) return { factor: 1 / 24, unit: "days" };
  return { factor: 1, unit: "hours" };
}

export class CurveChart {
  constructor(host) {
    this.host = host;
    this.id = `chart${(made += 1)}`;
    host.classList.add("chart");
    this.tip = element("div", undefined, "tip");
    this.tip.hidden = true;
    host.addEventListener("pointermove", (event) => this.hover(event));
    host.addEventListener("pointerleave", () => this.hover(null));
    new ResizeObserver(() => this.draw()).observe(host);
  }

  show(options) {
    this.options = options;
    this.draw();
  }

  draw() {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!this.options || width < 60 || height < 50) return;
    const { times, series, logarithmic, floor, top, band, lines = [], marks = [], end = times[times.length - 1], unit, days = false } = this.options;
    const roomy = width > 430;
    const wide = Math.max(0, ...series.map((s) => s.label.length));
    const margin = { left: 44, right: roomy ? Math.min(150, 14 + 6.6 * wide) : 10, top: unit ? 26 : 16, bottom: 32 };
    const box = { width: width - margin.left - margin.right, height: height - margin.top - margin.bottom };
    const values = series.flatMap((s) => [Math.max(...s.values)]).concat(band ? Math.max(...band.high) : 0);
    const peak = top ?? Math.max(...values, logarithmic ? 10 * floor : 1);
    const lowPower = Math.floor(Math.log10(floor || 1));
    const headroom = marks.some((mark) => mark.label) ? 0.6 : 0.02;
    const highPower = Math.max(lowPower + 1, Math.ceil(Math.log10(peak) + headroom));
    const ticks = logarithmic
      ? Array.from({ length: highPower - lowPower + 1 }, (_, i) => lowPower + i).filter((p) => (p - lowPower) % Math.ceil((highPower - lowPower + 1) / (box.height / 24)) === 0)
      : steps(1.05 * peak, Math.max(2, Math.floor(box.height / 34)));
    const across = (time) => margin.left + (box.width * time) / end;
    const up = logarithmic
      ? (value) => margin.top + box.height * (1 - (Math.log10(Math.max(value, floor)) - lowPower) / (highPower - lowPower))
      : (value) => margin.top + box.height * (1 - value / (1.05 * peak));
    this.scales = { across, up, margin, box, end };
    const svg = shape("svg", { width, height, viewBox: `0 0 ${width} ${height}`, xmlns: SPACE });
    svg.append(shape("rect", { width, height, fill: "none" }));
    for (const tick of ticks) {
      const y = up(logarithmic ? 10 ** tick : tick);
      svg.append(shape("line", { x1: margin.left, x2: margin.left + box.width, y1: y, y2: y, class: "grid" }));
      svg.append(shape("text", { x: margin.left - 7, y: y + 4, "text-anchor": "end" }, logarithmic ? power(tick) : amount(tick)));
    }
    const clock = days ? { factor: 1, unit: "days" } : timeAxis(end);
    for (const tick of steps(end * clock.factor, Math.max(2, Math.floor(box.width / 90)))) {
      const x = across(tick / clock.factor);
      svg.append(shape("line", { x1: x, x2: x, y1: margin.top + box.height, y2: margin.top + box.height + 4, class: "axis" }));
      svg.append(shape("text", { x, y: height - 14, "text-anchor": "middle" }, String(Number(tick.toFixed(4)))));
    }
    svg.append(shape("text", { x: margin.left + box.width, y: height - 2, "text-anchor": "end" }, clock.unit));
    if (unit) svg.append(shape("text", { x: 4, y: 10 }, unit));
    for (const { at, label, colour } of lines) {
      if (at < (logarithmic ? floor : 0) || at > (logarithmic ? 10 ** highPower : 1.05 * peak)) continue;
      const y = up(at);
      svg.append(shape("line", { x1: margin.left, x2: margin.left + box.width, y1: y, y2: y, stroke: colour, "stroke-dasharray": "2 5", "stroke-width": 1.3 }));
      if (roomy) svg.append(shape("text", { x: margin.left + box.width - 4, y: y - 5, "text-anchor": "end", class: "note" }, label));
    }
    for (const { time, label } of marks) {
      if (time > end) continue;
      const x = across(time);
      svg.append(shape("line", { x1: x, x2: x, y1: margin.top, y2: margin.top + box.height, class: "mark-line" }));
      if (label && roomy) svg.append(shape("text", { x: x + 4, y: margin.top + 9, class: "note" }, label));
    }
    if (band) {
      const edge = (values, reverse) => {
        const points = values.map((v, i) => `${across(band.times[i]).toFixed(1)},${up(v).toFixed(1)}`);
        return (reverse ? points.reverse() : points).join(" ");
      };
      svg.append(shape("polygon", { points: `${edge(band.high)} ${edge(band.low, true)}`, fill: band.colour, opacity: 0.16 }));
    }
    const clip = shape("clipPath", { id: this.id });
    this.window = shape("rect", { x: 0, y: 0, width: 0, height });
    clip.append(this.window);
    svg.append(clip);
    const paths = series.map((s) => this.path(s, times, across, up, logarithmic ? floor : -1));
    const dim = shape("g", { opacity: 0.28 });
    const bright = shape("g", { "clip-path": `url(#${this.id})` });
    series.forEach((s, i) => {
      const look = { d: paths[i], fill: "none", stroke: s.colour, "stroke-width": s.width ?? 2.2, "stroke-linejoin": "round", ...(s.dash ? { "stroke-dasharray": s.dash } : {}) };
      dim.append(shape("path", look));
      bright.append(shape("path", look));
    });
    svg.append(dim, bright);
    if (roomy) this.endLabels(svg, series, up, margin.left + box.width, margin.top + box.height, logarithmic ? floor : -1);
    this.head = shape("line", { y1: margin.top, y2: margin.top + box.height, class: "playhead" });
    this.cross = shape("line", { y1: margin.top, y2: margin.top + box.height, class: "cross", visibility: "hidden" });
    svg.append(this.head, this.cross);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `Chart over time: ${series.map((s) => s.label).join(", ")}`);
    this.host.replaceChildren(svg, this.tip);
    this.setTime(this.time ?? end);
  }

  path(series, times, across, up, floor) {
    let line = "";
    let drawing = false;
    series.values.forEach((value, i) => {
      const alive = value >= floor;
      if (alive) line += `${drawing ? "L" : "M"}${across(times[i]).toFixed(1)} ${up(value).toFixed(1)}`;
      else if (drawing) line += `L${across(times[i]).toFixed(1)} ${up(floor).toFixed(1)}`;
      drawing = alive;
    });
    return line;
  }

  endLabels(svg, series, up, x, bottom, floor) {
    const spots = series
      .map((s) => ({ s, value: s.values[s.values.length - 1] }))
      .filter(({ value }) => value >= Math.max(floor, 0))
      .map(({ s, value }) => ({ s, y: up(value) }))
      .sort((a, b) => a.y - b.y);
    spots.forEach((spot, i) => {
      if (i) spot.y = Math.max(spot.y, spots[i - 1].y + 14);
    });
    for (let i = spots.length - 1; i >= 0; i -= 1) spots[i].y = Math.min(spots[i].y, bottom - 14 * (spots.length - 1 - i));
    for (const { s, y } of spots) {
      svg.append(shape("circle", { cx: x + 7, cy: y, r: 3.4, fill: s.colour }));
      svg.append(shape("text", { x: x + 14, y: y + 4, class: "label" }, s.label));
    }
  }

  setTime(time) {
    this.time = time;
    if (!this.window) return;
    const x = this.scales.across(Math.min(time, this.scales.end));
    this.window.setAttribute("width", x + 0.5);
    this.head.setAttribute("x1", x);
    this.head.setAttribute("x2", x);
  }

  hover(event) {
    if (!this.scales || !this.cross) return;
    const { across, margin, box, end } = this.scales;
    const { times, series } = this.options;
    const left = event ? event.clientX - this.host.getBoundingClientRect().left : -1;
    const inside = left >= margin.left && left <= margin.left + box.width;
    this.tip.hidden = !inside;
    this.cross.setAttribute("visibility", inside ? "visible" : "hidden");
    if (!inside) return;
    const time = (end * (left - margin.left)) / box.width;
    const index = Math.min(times.length - 1, Math.round((time / times[times.length - 1]) * (times.length - 1)));
    const clock = this.options.days ? { factor: 1, unit: "days" } : timeAxis(end);
    this.cross.setAttribute("x1", across(times[index]));
    this.cross.setAttribute("x2", across(times[index]));
    const rows = series.map((s) => {
      const row = element("div");
      const mark = element("i");
      mark.style.background = s.colour;
      row.append(mark, `${s.label}: ${amount(s.values[index])}`);
      return row;
    });
    this.tip.replaceChildren(element("div", `${Number((times[index] * clock.factor).toFixed(1))} ${clock.unit}`), ...rows);
    const wide = this.tip.offsetWidth;
    this.tip.style.left = `${left + 14 + wide > this.host.clientWidth ? Math.max(0, left - wide - 14) : left + 14}px`;
  }
}

export class PhasePlot {
  constructor(host) {
    this.host = host;
    host.classList.add("chart");
    new ResizeObserver(() => this.draw()).observe(host);
  }

  show(options) {
    this.options = options;
    this.draw();
  }

  draw() {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!this.options || width < 60 || height < 60) return;
    const { x, y, floor, colour } = this.options;
    const margin = { left: 34, right: 10, top: 8, bottom: 30 };
    const box = { width: width - margin.left - margin.right, height: height - margin.top - margin.bottom };
    const reach = (values) => {
      const low = Math.floor(Math.log10(Math.max(floor, Math.min(...values))));
      return [low, Math.max(low + 1, Math.ceil(Math.log10(Math.max(...values, floor))))];
    };
    const [[left, right], [bottom, top]] = [reach(x), reach(y)];
    const place = (i) => [
      margin.left + (box.width * (Math.log10(Math.max(x[i], floor)) - left)) / (right - left),
      margin.top + box.height * (1 - (Math.log10(Math.max(y[i], floor)) - bottom) / (top - bottom)),
    ];
    this.points = Array.from(x, (_, i) => place(i));
    const svg = shape("svg", { width, height, viewBox: `0 0 ${width} ${height}`, xmlns: SPACE });
    svg.append(shape("rect", { x: margin.left, y: margin.top, width: box.width, height: box.height, class: "frame" }));
    svg.append(shape("text", { x: margin.left, y: margin.top + box.height + 13 }, power(left)));
    svg.append(shape("text", { x: margin.left + box.width, y: margin.top + box.height + 13, "text-anchor": "end" }, power(right)));
    svg.append(shape("text", { x: margin.left - 4, y: margin.top + box.height, "text-anchor": "end" }, power(bottom)));
    svg.append(shape("text", { x: margin.left - 4, y: margin.top + 9, "text-anchor": "end" }, power(top)));
    svg.append(shape("text", { x: margin.left + box.width / 2, y: height - 3, "text-anchor": "middle" }, "bacteria"));
    const side = shape("text", { transform: `translate(11 ${margin.top + box.height / 2 + 14}) rotate(-90)`, "text-anchor": "middle" }, "phages");
    const line = (d, opacity) => shape("path", { d, fill: "none", stroke: colour, "stroke-width": 1.8, opacity });
    this.trail = line("", 1);
    this.dot = shape("circle", { r: 4.5, fill: "#fff", stroke: colour, "stroke-width": 2 });
    const all = this.points.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`).join("");
    svg.append(side, line(all, 0.28), this.trail, this.dot);
    this.host.replaceChildren(svg);
    this.setShare(this.share ?? 1);
  }

  setShare(share) {
    this.share = share;
    if (!this.points || !this.dot) return;
    const last = Math.round(share * (this.points.length - 1));
    this.trail.setAttribute("d", this.points.slice(0, last + 1).map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`).join(""));
    this.dot.setAttribute("cx", this.points[last][0]);
    this.dot.setAttribute("cy", this.points[last][1]);
  }
}

export function fateLine(host, rows) {
  const total = rows.reduce((sum, row) => sum + row.value, 0) || 1;
  const bar = element("div", undefined, "fate-bar");
  const words = rows.map(({ label, value, colour }) => {
    const share = (100 * value) / total;
    const part = element("i");
    part.style.background = colour;
    part.style.width = `${share}%`;
    bar.append(part);
    const word = swatch(colour, `${label} `);
    word.append(element("b", share === 0 ? "0%" : share < 0.1 ? "< 0.1%" : `${share.toFixed(share < 10 ? 1 : 0)}%`));
    return word;
  });
  host.replaceChildren(bar, ...words);
}
