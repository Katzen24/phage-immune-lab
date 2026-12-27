import { getJson, latestOnly } from "./api.js";
import { shape } from "./chart.js";
import { OUTCOMES } from "./colours.js";
import { amount, duration, element, swatch } from "./format.js";
import { viewParams } from "./state.js";

const NAMES = {
  glucose: "sugar supplied, µg/mL",
  flow: "flow, volumes per hour",
  start: "hours until the first dose",
  defence: "defence, %",
};

export class OutcomeMap {
  constructor(host, legend, onPick) {
    Object.assign(this, { host, legend, onPick, run: latestOnly() });
    host.classList.add("chart", "map");
    this.tip = element("div", undefined, "tip");
    this.tip.hidden = true;
    new ResizeObserver(() => this.draw()).observe(host);
  }

  async load(state) {
    const wanted = structuredClone(state);
    const params = viewParams(state, { look: false });
    const moving = state.mode === "infection" ? ["start", "defence"] : ["glucose", "flow"];
    moving.forEach((key) => delete params[key]);
    const key = JSON.stringify(params);
    if (this.key !== key) {
      const map = await this.run((signal) => getJson("api/map", params, signal));
      if (!map) return;
      Object.assign(this, { map, key });
    }
    this.state = wanted;
    this.draw();
  }

  draw() {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!this.map || width < 80 || height < 60) return;
    const { across, up, codes, times, outcomes, x: xName, y: yName } = this.map;
    const margin = { left: 40, right: 6, top: 6, bottom: 32 };
    const cell = { width: (width - margin.left - margin.right) / across.length, height: (height - margin.top - margin.bottom) / up.length };
    const svg = shape("svg", { width, height, viewBox: `0 0 ${width} ${height}`, xmlns: "http://www.w3.org/2000/svg" });
    const bottom = height - margin.bottom;
    codes.forEach((code, i) => {
      const [column, row] = [i % across.length, Math.floor(i / across.length)];
      svg.append(
        shape("rect", {
          x: margin.left + column * cell.width,
          y: bottom - (row + 1) * cell.height,
          width: cell.width + 0.6,
          height: cell.height + 0.6,
          fill: OUTCOMES[outcomes[code]].colour,
          "shape-rendering": "crispEdges",
        }),
      );
    });
    const logarithmic = xName === "glucose";
    const spot = (value, list, log) => {
      const [first, last] = [list[0], list[list.length - 1]];
      const share = log ? Math.log(Math.max(value, first) / first) / Math.log(last / first) : (value - first) / (last - first);
      return (Math.min(1, Math.max(0, share)) * (list.length - 1) + 0.5) / list.length;
    };
    const wide = cell.width * across.length;
    for (const value of logarithmic ? [0.03, 0.1, 0.3, 1] : [0, 12, 24, 36, 48, 60, 72]) {
      const x = margin.left + wide * spot(value, across, logarithmic);
      svg.append(shape("text", { x, y: bottom + 13, "text-anchor": "middle" }, String(value)));
    }
    for (const value of yName === "flow" ? [0.2, 0.4, 0.6] : [0, 50, 100]) {
      svg.append(shape("text", { x: margin.left - 5, y: bottom - cell.height * up.length * spot(value, up, false) + 4, "text-anchor": "end" }, String(value)));
    }
    svg.append(shape("text", { x: margin.left + wide / 2, y: height - 4, "text-anchor": "middle" }, NAMES[xName]));
    svg.append(shape("text", { transform: `translate(10 ${margin.top + (cell.height * up.length) / 2}) rotate(-90)`, "text-anchor": "middle" }, NAMES[yName]));
    const own = this.state[this.state.mode];
    const marker = { cx: margin.left + wide * spot(own[xName], across, logarithmic), cy: bottom - cell.height * up.length * spot(own[yName], up, false) };
    svg.append(shape("circle", { ...marker, r: 6, fill: "none", stroke: "#000", "stroke-width": 4 }), shape("circle", { ...marker, r: 6, fill: "none", stroke: "#fff", "stroke-width": 2 }));
    const at = (event) => {
      const box = this.host.getBoundingClientRect();
      const column = Math.floor((event.clientX - box.left - margin.left) / cell.width);
      const row = Math.floor((bottom - (event.clientY - box.top)) / cell.height);
      return column >= 0 && column < across.length && row >= 0 && row < up.length ? [column, row] : null;
    };
    svg.addEventListener("click", (event) => {
      const found = at(event);
      if (found) this.onPick({ [xName]: Number(across[found[0]].toPrecision(3)), [yName]: Number(up[found[1]].toPrecision(3)) });
    });
    svg.addEventListener("pointermove", (event) => {
      const found = at(event);
      this.tip.hidden = !found;
      if (!found) return;
      const i = found[1] * across.length + found[0];
      const name = OUTCOMES[outcomes[codes[i]]].name;
      const when = times[i] >= 0 ? ` (${duration(times[i])})` : "";
      this.tip.replaceChildren(element("div", name + when), element("div", `${NAMES[xName]}: ${amount(across[found[0]])}`), element("div", `${NAMES[yName]}: ${amount(up[found[1]])}`));
    });
    svg.addEventListener("pointerleave", () => (this.tip.hidden = true));
    this.host.replaceChildren(svg, this.tip);
    const shown = [...new Set(codes)].map((code) => OUTCOMES[outcomes[code]]);
    this.legend.replaceChildren(...shown.map(({ colour, name }) => swatch(colour, name)));
  }
}
