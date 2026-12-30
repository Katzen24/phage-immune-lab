from __future__ import annotations

VIRUSES: dict[str, dict] = {
    "influenza": {
        "name": "Influenza A (H1N1) in the nose and throat",
        "short": "Influenza",
        "kind": "airway",
        "home": "the cells that line the nose and the throat",
        "door": (
            "Haemagglutinin, the spike of the virus, holds on to sialic acid joined by an alpha-2,6 link. That sugar "
            "sits on the cells of the upper airway, which is why a human influenza virus starts there."
        ),
        "cell_unit": "cells in the upper airway",
        "virus_unit": "TCID50 per mL of nasal wash",
        "speed": "Days: the virus peaks on about day two and is gone inside a week.",
        "stages": [
            (
                "It holds on and goes in",
                "The spike finds the alpha-2,6 sugar on a cell of the nose or the throat and the cell swallows it. "
                "Cells with cilia and cells without are both infected.",
                "Thompson et al. 2006",
            ),
            (
                "Six hours of silence",
                "The cell is infected but sheds nothing yet. The fitted waiting time is 6 hours.",
                "Baccam et al. 2006, Table 3",
            ),
            (
                "It sheds for about five hours",
                "A shedding cell makes 4.6e-2 TCID50 per mL each day and lives 4.6 hours on average, then dies.",
                "Baccam et al. 2006, Table 3",
            ),
            (
                "The free virus is swept away",
                "Half of the free virus is gone every 3.2 hours, swallowed, caught in mucus or spoiled.",
                "Baccam et al. 2006, Table 3",
            ),
            (
                "It runs out of cells",
                "One infected cell infects about 21 more at the start. The wave stops when the cells it can use are "
                "spent, not because this model has any antibodies.",
                "Baccam et al. 2006, Table 3",
            ),
        ],
        "values": {
            "target": 4e8,
            "dose": 7.5e-2,
            "infection": 3.2e-5,
            "eclipse": 6.0,
            "death": 5.2,
            "output": 4.6e-2,
            "clearance": 5.2,
            "supply": 0.0,
            "renewal": 0.0,
            "days": 12,
            "floor": 1e-2,
        },
        "spread": 21.5,
        "defence": {"start": 1.0, "growth": 8.0, "half": 1e5, "kill": 1e-3, "ceiling": 1e4},
        "note": (
            "Geometric mean over six volunteers given influenza A/Hong Kong/123/77 H1N1, for the model with a waiting "
            "phase. The number of target cells was fixed at 4e8, not fitted."
        ),
        "source": "Baccam et al. 2006, Journal of Virology 80(15):7590, Table 2",
        "link": "https://pmc.ncbi.nlm.nih.gov/articles/PMC1563736/",
        "reading": [
            (
                "Thompson et al. 2006, Journal of Virology 80(16):8060, on which airway cells carry which sugar",
                "https://pmc.ncbi.nlm.nih.gov/articles/PMC1563802",
            )
        ],
        "gaps": [
            "No immune response was fitted: after about a week antibodies take over and this model stops being valid.",
            (
                "The six volunteers were healthy adults given one dose in the nose. A child, an older person or "
                "another strain would give other numbers."
            ),
        ],
    },
    "hiv": {
        "name": "HIV-1 in the blood, the first months",
        "short": "HIV-1",
        "kind": "blood",
        "home": "activated CD4 cells travelling in the blood",
        "door": (
            "The gp120 spike grips CD4 on the surface of the cell and then a second receptor, CCR5 on the cells that "
            "carry the virus in the first months. Only a cell that shows both lets the virus in."
        ),
        "cell_unit": "cells per \u00b5L of blood",
        "virus_unit": "virions per \u00b5L of blood",
        "speed": "Months: the virus peaks in the third week, falls, and settles at a level it keeps for years.",
        "stages": [
            (
                "It grips CD4, then a second receptor",
                "The spike binds CD4 and then CCR5, and the two membranes fuse. A cell with CD4 but no CCR5 is not "
                "infected in these first months.",
                "Wilen, Tilton and Doms 2012",
            ),
            (
                "It writes itself into the DNA of the cell",
                "The genome is copied into DNA and joined to the DNA of the cell. In this fit the waiting time is "
                "zero: a cell that catches the virus starts making it at once.",
                "Stafford et al. 2000, Table 1",
            ),
            (
                "The cell makes virus for about two and a half days",
                "An infected cell makes 850 virions per \u00b5L of blood each day and is lost at 0.39 per day, which "
                "is two and a half days of life on average.",
                "Stafford et al. 2000, Table 1",
            ),
            (
                "Free virus lives a few hours",
                "Virions outside a cell are cleared at 3 per day in this fit. Measurements with drugs that stop new "
                "infection give 23 per day, so this number is the weakest of the set.",
                "Ramratnam et al. 1999",
            ),
            (
                "It never runs out of cells",
                "New activated CD4 cells keep arriving at 0.17 per \u00b5L each day, so the virus settles at a set "
                "point instead of ending. One infected cell infects about five more at the start.",
                "Stafford et al. 2000, Table 1",
            ),
        ],
        "values": {
            "target": 10.0,
            "dose": 1e-6,
            "infection": 6.5e-4,
            "eclipse": 0.0,
            "death": 0.39,
            "output": 850.0,
            "clearance": 3.0,
            "supply": 0.17,
            "renewal": 0.01,
            "days": 150,
            "floor": 1e-3,
        },
        "spread": 4.7,
        "defence": {"start": 0.1, "growth": 0.3, "half": 1.0, "kill": 0.1, "ceiling": 10.0},
        "note": (
            "Fitted to ten patients followed from the first weeks of infection. Only activated CD4 cells count as "
            "targets here, which is why there are so few of them."
        ),
        "source": (
            "Stafford et al. 2000, Journal of Theoretical Biology 203(3):285, as collected by Alizon and Magnus "
            "2012, Viruses 4(10):1984, Table 1"
        ),
        "link": "https://pmc.ncbi.nlm.nih.gov/articles/PMC3497040/",
        "reading": [
            (
                "Wilen, Tilton and Doms 2012, Cold Spring Harbor Perspectives in Medicine 2(8):a006866, on how the "
                "virus enters a cell",
                "https://pmc.ncbi.nlm.nih.gov/articles/PMC3405824",
            ),
            (
                "Ramratnam et al. 1999, The Lancet 354(9192):1782, on how fast free virus is cleared",
                "https://doi.org/10.1016/S0140-6736(99)02035-8",
            ),
        ],
        "gaps": [
            (
                "Clearance of free virus is the least certain number in this set: published estimates run from 3 to "
                "over 100 per day."
            ),
            (
                "The model has no adaptive immunity and no latent reservoir, so it cannot show what happens after "
                "the first months, and it cannot show treatment that lasts."
            ),
            (
                "Everything is counted per microlitre of blood. Most of the virus and most of the infected cells "
                "are in lymph tissue, which this model does not have."
            ),
        ],
    },
    "hpv": {
        "name": "Human papillomavirus 16 in the skin and mucosa",
        "short": "HPV 16",
        "kind": "skin",
        "home": "the dividing cells at the bottom of the skin or of the mucosa",
        "door": (
            "The virus sticks to heparan sulfate on the surface or on the basement membrane under it, and only "
            "reaches the dividing basal cells where the surface is scratched. Entry is slow: about 12 hours for half "
            "of the particles."
        ),
        "cell_unit": "cells in a patch of epithelium",
        "virus_unit": "virions in the patch",
        "speed": (
            "Years: the virus climbs with the skin itself, and most of these infections take one to three years to go."
        ),
        "stages": [
            (
                "It reaches the bottom layer",
                "Through a scratch the virus binds heparan sulfate and enters a basal cell. Half of the particles "
                "take about 12 hours to get in.",
                "Raff et al. 2013",
            ),
            (
                "It divides with the cell",
                "The genome stays inside the basal cell and is copied when that cell divides. Nothing is shed yet, "
                "which is why this stage is silent.",
                "Doorbar et al. 2012, through Murall et al. 2019",
            ),
            (
                "It pushes the layers above",
                "Infected cells divide faster than healthy ones: 1.5 times at the bottom, 2 times in the layer above, "
                "and the upper layers keep dividing at 0.78 per day, which healthy upper cells never do.",
                "Murall et al. 2019, Table 3",
            ),
            (
                "Only the surface makes virus",
                "New virions are packed in the cells at the very top. When one of those is shed it frees about "
                "10,000 virions, and mucus clears them at 1.18 per day.",
                "Depuydt et al. 2015, through Murall et al. 2019",
            ),
            (
                "The immune response arrives late",
                "Killer cells build up on the infected basal cells over months. In a cohort of young women, 62.8% of "
                "HPV 16 infections had regressed by three years.",
                "Insinga et al. 2007, Table 3",
            ),
        ],
        "values": {
            "basal": 1e3,
            "seeded": 10.0,
            "virions": 0.0,
            "basal_growth": 0.03,
            "parabasal_growth": 0.39,
            "upper_growth": 0.78,
            "basal_factor": 1.5,
            "parabasal_factor": 2.0,
            "parabasal_bias": -0.012,
            "migration": 0.4,
            "surface_loss": 0.67,
            "reach": 1e-10,
            "burst": 1e4,
            "mucus": 1.18,
            "killing": 0.0024,
            "immune_growth": 1e-4,
            "days": 1095,
            "floor": 1.0,
        },
        "spread": None,
        "note": (
            "A stratified epithelium: a fixed floor of dividing basal cells, the layer above it, the differentiated "
            "layers and the surface that is shed. The numbers are the published defaults for a high-risk type, which "
            "HPV 16 is."
        ),
        "source": (
            "Murall et al. 2019, Epithelial stratification shapes infection dynamics, PLoS Computational Biology "
            "15(1):e1006646, Tables 1 and 3"
        ),
        "link": "https://pmc.ncbi.nlm.nih.gov/articles/PMC6361466/",
        "reading": [
            (
                "Raff et al. 2013, Journal of Virology 87(11):6062, on how the virus reaches a basal cell",
                "https://pmc.ncbi.nlm.nih.gov/articles/PMC3648114",
            ),
            (
                "Insinga et al. 2007, Infectious Agents and Cancer 2:15, on how often these infections regress",
                "https://doi.org/10.1186/1750-9378-2-15",
            ),
        ],
        "gaps": [
            (
                "The paper does not give the immune effectors at the start. One unit is our choice, and the growth "
                "rate of that response was calibrated by the authors, not measured in patients."
            ),
            (
                "With the published numbers this patch clears after about four years. Cohorts see 62.8% of HPV 16 "
                "infections regress within three years, so the default run is slower than the average real one."
            ),
            (
                "A patch of 1,000 dividing cells is the size listed in the paper. It is a piece of tissue, not a "
                "whole cervix and not a whole wart."
            ),
            "Nothing here turns into cancer: the model has no integration of the virus into the DNA of the cell.",
        ],
    },
}

DEFENCE_NOTE = (
    "The immune response is a shape, not a measurement: killer cells grow while infected cells are around and stop "
    "at a ceiling. No paper was fitted for these five numbers."
)

FLOOR_NOTE = (
    "Below one virus particle in the sample the equations keep meaningless fractions, so the run stops counting "
    "there. The cutoff is ours, not the paper's."
)


def virus_names() -> tuple[str, ...]:
    return tuple(VIRUSES)


def virus_kind(name: str) -> str:
    return str(VIRUSES[name]["kind"])


def virus_values(name: str) -> dict:
    return dict(VIRUSES[name]["values"])


def virus_defence(name: str) -> dict:
    return dict(VIRUSES[name].get("defence", {}))


def virus_facts(name: str) -> dict:
    entry = VIRUSES[name]
    kept = ("name", "short", "kind", "home", "door", "cell_unit", "virus_unit", "speed", "note", "source", "link")
    facts = {key: entry[key] for key in kept}
    facts["stages"] = [{"title": title, "note": note, "source": source} for title, note, source in entry["stages"]]
    facts["reading"] = [{"title": title, "link": link} for title, link in entry.get("reading", [])]
    facts["gaps"] = list(entry["gaps"])
    return facts
