from __future__ import annotations

COLIPHAGES = (
    "De Paepe and Taddei 2006, PLoS Biology 4(7):e193, Table 1. Sixteen phages measured side by side in one "
    "laboratory, at 37 C, on Escherichia coli MG1655 carrying the F plasmid unless the entry says otherwise."
)
COLIPHAGE_LINK = "https://pmc.ncbi.nlm.nih.gov/articles/PMC1475768/"
TEMPERATE = (
    "Temperate phage: it can also settle inside the bacterium instead of bursting it. The simulator only knows the "
    "bursting life, so a real culture can behave differently."
)
READING = "The numbers were read twice from the publisher's PDF because the table could not be opened as text."

PHAGES: dict[str, dict] = {}


def add(key: str, name: str, host: str, burst: float, latency: float, stick: float, decay: float, **extra) -> None:
    entry = {
        "name": name,
        "host": host,
        "values": {"burst": burst, "latency": latency, "stick": stick, "decay": decay},
        "source": extra.get("source", COLIPHAGES),
        "link": extra.get("link", COLIPHAGE_LINK),
        "gaps": [READING, *extra.get("gaps", [])],
        "simulated": extra.get("simulated", True),
    }
    PHAGES[key] = entry


COLI = "Escherichia coli MG1655 with the F plasmid"
add("T4", "T4", COLI, 150, 23, 0.5, 0.068 / 24)
add("T2", "T2", COLI, 135, 23, 0.4, 0.068 / 24)
add("T3", "T3", COLI, 200, 17, 1.6, 0.102 / 24)
add("T5", "T5", COLI, 290, 44, 0.2, 0.120 / 24)
add("T7", "T7", "Escherichia coli MG1655", 260, 13, 3.0, 0.187 / 24)
add("phiX174", "phiX174", "Escherichia coli C", 180, 15, 2.9, 0.200 / 24)
add(
    "MS2",
    "MS2",
    COLI,
    400,
    40,
    0.65,
    0.250 / 24,
    gaps=["An RNA phage: it still bursts the cell, but with a single lysis protein."],
)
add(
    "R17",
    "R17",
    COLI,
    3570,
    53,
    3.7,
    0.520 / 24,
    gaps=["An RNA phage. Its burst size is the largest in the table by far, and the paper itself calls it an outlier."],
)
add(
    "PRD1",
    "PRD1",
    "Escherichia coli MG1655 with the plasmid RP4",
    50,
    48,
    0.46,
    0.037 / 24,
    gaps=["The paper measured 50 per burst where other work reports a few hundred."],
)
add("lambda", "Lambda", COLI, 115, 42, 0.45, 0.072 / 24, gaps=[TEMPERATE])
add("phi80", "phi80", COLI, 600, 55, 0.38, 0.120 / 24, gaps=[TEMPERATE])
add("P1", "P1", COLI, 400, 60, 0.22, 0.077 / 24, gaps=[TEMPERATE])
add("P2", "P2", COLI, 160, 48, 0.055, 0.041 / 24, gaps=[TEMPERATE])
add(
    "P4",
    "P4",
    "Escherichia coli MG1655 with the F plasmid, carrying P2",
    300,
    60,
    0.22,
    0.045 / 24,
    gaps=[TEMPERATE, "P4 is a satellite: it needs the parts of P2 to build itself."],
)
add(
    "Mu",
    "Mu",
    COLI,
    200,
    60,
    0.5,
    0.290 / 24,
    gaps=[
        TEMPERATE,
        (
            "The paper does not report an adsorption rate for Mu. The value here is the middle of the other "
            "fifteen and is not a measurement."
        ),
    ],
)
add(
    "phi6",
    "phi6",
    "Pseudomonas phaseolicola HB10Y",
    325,
    97,
    0.33,
    0.0,
    source=(
        "Vidaver, Koski and Van Etten 1973, Journal of Virology 11(5):799, Table 2. Semi-synthetic medium at 24 C. "
        "The burst size is the middle of the reported 250 to 400 and the latent period the middle of 80 to 115 min."
    ),
    link="https://digitalcommons.unl.edu/plantpathpapers/69/",
    gaps=[
        "The paper reports no decay rate, so decay is left at zero here. That is a missing number, not a measurement."
    ],
)
add(
    "M13",
    "M13",
    COLI,
    413,
    0,
    0.09,
    0.074 / 24,
    gaps=[
        (
            "M13 never bursts its host: it buds out continuously while the bacterium keeps living. None of the "
            "equations in this simulator fit that, so it is listed for its numbers only and cannot be run."
        ),
        "The latent period and the adsorption rate could not be read from the table with confidence.",
    ],
    simulated=False,
)

RUNNABLE = tuple(key for key, entry in PHAGES.items() if entry["simulated"])


def phage_names() -> tuple[str, ...]:
    return ("custom", *RUNNABLE)


def phage_values(name: str) -> dict:
    return dict(PHAGES[name]["values"])


def phage_facts(name: str) -> dict:
    entry = PHAGES[name]
    return {key: entry[key] for key in ("name", "host", "source", "link", "gaps", "simulated")}
