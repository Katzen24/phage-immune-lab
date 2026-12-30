import { field, phages, viruses } from "./boot.js";
import { KINDS } from "./colours.js";
import { describeRun } from "./explain.js";
import { element } from "./format.js";
import { readTaps } from "./state.js";

const QUALITY = 0.92;
const VALUES_PER_LINE = 3;
const PADDING = 6;
const ORDER = ["susceptible", "infected", "resistant", "rival", "phages", "immune"];
const BODY_ORDER = ["target", "exposed", "shedding", "virus", "defence"];
const SKIN_ORDER = [
  "basal",
  "parabasal",
  "differentiated",
  "surface",
  "infected_basal",
  "infected_parabasal",
  "infected_differentiated",
  "infected_surface",
  "virus",
  "defence",
];
const TALLIES = {
  drop: [["divided", "Divisions so far"], ["lysed", "Burst so far"], ["eaten", "Eaten so far"]],
  culture: [["lysed", "Burst so far"], ["washed", "Washed out so far"]],
  rivals: [["lysed", "Burst so far"], ["washed", "Washed out so far"]],
  infection: [["lysed", "Burst so far"], ["eaten", "Eaten so far"]],
  body: [["caught", "Cells infected so far"], ["died", "Infected cells dead so far"]],
  skin: [["entered", "Cells infected so far"], ["killed", "Infected cells killed so far"], ["sloughed", "Infected cells shed so far"]],
};
const TAPS = { p: "phages", b: "bacteria", w: "white cells" };

export function momentsOf(pane, { three, now, marked }) {
  const wanted = [
    ...(three ? [[0, "Start"], [0.5, "Middle"], [1, "End"]] : []),
    ...(marked ? pane.marks.map((share) => [share, "Marked moment"]) : []),
    ...(now ? [[pane.share, "This moment"]] : []),
  ];
  const found = [];
  for (const [share, title] of wanted) {
    if (!found.some((moment) => Math.abs(moment.share - share) < 1e-3)) found.push({ share, title, clock: pane.clockAt(share) });
  }
  return found.sort((a, b) => a.share - b.share);
}

const ownText = (node) => [...node.childNodes].filter((child) => child.nodeType === Node.TEXT_NODE).map((child) => child.data.trim()).join("");

const readable = (value) => (value >= 1e5 || (value > 0 && value < 1e-3) ? value.toExponential().replace("e+", "e") : String(value));

function settingOf(node, state) {
  if (node.matches(".slider")) {
    const [group, key] = node.dataset.slide.split(".");
    return [node.querySelector("label").textContent, readable(state[group][key])];
  }
  const [group, key] = node.dataset.bind.split(".");
  const value = state[group][key];
  if (node.matches("select")) return [ownText(node.parentElement), node.querySelector(`option[value="${value}"]`).textContent];
  if (node.matches(".segmented")) return [node.getAttribute("aria-label"), node.querySelector(`[data-value="${value}"]`).textContent];
  return [node.parentElement.textContent.trim(), value ? "Yes" : "No"];
}

function settingsOf(state) {
  const groups = [];
  for (const node of document.querySelectorAll(`section[data-for="${state.mode}"] :is(h2, .more > summary, .slider, [data-bind])`)) {
    if (node.matches("h2, summary")) groups.push({ name: node.textContent, rows: [], hidden: Boolean(node.closest("[hidden]")) });
    else if (!node.closest("[hidden]")) groups.at(-1).rows.push(settingOf(node, state));
  }
  if (state.mode === "drop" && state.drop.phages > 0) {
    groups.push({ name: "Phages at the start", rows: [["Phages in the drop before the first minute", readable(state.drop.phages)]] });
  }
  if (state.mode === "drop") {
    const rows = readTaps(state.drop.taps).map(({ kind, minute, x, y, count }) => [`Minute ${minute}, at ${x} and ${y} µm`, `${count} ${TAPS[kind]}`]);
    groups.push({ name: "Added by hand", rows });
  }
  return groups.filter(({ rows, hidden }) => rows.length && !hidden).map(({ name, rows }) => ({ name, rows }));
}

async function drawMaths(tex) {
  const host = element("div", undefined, "paper-maths");
  document.body.append(host);
  window.katex.render(tex, host, { displayMode: false, throwOnError: false, output: "html" });
  for (const node of host.querySelectorAll(".katex")) node.style.fontSize = "1em";
  await document.fonts.ready;
  const frame = host.getBoundingClientRect();
  const canvas = element("canvas");
  Object.assign(canvas, { width: Math.ceil(frame.width) + 2 * PADDING, height: Math.ceil(frame.height) + 2 * PADDING });
  const pen = canvas.getContext("2d");
  pen.fillStyle = "#ffffff";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.fillStyle = "#1b2433";
  const place = (box) => [box.left - frame.left + PADDING, box.top - frame.top + PADDING];
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const look = getComputedStyle(node.parentElement);
    pen.font = `${look.fontStyle} ${look.fontWeight} ${look.fontSize} ${look.fontFamily}`;
    for (let i = 0; i < node.length; i += 1) {
      if (/[\s\u200b]/.test(node.data[i])) continue;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const [left, top] = place(range.getBoundingClientRect());
      pen.fillText(node.data[i], left, top + pen.measureText(node.data[i]).fontBoundingBoxAscent);
    }
  }
  for (const line of host.querySelectorAll(".frac-line")) {
    const box = line.getBoundingClientRect();
    const [left, top] = place(box);
    pen.fillRect(left, top, box.width, Math.max(1.6, box.height));
  }
  host.remove();
  return canvas.toDataURL("image/png");
}

const inDisplay = (tex) => `\\displaystyle ${tex}`;

async function loadMathsFonts() {
  await Promise.all([...document.fonts].filter((font) => font.family.includes("KaTeX_")).map((font) => font.load()));
}

export async function reportOrder(pane, wanted, address) {
  const { state, result, mode } = pane;
  const { arrays, meta } = result;
  const { equations, values, ...told } = describeRun(pane);
  await loadMathsFonts();
  const lines = [];
  for (let i = 0; i < values.length; i += VALUES_PER_LINE) lines.push(values.slice(i, i + VALUES_PER_LINE).join("\\qquad "));
  const pictures = [];
  for (const tex of [...equations.map(inDisplay), ...lines]) pictures.push(await drawMaths(tex));
  const present = (names) => names.filter((name) => arrays[name]?.some((value) => value > 0));
  const entry = (name) => ({ name, colour: KINDS[name].colour, label: mode === "rivals" && name === "susceptible" ? "First species" : KINDS[name].name });
  const skin = mode === "body" && (viruses[state.body.virus] ?? {}).kind === "skin";
  const counts = present(mode === "body" ? (skin ? SKIN_ORDER : BODY_ORDER) : ORDER.filter((name) => !(mode === "culture" && name === "immune"))).map(entry);
  const drawn = mode === "drop" ? [{ name: "total", colour: "#1b2433", label: "All bacteria" }, ...present(["infected", "resistant", "rival"]).map(entry)] : counts;
  const thinned = mode === "drop" && meta.thinning > 1 ? ` Only 1 phage in ${meta.thinning} is drawn.` : "";
  return {
    link: address.split("#")[1] ?? "",
    address,
    unit: { drop: "bacteria in the drop", infection: "per gram of lung", body: `cells, and virus in ${viruses[state.body.virus]?.virus_unit ?? "its own unit"}` }[mode] ?? "per mL",
    caption: mode === "drop" ? `Each picture is the whole drop, ${field.width} by ${field.height} µm and ${field.depth} µm deep, closed by walls on the four sides. The violet background is the food. Phages are drawn larger than they are.${thinned}` : pane.captionText(),
    moments: momentsOf(pane, wanted).map((moment) => ({ ...moment, picture: pane.still(moment.share).toDataURL("image/jpeg", QUALITY) })),
    curve: drawn,
    counts,
    tallies: TALLIES[skin ? "skin" : mode].filter(([name]) => present([name]).length).map(([name, label]) => ({ name, label, colour: "#5c6980" })),
    settings: settingsOf(state),
    run: { ...told, equations: pictures, sources: [...told.sources, ...phageSource(state)] },
  };
}

function phageSource(state) {
  const chosen = phages[state[state.mode].phage];
  return chosen ? [`${chosen.name} on ${chosen.host}: ${chosen.source}`] : [];
}
