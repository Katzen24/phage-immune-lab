from __future__ import annotations

EXAMPLES = [
    (
        "chain",
        "Phages, white cells and bacteria",
        "A few phages, two white cells and a drop full of bacteria.",
        "mode=drop&phages=8&cells=2",
    ),
    (
        "alone",
        "Bacteria alone, no phages",
        "No phages and no white cells: the drop fills until the food runs out.",
        "mode=drop&bacteria=40&cells=0&minutes=150",
    ),
    (
        "plaque",
        "A plaque opens in a gel",
        "Bacteria that cannot swim, in a gel. The hole grows from the centre, as on a laboratory plate.",
        "mode=drop&medium=gel&place=centre&phages=3&cells=0&bacteria=130&room=450&minutes=110&stick=2&burst=60",
    ),
    (
        "guards",
        "White cells against bacteria",
        "Nineteen white cells and twenty bacteria, with no phages. The drop is clear in about 36 minutes.",
        "mode=drop&phages=0&cells=19&bacteria=20&minutes=120&seed=4",
    ),
    (
        "outnumbered",
        "Too many bacteria for two white cells",
        "Too many bacteria for two white cells. Eating takes time, and the rest keep dividing.",
        "mode=drop&phages=0&cells=2&bacteria=90&minutes=150",
    ),
    (
        "survivor",
        "A resistant mutant takes the drop",
        "One mutant cannot be infected. Its family inherits the drop.",
        "mode=drop&mutation=1&cells=0&phages=8&minutes=260&bacteria=80&seed=2",
    ),
    (
        "rescue",
        "Phages and white cells together",
        "Resistant bacteria escape the phages, and the white cells finish the job in about an hour.",
        "mode=drop&mutation=2&cells=19&phages=8&minutes=240&bacteria=80&seed=1",
    ),
    (
        "dinner",
        "Two species share one meal",
        "Blue and green bacteria eat from the same food. The one that divides faster gets most of it.",
        "mode=drop&phages=0&cells=0&bacteria=30&rival=30&room=300&minutes=120",
    ),
    (
        "swap",
        "Phages change which species wins",
        "The same meal, but the phages only attack the blue ones. The green ones eat what is left.",
        "mode=drop&phages=20&cells=0&bacteria=30&rival=30&room=300&minutes=150",
    ),
    ("cycles", "Phages and bacteria in a chemostat", "Phages and bacteria rise and fall in turns.", "mode=culture"),
    (
        "rich",
        "Too much sugar crashes the flask",
        "Five times more sugar makes the swings so violent that everything crashes.",
        "mode=culture&glucose=0.5&hours=100",
    ),
    (
        "resistance",
        "Resistant bacteria take the chemostat",
        "The same chemostat, now with mutants at a measured rate.",
        "mode=culture&mutation=1e-8",
    ),
    (
        "flask",
        "Phages clear a closed flask",
        "The bacteria multiply for seven hours and vanish in two.",
        "mode=culture&flow=0&glucose=10&phages=100&hours=20",
    ),
    (
        "growth",
        "Bacteria alone in a closed flask",
        "The classic growth curve: fast, then no food.",
        "mode=culture&flow=0&glucose=10&phages=0&hours=20",
    ),
    (
        "washout",
        "Bacteria washed out by a fast flow",
        "The flow is faster than the bacteria can divide.",
        "mode=culture&flow=0.95&phages=0&bacteria=1e5&hours=60",
    ),
    (
        "exclusion",
        "Two species, one sugar supply",
        "Two species, one sugar supply. The one that can live on less sugar takes the flask.",
        "mode=rivals",
    ),
    (
        "fastflow",
        "Two species, a faster tap",
        "The same two species with a faster tap: now the one that divides faster wins.",
        "mode=rivals&flow=0.42",
    ),
    (
        "killwinner",
        "Phages hold down the better species",
        "Phages hold down the better competitor, so both species stay. Kill the winner.",
        "mode=rivals&flow=0.4&phages=1e4&hours=800",
    ),
    (
        "founder",
        "Two species that poison each other",
        "Both species poison each other, so the one that starts crowded keeps the flask.",
        "mode=rivals&toxin=40&toxin_back=40&bacteria=1e6&rival=1e4&rival_doubling=53.83&rival_half=0.0727&hours=200",
    ),
    (
        "flu",
        "Influenza infecting airway cells",
        "The fitted course of a real challenge study: peak on day two, over in a week.",
        "mode=body",
    ),
    (
        "flutreated",
        "Influenza blocked from day one",
        "Blocking most of the virus from day one keeps nearly all the cells.",
        "mode=body&blocks=99&treat_day=1",
    ),
    (
        "killers",
        "Influenza with killer cells",
        "The same influenza with a generic immune response. It arrives after the damage is done.",
        "mode=body&defence=true&days=20",
    ),
    (
        "hiv",
        "HIV infecting CD4 cells",
        "The first months in the blood: the virus peaks in the third week and then settles at a level it keeps.",
        "mode=body&virus=hiv",
    ),
    (
        "hivkillers",
        "HIV with killer cells",
        "The same patient with a generic immune response. It lowers the set point but does not end the infection.",
        "mode=body&virus=hiv&defence=true",
    ),
    (
        "hivblocked",
        "HIV blocked on day 40",
        "Blocking 99% of new infections on day 40 drops the virus in days, as the first drug trials did.",
        "mode=body&virus=hiv&blocks=99&treat_day=40",
    ),
    (
        "hpv",
        "HPV 16 infecting skin cells",
        "A patch of skin with ten infected cells at the bottom. Nothing is shed for weeks, and it lasts years.",
        "mode=body&virus=hpv",
    ),
    (
        "hpvstrong",
        "HPV 16 cleared by killer cells",
        "The same patch, with killer cells eight times as deadly. The patch is clear on day 843.",
        "mode=body&virus=hpv&killing=0.02&days=1095",
    ),
    (
        "hpvblind",
        "HPV 16 that never clears",
        "The same patch with no killing at all: the infection settles and stays.",
        "mode=body&virus=hpv&killing=0&days=2000",
    ),
    (
        "hpvcaught",
        "HPV 16 caught through a scratch",
        "No infected cell at the start: a million virions land on a scratch and have to find a basal cell.",
        "mode=body&virus=hpv&seeded=0&virions=1e6&days=1460",
    ),
    (
        "together",
        "Phages and white cells clear a lung",
        "Phages and white cells clear what neither can clear alone.",
        "mode=infection",
    ),
    (
        "untreated",
        "An infected lung with no treatment",
        "The white cells arrive, but there are already too many.",
        "mode=infection&phages=0",
    ),
    (
        "defenceless",
        "Phages alone, without white cells",
        "Phages alone win the first day. Then resistant bacteria take over.",
        "mode=infection&defence=0",
    ),
    (
        "weak",
        "A lung with few white cells",
        "A quarter of the normal white cells is not enough.",
        "mode=infection&defence=25",
    ),
    (
        "late",
        "Phages ten hours late",
        "Phages ten hours after the infection still work here, but take more than a day.",
        "mode=infection&start=10",
    ),
    (
        "mutants",
        "Half the bacteria resist the phage",
        "Half of the bacteria are immune to the phage from the start.",
        "mode=infection&resistant=50",
    ),
]


def example_list() -> list[dict[str, str]]:
    return [{"id": name, "title": title, "note": note, "link": link} for name, title, note, link in EXAMPLES]
