# phage-immune-lab

An interactive simulator of three enemies in one place: bacteria, the viruses that hunt them (bacteriophages, or phages) and white blood cells. You can follow every cell in a microscopic drop, look inside one with a magnifier, grow millions of them in a flask, treat an infected mouse lung with phages and see who wins, set two bacterial species to compete for the same food, or watch influenza, HIV-1 or HPV 16 infect human cells one by one.

It is built to be watched. The simulation has the whole screen and the curves are in the exported report, not over the picture.

Sixteen real phages can be chosen by name, with the rates measured for each one.

The engine is written in Rust: a differential equation solver, a random simulation of single cells, and a 2D world where every bacterium, phage and white cell has a position. Flask loads it as a Python module and serves the page. The numbers come from published experiments, listed under [Sources](#sources).

The project also has a small MCP server, so an AI agent such as Claude can run experiments with the same engine and move the page while you watch.

**This is a tool for learning, not a medical one.** The mouse infection and the human virus module are published models fitted to published data. Neither can guide any treatment.

![A run from Start: the whole 160 by 100 um drop, closed by walls, with phages infecting bacteria and white cells eating them](docs/img/00-drop.gif)

## What is new in this update

This is an update of a repository that was already published, not a new project. It carries two rounds of work and everything below changed in this version.

- **The drop is as wide as the screen.** The world is now 160 × 100 µm and 20 µm deep, the shape of a window instead of a square, so the picture reaches both edges and there are no empty bands beside it. All of it is on the screen at once.
- **The drop has walls.** Nothing crosses an edge any more: bacteria, phages and white cells bounce off the four walls, and the food map is solved with no-flux boundaries instead of a periodic one. Two Rust tests check it: nothing leaves the box, and the food map is mirror-symmetric about every wall.
- **The curves left the screen.** The page is the animation: the counts beside it and the picture, nothing else. Every chart, the phase plot and the band of random repeats are now drawn in the PDF report, which is where a curve can be read at leisure. The tabs are two, Simulation and Information.
- **No phages unless you ask for them, and now with a button.** The phage slider is gone from the drop. A drop starts empty of phages and **Add 20 phages now** drops twenty into the middle at the minute you are watching. The run is recomputed from that moment, so the part you already saw does not change.
- **Each human virus is drawn as the tissue it infects.** The airway is a lining of ciliated columnar cells under its mucus, the blood is a field of CD4 cells among virions, the skin is four layers of cells from the basal floor to the surface. No phage and no neutrophil is ever drawn in a human virus: those belong to the bacteria modes. The virions have the shape of their own virus, spiky for influenza, cone-cored for HIV, faceted for HPV.
- **HIV-1 is back,** as the third human virus, with the rates of Stafford and others 2000 as collected by Alizon and Magnus 2012: the peak three weeks in, the set point that follows, and five stages of entry with a citation each.
- **The pictures of the scenes are drawn by the engine.** A new Rust renderer, [`engine/src/scene.rs`](engine/src/scene.rs), draws the flask, the lung, the airway, the blood and the skin, and picks the telling moment of each run by itself. Every thumbnail in the list of experiments now shows what that experiment looks like, instead of a curve that looks like every other curve.
- **The scenes say what they contain.** All 35 of them were renamed: *Phages, white cells and bacteria*, *White cells against bacteria*, *HIV infecting CD4 cells*, *HPV 16 infecting skin cells*, *Phages and white cells clear a lung*.
- **The screen has two phases.** While you set the experiment the picture is small and the controls have the page. Press Start and the simulation takes the page: the menu becomes a bar across the top with the title, the two tabs and the tools, and the settings come back as an overlay over the run.
- **A new Rust model for HPV:** a stratified epithelium with a fixed floor of dividing basal cells, the layer above, the maturing layers and the surface that is shed, after Murall et al. 2019, *Epithelial stratification shapes infection dynamics* (Eq 3, Tables 1 and 3). Virions appear only when an infected surface cell is shed. Three accuracy checks and six Rust tests come with it.
- **Each virus brings its own page:** the receptor it uses, five stages of infection with a citation each, its own curves in the report, its own drawing, its own equations, and the gaps the paper leaves.
- **The PDF lists every setting of the run,** grouped as in the controls, including the ones inside **More options**, the ones hidden because they belong to another kind of virus, and the phages you added by hand.
- **The QR code is gone from the page.** Share and its dialog are no longer shown. The code and the `/api/qr.svg` route are still in the repository, unused, for when the feature comes back.
- **Side by side.** Comparing two runs whose lengths differ by more than eight times now gives each its own clock, so influenza over twelve days and HPV over three years can be watched together.
- **Scenes and tests.** The catalogue has 35 scenes, and the suites are 44 Rust tests, 208 Python tests and 28 accuracy checks.

![Influenza in the airway on day 2 and HIV in the blood on day 31, side by side](docs/img/05-compare.png)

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
| Modelled on | *E. coli* B in a glucose chemostat, against a slower species that needs less sugar | Influenza A H1N1 in volunteers, HIV-1 in untreated patients, HPV 16 in a patch of epithelium |
| Fastest division | 53.8 min and 92.4 min | - |
| Sugar for half speed | 0.0727 and 0.02 µg/mL | - |
| Target cells | - | 4e8 in the airway, 10 per µL of blood, or 1,000 dividing basal cells in the patch |
| Virus made per cell per day | - | 0.046 TCID50/mL, 850 virions, or 10,000 virions per shed surface cell |
| Virus cleared per day | - | 5.2, 3, or 1.18 |
| Source | Bohannan and Lenski 1997; the rival's two numbers are my choice | Baccam 2006, Stafford 2000, Murall 2019 |

![The whole drop after half an hour, with the live counts beside it](docs/img/01-drop.png)

The drop itself is 160 × 100 µm and 20 µm deep, a volume of 320 pL, and the food map that covers it is a grid of 64 × 40 squares of 2.5 µm each.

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

The three viruses are chosen to be opposites, because the page is about how a virus infects a human cell and not about one curve. Each of them is drawn as the tissue it infects, and the picture is the page: the airway and its lining, the blood and its CD4 cells, the four layers of the skin.

| | Influenza A H1N1 | HIV-1 | HPV 16 |
|---|---|---|---|
| Where it starts | The cells lining the nose and the throat | The CD4 cells travelling in the blood | The dividing cells at the bottom of the skin or the mucosa, reached through a scratch |
| The door | Haemagglutinin on alpha-2,6 sialic acid | gp120 on CD4, and then CCR5 | Heparan sulfate on the surface and the basement membrane |
| What the model counts | Target cells, cells in the eclipse phase, shedding cells, free virus | The same four, plus new cells arriving and old ones dying | Four healthy layers, the same four infected, free virions, the defence |
| Target cells | 4e8 in the upper airway | 10 per µL of blood, renewed at 0.17 per day | 1,000 dividing basal cells in the patch |
| Virus made | 0.046 TCID50/mL per cell per day | 850 virions per cell per day | 10,000 virions per shed surface cell, and only at the surface |
| Virus cleared per day | 5.2 | 3 | 1.18 |
| Infected cell lives | 1/5.2 day | 2.6 days | It climbs to the surface and is shed |
| Speed | Peak on day 2.3, gone by day 8.4 | Peak on day 23, then a set point of 111 virions per µL that never clears | Peak around day 544, patch cleared after about four years |
| R0 | 21.8 | 4.7 | Not defined for this model |
| Source | Baccam et al. 2006, Table 2 | Stafford et al. 2000, through Alizon and Magnus 2012, Table 1 | Murall et al. 2019, Tables 1 and 3 |

Influenza's number of target cells was fixed, not fitted, by the authors, and the fit has no antibodies, so it stops being valid after about a week. The HIV set has no adaptive immunity and no latent reservoir, so it says nothing about what happens after these first months, and its clearance rate is the least certain number in it: published estimates run from 3 to over 100 per day. Everything in it is counted per microlitre of blood, while most of the virus and most of the infected cells are in lymph tissue the model does not have. For HPV the paper gives no starting number of immune effectors, and the growth rate of the response was calibrated by the authors rather than measured; with the published numbers the patch clears after about four years, while cohorts see 62.8% of HPV 16 infections regress within three (Insinga et al. 2007). Nothing in the HPV model turns into cancer: the virus never integrates into the DNA of the cell. All of this is written in the page as well.

## Why this project

- Why does a handful of phages take half an hour to do nothing visible, and then wipe out everything in minutes?
- Why can phages and bacteria live together for weeks in a flask, and why does more food make that end?
- Why do phages alone fail to cure an infection that white cells cannot stop either, when both together succeed?
- Two species eat the same sugar. Does the faster one win, or the hungrier one?
- Why does influenza peak on day two and end on day eight, when nothing kills it but the lack of cells left to infect?
- When is a smooth equation good enough, and when does the luck of a few cells decide?

## Results

These 28 checks run live behind the **Accuracy** button and in the Rust tests. Every one compares the engine against a result that can be worked out on paper, or against a number printed in a paper.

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
| Phages in the drop, mean of 96 runs against the equations | 1.8% | 5% |
| White cells in the drop, mean of 96 runs against the equations | 14.6% | 20% |
| Two species eating one sugar in the drop, mean of 40 runs against Monod | 0.8% | 5% |
| Food map against the exact diffusion of a rippled uptake | 3.5e-11 | 1e-9 |
| The species with the lower R* wins and the food left equals that R* | 1.0e-7 | 1e-4 |
| The winner swaps around the crossing dilution rate, wrong cases out of 2 | 0 | 0 |
| Phages on the better competitor let both live, food left at the rival R* | 9.0e-15 | 1e-3 |
| Bacteria born = alive + burst + eaten + washed out + poisoned | 3.4e-8 | 1e-6 |
| Cells left after the illness against the exact final-size formula | 2.0e-8 | 1e-3 |
| Virus falling after entry is blocked, against the exact two-exponential curve | 7.2e-12 | 1e-5 |
| Long infection against its exact resting point | 3.4e-15 | 1e-4 |
| Cells infected = waiting + shedding + dead | 7.0e-15 | 1e-6 |
| Healthy skin stays at its resting layers | 0 | 1e-6 |
| Infected cells entered and born = alive + killed + shed | 4.7e-15 | 1e-6 |
| Virions against the quasi-steady value their cells support | 0.5% | 2% |
| Influenza R0 from the published rates against the published R0 (Baccam et al. 2006) | 2.7% | 5% |
| White cells needed to stop growth against `g/k` (Li et al. 2004) | 2.4e-5 | 1e-3 |
| Mouse lung: only phages plus white cells cure it, wrong cases out of 3 | 0 | 0 |

The Python tests also solve the chemostat and the first ten hours of the infection again with SciPy, from equations written separately. The curves agree within 0.1% and 0.01%.

Timings on a 4-core 2.1 GHz Xeon, called from Python:

| Work | Time |
|---|---|
| Infection, 96 hours | 0.6 ms |
| Chemostat, 200 hours with 20 stages of infection | 3.3 ms |
| Drop, 90 minutes, with its food map and 100 random repeats for the band | 95 ms |
| Drop with two species, 120 minutes | 176 ms |
| Map of 748 infections | 58 ms |
| Map of 748 chemostats | 399 ms |
| Two species competing, 400 hours | 0.5 ms |
| The same with phages, 800 hours | 1.8 ms |
| Influenza, 12 days | 0.5 ms |
| HIV-1, 150 days | 0.6 ms |
| HPV 16, 1,095 days | 0.8 ms |
| Map of 748 competitions | 52 ms |

### What stood out

- **Together they cure what neither cures alone.** With normal defences and a dose after 2 hours, the model clears the lung in 15 hours. Phages alone leave the resistant mutants in charge. White cells alone are overwhelmed, because each one can only eat so fast.
- **Delay matters more than dose.** In this model one phage per gram ends the same way as a hundred million, because phages multiply. With half the white cells, a first dose at 4 hours still clears the infection and one at 8 hours does not.
- **More food can kill the bacteria.** With five times more sugar in the chemostat, the phages grow so much that both populations crash.
- **The simple theory has a blind spot, and a bigger drop makes it worse.** White cells in the drop are 14.5% less effective than the equations say, and more repeats do not shrink the gap. They empty their surroundings faster than bacteria swim back in. In the 100 × 70 µm drop that wrapped around at the edges the same gap was 4%, in the 100 × 100 µm closed drop it was 12.4%, and in this 160 × 100 µm one it is 14.5%. Every step that makes the world larger or harder to cross makes the well-mixed equation a worse description of it. The accuracy limit for that check was moved from 8% to 15% and now to 20% for the same reason.
- **The hungrier species beats the faster one.** With the sugar of Bohannan and Lenski, a species that divides in 92 minutes but needs 0.020 µg/mL of sugar drives out one that divides in 54 minutes and needs 0.073. It leaves less food behind, and the faster species cannot pay its own washout at that level. Open the tap past 0.33 per hour and the result reverses: above that speed the faster species is the one that leaves less sugar behind. The engine computes that crossing point from the four rates, and the map of endings shows the line.
- **Phages can save the loser.** Add phages that attack only the better competitor and both species live. The sugar settles exactly at the level set by the species the phages ignore, which is the prediction, to fifteen digits.
- **Influenza runs out of targets, not of luck.** With the published rates, the peak is on day 2.3 and the virus is gone by day 8.4, and by then almost no uninfected cell is left. Turning the generic immune response on barely moves the peak.
- **HIV does not run out of targets, and that is the whole difference.** New CD4 cells keep arriving, so with the Stafford rates the virus peaks on day 23 at 1,428 virions per µL, falls back and settles at 111, where it stays. One in five target cells is left and 28.6% of the cells in the model have been through an infection. Each infected cell infects 4.7 others, a fifth of what influenza manages, and the infection still never ends: a virus that cannot win fast enough to exhaust its hosts wins slowly instead. Blocking 99% of new infections from day 40 empties the blood on day 74 and the cell count comes back above where it started.
- **HPV is slow because the tissue is slow.** With the published numbers the virions peak on day 544 and the patch is clear after about four years. Nothing in the model is fast: the virus is only packed into particles when an infected cell reaches the surface, and the defence takes months to build up on the infected cells at the bottom. Set the killing rate to zero and the patch never clears; set it eight times higher and the patch is clear on day 843.
- **One number checks out from another lab.** The infection model needs 9.1 million white cells per gram to stop the bacteria. Li and others measured about 7.7 million per mL in rabbit skin, with a different bacterium.

## What the page does

- **Waits for you.** Nothing runs when the page opens. You set the bacteria, the phages, the white cells and the food, and press Start. Pause stops the run, Reset clears it and keeps your settings. If you change a setting afterwards, the page says that you are still looking at the previous run.
- **Shows the whole drop.** All 160 × 100 µm fit on the screen, from edge to edge, on a phone too, and the four sides are walls: nothing leaves, everything bounces back. Zooming in is optional, and **Whole drop** brings everything back.
- **Has a magnifier.** It follows the mouse, and the wheel changes its power. It shows the DNA and ribosomes of a bacterium, how many new phages an infected one has built, and the shape of a phage. See [What the magnifier shows](#what-the-magnifier-shows).
- **Keeps count.** Beside the drop: who is alive, how much food is left, how many divided, burst or were eaten, and what happened in the last five minutes.
- **Gives the screen to the simulation.** While you set the experiment the picture is small and the controls have the page. Once you press Start the simulation takes the page and everything else becomes a bar across the top: the title, the Simulation and Information tabs, and the tools. The settings come back as an overlay over the run. Full screen leaves only the picture and the time bar. All five modes share this layout.
- **Keeps the curves for the report.** There is no chart over the picture. The counts, the phase plot and the band of 100 random repeats are drawn in the PDF, where they can be read without taking the screen from the thing they describe.
- **Shows single cells.** You see phages attach, bacteria turn orange and burst, and neutrophils crawl after their prey. Every gold speck is a phage of the simulation: nothing is there for decoration. Click to add more of any of them at that moment.
- **Makes them share a meal.** The violet background of the drop is its food, darker where it is being eaten. A second species can eat from it, and the phages ignore that species.
- **Explains what you see** in plain words, with the equations and the numbers already in place.
- **Starts from famous experiments.** Thirty-five of them open with one click, each named for what it contains, and each with a picture of itself rather than a curve.
- **Teaches in eight steps.** The Learn button goes from one dividing bacterium to two species fighting over sugar and to the three human viruses. The lesson stays beside the simulation while it runs.
- **Follows a virus into a human cell.** Influenza, HIV-1 and HPV 16: each says which receptor it uses and walks through five stages of infection, each with its own citation, and each has its own equations and its own drawing of the tissue it infects. Nothing from the bacteria modes appears there: no phage, no neutrophil.
- **Adds phages when you ask.** A drop starts without any. One button drops twenty into the middle at the minute you are watching, and the run continues from there.
- **Names real phages.** Sixteen of them, with the rates measured for each, the host it grows on, the paper and what that paper does not say.
- **Maps the endings** for an agent or a script. A coloured map of 748 experiments is served by `/api/map` and by the MCP server; it is no longer drawn in the page.
- **Compares two experiments** side by side, with the same clock when the two runs last about as long, and keeps your own in the browser.
- **Warns you** when a setting leaves what has been measured.
- **Writes a PDF report** of the run: pictures at the start, the middle, the end and any moment you marked, each with its minute and its counts, plus the curves, the results, every setting you used and the explanation.
- **Exports** a PNG, a CSV or a video. The address bar always holds the current settings, so a link reopens the same run.
- **Works from the keyboard** and adapts to a phone.

## Screenshots

| | |
|---|---|
| ![The page before Start](docs/img/25-start.png) The page as it opens: the picture is small, the controls have the page, and each experiment in the list shows itself. There are no phages unless you add them. | ![The whole drop while it runs](docs/img/01-drop.png) Once you press Start the simulation takes the page, edge to edge. The whole 160 × 100 µm drop is on screen and the four sides are walls. |
| ![The settings over a running drop](docs/img/29-settings-over-run.png) **Settings** brings the controls back as an overlay without stopping the run. | ![The button that adds phages](docs/img/28-add-phages.png) The drop has no phage slider. One button drops twenty phages into the middle at the minute you are watching. |
| ![The explanation of the run](docs/img/07-info.png) **Information** is the other tab: what happened, in numbers, with the equations and the sources. | ![The magnifier over an infected bacterium](docs/img/26-magnifier.png) The magnifier over a bacterium about to burst, with the new phages inside. |
| ![Influenza inside a person](docs/img/15-body-flu.png) Influenza in the airway: the lining of ciliated cells, the ones that are shedding virus in orange, and the banner that this is not a medical tool. | ![HIV in the blood](docs/img/13-body-hiv.png) HIV-1 in the blood: CD4 cells among the virions, thinning out as the months pass. |
| ![HPV 16 in the skin](docs/img/16-body-hpv.png) HPV 16 in a patch of epithelium: the four layers of the tissue, the virions above the surface and the defence below. | ![Influenza and HIV side by side](docs/img/05-compare.png) Two viruses side by side, each with its own clock: influenza on day 2, filling the airway, and HIV on day 31, with the CD4 cells already thinning. |
| ![What the page says about HPV](docs/img/30-hpv-information.png) The Information tab of the HPV run, with its own equations and its own numbers. | ![The receptor and the stages of HPV](docs/img/18-virus-sources.png) Each virus says which door it uses and how it infects a cell, stage by stage, with a citation on every stage. |
| ![The sliders of the skin model](docs/img/31-hpv-settings.png) The sliders of the skin model: the layers, the burst at the surface and the immune response. | ![Two species in the drop with phages](docs/img/27-two-species.png) Two species and one meal. The phages attack only the blue one, and the green one keeps the food. |
| ![A plaque opens in a gel](docs/img/04-plaque.png) In a gel, bacteria cannot swim and the hole grows from the centre. | ![Two species competing for sugar](docs/img/12-rivals.png) Two species in one chemostat. The slower species needs less sugar and takes everything. |
| ![Two species poisoning each other](docs/img/19-poisons.png) Two species with the same appetite, each poisoning the other: the one that started with more wins. | ![Infection with half the white cells](docs/img/02-infection.png) An infected lung with half the white cells. |
| ![Chemostat](docs/img/03-chemostat.png) Hunter and prey in a chemostat, phages against bacteria with the sugar running through. | ![The seventh step of the Learn mode](docs/img/06-learn.png) The Learn mode runs beside the simulation, eight steps from one dividing bacterium to the human viruses. |

The phage picker carries the host, the paper and the gaps of each phage:

| | |
|---|---|
| ![T4 in the catalogue](docs/img/21-phage-catalogue.png) | ![phi6 and its missing decay rate](docs/img/22-phage-sources.png) |

![Accuracy report](docs/img/09-accuracy.png)

The accuracy report above is computed by the running server.

The equations of each mode are in the page, with the numbers already in place:

| | |
|---|---|
| ![The competition equations](docs/img/14-rivals-maths.png) Monod for two species, and the R* of each. | ![The within-host equations](docs/img/17-body-maths.png) Target cells, eclipse phase, shedding cells and free virus. |

Full screen leaves nothing but the picture and the time bar, and on a phone everything moves into the same two tabs:

| | |
|---|---|
| ![The drop on the full screen](docs/img/24-full-screen.png) | ![The page in a phone-sized window](docs/img/08-phone.png) |

<details>
<summary>Test run</summary>

![Rust and Python tests](docs/img/10-tests.png)

</details>

## The PDF report

**Export** opens this window. Choose the pictures you want: the start, the middle and the end, the moment on screen, the moments you marked, or all of them.

![The export window with two marked moments](docs/img/23-export.png)

To mark a moment, press **Mark moment** or `M` while the run plays. A yellow tick stays on the time bar, and clicking it takes you back there. You can keep twelve. Changing a setting starts another run, so the marks are cleared; adding cells to the drop keeps them.

![The first two pages of a report on HIV](docs/img/20-pdf-report.png)

This is where the curves live. The page redraws each picture from the recording of the run, so you can export the start after watching the end, and in the drop every picture shows the whole drop, whatever part you were looking at. The curves and the counts are not copied from the screen: the server runs the engine again from the settings and draws them itself, which is also why taking the charts out of the page cost the report nothing. The report ends with every setting of the run, the phages you added by hand included, the number of the run and a link that repeats it.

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
| `C` `I` | Show or hide the controls and the Information tab |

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
| `run_virus` | Influenza, HIV-1 or HPV 16 inside a person, always with the medical warning |
| `change_experiment` | Any setting of the last experiment |
| `map_endings` | 748 runs across two settings, summarised by how they end. The page no longer draws this map; the agent and `/api/map` still produce it |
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
- *How hard does the immune response have to hit for an HPV patch to clear?*
- *Run HIV for 150 days, then block 99% of new infections from day 40 and tell me what changes.*

![Four tool calls and their answers](docs/img/11-agent-session.png)

This session answers the last question. It was recorded with the MCP Python client, and the answers are shortened. I have not tested a full chat in Claude Desktop, ChatGPT or Gemini.

## Share an experiment with another device

The address bar always holds the current settings, so a link reopens the same experiment, down to every random event. Copy it and any phone or laptop on the same Wi-Fi can open it while the program runs, as long as the address is the network address of your computer and not `localhost`. The Share button and its QR code are not shown in this version; the code and the `/api/qr.svg` route are still in the repository, unused.

The page looks for that address by itself and only offers one after checking that this program answers there. Docker hides the address of the computer from the container, so the search can fail. In that case the page asks for the IPv4 address once and remembers it. On Windows it is under **Settings > Network & internet > Wi-Fi > properties of your network**.

The program is open to your local network by default and has no password. Visitors can look and compute, but they cannot reach your files or change what your screen shows. On a network you do not trust, put `BIND_ADDRESS=127.0.0.1` in `.env` (or `HOST=127.0.0.1` outside Docker) and start again.

## Architecture

```mermaid
flowchart LR
    B[Browser<br>canvas, KaTeX] -- HTTP --> F[Flask<br>checks parameters]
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
│   ├── src/render.rs          the drop, drawn without a browser
│   ├── src/scene.rs           the flask, the lung and the three human tissues, drawn the same way
│   ├── src/python.rs          the Python bindings
│   ├── tests/                 Rust tests
│   └── examples/validate.rs   the accuracy report in the terminal
├── web/                       Flask app, page, styles, and JavaScript modules
│   ├── static/js/film.js      draws the drop
│   ├── static/js/vessel.js    draws the flask, the lung and the three human tissues
│   ├── static/js/sprites.js   the stamps: bacteria, phages, white cells, virions, human cells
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

### A virus in the skin and mucosa

HPV cannot use the model above, because the cell it infects and the cell that makes virus are not the same cell: the virus enters a dividing cell at the bottom and is only packed into particles when that cell's descendants reach the surface. The engine follows four layers after Murall et al. 2019, with $I_b$, $I_p$, $I_d$, $I_s$ the infected cells of each layer, $V$ the free virions and $Z$ the defence:

$$\frac{dI_b}{dt} = (1-\varepsilon)\rho V (B - I_b) + \left[f_b\gamma_b\theta_b - \kappa Z\right] I_b$$

$$\frac{dI_p}{dt} = f_b\gamma_b(1-\theta_b) I_b + \left[f_p\gamma_p\theta_p - \kappa Z\right] I_p$$

$$\frac{dI_d}{dt} = f_p\gamma_p(1-\theta_p) I_p + \left[g\theta_p - m - \kappa Z\right] I_d$$

$$\frac{dI_s}{dt} = \left[g(1-\theta_p) + m\right] I_d - \left[s + \kappa Z\right] I_s$$

$$\frac{dV}{dt} = s\beta I_s - cV, \qquad \frac{dZ}{dt} = \sigma I_b Z$$

The healthy layers follow the same equations with $f = 1$ and no $g$. $\theta$ is the division bias: negative means a dividing cell tends to send its children upwards, which is how a layer feeds the one above it. The floor of dividing cells $B$ is fixed, so infected and healthy basal cells compete for the same places.

Three things follow and the engine checks all three. Healthy skin with no virus stays exactly at its resting layers, which can be written in closed form:

$$U_p = \frac{\gamma_b(1-\theta_b)B}{-\gamma_p\theta_p}, \qquad U_d = \frac{\gamma_p(1-\theta_p)U_p}{m}, \qquad U_s = \frac{m U_d}{s}$$

Every infected cell that entered or was born is later alive, killed or shed, to fifteen digits. And when the layers stop moving the virions settle at $s\beta I_s / c$, which they reach to within 0.5%.

### Thresholds

Phages multiply only above a certain density of bacteria. When the burst takes no time it is

$$S_P = \frac{\omega}{\phi(\beta-1)}$$

The engine extends it with the flow and the time until the burst. White cells stop growth when there are more than $r/\varepsilon$ of them and few bacteria. The Information tab prints both, in the units of the mode you are running.

### The drop

The drop measures 160 × 100 × 20 µm, seen from above, and the four edges are walls: a cell or a phage that reaches one is reflected back, keeping its speed. Each step lasts 6 seconds:

1. Bacteria swim and tumble in liquid, or push each other in gel.
2. Healthy bacteria eat, grow at the speed the food allows, and divide.
3. A phage within reach of a bacterium attaches with a probability chosen so that the well-mixed rate equals the measured `φ`.
4. An infected bacterium bursts after its own random delay.
5. A neutrophil crawls towards the nearest bacteria and eats one at a time.

In the report, the grey band shows 80% of 100 repeats made with Gillespie's method, which has the same chances but no positions, and the dashes are the equations. When the drop leaves the band, space is what made the difference.

### The food in the drop

Both species, $S$ and $Q$, grow by Monod's law on one sugar $N$, and every division is paid from it:

$$\mu_i(N) = \mu_i\,\frac{N}{K_i + N}, \qquad \frac{dN}{dt} = -\frac{1}{Y}\left[\mu_S(N)\,S + \mu_Q(N)\,Q\right]$$

$K$ = 0.0727 µg/mL and $Y$ = 5e5 cells per µg are the numbers of Bohannan and Lenski for *E. coli* B. The slider counts divisions, and the yield turns them into sugar: in this volume of 320 pL, enough for 260 divisions is 1,625 µg/mL of glucose, a little under the 2,000 to 4,000 of laboratory media, and the top of the slider, 450 divisions, is 2,813 µg/mL, inside it. Since that is thousands of times more than $K$, bacteria grow at full speed until the meal is almost gone, and then stop together. The species that divides faster has eaten more of it by then.

Sugar spreads at $D_N$ = 600 µm²/s, so it crosses a bacterium's surroundings in a fraction of a second while a division takes minutes. The map is therefore the balance between spreading and the uptake $u$ of each cell at that instant, solved exactly on the closed drop, by mirroring it into a doubled grid so that no food crosses a wall:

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
| `GET /api/qr.svg?text=http://...` | QR code of a link. Not used by the page in this version |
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
- **The same seed gives the same drop on every computer.** The drop takes `exp`, `sin` and the rest from the Rust crate `libm`. The ones of the operating system differ in the last digit, and that was enough to change how a run ended.
- **My own solver instead of a library.** It is about 200 lines, handles doses and extinction, and is checked against SciPy. An earlier version timed extinction by the output grid and could be half an hour off, so now it shortens its steps when a population is about to vanish.
- **Movement is slowed on screen.** A real *E. coli* swims 30 µm per second and would cross the picture in a blink. The times of growth, infection and eating are not changed.
- **The drop is the shape of the screen.** An earlier version filled the window with about two thirds of the drop; then the whole drop fitted but its edges wrapped around, so a cell that left on one side came back on the other and looked as if it had teleported; then the edges became walls, and a square drop on a wide screen left two empty bands. The world is now 160 × 100 µm, which fills a window edge to edge, and the four sides are walls. The cost is paid twice over in the same place: a larger, closed drop mixes more slowly, and the gap between the agents and the equations went from 4% to 12.4% to 14.5%.
- **The curves are in the report, not on the screen.** Every mode used to have a tab of charts: counts, a phase plot, a band of repeats. They were accurate and they all looked alike, and a glance at one said less than a glance at the animation. The simulator is for watching something happen; the reading comes afterwards. So the charts moved into the PDF, which is where someone sits down with them, and the screen belongs to the picture. `web/report.py` always drew its own curves server-side, so nothing was lost by deleting `chart.js`.
- **The engine draws the thumbnails.** The list of experiments used to show a small curve for each one, which made 35 experiments look like one experiment. `engine/src/scene.rs` draws the flask, the lung, the airway, the blood and the skin as pictures, and picks for each run the moment with the most happening in it. The cost is a second renderer to keep in step with the browser's, and two Rust tests that compare an infected lining against a healthy one keep it honest.
- **A human virus never borrows a phage.** The within-host modes once reused the drop's drawing, so a run of influenza was full of phages and neutrophils that are not in its equations. Each kind of virus now has its own drawing of its own tissue, and the glyphs of the bacteria modes are not reachable from there at all.
- **Two phases instead of one crowded screen.** While you set the experiment the controls have the page and the picture is a thumbnail. Once it runs the picture takes the page and the menu becomes one bar across the top. The cost is that the settings have to come back as an overlay.
- **Two viruses that share no equations.** Influenza is three populations in a well-mixed airway. HPV is eight populations in a tissue with a direction, up. Writing the second as a special case of the first would have hidden what makes it slow, so it is a separate model, a separate drawing and a separate set of checks.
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
- In the drop, resistance is far more frequent than in nature. At the real rate, about one in 35 million divisions, you would never see it in the few hundred bacteria this drop holds.
- Phages in the drop stop at 60,000.
- The food in the drop is mixed when it comes to growth: the map is for looking. Infected bacteria do not eat, dead ones do not feed the others, and nothing is excreted. Oxygen is never short.
- The speed of the second species in the drop, 43 minutes per division, is my choice and not a measurement. Its need for sugar, 0.02 µg/mL, is the same choice as in the flask, and its yield is that of *E. coli* B.
- What the magnifier shows inside a cell is a drawing with measured sizes and times. It has fewer than 1 in 70 of the ribosomes, and the colours are invented.
- Near the edges of the chemostat map, isolated squares appear. They come from runs where the population falls close to one cell, and a tiny change decides whether it survives.
- The original papers of Bohannan and Lenski (1997) and Roach and others (2017), and the Doorbar (2012) and Depuydt (2015) numbers used by Murall, are cited through later works that reuse them. I could not read them in full.
- The catalogue has 17 phages, not the 20 I set out to collect. I only used phages whose four numbers I could read in one table with its own conditions. Sixteen came from De Paepe and Taddei, φ6 from Vidaver and others; for P22, SPP1 and other non-coliphages I could not reach a primary table during this work, and I would rather ship sixteen sourced phages than twenty with four invented numbers.
- The catalogue gives the rates of each phage, not its host range. Choosing φ6 in a mode whose bacterium is *E. coli* gives you φ6's rates on a bacterium it does not infect. The page prints the real host; it does not stop you.
- Both catalogue tables were read from PDFs by hand, twice. A transcription error is possible in a way it is not for a number copied from text.
- The second species in the competition has two numbers, its speed and its sugar need, that are my choice and not a measurement. They are chosen to put the crossing flow inside the range of the sliders. Füchslin and others (2012) show real cases where the R* prediction fails outside the chemostat.
- The coloured "both still here" squares on the map of endings mean exactly that: both species were still above one cell when the run ended. It is not proof of lasting coexistence. The map is no longer drawn in the page; it is served by `/api/map` and by the agent.
- The human virus module has no antibodies, no T cells beyond one generic response, no tissue damage, no reinfection and no drug resistance. For influenza the immune response is not fitted to anything: the published fit has none.
- The HIV set is the Stafford 2000 fit of the first months of an untreated infection, and nothing more. It has no latent reservoir, so it cannot show rebound after treatment stops, and no adaptive immunity, so the set point it reaches comes from the supply of target cells alone. The clearance rate of free virus is the least certain number in it: published estimates run from 3 to over 100 per day. Everything is per microlitre of blood, while most of the virus and most of the infected cells live in lymph tissue that is not in the model. Nothing here is about AIDS: the run stops long before that.
- The drawings of the human tissues are drawings. The number of cells on the screen is a share of the model's populations, not a count, and the lining, the blood field and the four skin layers are laid out to be read, not measured. The page says what each colour means.
- The HPV model is a patch of 1,000 dividing cells, not a cervix and not a wart. Its immune response is one number that the authors calibrated rather than measured, and the paper gives no starting value, so one unit is our choice. With the published numbers the patch clears after about four years, while cohorts see most HPV 16 infections regress within three. Nothing in it turns into cancer: the virus never integrates into the DNA of the cell.
- Turning that immune response on hardly changes the influenza peak, because the virus runs out of target cells first. That is what the model says; it is not what happens in a person.
- Nothing in the human virus module was validated against a patient dataset. It was validated against the equations of the papers and against the R0 they print.
- The curves exist only in the PDF report. If you want to read a number off a chart, you export first. The CSV holds the same numbers.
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
| There are no curves on the page | They are in the PDF report. Press **Export**, choose the pictures and open the file. |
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
- Which airway cells carry which sugar: [Thompson and others, 2006](https://pmc.ncbi.nlm.nih.gov/articles/PMC1563802), on the receptor influenza uses
- HPV 16 in a stratified epithelium: [Murall and others, 2019, *Epithelial stratification shapes infection dynamics*](https://pmc.ncbi.nlm.nih.gov/articles/PMC6361466/), Eq 3 and Tables 1 and 3
- How HPV reaches a basal cell: [Raff and others, 2013](https://pmc.ncbi.nlm.nih.gov/articles/PMC3648114), Journal of Virology 87(11):6062
- How often HPV 16 infections regress: [Insinga and others, 2007](https://doi.org/10.1186/1750-9378-2-15), Infectious Agents and Cancer 2:15, Table 3
- HIV-1 in the first months, and the two-exponential decay: Stafford and others, 2000, *Modeling plasma virus concentration during primary HIV infection*, Journal of Theoretical Biology 203(3):285, collected by [Alizon and Magnus, 2012](https://pmc.ncbi.nlm.nih.gov/articles/PMC3497040/), Table 1
- How HIV enters a cell, gp120 on CD4 and then CCR5: [Wilen, Tilton and Doms, 2012](https://pmc.ncbi.nlm.nih.gov/articles/PMC3405824), Cold Spring Harbor Perspectives in Medicine 2(8):a006866
- How fast free HIV is cleared from the blood: [Ramratnam and others, 1999](https://doi.org/10.1016/S0140-6736(99)02035-8), The Lancet 354(9192):1782
- The two-exponential decay after treatment: [Perelson and others, 1996](https://doi.org/10.1126/science.271.5255.1582), read through the review above
