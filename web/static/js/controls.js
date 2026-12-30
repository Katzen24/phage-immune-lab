import { boot, examples, phages, viruses } from "./boot.js";
import { amount, duration, element } from "./format.js";
import { fill } from "./text.js";

const byId = (id) => document.getElementById(id);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const STEPS = 400;
const LOOK_ONLY = new Set(["speed", "scale", "theory"]);
const same = (a, b) => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) <= 1e-3 * Math.abs(b) : a === b);
const moved = (values, own) => Object.entries(values ?? {}).filter(([key, value]) => !same(own[key], value)).map(([key]) => key);

function logarithmic(low, high, zero) {
  const span = Math.log(high / low);
  return {
    toSlider: (value) => (value <= 0 ? 0 : clamp((STEPS * Math.log(value / low)) / span, zero ? 1 : 0, STEPS)),
    toValue: (place) => (zero && place <= 0 ? 0 : Number((low * Math.exp((span * place) / STEPS)).toPrecision(2))),
  };
}

export class Controls {
  constructor({ getState, getMeta, edit, relook, openLink }) {
    Object.assign(this, { getState, getMeta, edit, relook });
    this.sliders = [...document.querySelectorAll(".slider")].map((node) => this.slider(node));
    this.bind();
    this.fillExamples(openLink);
  }

  slider(node) {
    const [group, key] = node.dataset.slide.split(".");
    const range = node.querySelector('input[type="range"]');
    const box = node.querySelector('input[type="text"]');
    const low = Number(node.dataset.low);
    const high = Number(node.dataset.high);
    const curve = node.dataset.log === "true" ? logarithmic(low, high, node.dataset.zero === "true") : null;
    Object.assign(range, curve ? { min: 0, max: STEPS, step: 1 } : { min: low, max: high, step: node.dataset.step || 1 });
    const send = (value) => this.edit((state) => (state[group][key] = value));
    range.addEventListener("input", () => send(curve ? curve.toValue(range.valueAsNumber) : range.valueAsNumber));
    const typed = () => {
      const value = Number(box.value.trim().replace(",", "."));
      if (box.value.trim() !== "" && Number.isFinite(value)) send(value);
      else this.sync();
    };
    box.addEventListener("change", typed);
    return { group, key, hint: node.querySelector(".hint"), show: (value) => {
      range.value = curve ? curve.toSlider(value) : value;
      if (document.activeElement !== box) box.value = value !== 0 && (Math.abs(value) >= 1e5 || Math.abs(value) < 1e-3) ? value.toExponential().replace("e+", "e") : String(value);
    } };
  }

  bind() {
    this.bound = [...document.querySelectorAll("[data-bind]")].map((node) => {
      const [group, key] = node.dataset.bind.split(".");
      const set = (value) => {
        if (LOOK_ONLY.has(key)) this.relook((state) => (state[group][key] = value));
        else {
          this.edit((state) => {
            state[group][key] = value;
            if (key === "virus") Object.assign(state.body, viruses[value]?.values ?? {});
            if (key === "phage" && value !== "custom") Object.assign(state[group], phages[value]?.values ?? {});
          });
        }
      };
      if (node.matches(".segmented")) {
        node.addEventListener("click", (event) => {
          const button = event.target.closest("button");
          if (button) set(button.dataset.value);
        });
      } else if (node.type === "checkbox") node.addEventListener("change", () => set(node.checked));
      else node.addEventListener("change", () => set(node.value));
      return { node, group, key };
    });
  }

  fillExamples(openLink) {
    for (const { id, title, note, link } of examples) {
      const button = element("button", undefined, "example");
      button.type = "button";
      button.title = note;
      button.dataset.link = link;
      const picture = element("img");
      picture.src = `api/examples/${id}.png`;
      picture.alt = "";
      picture.loading = "lazy";
      picture.width = 112;
      picture.height = 70;
      button.append(picture, element("span", title));
      button.addEventListener("click", () => openLink(link));
      document.querySelector(`.examples[data-mode="${new URLSearchParams(link).get("mode")}"]`).append(button);
    }
  }

  sync() {
    const state = this.getState();
    for (const { group, key, show } of this.sliders) show(state[group][key]);
    for (const { node, group, key } of this.bound) {
      const value = state[group][key];
      if (node.matches(".segmented")) {
        for (const button of node.children) button.setAttribute("aria-pressed", button.dataset.value === value);
      } else if (node.type === "checkbox") node.checked = value;
      else node.value = value;
    }
    for (const node of document.querySelectorAll("[data-when]")) {
      const [path, wanted] = node.dataset.when.split(">");
      const [group, key] = path.split(".");
      node.hidden = !(state[group][key] > Number(wanted));
    }
    byId("undo-tap").disabled = byId("clear-taps").disabled = !state.drop.taps;
    const kind = viruses[state.body.virus]?.kind ?? "airway";
    for (const node of document.querySelectorAll("[data-virus-kind]")) node.hidden = !node.dataset.virusKind.split(" ").includes(kind);
    this.virusFacts(state);
    this.phageFacts(state);
    this.hints(state);
  }

  phageFacts(state) {
    const own = state[state.mode];
    const chosen = own.phage;
    if (chosen === undefined) return;
    const entry = phages[chosen] ?? {};
    const changed = moved(entry.values, own);
    const key = `${state.mode}:${chosen}:${changed.join()}`;
    const hosts = document.querySelectorAll(`section[data-for="${state.mode}"] .phage-facts`);
    for (const host of hosts) {
      if (host.dataset.phage === key) continue;
      host.dataset.phage = key;
      if (chosen === "custom") {
        host.replaceChildren(element("p", "The numbers below are typical values you can change freely. Pick a phage above to load the ones measured for it."));
        continue;
      }
      const where = element("p");
      where.append(element("b", `Host: `), entry.host ?? "");
      const source = element("p");
      source.append(element("b", `Source: `), entry.source ?? "");
      const link = element("a", entry.link ?? "");
      link.href = entry.link ?? "#";
      link.target = "_blank";
      link.rel = "noreferrer";
      const gaps = element("ul");
      gaps.append(...(entry.gaps ?? []).map((gap) => element("li", gap)));
      const parts = [where, source, link];
      if (changed.length) parts.push(element("p", fill("You changed {n} of the measured numbers. They are no longer the ones in the paper.", { n: changed.length }), "banner"));
      parts.push(element("p", "What is missing or uncertain:"), gaps);
      host.replaceChildren(...parts);
    }
  }

  virusFacts(state) {
    const host = byId("virus-facts");
    const chosen = state.body.virus;
    const entry = viruses[chosen] ?? {};
    const changed = moved(entry.values, state.body);
    const key = `${chosen}:${changed.join()}`;
    if (!host || host.dataset.virus === key) return;
    host.dataset.virus = key;
    const paper = (href, text) => {
      const link = element("a", text);
      link.href = href ?? "#";
      link.target = "_blank";
      link.rel = "noreferrer";
      return link;
    };
    const line = (label, text) => {
      const node = element("p");
      node.append(element("b", `${label}: `), text ?? "");
      return node;
    };
    const stages = element("ol", undefined, "stages");
    for (const stage of entry.stages ?? []) {
      const item = element("li");
      item.append(element("b", stage.title ?? ""), element("span", stage.note ?? ""), element("small", stage.source ?? ""));
      stages.append(item);
    }
    const gaps = element("ul");
    gaps.append(...(entry.gaps ?? []).map((gap) => element("li", gap)));
    const parts = [
      element("p", "Educational model of a published fit. It cannot be used for any medical decision.", "banner"),
      line("Where it lives", entry.home),
      line("The door it uses", entry.door),
      line("How fast", entry.speed),
      element("p", "How it infects a cell, step by step:"),
      stages,
      element("p", entry.note ?? ""),
      line("Source", entry.source),
      paper(entry.link, entry.link ?? ""),
    ];
    if ((entry.reading ?? []).length) {
      const more = element("ul");
      for (const { title, link } of entry.reading) {
        const item = element("li");
        item.append(paper(link, title));
        more.append(item);
      }
      parts.push(element("p", "Also used here:"), more);
    }
    if (changed.length) parts.push(element("p", fill("You changed {n} of the published numbers. They are no longer the ones in the paper.", { n: changed.length }), "banner"));
    parts.push(element("p", "What is missing or uncertain:"), gaps);
    host.replaceChildren(...parts);
  }

  hints(state) {
    const { drop, culture, rivals, body, infection } = state;
    const texts = {
      "drop.cells": drop.cells ? "As crowded as badly inflamed tissue." : "None: like a test tube.",
      "drop.stick": this.meeting(drop.stick, drop.bacteria / 1.4e-7),
      "drop.rival": drop.rival ? "They eat the same food. The phages ignore them." : "None: only one species.",
      "drop.rival_doubling": "A choice, not a measurement.",
      "drop.room": drop.limit === "food" ? fill("{n} µg/mL of glucose. Laboratory media have 2,000 to 4,000.", { n: amount(drop.room / (boot.food.yield * boot.food.volume)) }) : "They slow down as they fill it, whatever they eat.",
      "drop.mutation": drop.mutation ? "Real mutants are about one in 40 million divisions." : "No mutants appear.",
      "culture.flow": culture.flow ? fill("The whole content is replaced every {time}.", { time: duration(1 / culture.flow) }) : "Closed: nothing enters or leaves.",
      "culture.glucose": fill("Feeds at most {n} bacteria per mL.", { n: amount(culture.glucose * culture.yield) }),
      "culture.stick": this.meeting(culture.stick, culture.bacteria),
      "culture.mutation": this.mutants(culture.mutation),
      "infection.defence": "100% is a healthy mouse. Below about 38%, white cells can never win alone.",
      "infection.bacteria": "The published experiment uses 7.4e7.",
      "infection.phages": infection.phages ? fill("{n} phages for each bacterium at the start.", { n: amount(infection.phages / infection.bacteria) }) : "No treatment.",
      "infection.mutation": this.mutants(infection.mutation),
      "infection.latency": infection.latency ? "" : "0 is the published model: bacteria burst at once.",
      "rivals.flow": rivals.flow ? fill("The whole content is replaced every {time}.", { time: duration(1 / rivals.flow) }) : "Closed: nothing enters or leaves.",
      "rivals.glucose": fill("Feeds at most {n} bacteria per mL.", { n: amount(rivals.glucose * rivals.yield) }),
      "rivals.half": this.floor(rivals.doubling, rivals.half, rivals.flow),
      "rivals.rival_half": this.floor(rivals.rival_doubling, rivals.rival_half, rivals.flow),
      "rivals.phages": rivals.phages ? "They only attach to the first species." : "No phages.",
      "rivals.toxin": rivals.toxin ? "No measured value: this is a dial, not a number from a paper." : "None.",
      "rivals.toxin_back": rivals.toxin_back ? "No measured value: this is a dial, not a number from a paper." : "None.",
      "body.blocks": body.blocks ? "" : "No treatment.",
      "body.eclipse": body.eclipse ? "" : "0 means a cell sheds virus the moment it is infected.",
      "body.supply": body.supply ? "" : "No new cells arrive: the infection ends when it runs out of them.",
      "body.days": fill("{n} days of illness.", { n: body.days }),
      "body.seeded": body.seeded ? "" : "None: the patch only starts if virions land on it.",
      "body.virions": body.virions ? "" : "None landing: the patch only starts from cells already infected.",
      "body.basal": fill("About {n} cells in the whole patch once the layers are full.", { n: amount(this.layers(body)) }),
      "body.killing": body.killing ? "" : "0 means nothing kills infected cells: the infection never ends.",
      "body.immune_growth": body.immune_growth ? "" : "The defence never grows: it stays at its first value.",
      "body.guards": body.guards ? "" : "The defence starts from nothing and has to build up.",
      "body.burst": fill("One shed surface cell frees {n} virions.", { n: amount(body.burst) }),
      "body.mucus": fill("Half of the free virions are gone every {time}.", { time: duration((24 * Math.LN2) / body.mucus) }),
      "body.reach": "Published as a calibrated rate, not measured in a patient.",
      "body.upper_growth": body.upper_growth ? "Healthy upper cells never divide: only infected ones do." : "The upper layers stop dividing, as healthy skin does.",
      "body.parabasal_bias": "Negative: a dividing cell in that layer tends to send its children upwards.",
      "body.surface_loss": fill("A surface cell lasts about {time}.", { time: duration(24 / body.surface_loss) }),
      "body.migration": fill("A cell takes about {time} to climb one layer.", { time: duration(24 / body.migration) }),
    };
    document.querySelector('label[for="drop-room"]').textContent = drop.limit === "food" ? "Enough for this many divisions" : "Room for this many bacteria";
    for (const { group, key, hint } of this.sliders) hint.textContent = texts[`${group}.${key}`] ?? "";
  }

  layers(body) {
    const loss = -body.parabasal_growth * body.parabasal_bias;
    const parabasal = loss > 0 ? (body.basal_growth * body.basal) / loss : 0;
    const differentiated = body.migration > 0 ? (body.parabasal_growth * (1 - body.parabasal_bias) * parabasal) / body.migration : 0;
    const surface = body.surface_loss > 0 ? (body.migration * differentiated) / body.surface_loss : 0;
    return body.basal + parabasal + differentiated + surface;
  }

  floor(doubling, half, flow) {
    const speed = (60 * Math.log(2)) / doubling;
    if (!flow) return "Without flow, the floor only matters while the sugar lasts.";
    if (speed <= flow) return "Washed out: it cannot divide as fast as the flow.";
    return fill("It grazes the sugar down to {n} µg/mL.", { n: amount((half * flow) / (speed - flow)) });
  }

  meeting(stick, density) {
    if (!stick || !density) return "At 0 the phages never attach.";
    return fill("At the starting crowd, a phage needs about {time} to find a bacterium.", { time: duration(1 / (stick * 60e-9 * density)) });
  }

  mutants(chance) {
    return chance ? fill("One resistant mutant in {n} divisions.", { n: amount(1 / chance) }) : "No mutants appear.";
  }

  markExample(link) {
    for (const button of document.querySelectorAll(".example")) button.classList.toggle("current", button.dataset.link === link);
  }
}
