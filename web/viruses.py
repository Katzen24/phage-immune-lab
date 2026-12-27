from __future__ import annotations

VIRUSES: dict[str, dict] = {
    "influenza": {
        "name": "Influenza A, H1N1, healthy volunteers",
        "home": "cells lining the nose and throat",
        "cell_unit": "cells in the upper airway",
        "virus_unit": "TCID50 per mL of nasal wash",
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
            "Geometric mean over six volunteers, for the model with an eclipse phase. The number of target cells "
            "was fixed at 4e8, not fitted."
        ),
        "source": "Baccam et al. 2006, Journal of Virology 80(15):7590, Table 2",
        "link": "https://pmc.ncbi.nlm.nih.gov/articles/PMC1563736/",
        "gaps": [
            ("No immune response was fitted: after about a week antibodies take over and this model stops being valid.")
        ],
    },
    "influenza-plain": {
        "name": "Influenza A, H1N1, without the eclipse phase",
        "home": "cells lining the nose and throat",
        "cell_unit": "cells in the upper airway",
        "virus_unit": "TCID50 per mL of nasal wash",
        "values": {
            "target": 4e8,
            "dose": 9.3e-2,
            "infection": 2.7e-5,
            "eclipse": 0.0,
            "death": 4.0,
            "output": 1.2e-2,
            "clearance": 3.0,
            "supply": 0.0,
            "renewal": 0.0,
            "days": 12,
            "floor": 1e-2,
        },
        "spread": 11.1,
        "defence": {"start": 1.0, "growth": 8.0, "half": 1e5, "kill": 1e-3, "ceiling": 1e4},
        "note": (
            "The same volunteers fitted to the simpler model, where a cell starts shedding the moment it is infected."
        ),
        "source": "Baccam et al. 2006, Journal of Virology 80(15):7590, Table 1",
        "link": "https://pmc.ncbi.nlm.nih.gov/articles/PMC1563736/",
        "gaps": [
            ("No immune response was fitted: after about a week antibodies take over and this model stops being valid.")
        ],
    },
    "hiv": {
        "name": "HIV-1, first months after infection",
        "home": "activated CD4 cells in the blood",
        "cell_unit": "cells per µL of blood",
        "virus_unit": "virions per µL of blood",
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
        "spread": None,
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
        "gaps": [
            (
                "Clearance of free virus is the least certain number in this set: published estimates run from 3 to "
                "over 100 per day."
            ),
            (
                "The model has no adaptive immunity and no latent reservoir, so it cannot show what happens after the "
                "first months."
            ),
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


def virus_values(name: str) -> dict:
    return dict(VIRUSES[name]["values"])


def virus_defence(name: str) -> dict:
    return dict(VIRUSES[name]["defence"])


def virus_facts(name: str) -> dict:
    entry = VIRUSES[name]
    return {key: entry[key] for key in ("name", "home", "cell_unit", "virus_unit", "note", "source", "link", "gaps")}
