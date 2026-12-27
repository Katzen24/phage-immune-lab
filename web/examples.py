from __future__ import annotations

EXAMPLES = [
    ("chain", "Chain reaction", "A few phages, two white cells and a drop full of bacteria.", "mode=drop"),
    (
        "plaque",
        "A plaque opens",
        "Bacteria that cannot swim, in a gel. The hole grows from the centre, as on a laboratory plate.",
        "mode=drop&medium=gel&place=centre&phages=3&cells=0&bacteria=130&room=450&minutes=110&stick=2&burst=60",
    ),
    (
        "guards",
        "White cells alone",
        "Five white cells chase the bacteria without any help.",
        "mode=drop&phages=0&cells=5&bacteria=30&minutes=120&seed=3",
    ),
    (
        "outnumbered",
        "Too many",
        "Too many bacteria for two white cells. Eating takes time, and the rest keep dividing.",
        "mode=drop&phages=0&cells=2&bacteria=90&minutes=150",
    ),
    (
        "survivor",
        "The survivor",
        "One mutant cannot be infected. Its family inherits the drop.",
        "mode=drop&mutation=1&cells=0&minutes=260&bacteria=80&seed=5",
    ),
    (
        "rescue",
        "The rescue",
        "Resistant bacteria escape the phages, and the white cells finish the job.",
        "mode=drop&mutation=2&cells=6&minutes=110&bacteria=80&seed=11",
    ),
    (
        "dinner",
        "One meal, two species",
        "Blue and green bacteria eat from the same food. The one that divides faster gets most of it.",
        "mode=drop&phages=0&cells=0&bacteria=30&rival=30&room=300&minutes=120",
    ),
    (
        "swap",
        "Phages change the winner",
        "The same meal, but the phages only attack the blue ones. The green ones eat what is left.",
        "mode=drop&phages=20&cells=0&bacteria=30&rival=30&room=300&minutes=150",
    ),
    ("cycles", "Hunter and prey", "Phages and bacteria rise and fall in turns.", "mode=culture"),
    (
        "rich",
        "Too much food",
        "Five times more sugar makes the swings so violent that everything crashes.",
        "mode=culture&glucose=0.5&hours=100",
    ),
    (
        "resistance",
        "Resistance wins",
        "The same chemostat, now with mutants at a measured rate.",
        "mode=culture&mutation=1e-8",
    ),
    (
        "flask",
        "Lysis in a flask",
        "The bacteria multiply for seven hours and vanish in two.",
        "mode=culture&flow=0&glucose=10&phages=100&hours=20",
    ),
    (
        "growth",
        "Bacteria alone",
        "The classic growth curve: fast, then no food.",
        "mode=culture&flow=0&glucose=10&phages=0&hours=20",
    ),
    (
        "washout",
        "Washed out",
        "The flow is faster than the bacteria can divide.",
        "mode=culture&flow=0.95&phages=0&bacteria=1e5&hours=60",
    ),
    (
        "exclusion",
        "One wins, one goes",
        "Two species, one sugar supply. The one that can live on less sugar takes the flask.",
        "mode=rivals",
    ),
    (
        "fastflow",
        "Fast tap, other winner",
        "The same two species with a faster tap: now the one that divides faster wins.",
        "mode=rivals&flow=0.42",
    ),
    (
        "killwinner",
        "Phages help the loser",
        "Phages hold down the better competitor, so both species stay. Kill the winner.",
        "mode=rivals&flow=0.4&phages=1e4&hours=800",
    ),
    (
        "founder",
        "Whoever got there first",
        "Both species poison each other, so the one that starts crowded keeps the flask.",
        "mode=rivals&toxin=40&toxin_back=40&bacteria=1e6&rival=1e4&rival_doubling=53.83&rival_half=0.0727&hours=200",
    ),
    (
        "flu",
        "Influenza, six volunteers",
        "The fitted course of a real challenge study: peak on day two, over in a week.",
        "mode=body",
    ),
    (
        "flutreated",
        "Influenza, treated early",
        "Blocking most of the virus from day one keeps nearly all the cells.",
        "mode=body&blocks=99&treat_day=1",
    ),
    (
        "hiv",
        "HIV, the first months",
        "The peak, the fall and the level it settles at.",
        "mode=body&virus=hiv",
    ),
    (
        "hivblocked",
        "The experiment that timed HIV",
        "Block every new infection and the virus falls in two steps: free virus first, infected cells after.",
        "mode=body&virus=hiv&blocks=100&blocking=entry&treat_day=120&days=160",
    ),
    (
        "killers",
        "Killer cells arrive",
        "The same influenza with a generic immune response. It arrives after the damage is done.",
        "mode=body&defence=true&days=20",
    ),
    ("together", "Together", "Phages and white cells clear what neither can clear alone.", "mode=infection"),
    ("untreated", "No treatment", "The white cells arrive, but there are already too many.", "mode=infection&phages=0"),
    (
        "defenceless",
        "No white cells",
        "Phages alone win the first day. Then resistant bacteria take over.",
        "mode=infection&defence=0",
    ),
    ("weak", "Weak defence", "A quarter of the normal white cells is not enough.", "mode=infection&defence=25"),
    (
        "late",
        "Late treatment",
        "Phages ten hours after the infection still work here, but take more than a day.",
        "mode=infection&start=10",
    ),
    (
        "mutants",
        "Half are resistant",
        "Half of the bacteria are immune to the phage from the start.",
        "mode=infection&resistant=50",
    ),
]


def example_list() -> list[dict[str, str]]:
    return [{"id": name, "title": title, "note": note, "link": link} for name, title, note, link in EXAMPLES]
