import { boot, viruses } from "./boot.js";
import { KINDS } from "./colours.js";
import { amount, duration, element, facts as factsTable, maths, rich, texNumber, whole } from "./format.js";
import { fill } from "./text.js";
import { endingOf, viewTitle } from "./pane.js";

const FIELD_ML = 1.4e-7;
const section = (title, ...content) => {
  const box = element("section");
  box.append(element("h3", title), ...content);
  return box;
};
const last = (values) => values[values.length - 1];
const highest = (values) => values.reduce((a, b) => Math.max(a, b), 0);

function ending(pane) {
  const { meta } = pane.result;
  if (pane.mode === "rivals") return endingOf(pane.mode, pane.result).name;
  if (meta.sterile_at !== null) return fill("Bacteria gone after {time}", { time: duration(meta.sterile_at) });
  return endingOf(pane.mode, pane.result).name;
}

function dropStory(own, { meta, arrays }) {
  const story = [];
  const alive = last(arrays.susceptible) + last(arrays.infected) + last(arrays.resistant) + last(arrays.rival);
  if (own.phages) {
    story.push(fill("Each phage drifts until it touches a bacterium. The bacterium turns orange, builds copies of the phage for about {time} and bursts, releasing {n} more.", { time: duration(own.latency / 60), n: own.burst }));
  }
  if (own.cells) {
    story.push("The green cells are neutrophils, the white blood cells that arrive first. They crawl towards bacteria and swallow them one at a time.");
  }
  if (!own.phages && !own.cells) story.push(own.limit === "food" ? "Nobody attacks the bacteria. They divide until the food is gone." : "Nobody attacks the bacteria. They divide until the drop is full.");
  if (own.limit === "food") {
    const empty = arrays.food.findIndex((value) => value <= 0);
    story.push(empty >= 0
      ? fill("The violet background is the food. Every division spends some of it and it never comes back: here it ran out after {time}.", { time: duration(arrays.time[empty]) })
      : fill("The violet background is the food. Every division spends some of it and it never comes back: {n}% was left at the end.", { n: Math.round((100 * last(arrays.food)) / arrays.food[0]) }));
    story.push("Sugar spreads so fast that it is almost even everywhere. The darker patches show where bacteria are eating, with the contrast raised so that you can see them.");
  }
  if (own.rival) story.push(fill("The green bacteria are another species that eats the same food. {s} of the first species and {r} of the rival are alive at the end.", { s: whole(last(arrays.susceptible) + last(arrays.infected) + last(arrays.resistant)), r: whole(last(arrays.rival)) }));
  if (meta.sterile_at !== null && last(arrays.lysed) + last(arrays.eaten) > 0) {
    const numbers = { lysed: whole(last(arrays.lysed)), eaten: whole(last(arrays.eaten)), time: duration(meta.sterile_at) };
    if (!own.cells) story.push(fill("In this run phages burst {lysed} bacteria. The last one was gone after {time}.", numbers));
    else if (!own.phages) story.push(fill("In this run white cells ate {eaten} bacteria. The last one was gone after {time}.", numbers));
    else story.push(fill("In this run phages burst {lysed} bacteria and white cells ate {eaten}. The last one was gone after {time}.", numbers));
  } else if (highest(arrays.resistant) > 0 && last(arrays.resistant) > 0) {
    story.push(fill("A resistant mutant appeared. Phages cannot attach to it, so its descendants kept dividing: {n} at the end.", { n: whole(last(arrays.resistant)) }));
  } else {
    story.push(fill("At the end {n} bacteria are still alive.", { n: whole(alive) }));
  }
  if (own.medium === "gel") story.push("In the gel new phages only reach the neighbours, so the hole grows outwards. The equations mix everything perfectly and fall too soon.");
  story.push(fill("With so few actors, luck matters: the same start can end differently. Of 100 repeats, {n} ended without bacteria.", { n: Math.round(100 * meta.sterile_share) }));
  return story;
}

function cultureStory(own, { meta, arrays }) {
  const story = [own.flow
    ? "A chemostat is a flask with a tap. Sugar water drips in, and the same volume flows out with everything in it. Bacteria survive only if they divide faster than they are washed out."
    : "A closed flask: the bacteria get sugar once. They multiply until it runs out."];
  const { proliferation } = meta.thresholds;
  if (own.phages && proliferation) {
    story.push(fill("These phages need at least {n} bacteria per mL to multiply. Above that number they grow, below it they fade away.", { n: amount(proliferation) }));
  }
  const endings = {
    cleared: own.phages ? "The phages multiplied so fast that no bacterium was left." : "The flow carried the bacteria away faster than they could divide.",
    resistant: "Mutants that the phages cannot infect took over. From then on food sets the limit again, not the phages.",
    standoff: "Neither side wins. When bacteria are plentiful the phages grow, and when phages are plentiful the bacteria fall.",
    persistent: "The bacteria stop growing when the food runs out.",
    fading: "The bacteria are close to disappearing.",
  };
  story.push(endings[meta.outcome]);
  if (highest(arrays.phages) > 0 && !own.flow && meta.outcome === "cleared") story.push("The phages stay in the flask, waiting for new bacteria.");
  return story;
}

function infectionStory(own, { meta }) {
  const story = [];
  if (own.defence) story.push(fill("White cells hurry to the lung when bacteria appear, but each can kill only so many per hour. Above {n} bacteria per gram, they lose ground.", { n: amount(meta.thresholds.clearable) }));
  else story.push("This animal has no white cells, as after some cancer treatments.");
  if (own.phages) story.push(fill("Phages arrive after {time}. They multiply where the bacteria are, so the dose grows by itself.", { time: duration(own.start) }));
  const endings = {
    cleared: own.phages ? "The phages pushed the bacteria below that limit, and the white cells finished the rest, including resistant mutants." : "The white cells were enough on their own.",
    resistant: "Phages removed the normal bacteria, but not the resistant ones. Without enough white cells, those take the free space.",
    standoff: "Phages and bacteria are both still there at the end.",
    persistent: own.phages ? "The phages could not multiply fast enough." : "The bacteria had already passed that limit, and the lung fills up.",
    fading: "The bacteria are still falling when the time ends. A longer run would show the finish.",
  };
  story.push(endings[meta.outcome]);
  return story;
}

function rivalsStory(own, { meta }) {
  const story = [own.flow
    ? "Two species, one flask, one food supply. Sugar drips in and everything drips out at the same rate, so each species lives only while it can divide faster than the tap washes it away."
    : "Two species in a closed flask: they divide until the sugar runs out, and nothing is washed away."];
  const { winner, food_left_by_the_first_species_ug_per_ml: first, food_left_by_the_rival_ug_per_ml: rival, flow_where_the_winner_swaps_per_hour: crossing } = {
    winner: meta.thresholds.winner,
    food_left_by_the_first_species_ug_per_ml: meta.thresholds.nutrient_at_rest,
    food_left_by_the_rival_ug_per_ml: meta.thresholds.rival_at_rest,
    flow_where_the_winner_swaps_per_hour: meta.thresholds.crossing_dilution,
  };
  if (own.flow && first !== null && rival !== null) {
    story.push(fill("Each species grazes the sugar down to its own floor: {a} µg/mL for the first, {b} µg/mL for the rival. The one that can live on less takes everything, because it keeps eating where the other starves. That is the R* rule.", { a: amount(first), b: amount(rival) }));
    story.push(winner === "rival" ? "Here the rival has the lower floor, so it wins." : winner === "first" ? "Here the first species has the lower floor, so it wins." : "Here both floors are equal, so nothing separates them.");
  }
  if (crossing) story.push(fill("The two floors swap at a flow of {n} volumes per hour: slower than that, the species that lives on less sugar wins; faster, the one that divides faster wins.", { n: crossing.toFixed(3) }));
  if (own.phages) story.push("Phages attack only the first species. If that is the better competitor, holding it down leaves room for the rival, and both stay: this is the kill-the-winner effect.");
  if (own.toxin || own.toxin_back) story.push("With poisons the start matters: whoever is already crowded poisons the other faster than it can grow.");
  return story;
}

function skinStory(own, { meta }) {
  const facts = viruses[own.virus] ?? {};
  const story = [
    "This is a stratified epithelium: a fixed floor of dividing cells at the bottom, the layer above it, the layers that mature on their way up, and the surface that is shed. It is a teaching model of a published one, not a medical tool.",
    fill("The virus only reaches {home}, through a scratch. It then rides the tissue upwards: nothing is packed into a virion until a cell reaches the surface.", { home: facts.home ?? "" }),
    fill("Infected cells divide faster than healthy ones, {b} times at the bottom and {p} times in the layer above, and the upper layers keep dividing at {u} per day, which healthy upper cells never do. That is what thickens the patch.", { b: own.basal_factor, p: own.parabasal_factor, u: own.upper_growth }),
    fill("A shed surface cell frees {n} virions, and free virions are cleared at {c} per day.", { n: amount(own.burst), c: own.mucus }),
  ];
  story.push(own.killing > 0
    ? "The defence grows on the infected cells at the bottom and kills infected cells in every layer. It is the slowest part of the story: it takes months to build up."
    : "Nothing kills infected cells here, so the patch cannot clear.");
  if (own.blocks > 0) story.push(fill("From day {d}, {n}% of the virions are kept out of the dividing cells. Cells already infected are untouched, which is why the patch takes so long to empty.", { d: own.treat_day, n: own.blocks }));
  story.push(meta.cleared_at !== null
    ? fill("Here the patch cleared on day {n}, about {y} years.", { n: Math.round(meta.cleared_at), y: (meta.cleared_at / 365).toFixed(1) })
    : fill("The patch is still infected at the end: {n}% of the dividing cells carry the virus.", { n: amount(100 * meta.basal_share) }));
  return story;
}

function bodyStory(own, { meta }) {
  const facts = viruses[own.virus] ?? {};
  if (facts.kind === "skin") return skinStory(own, { meta });
  const story = ["This is a within-host model: one patient, the cells a virus can infect, and the virus itself. It is a teaching model of a published fit, not a medical tool.",
    fill("Virus particles infect cells among the {home}. An infected cell sheds virus until it dies, and free virus is cleared all the time.", { home: facts.home ?? "" })];
  if (own.eclipse > 0) story.push(fill("A cell takes about {n} hours between being infected and shedding, the eclipse phase.", { n: own.eclipse }));
  if (meta.spread && Number.isFinite(meta.spread)) {
    story.push(meta.spread > 1
      ? fill("At the start each infected cell leads to about {n} more. Above one, the infection grows.", { n: meta.spread.toFixed(1) })
      : fill("At the start each infected cell leads to about {n} more. Below one, the virus can only fall.", { n: meta.spread.toFixed(2) }));
  }
  if (own.supply === 0) story.push(fill("No new target cells arrive, so the infection ends when it runs out of cells to infect. Only {n}% of them are left here.", { n: amount(100 * meta.target_left) }));
  else story.push("New target cells keep arriving, so the virus can settle at a level instead of running out.");
  if (own.blocks > 0) story.push(fill("From day {d}, {n}% of the virus is blocked. The fall after that is the clearest way to measure how fast virus and infected cells disappear, which is how these rates were first found.", { d: own.treat_day, n: own.blocks }));
  if (own.defence) story.push("The killer cells here are a shape, not a measurement: they grow while infected cells are present and stop at a ceiling.");
  return story;
}

function rivalsFormulas(own) {
  const first = (60 * Math.log(2)) / own.doubling;
  const second = (60 * Math.log(2)) / own.rival_doubling;
  const box = [
    "\\mu_i(N)=\\mu_i\\,\\frac{N}{K_i+N}",
    `\\frac{dS}{dt}=S\\left[\\mu_1(N)-D${own.phages ? "-\\phi P" : ""}${own.toxin_back ? "-\\alpha_2 B" : ""}\\right]`,
    `\\frac{dB}{dt}=B\\left[\\mu_2(N)-D${own.toxin ? "-\\alpha_1 S" : ""}\\right]`,
    "\\frac{dN}{dt}=D(N_0-N)-\\frac{\\mu_1(N)}{Y_1}S-\\frac{\\mu_2(N)}{Y_2}B",
    "R^{*}_i=\\frac{K_i D}{\\mu_i-D}",
  ];
  const values = [
    `\\mu_1=${texNumber(first)}\\,\\mathrm{h^{-1}}`,
    `K_1=${own.half}`,
    `\\mu_2=${texNumber(second)}\\,\\mathrm{h^{-1}}`,
    `K_2=${own.rival_half}`,
    `D=${own.flow}\\,\\mathrm{h^{-1}}`,
    `N_0=${own.glucose}`,
  ];
  const letters = ["$S$ the first species", `$B$ ${KINDS.rival.name.toLowerCase()}`, "$N$ sugar", "$R^{*}$ sugar left at rest"];
  return { equations: box, values, letters: `${letters.join(", ")}.` };
}

function skinFormulas(own) {
  const block = own.blocks > 0 ? "(1-\\varepsilon)" : "";
  const hunt = own.killing > 0 ? "-\\,\\kappa Z" : "";
  const box = [
    `\\frac{dI_b}{dt}=${block}\\rho V\\,(B-I_b)+\\left[f_b\\,\\gamma_b\\,\\theta_b${hunt}\\right]I_b`,
    `\\frac{dI_p}{dt}=f_b\\,\\gamma_b(1-\\theta_b)\\,I_b+\\left[f_p\\,\\gamma_p\\,\\theta_p${hunt}\\right]I_p`,
    `\\frac{dI_d}{dt}=f_p\\,\\gamma_p(1-\\theta_p)\\,I_p+\\left[g\\,\\theta_p-m${hunt}\\right]I_d`,
    `\\frac{dI_s}{dt}=\\left[g(1-\\theta_p)+m\\right]I_d-\\left[s${hunt}\\right]I_s`,
    "\\frac{dV}{dt}=s\\,\\beta\\,I_s-c\\,V",
    ...(own.immune_growth > 0 ? ["\\frac{dZ}{dt}=\\sigma\\,I_b\\,Z"] : []),
  ];
  const values = [
    `B=${texNumber(own.basal)}`,
    `\\rho=${texNumber(own.reach)}`,
    `\\beta=${texNumber(own.burst)}`,
    `c=${own.mucus}\\,\\mathrm{d^{-1}}`,
    `\\gamma_b=${own.basal_growth}\\,\\mathrm{d^{-1}}`,
    `\\gamma_p=${own.parabasal_growth}\\,\\mathrm{d^{-1}}`,
    `g=${own.upper_growth}\\,\\mathrm{d^{-1}}`,
    `f_b=${own.basal_factor}`,
    `f_p=${own.parabasal_factor}`,
    `\\theta_b=0`,
    `\\theta_p=${own.parabasal_bias}`,
    `m=${own.migration}\\,\\mathrm{d^{-1}}`,
    `s=${own.surface_loss}\\,\\mathrm{d^{-1}}`,
  ];
  if (own.killing > 0) values.push(`\\kappa=${texNumber(own.killing)}\\,\\mathrm{d^{-1}}`, `\\sigma=${texNumber(own.immune_growth)}\\,\\mathrm{d^{-1}}`);
  if (own.blocks > 0) values.push(`\\varepsilon=${own.blocks / 100}`);
  const letters = [
    "$I_b$ infected dividing cells at the bottom",
    "$I_p$ infected cells in the layer above",
    "$I_d$ infected cells in the middle layers",
    "$I_s$ infected cells at the surface",
    "$V$ free virions",
    ...(own.killing > 0 ? ["$Z$ the defence"] : []),
  ];
  const tail = "The division bias is negative when a dividing cell sends its children upwards. The healthy layers follow the same equations, with no faster division and no virus-driven division in the upper layers.";
  return { equations: box, values, letters: `${letters.join(", ")}. ${tail}` };
}

function bodyFormulas(own) {
  if ((viruses[own.virus] ?? {}).kind === "skin") return skinFormulas(own);
  const block = own.blocks > 0 && own.blocking === "entry" ? "(1-\\varepsilon)" : "";
  const hold = own.blocks > 0 && own.blocking === "output" ? "(1-\\eta)" : "";
  const box = [`\\frac{dT}{dt}=\\lambda-d\\,T-${block}\\beta T V`];
  if (own.eclipse > 0) {
    box.push(`\\frac{dE}{dt}=${block}\\beta T V-k E`);
    box.push(`\\frac{dI}{dt}=k E-\\delta I${own.defence ? "-m X I" : ""}`);
  } else {
    box.push(`\\frac{dI}{dt}=${block}\\beta T V-\\delta I${own.defence ? "-m X I" : ""}`);
  }
  box.push(`\\frac{dV}{dt}=${hold}p\\,I-c\\,V`);
  box.push("R_0=\\frac{\\beta p T_0}{c\\,\\delta}");
  const values = [
    `\\beta=${texNumber(own.infection)}`,
    `p=${texNumber(own.output)}\\,\\mathrm{d^{-1}}`,
    `c=${own.clearance}\\,\\mathrm{d^{-1}}`,
    `\\delta=${own.death}\\,\\mathrm{d^{-1}}`,
    `T_0=${texNumber(own.target)}`,
  ];
  if (own.eclipse > 0) values.push(`k=${texNumber(24 / own.eclipse)}\\,\\mathrm{d^{-1}}`);
  if (own.supply > 0) values.push(`\\lambda=${texNumber(own.supply)}`, `d=${own.renewal}\\,\\mathrm{d^{-1}}`);
  const letters = ["$T$ cells the virus can infect", ...(own.eclipse > 0 ? ["$E$ infected, not yet shedding"] : []), "$I$ cells shedding virus", "$V$ free virus", ...(own.defence ? ["$X$ killer cells"] : [])];
  return { equations: box, values, letters: `${letters.join(", ")}.` };
}

function formulas(state) {
  const { mode } = state;
  const own = state[mode];
  if (mode === "rivals") return rivalsFormulas(own);
  if (mode === "body") return bodyFormulas(own);
  const growth = (60 * Math.log(2)) / own.doubling;
  const attack = own.stick * 60e-9;
  const names = { S: KINDS.susceptible.name, I: KINDS.infected.name, R: KINDS.resistant.name, P: KINDS.phages.name };
  const fed = mode === "culture" || (mode === "drop" && own.limit === "food");
  const speed = fed ? "\\mu\\,\\frac{N}{K+N}" : "r\\left(1-\\frac{B}{K}\\right)";
  const loss = { drop: own.cells ? "-\\,k(W)" : "", culture: "-\\,D", infection: "-\\,k(W)" }[mode];
  const catching = mode === "infection" && own.crowding ? "\\frac{\\phi P}{1+P/P_C}" : "\\phi P";
  const box = [`\\frac{dS}{dt}=S\\left[${speed}${own.phages ? `-${catching}` : ""}${loss}\\right]`];
  const gained = mode === "infection" && !own.latency ? `(\\beta-1)\\,S\\,${catching}` : `\\beta\\,\\frac{I}{\\tau}-S\\,${catching}`;
  if (own.phages) box.push(`\\frac{dP}{dt}=${gained}-${mode === "culture" ? "(\\omega+D)P" : "\\omega P"}`);
  if (mode === "drop" && own.rival) box.push(fed ? `\\frac{dQ}{dt}=Q\\left[\\mu_Q\\,\\frac{N}{K_Q+N}${own.cells ? loss : ""}\\right]` : `\\frac{dQ}{dt}=Q\\left[r_Q\\left(1-\\frac{B}{K}\\right)${own.cells ? loss : ""}\\right]`);
  if (mode === "drop" && fed) {
    box.push(`\\frac{dN}{dt}=-\\frac{1}{Y}\\left[\\mu\\frac{N}{K+N}S${own.rival ? "+\\mu_Q\\frac{N}{K_Q+N}Q" : ""}\\right]`);
    box.push("D_N\\nabla^2 n(x,y)=\\frac{1}{Y}\\left[u(x,y)-\\bar u\\right]");
  }
  if (mode === "culture") box.push("\\frac{dN}{dt}=D(N_0-N)-\\frac{\\mu}{Y}\\frac{N}{K+N}S");
  else if (mode === "infection" || (mode === "drop" && own.cells)) box.push("k(W)=\\frac{\\varepsilon W}{1+B/K_D}");
  const values = [`${fed ? "\\mu" : "r"}=${texNumber(growth)}\\,\\mathrm{h^{-1}}`];
  if (own.phages) values.push(`\\phi=${texNumber(attack)}\\,\\mathrm{mL\\,h^{-1}}`, `\\beta=${own.burst}`, `\\omega=${own.decay}\\,\\mathrm{h^{-1}}`);
  if (own.phages && own.latency) values.push(`\\tau=${texNumber(own.latency)}\\,\\mathrm{min}`);
  if (mode === "culture") values.push(`D=${own.flow}\\,\\mathrm{h^{-1}}`, `N_0=${own.glucose}`);
  if (mode === "drop" && fed) values.push(`N_0=${texNumber(own.room / (boot.food.yield * boot.food.volume))}\\,\\mathrm{\\mu g\\,mL^{-1}}`, `K=${boot.food.half}`, "Y=5\\times 10^{5}\\,\\mathrm{\\mu g^{-1}}", "D_N=600\\,\\mathrm{\\mu m^2\\,s^{-1}}");
  if (mode === "drop" && own.rival) values.push(`${fed ? "\\mu_Q" : "r_Q"}=${texNumber((60 * Math.log(2)) / own.rival_doubling)}\\,\\mathrm{h^{-1}}`);
  if (mode === "infection") values.push("\\varepsilon=8.2\\times 10^{-8}", "K_D=4.1\\times 10^{7}");
  if (mode === "drop" && own.cells) values.push(`\\varepsilon=${texNumber(own.appetite * 60e-9)}`, "K_D=3.5\\times 10^{7}");
  const letters = [`$S$ ${names.S.toLowerCase()}`, ...(own.phages ? [`$P$ ${names.P.toLowerCase()}`, ...(own.latency ? [`$I$ ${names.I.toLowerCase()}`] : [])] : []), "$B$ all bacteria"];
  if (mode === "culture") letters.splice(-1, 1, "$N$ sugar");
  if (mode === "drop" && fed) letters.push("$N$ food", "$n$ how much the food differs from place to place", "$u$ growth at that place");
  if (mode === "drop" && own.rival) letters.push("$Q$ rival bacteria");
  if (mode === "infection" || own.cells) letters.push(`$W$ ${KINDS.immune.name.toLowerCase()}`);
  return { equations: box, values, letters: `${letters.join(", ")}.` };
}

function skinNumbers(pane) {
  const { meta, arrays } = pane.result;
  const own = pane.state.body;
  const facts = viruses[own.virus] ?? {};
  const sick = ["infected_basal", "infected_parabasal", "infected_differentiated", "infected_surface"];
  const now = (name) => last(arrays[name]);
  const list = [
    ["Most virions", amount(meta.peak), facts.virus_unit ?? ""],
    ["Day of the peak", Math.round(meta.peak_day)],
    ["Virions made at the busiest day", amount(meta.virions_per_day)],
    ["Cells ever infected", amount(meta.caught)],
    ["Infected cells at the end", amount(sick.reduce((total, name) => total + now(name), 0))],
    ["Dividing cells infected at the end", `${amount(100 * meta.basal_share)}%`],
  ];
  list.push(meta.cleared_at !== null ? ["Patch cleared on day", Math.round(meta.cleared_at)] : ["Patch cleared", "not within this run"]);
  if (own.killing > 0) list.push(["Defence at the end", amount(now("defence"))]);
  list.push(["Infected cells killed", amount(now("killed"))], ["Infected cells shed from the surface", amount(now("sloughed"))]);
  return list;
}

function bodyNumbers(pane) {
  const { state, result } = pane;
  const { meta, arrays } = result;
  const own = state.body;
  const facts = viruses[own.virus] ?? {};
  if (facts.kind === "skin") return skinNumbers(pane);
  const list = [
    ["Most virus", amount(meta.peak), facts.virus_unit ?? ""],
    ["Day of the peak", meta.peak_day.toPrecision(3)],
    ["Cells never infected", `${amount(100 * meta.target_left)}%`],
    ["Each infected cell leads to", Number.isFinite(meta.spread) ? meta.spread.toPrecision(3) : "∞", "more, at the start"],
  ];
  if (meta.cleared_at !== null) list.push(["Virus gone on day", Math.round(meta.cleared_at)]);
  if (own.defence) list.push(["Killer cells at the end", amount(last(arrays.defence))]);
  if (meta.resting_target !== null) list.push(["Target cells at rest", amount(meta.resting_target), facts.cell_unit ?? ""]);
  return list;
}

function numbers(pane) {
  const { state, result } = pane;
  if (state.mode === "body") return bodyNumbers(pane);
  const { meta, arrays } = result;
  const own = state[state.mode];
  const { thresholds } = meta;
  const write = state.mode === "drop" ? whole : amount;
  const total = Array.from(arrays.time, (_, i) => arrays.susceptible[i] + arrays.infected[i] + arrays.resistant[i] + (arrays.rival ? arrays.rival[i] : 0));
  const where = { drop: "in the drop", culture: "per mL", rivals: "per mL", infection: "per gram" }[state.mode];
  const list = [["Ending", ending(pane)], ["Most bacteria", write(highest(total)), where]];
  if (state.mode === "rivals") {
    list.length = 0;
    list.push(["First species at the end", amount(last(arrays.susceptible) + last(arrays.infected)), where]);
    list.push(["Rival at the end", amount(last(arrays.rival)), where]);
    list.push(["Sugar left", `${amount(last(arrays.nutrient))} µg/mL`]);
    if (thresholds.nutrient_at_rest !== null) list.push(["Floor of the first species", `${amount(thresholds.nutrient_at_rest)} µg/mL`, "its R*"]);
    if (thresholds.rival_at_rest !== null) list.push(["Floor of the rival", `${amount(thresholds.rival_at_rest)} µg/mL`, "its R*"]);
    if (thresholds.crossing_dilution) list.push(["Flow where the winner swaps", thresholds.crossing_dilution.toFixed(3), "volumes per hour"]);
  }
  if (own.phages) {
    list.push(["Most phages", write(highest(arrays.phages)), { drop: "in the drop", culture: "per mL", infection: "per gram" }[state.mode]]);
    if (thresholds.proliferation) {
      const scale = state.mode === "drop" ? FIELD_ML : 1;
      list.push(["Phages multiply above", thresholds.proliferation * scale < 1 ? "Any number" : amount(thresholds.proliferation * scale), state.mode === "drop" ? thresholds.proliferation * scale < 1 ? "one bacterium is enough" : "bacteria in the drop" : "bacteria, same unit"]);
    }
  }
  if (state.mode === "infection") {
    list.push(["White cells needed", amount(thresholds.critical_immune), "per gram, to stop growth"]);
    list.push(["White cells at the peak", amount(highest(arrays.immune)), "per gram"]);
  }
  if (state.mode === "drop") {
    list.push(["Divisions", whole(last(arrays.divided))]);
    if (arrays.food.length) list.push(["Food left", `${Math.round((100 * last(arrays.food)) / arrays.food[0])}%`, `${amount(last(arrays.food))} µg/mL`]);
    if (own.rival) list.push(["Rivals at the end", whole(last(arrays.rival))]);
  }
  if (state.mode === "drop" && own.cells) {
    list.push(["Eaten", whole(last(arrays.eaten)), fill("{n} per white cell", { n: amount(last(arrays.eaten) / last(arrays.immune)) })]);
  }
  if (state.mode === "culture" && thresholds.nutrient_at_rest !== null) {
    list.push(["Without phages", thresholds.without_phages > 0 ? amount(thresholds.without_phages) : "0", "bacteria per mL at rest"]);
  }
  if (highest(arrays.resistant) > 0) list.push(["Most resistant", write(highest(arrays.resistant))]);
  return list;
}

const SLOWED = "A real E. coli swims 30 µm per second and would cross this picture in a blink. Its movement is slowed so that you can follow it. The times of growth, infection and eating are not changed.";
const SOURCES = {
  rivals: "The first species carries the measured values of E. coli B in a glucose chemostat (Bohannan and Lenski, 1997). The rival is a slower grazer that lives on less sugar; its two numbers are a choice, not a measurement, so that the R* rule can be seen. Füchslin and others (2011) measured a real pair and found that growth physiology can break the prediction.",
  drop: "Growth, sticking rate, burst and delay are typical of the phage T4 and E. coli in rich broth (Abedon and others, 2001). The white cells follow Li and others (2004). The need for sugar and the cells made from it are those of E. coli B (Bohannan and Lenski, 1997), and sugar spreads at 600 µm² per second (Stein, 1990, via BioNumbers 104089). The speed of the rival species is a choice, not a measurement.",
  culture: "Values measured for the phage T4 and E. coli B in a glucose chemostat (Bohannan and Lenski, 1997).",
  infection: "Values of a model fitted to mice with Pseudomonas pneumonia (Rodriguez-Gonzalez and others, 2020; Roach and others, 2017).",
};

export function describeRun(pane) {
  const { state, result } = pane;
  const title = viewTitle(state);
  if (!result || pane.mode !== state.mode) return { title };
  const own = state[state.mode];
  const stories = { drop: dropStory, culture: cultureStory, rivals: rivalsStory, infection: infectionStory, body: bodyStory };
  const facts = state.mode === "body" ? viruses[own.virus] ?? {} : {};
  return {
    title,
    story: stories[state.mode](own, result),
    numbers: numbers(pane),
    ...formulas(state),
    sources: state.mode === "body" ? [facts.source ?? "", facts.note ?? ""] : [SOURCES[state.mode]],
    gaps: facts.gaps ?? [],
    slowed: state.mode === "drop" ? SLOWED : "",
  };
}

const LENS_NOTES = [
  "The engine computes where each cell is, how long it is, when it was infected and when it bursts. It does not compute what happens inside. The interior and the shape of the phage are drawings that follow measured sizes and times, for phage T4 and E. coli, whatever phage you chose.",
  "Sizes: a T4 head is 120 by 86 nm, its tail sheath 92.5 nm long, shrinking to 42 nm when it injects, and its long fibres 144 nm. Ribosomes are 20 nm wide and keep out of the DNA. A real cell of 3 µm has about 60,000 of them; the drawing has fewer than 1 in 70.",
  "Times: two or three minutes after infection the DNA of the bacterium is pushed against the wall. New phages appear after the eclipse, 14 minutes in rich broth, and then pile up at a constant rate until the burst. The drawing scales that share of the wait to the delay of each cell. The colours are invented: nothing this small has any.",
];
const LENS_SOURCES = [
  ["Rao and Black, 2010: T4 head", "https://pmc.ncbi.nlm.nih.gov/articles/PMC3012670"],
  ["Leiman and others, 2010: T4 tail and fibres", "https://pmc.ncbi.nlm.nih.gov/articles/PMC3004832"],
  ["Castellana and others, 2016: ribosomes and DNA", "https://pmc.ncbi.nlm.nih.gov/articles/PMC4995950"],
  ["Parson and Snustad, 1975, via BioNumbers: DNA pushed aside", "https://bionumbers.hms.harvard.edu/bionumber.aspx?id=114790"],
  ["Abedon and others, 2001: eclipse and rise rate", "https://pmc.ncbi.nlm.nih.gov/articles/PMC93152"],
  ["Wang, 2006: phages pile up in a straight line", "https://pmc.ncbi.nlm.nih.gov/articles/PMC1456144"],
];

function lensSources() {
  const list = element("ul", undefined, "sources");
  list.append(
    ...LENS_SOURCES.map(([name, address]) => {
      const link = element("a", name);
      Object.assign(link, { href: address, target: "_blank", rel: "noreferrer" });
      const item = element("li");
      item.append(link);
      return item;
    }),
  );
  return list;
}

export function explain(host, pane) {
  const { state } = pane;
  const run = describeRun(pane);
  const content = [element("h2", run.title)];
  if (run.story) {
    const values = element("p", undefined, "values");
    run.values.forEach((value) => values.append(maths(value), " "));
    const origin = run.sources.map((text) => element("p", text));
    if (run.gaps.length) {
      const list = element("ul");
      list.append(...run.gaps.map((gap) => element("li", gap)));
      origin.push(element("p", "What is missing or uncertain:"), list);
    }
    content.push(
      ...run.story.map((text) => element("p", text)),
      section("In numbers", factsTable(run.numbers)),
      section("The equations", ...run.equations.map((tex) => maths(tex, true)), values, rich(run.letters, "p", "hint")),
      section("Where the numbers come from", ...origin),
    );
    if (run.slowed) content.push(section("What is slowed down", element("p", run.slowed)));
    if (state.mode === "drop") content.push(section("What the magnifier shows", ...LENS_NOTES.map((text) => element("p", text)), lensSources()));
  } else {
    const { equations, values, letters } = formulas(state);
    const line = element("p", undefined, "values");
    values.forEach((value) => line.append(maths(value), " "));
    content.push(
      element("p", "Nothing is running yet. Press Start, and the story and the numbers of the run appear here."),
      section("The equations it will use", ...equations.map((tex) => maths(tex, true)), line, rich(letters, "p", "hint")),
    );
  }
  host.replaceChildren(...content);
}

export function comparison(host, panes) {
  const ready = panes.every((pane) => pane.result && pane.mode === pane.state?.mode);
  if (!ready) {
    host.replaceChildren();
    return;
  }
  const table = element("table", undefined, "versus");
  const line = (tag, cells) => {
    const row = element("tr");
    row.append(...cells.map((cell) => element(tag, cell)));
    return row;
  };
  const units = new Set(panes.map((pane) => pane.mode));
  const each = (measure) => panes.map((pane) => measure(pane));
  const write = (pane, value) => (pane.mode === "drop" ? whole(value) : amount(value));
  const total = ({ result: { arrays } }) => Array.from(arrays.time, (_, i) => arrays.susceptible[i] + arrays.infected[i] + arrays.resistant[i] + (arrays.rival ? arrays.rival[i] : 0));
  table.append(line("th", ["", "Left", "Right"]));
  table.append(line("td", ["Experiment", ...each((pane) => viewTitle(pane.state))]));
  if (panes.every((pane) => pane.mode === "body")) {
    table.append(line("td", ["Most virus", ...each((pane) => amount(pane.result.meta.peak))]));
    table.append(line("td", ["Day of the peak", ...each((pane) => pane.result.meta.peak_day.toPrecision(3))]));
    table.append(line("td", ["Cells never infected", ...each((pane) => `${amount(100 * pane.result.meta.target_left)}%`)]));
    table.append(line("td", ["Each infected cell leads to", ...each((pane) => (Number.isFinite(pane.result.meta.spread) ? pane.result.meta.spread.toPrecision(3) : "∞"))]));
    host.replaceChildren(table);
    return;
  }
  if (panes.some((pane) => pane.mode === "body")) {
    host.replaceChildren(table, element("p", "A virus inside a body and bacteria in a flask have nothing in common to put in one row.", "hint"));
    return;
  }
  table.append(line("td", ["Ending", ...each(ending)]));
  table.append(line("td", ["Most bacteria", ...each((pane) => write(pane, highest(total(pane))))]));
  table.append(line("td", ["Bacteria at the end", ...each((pane) => write(pane, last(total(pane))))]));
  table.append(line("td", ["Most phages", ...each((pane) => write(pane, highest(pane.result.arrays.phages)))]));
  table.append(line("td", ["Most resistant", ...each((pane) => write(pane, highest(pane.result.arrays.resistant)))]));
  host.replaceChildren(table);
  if (units.size > 1) host.append(element("p", "These two experiments use different units, so compare the shapes, not the numbers.", "hint"));
}
