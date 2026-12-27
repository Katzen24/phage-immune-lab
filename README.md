# phage-immune-lab

An interactive simulator of three enemies in one place: bacteria, the viruses that hunt them (bacteriophages, or phages) and white blood cells. You can follow every cell in a microscopic drop, look inside one with a magnifier, grow millions of them in a flask, treat an infected mouse lung with phages and see who wins, set two bacterial species to compete for the same food, or follow influenza or HIV inside a person.

Sixteen real phages can be chosen by name, with the rates measured for each one.

The engine is written in Rust: a differential equation solver, a random simulation of single cells, and a 2D world where every bacterium, phage and white cell has a position. Flask loads it as a Python module and serves the page. The numbers come from published experiments, listed under [Sources](#sources).

The project also has a small MCP server, so an AI agent such as Claude can run experiments with the same engine and move the page while you watch.

**This is a tool for learning, not a medical one.** The mouse infection and the human virus module are published models fitted to published data. Neither can guide any treatment.

![A run from Start: phages spread through the whole drop, and the magnifier shows new phages inside a bacterium](docs/img/00-drop.gif)

## The data

No download is needed: the simulator computes everything. Its inputs are measured rates from the literature.

| Quantity | Drop | Flask | Infection |
|---|---|---|---|
| Modelled on | *E. coli* and phage T4 in rich broth | *E. coli* B and phage T4 in glucose | *Pseudomonas aeruginosa* in the lung of a mouse |
| Fastest division | 25 min (my choice for rich broth) | 53.8 min | 55.5 min |
| Phage attachment, mL/min | 3.35e-9 | 5e-9 | 9e-10 |
| New phages per burst | 110 | 80 | 100 |
| Time until the burst | 25 min | 36 min | At once, as in the paper |
| White cells | Neutrophils, 1e-8 mL/min each | None | 2.7e6 per gram, rising to 2.4e7 |
| Food | Glucose, half speed at 0.0727 µg/mL, 5e5 cells per µg | The same | None: the lung has room for 1e10 per gram |
| Source | Abedon 2001, Li 2004, Bohannan and Lenski 1997 | Bohannan and Lenski 1997 | Rodriguez-Gonzalez 2020 |

Two more modes have their own numbers:

| Quantity | Two species competing | A virus inside a person |
|---|---|---|
| Modelled on | *E. coli* B in a glucose chemostat, against a slower species that needs less sugar | Influenza A H1N1 in volunteers, and HIV-1 in the first months |
| Fastest division | 53.8 min and 92.4 min | - |
| Sugar for half speed | 0.0727 and 0.02 µg/mL | - |
| Target cells | - | 4e8 in the airway, or 10 activated CD4 per µL |
| Virus made per cell per day | - | 0.046 TCID50/mL, or 850 virions/µL |
| Virus cleared per day | - | 5.2, or 3 |
| Source | Bohannan and Lenski 1997; the rival's two numbers are my choice | Baccam 2006, Stafford 2000 |

![The whole drop after half an hour, with the live counts beside it](docs/img/01-drop.png)

### The phage catalogue

Pick a phage by name in the drop, the flask, the competition or the infection, and its four measured numbers go into the experiment. Sixteen of the seventeen can be run.

| Phage | Host | Burst | Latent, min | Attachment, 1e-9 mL/min | Decay, per hour | Notes |
|---|---|---|---|---|---|---|
| T4 | *E. coli* MG1655 F+ | 150 | 23 | 0.5 | 0.0028 |  |
| T2 | *E. coli* MG1655 F+ | 135 | 23 | 0.4 | 0.0028 |  |
| T3 | *E. coli* MG1655 F+ | 200 | 17 | 1.6 | 0.0042 |  |
| T5 | *E. coli* MG1655 F+ | 290 | 44 | 0.2 | 0.0050 |  |
| T7 | *E. coli* MG1655 | 260 | 13 | 3 | 0.0078 |  |
| phiX174 | *E. coli* C | 180 | 15 | 2.9 | 0.0083 |  |
| MS2 | *E. coli* MG1655 F+ | 400 | 40 | 0.65 | 0.0104 | RNA phage |
| R17 | *E. coli* MG1655 F+ | 3570 | 53 | 3.7 | 0.0217 | RNA phage, burst size called an outlier by the paper |
| PRD1 | *E. coli* MG1655 RP4 | 50 | 48 | 0.46 | 0.0015 | Burst size far below other reports |
| Lambda | *E. coli* MG1655 F+ | 115 | 42 | 0.45 | 0.0030 | Temperate |
| phi80 | *E. coli* MG1655 F+ | 600 | 55 | 0.38 | 0.0050 | Temperate |
| P1 | *E. coli* MG1655 F+ | 400 | 60 | 0.22 | 0.0032 | Temperate |
| P2 | *E. coli* MG1655 F+ | 160 | 48 | 0.055 | 0.0017 | Temperate |
| P4 | *E. coli* MG1655 F+, with P2 | 300 | 60 | 0.22 | 0.0019 | Temperate, satellite of P2 |
| Mu | *E. coli* MG1655 F+ | 200 | 60 | not reported | 0.0121 | Temperate, **attachment not reported** |
| phi6 | *P. phaseolicola* HB10Y | 325 | 97 | 0.33 | not reported | **No decay reported** |
| M13 | *E. coli* MG1655 F+ | 413 | - | 0.09 | 0.0031 | **Never bursts: listed only, cannot be run** |

Sixteen of them were measured side by side in one laboratory, in the same medium, at 37 °C ([De Paepe and Taddei 2006](https://pmc.ncbi.nlm.nih.gov/articles/PMC1475768/), Table 1), so comparing them is fair in a way that comparing numbers from different papers is not. φ6 comes from [Vidaver, Koski and Van Etten 1973](https://digitalcommons.unl.edu/plantpathpapers/69/), Table 2, at 24 °C, and is the only one here that does not attack *E. coli*.

What is missing is marked in bold above and repeated in the page beside the picker:

- Mu's attachment rate is not in the paper. The value used is the middle of the other fifteen. It is not a measurement.
- φ6's decay rate is not reported, so it is left at zero. Nothing decays in that run.
- M13 never bursts its host; it buds out while the cell lives. No equation here fits that, so it is listed for its numbers and cannot be chosen.
- The temperate phages can also hide inside the genome instead of bursting. The simulator only knows the bursting life.
- Both tables were read twice from the publisher's PDF, because neither could be opened as text.

When you move a measured value with a slider, the page says so and stops calling the result the paper's.

### A virus inside a person

**This module is a teaching model of published papers. It cannot guide any medical decision.** It has a banner that says so above the picture, in the exported PNG and in every answer to an agent.

| Virus | Target cells | Virus made per cell per day | Cleared per day | Infected cell lives | R0 | Source |
|---|---|---|---|---|---|---|
| Influenza A H1N1, with an eclipse phase | 4e8 in the upper airway | 0.046 TCID50/mL | 5.2 | 1/5.2 day | 21.5 | Baccam 2006, Table 2 |
| Influenza A H1N1, without it | 4e8 | 0.012 | 3.0 | 1/4.0 day | 11.1 | Baccam 2006, Table 1 |
| HIV-1, first months | 10 activated CD4 per µL | 850 virions/µL | 3 | 1/0.39 day | 4.7, computed | Stafford 2000, via Alizon and Magnus 2012 |

Influenza's number of target cells was fixed, not fitted, by the authors. HIV's clearance rate is the least certain of all of them: published values run from 3 to over 100 per day. Neither fit includes antibodies, so influenza stops being valid after about a week and HIV after the first months. Both say so in the page.

## Why this project

- Why does a handful of phages take half an hour to do nothing visible, and then wipe out everything in minutes?
- Why can phages and bacteria live together for weeks in a flask, and why does more food make that end?
- Why do phages alone fail to cure an infection that white cells cannot stop either, when both together succeed?
- Two species eat the same sugar. Does the faster one win, or the hungrier one?
- Why does influenza peak on day two and end on day eight, when nothing kills it but the lack of cells left to infect?
- When is a smooth equation good enough, and when does the luck of a few cells decide?

## Results

These 25 checks run live behind the **Accuracy** button and in the Rust tests. Every one compares the engine against a result that can be worked out on paper, or against a number printed in a paper.

| Check | Error | Limit |
|---|---|---|
| Growth without enemies against the exact logistic curve | 2.0e-8 | 1e-6 |
| Food eaten plus food left stays constant | 3.0e-15 | 1e-6 |
| Chemostat without phages against its exact resting point | 2.0e-9 | 1e-6 |
| Bacteria that live with phages against the exact threshold | 3.6e-15 | 1e-4 |
| Every bacterium that bursts releases one full burst | 1.6e-13 | 1e-6 |
| Conserved quantity of the predator-prey cycle | 7.7e-9 | 1e-5 |
| Bacteria born = alive + burst + eaten + washed out | 2.9e-9 | 1e-6 |
| Mean of 4,000 random colonies against exponential growth | 0.8% | 2% |
| Chance that a small colony dies out against the exact formula | 0.007 | 0.03 |
| Cultures without mutants, the Luria-Delbrück experiment | 0.016 | 0.03 |
| Phages in the drop, mean of 96 runs against the equations | 1.3% | 5% |
| White cells in the drop, mean of 96 runs against the equations | 4.0% | 8% |
| Two species eating one sugar in the drop, mean of 40 runs against Monod | 0.8% | 5% |
| Food map against the exact diffusion of a rippled uptake | 2.5e-13 | 1e-9 |
| The species with the lower R* wins and the food left equals that R* | 1.0e-7 | 1e-4 |
| The winner swaps around the crossing dilution rate, wrong cases out of 2 | 0 | 0 |
| Phages on the better competitor let both live, food left at the rival R* | 9.0e-15 | 1e-3 |
| Bacteria born = alive + burst + eaten + washed out + poisoned | 3.4e-8 | 1e-6 |
| Cells left after the illness against the exact final-size formula | 2.0e-8 | 1e-3 |
| Virus falling after entry is blocked, against the exact two-exponential curve | 7.2e-12 | 1e-5 |
| Long infection against its exact resting point | 3.4e-15 | 1e-4 |
| Cells infected = waiting + shedding + dead | 7.0e-15 | 1e-6 |
| Influenza R0 from the published rates against the published R0 (Baccam et al. 2006) | 2.7% | 5% |
| White cells needed to stop growth against `g/k` (Li et al. 2004) | 2.4e-5 | 1e-3 |
| Mouse lung: only phages plus white cells cure it, wrong cases out of 3 | 0 | 0 |

The Python tests also solve the chemostat and the first ten hours of the infection again with SciPy, from equations written separately. The curves agree within 0.1% and 0.01%.

Timings on a 4-core 2.1 GHz Xeon, called from Python:

| Work | Time |
|---|---|
| Infection, 96 hours | 0.7 ms |
| Chemostat, 200 hours with 20 stages of infection | 4 ms |
| Drop, 90 minutes, with its food map and 100 random repeats for the band | 80 ms |
| Drop with two species, 120 minutes | 199 ms |
| Map of 748 infections | 58 ms |
| Map of 748 chemostats | 356 ms |
| Two species competing, 400 hours | 0.7 ms |
| The same with phages, 800 hours | 14 ms |
| Influenza, 12 days, or HIV, 160 days | 0.6 ms |
| Map of 748 competitions | 62 ms |

### What stood out

- **Together they cure what neither cures alone.** With normal defences and a dose after 2 hours, the model clears the lung in 15 hours. Phages alone leave the resistant mutants in charge. White cells alone are overwhelmed, because each one can only eat so fast.
- **Delay matters more than dose.** In this model one phage per gram ends the same way as a hundred million, because phages multiply. With half the white cells, a first dose at 4 hours still clears the infection and one at 8 hours does not.
- **More food can kill the bacteria.** With five times more sugar in the chemostat, the phages grow so much that both populations crash.
- **The simple theory has a blind spot.** White cells in the drop are 4% less effective than the equations say, and more repeats do not shrink the gap. They empty their surroundings faster than bacteria swim back in. When I made the bacteria mix faster in an experiment, the gap fell to 1.4%.
- **The hungrier species beats the faster one.** With the sugar of Bohannan and Lenski, a species that divides in 92 minutes but needs 0.020 µg/mL of sugar drives out one that divides in 54 minutes and needs 0.073. It leaves less food behind, and the faster species cannot pay its own washout at that level. Open the tap past 0.33 per hour and the result reverses: above that speed the faster species is the one that leaves less sugar behind. The engine computes that crossing point from the four rates, and the map of endings shows the line.
- **Phages can save the loser.** Add phages that attack only the better competitor and both species live. The sugar settles exactly at the level set by the species the phages ignore, which is the prediction, to fifteen digits.
- **Influenza runs out of targets, not of luck.** With the published rates, the peak is on day 2.3 and the virus is gone by day 8.4, and by then almost no uninfected cell is left. Turning the generic immune response on barely moves the peak.
- **One number checks out from another lab.** The infection model needs 9.1 million white cells per gram to stop the bacteria. Li and others measured about 7.7 million per mL in rabbit skin, with a different bacterium.

## What the page does

- **Waits for you.** Nothing runs when the page opens. You set the bacteria, the phages, the white cells and the food, and press Start. Pause stops the run, Reset clears it and keeps your settings. If you change a setting afterwards, the page says that you are still looking at the previous run.
- **Shows the whole drop.** All 100 × 70 µm fit on the screen, on a phone too. Zooming in is optional, and **Whole drop** brings everything back.
- **Has a magnifier.** It follows the mouse, and the wheel changes its power. It shows the DNA and ribosomes of a bacterium, how many new phages an infected one has built, and the shape of a phage. See [What the magnifier shows](#what-the-magnifier-shows).
- **Keeps count.** Beside the drop: who is alive, how much food is left, how many divided, burst or were eaten, and what happened in the last five minutes.
- **Gives the screen to the simulation.** The controls fold away on the left, the curves fold away at the bottom, and the explanation stays in an Info panel until you open it. Full screen leaves only the picture and the time bar. All five modes share this layout.
- **Shows single cells.** You see phages attach, bacteria turn orange and burst, and neutrophils crawl after their prey. Every gold speck is a phage of the simulation: nothing is there for decoration. Click to add more of any of them at that moment.
- **Makes them share a meal.** The violet background of the drop is its food, darker where it is being eaten. A second species can eat from it, and the phages ignore that species.
- **Explains what you see** in plain words, with the equations and the numbers already in place.
- **Starts from famous experiments.** Twenty-nine of them open with one click.
- **Teaches in eight steps.** The Learn button goes from one dividing bacterium to two species fighting over sugar and to influenza inside a person.
- **Names real phages.** Sixteen of them, with the rates measured for each, the host it grows on, the paper and what that paper does not say.
- **Maps the endings.** A coloured map runs 748 experiments and shows where each side wins. Click a square to open that experiment.
- **Compares two experiments** side by side with the same axes, and keeps your own in the browser.
- **Warns you** when a setting leaves what has been measured.
- **Writes a PDF report** of the run: pictures at the start, the middle, the end and any moment you marked, each with its minute and its counts, plus the curve, the results, every setting and the explanation.
- **Exports** a PNG, a CSV or a video, and **shares** a link or QR code.
- **Works from the keyboard** and adapts to a phone.

## Screenshots

| | |
|---|---|
| ![The page before Start](docs/img/25-start.png) The page as it opens: the list says what will run. | ![The magnifier over an infected bacterium](docs/img/26-magnifier.png) The magnifier over a bacterium about to burst, with about 93 new phages inside. |
| ![Two species in the drop with phages](docs/img/27-two-species.png) Two species and one meal. The phages attack only the blue one, and the green one keeps the food. | ![Two species in a chemostat map](docs/img/13-winner-map.png) 748 runs of the flask with two species: who is left at the end, against the sugar and the speed of the tap. |
| ![Two species competing for sugar](docs/img/12-rivals.png) Two species in one chemostat. The slower species needs less sugar and takes everything. | ![Two species poisoning each other](docs/img/19-poisons.png) Two species with the same appetite, each poisoning the other: the one that started with more wins. |
| ![Influenza inside a person](docs/img/15-body-flu.png) Influenza with the rates of Baccam 2006, and the banner that it is not a medical tool. | ![HIV in the first months](docs/img/16-body-hiv.png) HIV-1 in the first months, with the resting point the model settles into. |
| ![A plaque opens in a gel](docs/img/04-plaque.png) In a gel, bacteria cannot swim and the hole grows from the centre. | ![Where the numbers come from](docs/img/18-virus-sources.png) Every mode says what was measured, by whom, and what is missing. |

The phage picker carries the host, the paper and the gaps of each phage:

| | |
|---|---|
| ![T7 in the catalogue](docs/img/21-phage-catalogue.png) | ![phi6 and its missing decay rate](docs/img/22-phage-sources.png) |
| ![Infection with half the white cells](docs/img/02-infection.png) An infected lung with half the white cells, and the map of endings below. | ![Chemostat](docs/img/03-chemostat.png) Hunter and prey in a chemostat. The loop at the bottom closes on the point where both survive. |
| ![Two infections side by side](docs/img/05-compare.png) The same treatment with white cells and without them. | ![Second step of the Learn mode](docs/img/06-learn.png) The second of the eight steps of the Learn mode. |

![Accuracy report](docs/img/09-accuracy.png)

The accuracy report above is computed by the running server.

The equations of each mode are in the page, with the numbers already in place:

| | |
|---|---|
| ![The competition equations](docs/img/14-rivals-maths.png) Monod for two species, and the R* of each. | ![The within-host equations](docs/img/17-body-maths.png) Target cells, eclipse phase, shedding cells and free virus. |

Info opens beside the simulation, and full screen leaves nothing else:

| | |
|---|---|
| ![The Info panel open beside the drop](docs/img/07-info.png) The explanation, the numbers and the equations of this run. | ![The drop on the full screen](docs/img/24-full-screen.png) Only the picture, the counts and the time bar. |

On a phone the picture stays on top, and Info, the controls and the plots move into tabs:

![The page in a phone-sized window](docs/img/08-phone.png)

<details>
<summary>Test run</summary>

![Rust and Python tests](docs/img/10-tests.png)

</details>

## The PDF report

**Export** opens this window. Choose the pictures you want: the start, the middle and the end, the moment on screen, the moments you marked, or all of them.

![The export window with two marked moments](docs/img/23-export.png)

To mark a moment, press **Mark moment** or `M` while the run plays. A yellow tick stays on the time bar, and clicking it takes you back there. You can keep twelve. Changing a setting starts another run, so the marks are cleared; adding cells to the drop keeps them.

![The first three pages of a report](docs/img/20-pdf-report.png)

The page redraws each picture from the recording of the run, so you can export the start after watching the end. In the drop, every picture shows the whole drop, whatever part you were looking at. The counts and the curve are computed again by the engine from the settings, not copied from the screen. The report ends with every setting, the number of the run and a link that repeats it.

## Keyboard

| Key | Action |
|---|---|
| `Space` | Start, pause or go on |
| `R` | Reset: clear the run and keep the settings |
| `L` | Magnifier on or off. The mouse wheel changes its power |
| `←` `→` | One minute in the drop, 1% of the run elsewhere. With `Shift`, ten times more |
| `Home` `End` | First or last moment |
| `M` | Mark this moment for the PDF |
| `F` | Only the simulation, on the full screen |
| `C` `I` `P` | Show or hide the controls, Info and the plots |

## When not to trust it

A banner appears above the picture, and it travels with the exported PNG and the answers to an agent. The rules live in [`engine/src/reliability.rs`](engine/src/reliability.rs):

| Level | When |
|---|---|
| Caution | Any mouse infection, because the numbers come from a model of mice |
| Caution | Any virus inside a person, always, because the model cannot guide a medical decision |
| Caution | A virus that cannot spread at all, or a treatment, or the generic immune response |
| Probably wrong | A human virus run past three weeks with no new cells and no immune response |
| Caution | Each bacterium would build more phages per minute than has been measured |
| Caution | So few bacteria are left that chance decides, and the curve cannot show it |
| Caution | Mutation is off although resistant bacteria would be expected, or it is far above the measured rate |
| Caution | A chemostat loses all its bacteria to phages. Real ones often keep some on the glass walls |
| Probably wrong | Phages find bacteria faster than diffusion allows |
| Probably wrong | An infection lasts longer than a week, when antibodies would appear |
| Probably wrong | A culture is denser than 5e9 bacteria per mL |

The limits are my choice, based on the sources below. They are not a standard.

## Use it with an AI agent

[MCP](https://modelcontextprotocol.io) is an open protocol that gives tools to AI applications. The `agent` folder is an MCP server that runs on your computer over standard input and output. It needs no API key and opens no port.

| Tool | What it does |
|---|---|
| `run_drop` | Follows bacteria, phages and white cells one by one |
| `run_flask` | A closed flask or a chemostat |
| `run_infection` | An infected lung with or without treatment, always with its warning |
| `run_rivals` | Two bacterial species competing for the same sugar, with their R* values |
| `run_virus` | Influenza or HIV inside a person, always with the medical warning |
| `change_experiment` | Any setting of the last experiment |
| `map_endings` | 748 runs across two settings, summarised by how they end |
| `export_image` | A PNG inside the chat. Nothing is written to disk |

There is no tool that opens files, runs commands or visits addresses. When the page is open, it shows what the agent runs. You can turn that off under **Agents**.

### Connect Claude Code

Start the project with `docker compose up --build -d`, then run:

```
claude mcp add phage-immune-lab -- docker exec -i phage-immune-lab python -m agent
```

### Connect Claude Desktop

Open **Settings > Developer > Edit Config** and add this to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "phage-immune-lab": {
      "command": "docker",
      "args": ["exec", "-i", "phage-immune-lab", "python", "-m", "agent"]
    }
  }
}
```

Save, quit Claude completely and open it again. If the file already has an `mcpServers` section, add only the inner entry. The container has to be running before Claude starts.

### Without Docker

Run the local start script once so that `.venv` exists, then point to it with the full path of the repo. On Windows:

```json
{
  "mcpServers": {
    "phage-immune-lab": {
      "command": "C:\\path\\to\\phage-immune-lab\\.venv\\Scripts\\python.exe",
      "args": ["-m", "agent"],
      "env": { "PYTHONPATH": "C:\\path\\to\\phage-immune-lab" }
    }
  }
}
```

On macOS and Linux the command is `/path/to/phage-immune-lab/.venv/bin/python`. Run the page and the agent the same way, both in Docker or both outside, or the agent cannot move the page.

Things to ask:

- *How late can the phages arrive and still save a mouse with half the white cells?*
- *Run the same drop with ten different seeds. How often do the bacteria survive?*
- *Which sugar level makes the chemostat crash?*

![Five tool calls and their answers](docs/img/11-agent-session.png)

This session answers the first question. It was recorded with the MCP Python client, and the answers are shortened. I have not tested a full chat in Claude Desktop, ChatGPT or Gemini.

## Share an experiment with another device

The address bar always holds the current settings, so a link reopens the same experiment, down to every random event. **Share** gives a link and a QR code with the network address of your computer. Any phone or laptop on the same Wi-Fi can open it while the program runs.

The page looks for that address by itself and only offers one after checking that this program answers there. Docker hides the address of the computer from the container, so the search can fail. In that case the page asks for the IPv4 address once and remembers it. On Windows it is under **Settings > Network & internet > Wi-Fi > properties of your network**.

The program is open to your local network by default and has no password. Visitors can look and compute, but they cannot reach your files or change what your screen shows. On a network you do not trust, put `BIND_ADDRESS=127.0.0.1` in `.env` (or `HOST=127.0.0.1` outside Docker) and start again.

## Architecture

```mermaid
flowchart LR
    B[Browser<br>canvas, charts, KaTeX] -- HTTP --> F[Flask<br>checks parameters]
    C[Claude or another<br>MCP client] -- stdio --> M[MCP server]
    M -- experiment to show --> F
    M -- Python call --> P[PyO3 module]
    F -- Python call --> P
    P --> E[Equations<br>flask, competition, infection, person]
    P --> D[Drop<br>one agent per cell]
    P --> G[Random repeats<br>Gillespie]
    E --> O[Map of endings]
    D --> R[Images]
    E --> R
    F -- binary arrays --> B
```

```
.
├── engine/                    the Rust crate
│   ├── src/model.rs           rates of growth, infection, lysis, killing and competition
│   ├── src/population.rs      Dormand-Prince solver with adaptive steps, doses and extinction
│   ├── src/drop.rs            the 2D world: movement, eating, attachment, bursts, hunting
│   ├── src/food.rs            how the food spreads through the drop
│   ├── src/body.rs            a virus inside a person: target cells, eclipse phase, treatment
│   ├── src/gillespie.rs       exact random simulation without positions
│   ├── src/theory.rs          thresholds, R* values and the crossing flow
│   ├── src/outcome.rs         who won, and the map of endings
│   ├── src/reliability.rs     the warning rules
│   ├── src/validation.rs      the checks behind the Accuracy button
│   ├── src/render.rs          images without a browser
│   ├── src/python.rs          the Python bindings
│   ├── tests/                 Rust tests
│   └── examples/validate.rs   the accuracy report in the terminal
├── web/                       Flask app, page, styles, and JavaScript modules
│   ├── static/js/film.js      draws the drop
│   ├── static/js/closeup.js   draws what the magnifier shows
│   ├── static/js/board.js     the live counts beside the drop
│   ├── report.py              the PDF report
│   ├── phages.py              the catalogue of real phages and their sources
│   ├── viruses.py             the human viruses and their sources
├── agent/                     MCP server for AI agents
├── scripts/                   start scripts
├── tests/                     Python tests of the engine, the API, the page texts and the MCP server
├── Dockerfile
└── docker-compose.yml
```

## Quick start

With Docker, the same command works in PowerShell and bash:

```
docker compose up --build
```

Open http://localhost:8000. The first build compiles the engine and takes a few minutes. Later starts take seconds.

Without Docker you need Python 3.11 or newer and [Rust](https://rustup.rs) 1.85 or newer. On Windows, Rust also needs the Visual Studio C++ build tools.

PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\run_local.ps1
```

macOS or Linux:

```bash
./scripts/run_local.sh
```

## Useful commands

| What | Command |
|---|---|
| Start in the background | `docker compose up --build -d` |
| Stop | `docker compose down` |
| Run the MCP server by hand | `docker exec -i phage-immune-lab python -m agent` |
| Python tests in Docker | `docker compose --profile test run --build --rm test` |
| Rust tests | `cargo test --release --manifest-path engine/Cargo.toml` |
| Accuracy report in the terminal | `cargo run --release --manifest-path engine/Cargo.toml --example validate` |
| Python tests, after a local start | `.venv/bin/pytest` or `.venv\Scripts\pytest` |

## The mathematics

### Populations

$S$ are normal bacteria, $R$ resistant ones, $I$ infected ones, $P$ phages, $W$ white cells and $B$ all bacteria together. In the infection:

$$\frac{dS}{dt} = S\left[r\left(1-\frac{B}{K}\right)(1-\mu) - \frac{\phi P}{1+P/P_C} - k(W)\right]$$

$$\frac{dR}{dt} = R\left[r\left(1-\frac{B}{K}\right) - k(W)\right] + \mu\, r\left(1-\frac{B}{K}\right)S$$

$$\frac{dP}{dt} = (\beta-1)\,\frac{\phi P}{1+P/P_C}\,S - \omega P, \qquad k(W) = \frac{\varepsilon W}{1+B/K_D}$$

$$\frac{dW}{dt} = \alpha W\left(1-\frac{W}{K_I}\right)\frac{B}{B+K_N}$$

The flask replaces the logistic growth with Monod's law for sugar, and adds the flow $D$ that washes everything out. There, and in the drop, an infected bacterium passes through 20 stages before it bursts. That gives a waiting time with a realistic spread instead of an immediate burst.

A population that falls below one cell (per gram, or in the whole volume of the flask) becomes zero. Without that rule, a thousandth of a bacterium could come back and win.

### Competition for the same food

Two species, $N_1$ and $N_2$, eat one sugar $S$ in a chemostat. Each grows by Monod's law, each takes sugar in proportion to its own yield $Y_i$, and the flow $D$ washes everything out:

$$\frac{dN_i}{dt} = N_i\left[\frac{\mu_i S}{K_i + S} - D\right] - c_{ji} N_j N_i, \qquad \frac{dS}{dt} = D(S_0 - S) - \sum_i \frac{1}{Y_i}\frac{\mu_i S}{K_i + S} N_i$$

A species alone leaves the sugar at the level where its growth exactly pays the flow. That level is its $R^*$:

$$R^*_i = \frac{K_i D}{\mu_i - D}$$

The species with the smaller $R^*$ eats the sugar down below what the other needs, and the other washes out. That is the $R^*$ rule, and it depends on the flow: the two curves cross at

$$D^* = \frac{K_2\mu_1 - K_1\mu_2}{K_2 - K_1}$$

so turning the tap changes who wins. Three things break the rule in this model, and each is a separate experiment in the page:

- **Phages on the winner.** Phages attack the first species only. They hold it down, the sugar settles at the $R^*$ of the species they ignore, and both live. This is the kill-the-winner case.
- **Poison.** The terms $c_{ji}$ let each species kill the other on contact, as a bacteriocin does. Two toxins strong enough make the outcome depend on who started with more, not on who uses sugar better.
- **Washout.** Above $\mu_i$ a species cannot keep up with the flow at any sugar level, so the question of $R^*$ never arises.

The engine computes both $R^*$ values and $D^*$ in closed form and prints them beside the run, and the map of endings colours 748 runs by who is left at the end.

### A virus inside a person

The standard target-cell-limited model, the one fitted in the papers this module takes its numbers from. $T$ are cells that can be infected, $E$ cells that are infected but not yet shedding, $I$ cells that shed, $V$ free virus and $X$ a generic immune response:

$$\frac{dT}{dt} = \lambda - dT - (1-\varepsilon)\beta T V$$

$$\frac{dE}{dt} = (1-\varepsilon)\beta T V - kE, \qquad \frac{dI}{dt} = kE - \delta I - mXI$$

$$\frac{dV}{dt} = (1-\eta)pI - cV$$

$$\frac{dX}{dt} = aX\left(1-\frac{X}{X_{max}}\right)\frac{I}{I + I_h}$$

With no supply of new cells, the whole epidemic is set by one number, how many cells each infected cell infects in turn:

$$R_0 = \frac{\beta p T_0}{c\,\delta}$$

and the cells that survive follow the final-size relation, which the engine reproduces to eight digits:

$$\ln\frac{T_0}{T_\infty} = R_0\left(1 - \frac{T_\infty}{T_0}\right)$$

Blocking entry completely ($\varepsilon = 1$) leaves the two-exponential decay that Perelson used to measure $c$ and $\delta$:

$$V(t) = V_0\,\frac{c\,e^{-\delta t} - \delta\,e^{-c t}}{c - \delta}$$

The page has that experiment, and the engine matches the formula to twelve digits. $\varepsilon$ blocks entry and $\eta$ blocks production; the treatment starts on a day you choose, and the solver splits its steps exactly at that day instead of stepping over it.

### Thresholds

Phages multiply only above a certain density of bacteria. When the burst takes no time it is

$$S_P = \frac{\omega}{\phi(\beta-1)}$$

The engine extends it with the flow and the time until the burst. White cells stop growth when there are more than $r/\varepsilon$ of them and few bacteria. The page draws the first line on the chart and lists the second one in the numbers.

### The drop

The drop measures 100 × 70 × 20 µm, seen from above, and what leaves on one side comes back on the other. Each step lasts 6 seconds:

1. Bacteria swim and tumble in liquid, or push each other in gel.
2. Healthy bacteria eat, grow at the speed the food allows, and divide.
3. A phage within reach of a bacterium attaches with a probability chosen so that the well-mixed rate equals the measured `φ`.
4. An infected bacterium bursts after its own random delay.
5. A neutrophil crawls towards the nearest bacteria and eats one at a time.

The grey band shows 80% of 100 repeats made with Gillespie's method, which has the same chances but no positions. The dashes are the equations. When the drop leaves the band, space is what made the difference.

### The food in the drop

Both species, $S$ and $Q$, grow by Monod's law on one sugar $N$, and every division is paid from it:

$$\mu_i(N) = \mu_i\,\frac{N}{K_i + N}, \qquad \frac{dN}{dt} = -\frac{1}{Y}\left[\mu_S(N)\,S + \mu_Q(N)\,Q\right]$$

$K$ = 0.0727 µg/mL and $Y$ = 5e5 cells per µg are the numbers of Bohannan and Lenski for *E. coli* B. The slider counts divisions, and the yield turns them into sugar: enough for 260 divisions in this tiny volume is 3,714 µg/mL of glucose, inside the 2,000 to 4,000 of laboratory media. Since that is thousands of times more than $K$, bacteria grow at full speed until the meal is almost gone, and then stop together. The species that divides faster has eaten more of it by then.

Sugar spreads at $D_N$ = 600 µm²/s, so it crosses a bacterium's surroundings in a fraction of a second while a division takes minutes. The map is therefore the balance between spreading and the uptake $u$ of each cell at that instant, solved exactly on the periodic drop:

$$D_N \nabla^2 n(x,y) = \frac{1}{Y}\left[u(x,y) - \bar u\right]$$

The differences it finds are tiny compared with the food that is left. The page raises their contrast so that you can see who is eating, and says so. Growth uses the average food, not the map.

In the page, **What stops the bacteria** can be set to space instead of food. That is the logistic law of the earlier version, and `limit=room` in a link asks for it.

### What the magnifier shows

The engine computes where each cell is, its length, when it was infected and when it will burst. It does not compute what happens inside a cell, so the interior and the shape of the phage are drawings. The page says this under the magnifier. The drawings follow measured numbers for T4 and *E. coli*, whatever phage you chose:

| What | Size or time | Source |
|---|---|---|
| Head of T4 | 120 × 86 nm | Rao and Black 2010 |
| Tail sheath | 92.5 nm long, 42 nm after it contracts | Leiman 2010 |
| Long tail fibres | 144 nm | Leiman 2010 |
| Ribosomes | 20 nm wide, about 60,000 in a cell of 3 µm, kept out of the DNA | Castellana 2016 |
| DNA of the host pushed to the wall | 2 to 3 minutes after infection | Parson and Snustad 1975 |
| First new phages inside | After 14 minutes, the eclipse | Abedon 2001 |
| New phages after that | A straight line, 13.7 per minute | Abedon 2001, Wang 2006 |

With $b$ phages per burst and an eclipse that takes the share $e$ of the wait, a cell that has gone through the share $x$ of its own delay holds

$$n(x) = b\,\frac{x - e}{1 - e}, \qquad e = \frac{14}{14 + 110/13.7} = 0.64$$

new phages, and none before $e$.

## API

| Endpoint | Returns |
|---|---|
| `GET /api/run?mode=infection&defence=50` | A whole experiment as binary arrays |
| `GET /api/summary?mode=infection&defence=50` | Its ending, main numbers and warning, as JSON |
| `GET /api/map?mode=culture` | The map of endings |
| `GET /api/table.csv?mode=drop&seed=4` | The curves as CSV |
| `GET /api/picture.png?mode=drop&minute=30` | An image drawn by the engine |
| `POST /api/report.pdf` | The PDF report. The page sends the settings, the pictures and the text |
| `GET /api/validation`, `GET /healthz` | Accuracy report and health check |
| `GET /api/qr.svg?text=http://...` | QR code of a link |
| `GET /api/instance`, `GET /api/addresses` | Identifier of the running program, and addresses that may reach it |

All of them take the same parameters as the address bar of the page. Wrong ones get a 400 answer with the reason.

```bash
curl "http://localhost:8000/api/summary?mode=infection&defence=50"
```

In PowerShell, write `curl.exe` instead of `curl`.

## Design decisions and trade-offs

- **Two ways of simulating, on purpose.** Equations handle ten billion bacteria in a millisecond, but cannot say that the last three were lucky. Agents can, and they stop being practical at a few hundred. The page shows both on the same chart.
- **The whole film is computed before it plays.** A drop travels to the browser as a recording, so you can drag the time back and forth. Adding cells at minute 30 computes the run again with the same random numbers, and the first 30 minutes stay identical.
- **Rust inside Python instead of a separate server.** Flask and the engine share one process. The cost is a compile step.
- **My own solver instead of a library.** It is about 200 lines, handles doses and extinction, and is checked against SciPy. An earlier version timed extinction by the output grid and could be half an hour off, so now it shortens its steps when a population is about to vanish.
- **Movement is slowed on screen.** A real *E. coli* swims 30 µm per second and would cross the picture in a blink. The times of growth, infection and eating are not changed.
- **The whole drop first.** An earlier version filled the window with about two thirds of the drop and painted soft shapes behind it. It looked fuller and hid what was happening. Now everything fits, and closeness is the job of the magnifier.
- **Phages are drawn larger than they are**, two to six times depending on the size of the window, or they would be invisible. The page prints the factor. It draws up to 7,000 of them, and says so when it has to leave some out.
- **Phages come from a prepared sheet of pictures.** The browser draws each one once in 48 directions and stamps it. On a page of 1600 × 950 drawn without a graphics card, the most crowded moment of the default run went from 64 to 34 ms per frame, while showing every phage instead of one in three.
- **One definition of an experiment.** The page, the links, the exports and the MCP server read the same parameters through `web/views.py`.
- **The page is in English only.** The browser can translate it, so I removed the Spanish version instead of keeping two texts in step.
- **The browser draws the pictures of the PDF and the server lays it out.** The sprites live in the page, and drawing them twice would let the two versions drift apart. The numbers go the other way: the server runs the engine again. The equations are placed as images, so their text cannot be selected.
- **Canvas and SVG without a framework.** There is no front-end build step, and KaTeX is included in the repo, so the page works offline.

## Limitations

- The infection is one model fitted to one kind of mouse, one bacterium and one phage. People differ in every one of these numbers.
- White cells are neutrophils only. There are no antibodies, macrophages, inflammation damage or antibiotics.
- Bacteria have one defence, resistance that blocks the phage completely. Real ones also use CRISPR, and phages evolve in return.
- There is no biofilm and no temperate phage that hides inside the genome.
- The infection treats the lung as well mixed. Real lungs have corners where bacteria hide.
- Because phages multiply without limit of place, the size of the dose hardly matters here. In a patient it can.
- In the drop, resistance is far more frequent than in nature. At the real rate, about one in 35 million divisions, you would never see it in 100 bacteria.
- Phages in the drop stop at 60,000.
- The food in the drop is mixed when it comes to growth: the map is for looking. Infected bacteria do not eat, dead ones do not feed the others, and nothing is excreted. Oxygen is never short.
- The speed of the second species in the drop, 43 minutes per division, is my choice and not a measurement. Its need for sugar, 0.02 µg/mL, is the same choice as in the flask, and its yield is that of *E. coli* B.
- What the magnifier shows inside a cell is a drawing with measured sizes and times. It has fewer than 1 in 70 of the ribosomes, and the colours are invented.
- Near the edges of the chemostat map, isolated squares appear. They come from runs where the population falls close to one cell, and a tiny change decides whether it survives.
- The original papers of Bohannan and Lenski (1997), Roach and others (2017) and Stafford and others (2000) are cited through later works that reuse their numbers. I could not read them in full.
- The catalogue has 17 phages, not the 20 I set out to collect. I only used phages whose four numbers I could read in one table with its own conditions. Sixteen came from De Paepe and Taddei, φ6 from Vidaver and others; for P22, SPP1 and other non-coliphages I could not reach a primary table during this work, and I would rather ship sixteen sourced phages than twenty with four invented numbers.
- The catalogue gives the rates of each phage, not its host range. Choosing φ6 in a mode whose bacterium is *E. coli* gives you φ6's rates on a bacterium it does not infect. The page prints the real host; it does not stop you.
- Both catalogue tables were read from PDFs by hand, twice. A transcription error is possible in a way it is not for a number copied from text.
- The second species in the competition has two numbers, its speed and its sugar need, that are my choice and not a measurement. They are chosen to put the crossing flow inside the range of the sliders. Füchslin and others (2012) show real cases where the R* prediction fails outside the chemostat.
- The coloured "both still here" squares on the map of endings mean exactly that: both species were still above one cell when the run ended. It is not proof of lasting coexistence.
- The human virus module has no antibodies, no T cells beyond one generic response, no tissue damage, no reinfection and no drug resistance. Its immune response is not fitted to anything: the published fits have none.
- Turning that immune response on hardly changes the influenza peak, because the virus runs out of target cells first. That is what the model says; it is not what happens in a person.
- Nothing in the human virus module was validated against a patient dataset. It was validated against the equations of the papers and against the R0 they print.
- The PDF holds one run. With two experiments side by side, it exports the one you selected.
- On an iPhone, Full screen hides the panels but the browser keeps its own bars.
- I tested the page in Chrome on Linux, including a phone-sized window. I have not run it on Windows, on a real phone or in GitHub Actions.

## Configuration

Copy `.env.example` to `.env` to change a value.

| Variable | Purpose | Default |
|---|---|---|
| `PORT` | Port of the page | `8000` |
| `THREADS` | Requests handled at the same time | `4` |
| `HOST` | Address to listen on, outside Docker only | `0.0.0.0` |
| `BIND_ADDRESS` | Address the Docker port is published on | `0.0.0.0` |
| `PUBLIC_URL` | Address written in shared links | Found by the page |
| `COMPUTER_NAME` | Name used to look for the address from Docker | Windows fills it in |

## Troubleshooting

| Problem | Cause and fix |
|---|---|
| `ports are not available` or `address already in use` | Another program uses port 8000, perhaps another project of mine. Put `PORT=8080` in `.env` and start again. |
| `docker: error during connect` on Windows | Docker Desktop is not running. Start it and wait until it says it is running. |
| `429 Too Many Requests` while building | Docker Hub limits anonymous downloads. Wait a while, or run `docker login`. |
| `ModuleNotFoundError: phage_engine` | The engine is not compiled in this environment. Use the start script, or run `maturin develop --release --manifest-path engine/Cargo.toml` with the virtual environment active. |
| `link.exe not found` on Windows | Install "Desktop development with C++" from the Visual Studio Build Tools. |
| The phone cannot open the shared link | Check that both devices use the same Wi-Fi and that it is not a guest network. On Windows, allow Docker or Python through the firewall for private networks. |
| The page opens and nothing moves | It waits for you. Press **Start** or `Space`. |
| The curve under the drop is missing | It starts folded so that the drop gets the space. Press **Show the curves** or `P`. The page remembers your choice. |
| An old link to a drop gives another result | Bacteria now grow on food. Add `&limit=room` to the link to run it as before. |
| `container name "/phage-immune-lab" is already in use` | Another copy of the project is running. Stop it with `docker rm -f phage-immune-lab`. |
| Claude shows the server as failed | The container is not running. Start it with `docker compose up -d` and restart Claude. |
| The agent answers but the page does not move | Turn on **Follow the agent** under **Agents**, and run the page and the agent the same way, both in Docker or both outside. |
| The video button is missing or fails | The browser cannot record a canvas. Use a recent Chrome or Edge. |

## Sources

- Infection model and its parameters: [Rodriguez-Gonzalez and others, 2020, *Quantitative Models of Phage-Antibiotic Combination Therapy*](https://pmc.ncbi.nlm.nih.gov/articles/PMC7002117/)
- Why phages and white cells need each other: [Leung and Weitz, 2017](https://www.biorxiv.org/content/10.1101/057927v3), and the mouse experiments of [Roach and others, 2017](https://pubmed.ncbi.nlm.nih.gov/28704651/), read through the [summary of the Pasteur Institute](https://www.pasteur.fr/en/press-area/press-documents/phage-therapy-synergy-between-bacteriophages-and-immune-system-essential)
- How fast neutrophils kill, and how many are needed: [Li and others, 2004](https://pmc.ncbi.nlm.nih.gov/articles/PMC2212745)
- Chemostat of Bohannan and Lenski, 1997: values as listed by the [phage chemostat simulator](https://chemostat.phage.org/)
- Phage T4 in rich broth, its eclipse and how fast new phages appear: [Abedon, Herschler and Stopar, 2001](https://pmc.ncbi.nlm.nih.gov/articles/PMC93152)
- New phages pile up in a straight line after the eclipse: [Wang, 2006](https://pmc.ncbi.nlm.nih.gov/articles/PMC1456144)
- Shape of T4: [Rao and Black, 2010](https://pmc.ncbi.nlm.nih.gov/articles/PMC3012670) for the head, [Leiman and others, 2010](https://pmc.ncbi.nlm.nih.gov/articles/PMC3004832) for the tail and fibres
- Ribosomes and DNA inside *E. coli*: [Castellana and others, 2016](https://pmc.ncbi.nlm.nih.gov/articles/PMC4995950)
- DNA of the host pushed aside after infection: Parson and Snustad, 1975, read through BioNumbers [114790](https://bionumbers.hms.harvard.edu/bionumber.aspx?id=114790)
- Diffusion of glucose: Stein, 1990, read through BioNumbers [104089](https://bionumbers.hms.harvard.edu/bionumber.aspx?id=104089)
- Diffusion of phage T4: [Badireddy and Chellam](https://skoge.folk.ntnu.no/prost/proceedings/aiche-2006/data/papers/P57666.HTM)
- Speeds of *E. coli* and neutrophils: BioNumbers [109418](https://bionumbers.hms.harvard.edu/bionumber.aspx?id=109418) and [112247](https://bionumbers.hms.harvard.edu/bionumber.aspx?id=112247)
- Meaning of the phage thresholds: [Cairns and others, 2009](https://pmc.ncbi.nlm.nih.gov/articles/PMC2603284)
- Sixteen phages measured side by side: [De Paepe and Taddei, 2006, *Viruses' Life History*](https://pmc.ncbi.nlm.nih.gov/articles/PMC1475768/), Table 1
- Phage φ6: [Vidaver, Koski and Van Etten, 1973](https://digitalcommons.unl.edu/plantpathpapers/69/), Table 2
- Competition for one resource and the R* rule: [Tilman, 1977](https://doi.org/10.2307/1935608) and the review of [Smith and Waltman, *The Theory of the Chemostat*](https://doi.org/10.1017/CBO9780511530043); a case where the prediction fails: [Füchslin and others, 2012](https://pmc.ncbi.nlm.nih.gov/articles/PMC3280136/)
- Influenza inside a person: [Baccam and others, 2006, *Kinetics of Influenza A Virus Infection in Humans*](https://pmc.ncbi.nlm.nih.gov/articles/PMC1563736/), Tables 1 and 2
- HIV in the first months: Stafford and others, 2000, collected by [Alizon and Magnus, 2012, *Modelling the Course of an HIV Infection*](https://pmc.ncbi.nlm.nih.gov/articles/PMC3497040/), Table 1
- The two-exponential decay after treatment: [Perelson and others, 1996](https://doi.org/10.1126/science.271.5255.1582), read through the review above
