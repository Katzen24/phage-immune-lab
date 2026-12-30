import { element, rich } from "./format.js";
import { fill } from "./text.js";

export const LESSONS = [
  {
    title: "One bacterium becomes two",
    link: "mode=drop&phages=0&cells=0&bacteria=6&minutes=180&room=300",
    text: [
      "Every blue rod is a bacterium such as E. coli. With enough food it splits in two about every 25 minutes. Six become twelve, then twenty-four.",
      "Growth without limits would cover the planet in days. Here it stops when the food in the drop runs out, after about 300 divisions.",
    ],
    tries: [
      ["The same in a flask with sugar", "mode=culture&flow=0&glucose=10&phages=0&hours=20"],
      ["A slow grower", "mode=drop&phages=0&cells=0&bacteria=6&minutes=180&room=300&doubling=60"],
    ],
  },
  {
    title: "A virus that hunts bacteria",
    link: "mode=drop&cells=0&phages=5&minutes=90",
    text: [
      "The small yellow shapes are phages, viruses that attack only bacteria. A phage cannot swim. It drifts until it bumps into a bacterium, sticks to it and injects its genes.",
      "The bacterium turns orange and builds copies. After about 25 minutes it bursts and frees 110 new phages. That is why the curve falls so suddenly.",
    ],
    tries: [
      ["Watch a hole open in a gel", "mode=drop&medium=gel&place=centre&phages=3&cells=0&bacteria=130&room=450&minutes=110&stick=2&burst=60"],
      ["A phage that takes an hour", "mode=drop&cells=0&phages=5&minutes=180&latency=60"],
    ],
  },
  {
    title: "The white cells arrive",
    link: "mode=drop&phages=0&cells=5&bacteria=30&minutes=120&seed=3",
    text: [
      "The large green cells are neutrophils, the most common white blood cells. They crawl towards bacteria and swallow them.",
      "Eating takes time. Each one manages about 20 bacteria per hour here, however many there are. If bacteria divide faster than that, the white cells lose.",
    ],
    tries: [
      ["Too many for two white cells", "mode=drop&phages=0&cells=2&bacteria=90&minutes=150"],
      ["Both numbers side by side", "mode=drop&phages=0&cells=5&bacteria=30&minutes=120&seed=3&b.mode=drop&b.phages=0&b.cells=2&b.bacteria=90&b.minutes=120"],
    ],
  },
  {
    title: "Hunter and prey take turns",
    link: "mode=culture",
    text: [
      "In a chemostat, fresh food drips in and the same amount flows out. Phages multiply until few bacteria are left. Then the phages wash away, the bacteria recover, and it starts again.",
      "Lynx and hares follow the same pattern. The dotted line marks how many bacteria the phages need to keep going.",
    ],
    tries: [
      ["Five times more food: a crash", "mode=culture&glucose=0.5&hours=100"],
      ["Less food: calm", "mode=culture&glucose=0.07"],
    ],
  },
  {
    title: "Resistance",
    link: "mode=culture&mutation=1e-8",
    text: [
      "About once in tens of millions of divisions, a copying mistake changes the spot where the phage attaches. That mutant cannot be infected.",
      "While phages kill everyone else, its family finds an empty table. The phages did not cause the mutation. They only chose the winner.",
    ],
    tries: [
      ["See one mutant in the drop", "mode=drop&mutation=1&cells=0&minutes=260&bacteria=80&seed=5"],
      ["Resistance that slows growth", "mode=culture&mutation=1e-8&cost=60"],
    ],
  },
  {
    title: "Two species, one dinner",
    link: "mode=rivals",
    text: [
      "Two kinds of bacteria share one sugar supply. Each grazes the sugar down to the lowest level it can still live on, its R*. The one with the lower R* keeps eating where the other starves, so it takes the flask. Nothing else is needed for one of them to disappear.",
      "Open the tap further and the winner changes: living on little sugar stops helping when everything is washed out quickly, and dividing fast is what counts.",
    ],
    tries: [
      ["A faster tap turns it around", "mode=rivals&flow=0.42"],
      ["Phages hold the winner down", "mode=rivals&flow=0.4&phages=1e4&hours=800"],
      ["Both poison each other", "mode=rivals&toxin=40&toxin_back=40&bacteria=1e6&rival=1e4&rival_doubling=53.83&rival_half=0.0727&hours=200"],
    ],
  },
  {
    title: "A virus inside a person",
    link: "mode=body",
    text: [
      "Phages hunt bacteria. The viruses that make us ill work on our own cells, and three lines describe this one: cells that can be infected, cells shedding virus, and free virus. This course is the published fit to six volunteers given influenza.",
      "The peak comes on day two, before any antibody exists, because the virus simply runs out of cells to infect. The other two work nothing like it. HIV-1 keeps finding targets, because new CD4 cells arrive every day, so it peaks after three weeks and then settles instead of ending. HPV 16 only enters the dividing cells at the bottom of the skin, makes no virion until those cells reach the surface, and takes years. These are teaching models of published papers, and nothing here can guide a medical decision.",
    ],
    tries: [
      ["Treatment from the first day", "mode=body&blocks=99&treat_day=1"],
      ["HIV-1 over five months", "mode=body&virus=hiv"],
      ["HPV 16 over three years", "mode=body&virus=hpv"],
      ["HPV with no killing at all", "mode=body&virus=hpv&killing=0&days=2000"],
    ],
  },
  {
    title: "Better together",
    link: "mode=infection&phages=7.4e8&b.mode=infection&b.defence=0",
    text: [
      "Left: an infected mouse lung with white cells and phages. Right: phages alone. The phages cut the bacteria down, and the white cells clean up the rest, including the resistant ones.",
      "Experiments with mice found the same cooperation. This model repeats that result, but it is a lesson, not medical advice.",
    ],
    tries: [
      ["No phages at all", "mode=infection&phages=0"],
      ["A quarter of the white cells", "mode=infection&defence=25"],
      ["Treatment ten hours late", "mode=infection&start=10"],
    ],
  },
];

export class Lessons {
  constructor(host, { open, close }) {
    Object.assign(this, { host, open, close, step: 0 });
  }

  start(step = 0) {
    this.step = step;
    this.show();
    this.open(LESSONS[step].link);
  }

  show() {
    const { title, text, tries } = LESSONS[this.step];
    const button = (label, action, className) => {
      const made = element("button", label, className);
      made.type = "button";
      made.addEventListener("click", action);
      return made;
    };
    const dots = element("div", undefined, "steps");
    dots.append(
      ...LESSONS.map((lesson, index) => {
        const dot = button(`${index + 1}`, () => this.start(index));
        dot.setAttribute("aria-label", fill("Step {n}: {title}", { n: index + 1, title: lesson.title }));
        dot.setAttribute("aria-current", index === this.step ? "step" : "false");
        return dot;
      }),
    );
    const experiments = element("div", undefined, "tries");
    experiments.append(element("h3", "Try it"), ...tries.map(([label, link]) => button(label, () => this.open(link))));
    const last = this.step === LESSONS.length - 1;
    const moves = element("div", undefined, "moves");
    const back = button("Back", () => this.start(this.step - 1));
    back.disabled = this.step === 0;
    moves.append(back, last ? button("Finish", this.close, "primary") : button("Next", () => this.start(this.step + 1), "primary"));
    this.host.replaceChildren(dots, element("h2", title), ...text.map((part) => rich(part)), experiments, moves);
  }
}
