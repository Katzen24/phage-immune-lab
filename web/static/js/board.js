import { boot } from "./boot.js";
import { KINDS } from "./colours.js";
import { amount, element, swatch, whole } from "./format.js";
import { fill } from "./text.js";

const WINDOW = 5;
const COUNTERS = [["susceptible", "Healthy bacteria"], ["infected", "Infected bacteria"], ["resistant", "Resistant bacteria"], ["rival", "Rival bacteria"], ["phages", "Free phages"], ["immune", "White cells"]];
const TALLIES = [["divided", "Divisions"], ["lysed", "Burst by phages"], ["eaten", "Eaten by white cells"]];
const DRAWING = "The inside is a drawing with measured sizes and times, not a calculation. The sources are in Info.";

const some = (count, one, many) => `${whole(count)} ${count === 1 ? one : many}`;

function happening({ lysed, eaten, attached, divided }, burst) {
  const parts = [];
  if (attached) parts.push(`${some(attached, "phage", "phages")} attached to a bacterium`);
  if (lysed) parts.push(`${some(lysed, "bacterium", "bacteria")} burst and freed about ${whole(lysed * burst)} phages`);
  if (eaten) parts.push(`white cells ate ${whole(eaten)}`);
  if (divided) parts.push(`${some(divided, "bacterium", "bacteria")} divided`);
  const text = parts.join("; ");
  return text ? `${text[0].toUpperCase()}${text.slice(1)}.` : "Nothing new.";
}

function closeUp(seen) {
  if (!seen) return "Move it over a bacterium, a phage or a white cell.";
  if (seen.kind === "susceptible") return fill("Healthy bacterium, {n} µm long. The pale threads are its DNA and the dots are ribosomes.", { n: seen.length.toFixed(1) });
  if (seen.kind === "resistant") return "Resistant bacterium. The phages find nothing to hold on to.";
  if (seen.kind === "rival") return "Rival bacterium. It eats the same food, and these phages cannot infect it.";
  if (seen.kind === "immune") return fill("White cell, a neutrophil. It has eaten {n} so far.", { n: whole(seen.eaten) });
  if (seen.kind === "phages") return "Free phage, 0.2 µm long. It drifts until it touches a bacterium.";
  const inside = seen.inside ? fill("About {n} new phages are ready inside.", { n: whole(seen.inside) }) : "No new phage is finished yet.";
  return fill("Infected, {n}% of the way to bursting. {inside}", { n: Math.round(100 * seen.progress), inside });
}

export class Board {
  constructor() {
    this.host = element("div", undefined, "board");
    this.texts = new Map();
  }

  write(node, text) {
    if (this.texts.get(node) === text) return;
    this.texts.set(node, text);
    node.textContent = text;
  }

  build({ arrays }) {
    this.texts.clear();
    const table = (rows, className) => {
      const list = element("dl", undefined, className);
      const cells = rows.map(([name, label]) => {
        const value = element("dd");
        const head = element("dt");
        head.append(KINDS[name] ? swatch(KINDS[name].colour, label) : label);
        list.append(head, value);
        return [name, value];
      });
      return [list, cells];
    };
    const present = COUNTERS.filter(([name]) => name === "susceptible" || arrays[name].some((value) => value > 0));
    const [now, counters] = table(present, "now");
    const [past, tallies] = table(TALLIES, "past");
    this.cells = [...counters, ...tallies];
    const parts = [now];
    this.food = null;
    if (arrays.food.length) {
      this.food = { bar: element("i"), share: element("b"), note: element("small") };
      const box = element("div", undefined, "food");
      const line = element("div");
      const gauge = element("div", undefined, "gauge");
      gauge.append(this.food.bar);
      line.append(swatch("#7e68e2", "Food left"), this.food.share);
      box.append(line, gauge, this.food.note);
      parts.push(box);
    }
    this.news = element("p");
    const news = element("div", undefined, "news");
    news.append(element("h3", `The last ${WINDOW} minutes`), this.news);
    this.close = element("p");
    this.closeBox = element("div", undefined, "close-up");
    this.closeBox.append(element("h3", "Under the magnifier"), this.close, element("small", DRAWING));
    parts.push(element("h3", "Since the start"), past, news, this.closeBox);
    this.host.replaceChildren(...parts);
  }

  show(pane, count) {
    const { arrays } = pane.result;
    for (const [name, node] of this.cells) this.write(node, whole(count(name)));
    if (this.food) {
      const left = count("food");
      const share = arrays.food[0] ? (100 * left) / arrays.food[0] : 0;
      this.write(this.food.share, share > 0 && share < 1 ? "< 1%" : `${Math.round(share)}%`);
      this.food.bar.style.width = `${share}%`;
      this.write(this.food.note, left > 0 ? `${amount(left)} µg/mL of glucose` : "Nobody can divide any more.");
    }
    const minute = 60 * pane.share * pane.hours;
    const back = Math.max(0, pane.share - WINDOW / 60 / pane.hours);
    const divided = Math.round(count("divided") - count("divided", back));
    this.write(this.news, happening({ ...pane.film.tally(minute - WINDOW, minute), divided }, pane.film.burst));
  }

  look(film) {
    this.closeBox.hidden = !film.lensOn;
    if (film.lensOn) this.write(this.close, closeUp(film.seen));
  }
}

export function planOf({ bacteria, rival, resistant, phages, delay, cells, limit, room, minutes }) {
  const rows = [some(bacteria, "bacterium", "bacteria")];
  if (rival) rows.push(`${some(rival, "rival bacterium", "rival bacteria")} eating the same food`);
  if (resistant) rows.push(`${some(resistant, "resistant bacterium", "resistant bacteria")}`);
  rows.push(phages ? `${some(phages, "phage", "phages")}, added at minute ${delay}` : "No phages");
  rows.push(cells ? some(cells, "white cell", "white cells") : "No white cells");
  rows.push(limit === "food" ? `Food for ${room} divisions, ${amount(room / (boot.food.yield * boot.food.volume))} µg/mL of glucose` : `Room for ${room} bacteria`);
  rows.push(`${minutes} minutes`);
  return rows;
}
