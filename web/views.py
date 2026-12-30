from __future__ import annotations

import csv
import io
import math
import struct
from collections.abc import Mapping
from dataclasses import dataclass, field
from functools import lru_cache
from urllib.parse import parse_qsl, urlencode

import phage_engine as engine

from .phages import phage_facts, phage_names, phage_values
from .viruses import virus_defence, virus_facts, virus_kind, virus_names, virus_values

STICKINESS = 60e-9
SUGAR_HALF = 0.0727
CELLS_PER_UG = 5e5
RIVAL_HALF = 0.02
ECLIPSE_MINUTES = 14
RISE_PER_MINUTE = 13.7
RICH_BURST = 110
ECLIPSE_SHARE = ECLIPSE_MINUTES / (ECLIPSE_MINUTES + RICH_BURST / RISE_PER_MINUTE)
MAX_TAPS = 24
FRAMES = 240
POINTS = 601
MAP_COLUMNS = 34
MAP_ROWS = 22
TAP_KINDS = {"p": "phage", "b": "bacteria", "w": "immune"}
TAP_LIMITS = {"p": 500, "b": 100, "w": 5}

DEFAULTS: dict[str, dict] = {
    "drop": {
        "bacteria": 60,
        "phages": 0,
        "cells": 2,
        "resistant": 0,
        "rival": 0,
        "rival_doubling": 43.0,
        "doubling": 25.0,
        "limit": "food",
        "room": 260,
        "stick": 3.35,
        "burst": 110,
        "latency": 25.0,
        "decay": 0.05,
        "mutation": 0.0,
        "appetite": 10.0,
        "backup": False,
        "hunting": True,
        "medium": "liquid",
        "place": "everywhere",
        "delay": 5.0,
        "minutes": 90,
        "seed": 1,
        "phage": "custom",
        "taps": "",
    },
    "culture": {
        "glucose": 0.1,
        "flow": 0.2,
        "bacteria": 1e4,
        "phages": 1e4,
        "doubling": 53.83,
        "stick": 5.0,
        "burst": 80,
        "latency": 36.0,
        "decay": 0.0,
        "mutation": 0.0,
        "cost": 0,
        "half": 0.0727,
        "yield": 5e5,
        "volume": 30.0,
        "start": 0.0,
        "hours": 200,
        "phage": "custom",
    },
    "rivals": {
        "glucose": 0.5,
        "flow": 0.25,
        "bacteria": 1e4,
        "rival": 1e4,
        "doubling": 53.83,
        "half": 0.0727,
        "yield": 5e5,
        "rival_doubling": 92.42,
        "rival_half": 0.02,
        "rival_yield": 5e5,
        "toxin": 0.0,
        "toxin_back": 0.0,
        "phages": 0.0,
        "stick": 5.0,
        "burst": 80,
        "latency": 36.0,
        "decay": 0.0,
        "start": 0.0,
        "volume": 30.0,
        "hours": 400,
        "phage": "custom",
    },
    "body": {
        "virus": "influenza",
        "target": 4e8,
        "dose": 7.5e-2,
        "infection": 3.2e-5,
        "eclipse": 6.0,
        "death": 5.2,
        "output": 4.6e-2,
        "clearance": 5.2,
        "supply": 0.0,
        "renewal": 0.0,
        "defence": False,
        "blocking": "output",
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
        "guards": 1.0,
        "blocks": 0.0,
        "treat_day": 2.0,
        "days": 12,
    },
    "infection": {
        "bacteria": 7.4e7,
        "phages": 7.4e8,
        "defence": 100,
        "start": 2.0,
        "doses": 1,
        "every": 12.0,
        "resistant": 0.0,
        "doubling": 55.45,
        "stick": 0.9,
        "burst": 100,
        "latency": 0.0,
        "decay": 0.07,
        "mutation": 2.85e-8,
        "cost": 0,
        "crowding": True,
        "hours": 96,
        "phage": "custom",
    },
}

LOOK: dict[str, object] = {"speed": "1", "scale": "log", "theory": True}

CHOICES: dict[str, dict[str, tuple[str, ...]]] = {
    "drop": {
        "limit": ("food", "room"),
        "medium": ("liquid", "gel"),
        "place": ("everywhere", "centre"),
        "phage": phage_names(),
    },
    "culture": {"phage": phage_names()},
    "rivals": {"phage": phage_names()},
    "body": {"virus": virus_names(), "blocking": ("entry", "output")},
    "infection": {"phage": phage_names()},
    "look": {"speed": ("0.1", "0.25", "0.5", "1", "2", "4"), "scale": ("log", "linear")},
}

RANGES: dict[str, dict[str, tuple[float, float]]] = {
    "drop": {
        "bacteria": (0, 400),
        "phages": (0, 800),
        "cells": (0, 19),
        "resistant": (0, 160),
        "rival": (0, 160),
        "rival_doubling": (12, 240),
        "doubling": (12, 240),
        "room": (40, 450),
        "stick": (0, 30),
        "burst": (2, 4000),
        "latency": (8, 120),
        "decay": (0, 6),
        "mutation": (0, 10),
        "appetite": (0, 40),
        "delay": (0, 480),
        "minutes": (20, 480),
        "seed": (1, 9999),
    },
    "culture": {
        "glucose": (0.01, 100),
        "flow": (0, 1.5),
        "bacteria": (1, 1e9),
        "phages": (0, 1e10),
        "doubling": (12, 600),
        "stick": (0, 30),
        "burst": (2, 4000),
        "latency": (0, 240),
        "decay": (0, 6),
        "mutation": (0, 1e-2),
        "cost": (0, 90),
        "half": (0.001, 10),
        "yield": (1e3, 1e8),
        "volume": (0.1, 10000),
        "start": (0, 500),
        "hours": (5, 1000),
    },
    "rivals": {
        "glucose": (0.01, 100),
        "flow": (0, 1.5),
        "bacteria": (1, 1e9),
        "rival": (1, 1e9),
        "doubling": (12, 600),
        "half": (0.001, 10),
        "yield": (1e3, 1e8),
        "rival_doubling": (12, 600),
        "rival_half": (0.001, 10),
        "rival_yield": (1e3, 1e8),
        "toxin": (0, 100),
        "toxin_back": (0, 100),
        "phages": (0, 1e10),
        "stick": (0, 30),
        "burst": (2, 4000),
        "latency": (0, 240),
        "decay": (0, 6),
        "start": (0, 500),
        "volume": (0.1, 10000),
        "hours": (5, 2000),
    },
    "body": {
        "target": (1, 1e12),
        "dose": (1e-9, 1e6),
        "infection": (1e-9, 0.1),
        "eclipse": (0, 48),
        "death": (0.01, 50),
        "output": (1e-4, 1e6),
        "clearance": (0.01, 200),
        "supply": (0, 1e6),
        "renewal": (0, 10),
        "basal": (10, 1e6),
        "seeded": (0, 1e4),
        "virions": (0, 1e12),
        "basal_growth": (0, 1),
        "parabasal_growth": (0.01, 3),
        "upper_growth": (0, 5),
        "basal_factor": (1, 10),
        "parabasal_factor": (1, 10),
        "parabasal_bias": (-1, -0.0001),
        "migration": (0.01, 3),
        "surface_loss": (0.01, 3),
        "reach": (1e-15, 1e-5),
        "burst": (1e2, 1e8),
        "mucus": (0.05, 5),
        "killing": (0, 0.1),
        "immune_growth": (0, 0.01),
        "guards": (0, 1e6),
        "blocks": (0, 100),
        "treat_day": (0, 3000),
        "days": (1, 4000),
    },
    "infection": {
        "bacteria": (1, 1e10),
        "phages": (0, 1e12),
        "defence": (0, 200),
        "start": (0, 240),
        "doses": (1, 8),
        "every": (1, 72),
        "resistant": (0, 100),
        "doubling": (12, 600),
        "stick": (0, 30),
        "burst": (2, 4000),
        "latency": (0, 240),
        "decay": (0, 6),
        "mutation": (0, 1e-2),
        "cost": (0, 90),
        "hours": (12, 480),
    },
}

MAP_AXES = {
    "culture": {"x": ("glucose", 0.02, 2.0, True), "y": ("flow", 0.04, 0.76, False)},
    "rivals": {"x": ("glucose", 0.02, 2.0, True), "y": ("flow", 0.02, 0.9, False)},
    "infection": {"x": ("start", 0.0, 72.0, False), "y": ("defence", 0.0, 100.0, False)},
}


class BadParameter(ValueError):
    pass


@dataclass(frozen=True)
class View:
    mode: str
    values: dict
    look: dict = field(default_factory=lambda: dict(LOOK))

    def link(self) -> str:
        changed = {"mode": self.mode}
        for current, usual in ((self.values, baseline(self.mode, self.values)), (self.look, LOOK)):
            changed |= {key: as_text(value) for key, value in current.items() if value != usual[key]}
        return urlencode(changed)

    def changed(self, **updates: object) -> View:
        texts = {key: as_text(value) for key, value in {**self.values, **self.look}.items()}
        texts |= {key: as_text(value) for key, value in updates.items() if value is not None}
        return parse_view({"mode": self.mode, **texts})


def as_text(value: object) -> str:
    return str(value).lower() if isinstance(value, bool) else str(value)


def parse_value(group: str, key: str, raw: str, usual: object) -> object:
    choices = CHOICES[group].get(key)
    if choices:
        if raw not in choices:
            raise BadParameter(f"{key} must be one of {', '.join(choices)}")
        return raw
    if isinstance(usual, bool):
        if raw not in ("true", "false"):
            raise BadParameter(f"{key} must be true or false")
        return raw == "true"
    if not isinstance(usual, int | float):
        return raw
    try:
        value = float(raw)
    except ValueError:
        raise BadParameter(f"{key} must be a number") from None
    low, high = RANGES[group][key]
    if not low <= value <= high:
        raise BadParameter(f"{key} must lie between {low:g} and {high:g}")
    return round(value) if isinstance(usual, int) else value


def read_group(params: Mapping[str, str], group: str, usual: dict) -> dict:
    return {
        key: parse_value(group, key, params[key], value) if key in params else value for key, value in usual.items()
    }


def settings_of_virus(name: str) -> dict:
    return {key: value for key, value in virus_values(name).items() if key in DEFAULTS["body"]}


def baseline(mode: str, values: Mapping[str, object]) -> dict:
    usual = dict(DEFAULTS[mode])
    if mode == "body":
        usual |= settings_of_virus(str(values.get("virus", usual["virus"])))
    chosen = str(values.get("phage", usual.get("phage", "custom")))
    if chosen != "custom" and "phage" in usual:
        usual |= phage_values(chosen)
    return usual


def parse_view(params: Mapping[str, str]) -> View:
    mode = params.get("mode", "drop")
    if mode not in DEFAULTS:
        raise BadParameter(f"mode must be one of {', '.join(DEFAULTS)}")
    chosen = read_group(params, mode, DEFAULTS[mode])
    usual = baseline(mode, chosen)
    values = {key: chosen[key] if key in params else usual[key] for key in usual}
    view = View(mode, values, read_group(params, "look", LOOK))
    if mode == "drop":
        parse_taps(view.values["taps"])
    return view


def view_from_link(link: str) -> View:
    return parse_view(dict(parse_qsl(link)))


def parse_taps(raw: str) -> list[tuple[float, str, float, float, int]]:
    taps = []
    for chunk in filter(None, raw.split(";")):
        parts = chunk.split(",")
        if len(parts) != 5 or parts[0] not in TAP_KINDS:
            raise BadParameter("each tap is written as kind,minute,x,y,count and the kind is p, b or w")
        try:
            minute, x, y = (float(part) for part in parts[1:4])
            count = int(parts[4])
        except ValueError:
            raise BadParameter(f"cannot read the tap '{chunk}'") from None
        inside = 0 <= minute <= 480 and 0 <= x < engine.DROP_WIDTH and 0 <= y < engine.DROP_HEIGHT
        if not inside or not 1 <= count <= TAP_LIMITS[parts[0]]:
            raise BadParameter(f"the tap '{chunk}' is out of range")
        taps.append((minute / 60, TAP_KINDS[parts[0]], x, y, count))
    if len(taps) > MAX_TAPS:
        raise BadParameter(f"a drop can hold at most {MAX_TAPS} taps")
    return taps


def phage_spec(values: dict) -> dict[str, float]:
    return {
        "growth": 60 * math.log(2) / values["doubling"],
        "adsorption": values["stick"] * STICKINESS,
        "burst": values["burst"],
        "latency": values["latency"] / 60,
        "decay": values["decay"],
    }


def drop_food(values: dict) -> float:
    return values["room"] / (CELLS_PER_UG * engine.DROP_VOLUME)


def drop_spec(values: dict) -> dict[str, float]:
    volume = engine.DROP_VOLUME
    spec = phage_spec(values)
    if values["limit"] == "food":
        spec |= {
            "half": SUGAR_HALF,
            "cells_per_unit": CELLS_PER_UG,
            "supply": 0.0,
            "start_nutrient": drop_food(values),
        }
    else:
        spec["capacity"] = values["room"] / volume
    if values["rival"]:
        spec |= {"rival_growth": 60 * math.log(2) / values["rival_doubling"], "start_rival": values["rival"] / volume}
        if values["limit"] == "food":
            spec |= {"rival_half": RIVAL_HALF, "rival_cells_per_unit": CELLS_PER_UG}
    return spec | {
        "mutation": values["mutation"] / 100,
        "kill": values["appetite"] * STICKINESS,
        "half_kill": 3.5e7,
        "recruit": 0.97 if values["backup"] else 0.0,
        "immune_capacity": 12 / volume,
        "trigger": 1e7,
        "start_susceptible": values["bacteria"] / volume,
        "start_resistant": values["resistant"] / volume,
        "start_immune": values["cells"] / volume,
    }


def drop_setup(values: dict, frames: int = FRAMES) -> dict[str, object]:
    return {
        "medium": values["medium"],
        "hunting": values["hunting"],
        "clustered": values["place"] == "centre",
        "phages": values["phages"],
        "phage_time": values["delay"] / 60,
        "duration": values["minutes"] / 60,
        "frames": frames,
        "seed": values["seed"],
    }


def culture_spec(values: dict) -> dict[str, float]:
    return phage_spec(values) | {
        "half": values["half"],
        "cells_per_unit": values["yield"],
        "supply": values["glucose"],
        "dilution": values["flow"],
        "mutation": values["mutation"],
        "cost": values["cost"] / 100,
        "extinction": 1 / values["volume"],
        "start_nutrient": values["glucose"],
        "start_susceptible": values["bacteria"],
    }


def rivals_spec(values: dict) -> dict[str, float]:
    return phage_spec(values) | {
        "half": values["half"],
        "cells_per_unit": values["yield"],
        "supply": values["glucose"],
        "dilution": values["flow"],
        "extinction": 1 / values["volume"],
        "start_nutrient": values["glucose"],
        "start_susceptible": values["bacteria"],
        "rival_growth": 60 * math.log(2) / values["rival_doubling"],
        "rival_half": values["rival_half"],
        "rival_cells_per_unit": values["rival_yield"],
        "poisons": values["toxin_back"] * 1e-8,
        "poisoned": values["toxin"] * 1e-8,
        "start_rival": values["rival"],
    }


def skin_spec(values: dict) -> dict[str, float]:
    spec = {
        "basal": values["basal"],
        "basal_growth": values["basal_growth"],
        "parabasal_growth": values["parabasal_growth"],
        "upper_growth": values["upper_growth"],
        "basal_factor": values["basal_factor"],
        "parabasal_factor": values["parabasal_factor"],
        "basal_bias": 0.0,
        "parabasal_bias": values["parabasal_bias"],
        "migration": values["migration"],
        "shedding": values["surface_loss"],
        "infection": values["reach"],
        "burst": values["burst"],
        "clearance": values["mucus"],
        "killing": values["killing"],
        "immune_growth": values["immune_growth"],
        "immune_start": values["guards"],
        "extinction": virus_values(values["virus"])["floor"],
        "start_infected": min(values["seeded"], values["basal"]),
        "start_virus": values["virions"],
    }
    if values["blocks"] > 0:
        spec |= {"barrier_day": values["treat_day"], "blocks_entry": values["blocks"] / 100}
    return spec


def airway_spec(values: dict) -> dict[str, float]:
    spec = {
        "infection": values["infection"],
        "eclipse": 24 / values["eclipse"] if values["eclipse"] > 0 else 0.0,
        "death": values["death"],
        "output": values["output"],
        "clearance": values["clearance"],
        "supply": values["supply"],
        "renewal": values["renewal"],
        "start_target": values["target"],
        "start_virus": values["dose"],
        "extinction": min(virus_values(values["virus"])["floor"], values["dose"]),
    }
    if values["defence"]:
        spec |= {f"defence_{key}": value for key, value in virus_defence(values["virus"]).items()}
    if values["blocks"] > 0:
        share = values["blocks"] / 100
        spec |= {
            "treatment_day": values["treat_day"],
            "blocks_entry": share if values["blocking"] == "entry" else 0.0,
            "blocks_output": share if values["blocking"] == "output" else 0.0,
        }
    return spec


def body_spec(values: dict) -> dict[str, float]:
    if virus_kind(values["virus"]) == "skin":
        return skin_spec(values)
    return airway_spec(values)


def infection_spec(values: dict) -> dict[str, float]:
    strength = values["defence"] / 100
    share = values["resistant"] / 100
    return phage_spec(values) | {
        "capacity": 1e10,
        "crowding": 1.5e7 if values["crowding"] else 0.0,
        "kill": 8.2e-8,
        "half_kill": 4.1e7,
        "recruit": 0.97,
        "immune_capacity": 2.4e7 * strength,
        "trigger": 1e7,
        "mutation": values["mutation"],
        "cost": values["cost"] / 100,
        "extinction": 1.0,
        "start_susceptible": values["bacteria"] * (1 - share),
        "start_resistant": values["bacteria"] * share,
        "start_immune": 2.7e6 * strength,
    }


SPECS = {
    "drop": drop_spec,
    "culture": culture_spec,
    "rivals": rivals_spec,
    "body": body_spec,
    "infection": infection_spec,
}


def doses(mode: str, values: dict) -> list[tuple[float, str, float]]:
    if mode == "body" or values["phages"] <= 0:
        return []
    count, every = (values["doses"], values["every"]) if mode == "infection" else (1, 0.0)
    return [(values["start"] + every * index, "phage", values["phages"]) for index in range(count)]


def volume_of(mode: str, values: dict) -> float:
    return values["volume"] if mode in ("culture", "rivals") else 1.0


@lru_cache(maxsize=24)
def solve(mode: str, link: str) -> tuple[dict, bytes]:
    values = view_from_link(link).values
    spec = SPECS[mode](values)
    if mode == "drop":
        return engine.drop_film(spec, drop_setup(values), parse_taps(values["taps"]))
    if mode == "body":
        if virus_kind(values["virus"]) == "skin":
            return engine.epithelium_course(spec, float(values["days"]), POINTS)
        return engine.body_course(spec, float(values["days"]), POINTS)
    return engine.population(spec, doses(mode, values), float(values["hours"]), POINTS, mode, volume_of(mode, values))


def run(view: View) -> tuple[dict, bytes]:
    meta, buffers = solve(view.mode, View(view.mode, view.values).link())
    return dict(meta), buffers


def arrays(payload: tuple[dict, bytes]) -> dict[str, tuple]:
    meta, buffers = payload
    found, offset = {}, 0
    for name, kind, length in meta["layout"]:
        found[name] = struct.unpack_from(f"<{length}{'I' if kind == 'u32' else 'f'}", buffers, offset)
        offset += 4 * length
    return found


def axis_values(axis: tuple[str, float, float, bool], count: int) -> list[float]:
    _, low, high, logarithmic = axis
    steps = [index / (count - 1) for index in range(count)]
    if logarithmic:
        return [low * (high / low) ** step for step in steps]
    return [low + (high - low) * step for step in steps]


@lru_cache(maxsize=24)
def solve_map(mode: str, link: str) -> dict:
    values = view_from_link(link).values
    axes = MAP_AXES[mode]
    across, up = axis_values(axes["x"], MAP_COLUMNS), axis_values(axes["y"], MAP_ROWS)
    cases = []
    for height in up:
        for width in across:
            chosen = values | {axes["x"][0]: width, axes["y"][0]: height}
            cases.append((SPECS[mode](chosen), doses(mode, chosen)))
    if mode == "rivals":
        codes, times = engine.winner_map(cases, float(values["hours"]))
        endings = engine.WINNERS
    else:
        codes, times = engine.outcome_map(cases, float(values["hours"]))
        endings = engine.OUTCOMES
    names = {"x": axes["x"][0], "y": axes["y"][0]}
    return names | {"across": across, "up": up, "codes": codes, "times": times, "outcomes": endings}


def outcome_map(view: View) -> dict:
    if view.mode not in MAP_AXES:
        raise BadParameter(
            "the map exists for the flask, the rivals and the infection, not for the drop or for a virus in a patient"
        )
    moved = {axis[0]: DEFAULTS[view.mode][axis[0]] for axis in MAP_AXES[view.mode].values()}
    return solve_map(view.mode, View(view.mode, view.values | moved).link())


THRESHOLD_NAMES = {
    "nutrient_at_rest": "food_left_by_the_first_species_ug_per_ml",
    "rival_at_rest": "food_left_by_the_rival_ug_per_ml",
    "crossing_dilution": "flow_where_the_winner_swaps_per_hour",
    "winner": "species_with_the_lower_food_need",
}

SKIN_COLUMNS = (
    "basal",
    "parabasal",
    "differentiated",
    "surface",
    "infected_basal",
    "infected_parabasal",
    "infected_differentiated",
    "infected_surface",
    "virus",
    "defence",
    "entered",
    "grown",
    "killed",
    "sloughed",
)

COLUMNS = {
    "body": ("target", "exposed", "shedding", "virus", "defence", "caught", "died"),
    "rivals": ("susceptible", "infected", "rival", "phages", "nutrient", "lysed", "washed", "poisoned"),
    "drop": (
        "susceptible",
        "infected",
        "resistant",
        "rival",
        "phages",
        "immune",
        "divided",
        "lysed",
        "eaten",
        "theory",
    ),
    "culture": ("susceptible", "infected", "resistant", "phages", "nutrient", "lysed", "washed"),
    "infection": ("susceptible", "infected", "resistant", "phages", "immune", "lysed", "eaten"),
}


def skin_table(view: View) -> str:
    found = arrays(run(view))
    facts = virus_facts(view.values["virus"])
    virus = facts["virus_unit"].replace(" ", "_")
    heads = {
        "basal": "healthy_basal_cells",
        "parabasal": "healthy_parabasal_cells",
        "differentiated": "healthy_differentiated_cells",
        "surface": "healthy_surface_cells",
        "infected_basal": "infected_basal_cells",
        "infected_parabasal": "infected_parabasal_cells",
        "infected_differentiated": "infected_differentiated_cells",
        "infected_surface": "infected_surface_cells",
        "virus": f"free_{virus}",
        "defence": "defence_units",
        "entered": "cells_infected_by_a_virion",
        "grown": "infected_cells_born_by_division",
        "killed": "infected_cells_killed",
        "sloughed": "infected_surface_cells_shed",
    }
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(["time_days", *(heads[name] for name in SKIN_COLUMNS)])
    for row in zip(found["day"], *(found[name] for name in SKIN_COLUMNS), strict=True):
        writer.writerow([f"{value:.7g}" for value in row])
    return out.getvalue()


def body_table(view: View) -> str:
    if virus_kind(view.values["virus"]) == "skin":
        return skin_table(view)
    found = arrays(run(view))
    facts = virus_facts(view.values["virus"])
    cells = facts["cell_unit"].replace(" ", "_").replace("µ", "u")
    virus = facts["virus_unit"].replace(" ", "_").replace("µ", "u")
    heads = {
        "target": f"target_{cells}",
        "exposed": f"exposed_{cells}",
        "shedding": f"shedding_{cells}",
        "virus": f"virus_{virus}",
        "defence": "defence_units",
        "caught": f"cells_ever_infected_{cells}",
        "died": f"infected_cells_dead_{cells}",
    }
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(["time_days", *(heads[name] for name in COLUMNS["body"])])
    for row in zip(found["day"], *(found[name] for name in COLUMNS["body"]), strict=True):
        writer.writerow([f"{value:.7g}" for value in row])
    return out.getvalue()


def table(view: View) -> str:
    if view.mode == "body":
        return body_table(view)
    found = arrays(run(view))
    names = COLUMNS[view.mode]
    if view.mode == "drop" and view.values["limit"] == "food":
        found["nutrient"] = found["food"]
        names = (*names, "nutrient")
    unit = "cells" if view.mode == "drop" else "per_g" if view.mode == "infection" else "per_ml"
    heads = [name if name == "nutrient" else f"{name}_{unit}" for name in names]
    heads = ["nutrient_ug_per_ml" if head == "nutrient" else head for head in heads]
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(["time_hours", *heads])
    for row in zip(found["time"], *(found[name] for name in names), strict=True):
        writer.writerow([f"{value:.7g}" for value in row])
    return out.getvalue()


def skin_summary(view: View) -> dict:
    payload = run(view)
    meta, found = payload[0], arrays(payload)
    facts = virus_facts(view.values["virus"])
    infected = [
        sum(row)
        for row in zip(
            found["infected_basal"],
            found["infected_parabasal"],
            found["infected_differentiated"],
            found["infected_surface"],
            strict=True,
        )
    ]
    numbers = {
        "virus": facts["name"],
        "cell_unit": facts["cell_unit"],
        "virus_unit": facts["virus_unit"],
        "most_virions": meta["peak"],
        "day_of_the_peak": meta["peak_day"],
        "virus_gone_after_days": meta["cleared_at"],
        "most_virions_made_per_day": meta["virions_per_day"],
        "most_infected_cells": max(infected),
        "infected_cells_at_the_end": infected[-1],
        "share_of_basal_cells_infected_at_the_end": meta["basal_share"],
        "cells_ever_infected": meta["caught"],
        "infected_cells_killed": found["killed"][-1],
        "infected_cells_shed_from_the_surface": found["sloughed"][-1],
    }
    return {key: shorten(value) for key, value in numbers.items()} | {
        "source": facts["source"],
        "known_gaps": facts["gaps"],
        "warning": warning(view),
    }


def body_summary(view: View) -> dict:
    if virus_kind(view.values["virus"]) == "skin":
        return skin_summary(view)
    payload = run(view)
    meta, found = payload[0], arrays(payload)
    facts = virus_facts(view.values["virus"])
    numbers = {
        "virus": facts["name"],
        "cell_unit": facts["cell_unit"],
        "virus_unit": facts["virus_unit"],
        "most_virus": meta["peak"],
        "day_of_the_peak": meta["peak_day"],
        "virus_gone_after_days": meta["cleared_at"],
        "virus_at_the_end": found["virus"][-1],
        "infected_cells_at_the_end": found["shedding"][-1],
        "share_of_target_cells_left": meta["target_left"],
        "cells_ever_infected": meta["caught"],
        "cells_made_by_each_infected_cell": meta["spread"],
    }
    return {key: shorten(value) for key, value in numbers.items()} | {
        "source": facts["source"],
        "known_gaps": facts["gaps"],
        "warning": warning(view),
    }


def summary(view: View) -> dict:
    if view.mode == "body":
        return body_summary(view)
    payload = run(view)
    meta, found = payload[0], arrays(payload)
    unit = {"drop": "in the drop", "culture": "per mL", "rivals": "per mL", "infection": "per gram of lung"}[view.mode]
    parts = [found["susceptible"], found["infected"], found["resistant"]]
    if view.mode in ("drop", "rivals"):
        parts.append(found["rival"])
    bacteria = [sum(row) for row in zip(*parts, strict=True)]
    numbers = {
        "unit": unit,
        "ending": meta["outcome"],
        "bacteria_gone_after_hours": meta["sterile_at"],
        "most_bacteria": max(bacteria),
        "bacteria_at_the_end": bacteria[-1],
        "resistant_at_the_end": found["resistant"][-1],
        "most_phages": max(found["phages"]),
        "phages_at_the_end": found["phages"][-1],
        "burst_by_phages": found["lysed"][-1],
    }
    if view.mode == "rivals":
        numbers |= {
            "first_species_at_the_end": found["susceptible"][-1] + found["infected"][-1],
            "rival_at_the_end": found["rival"][-1],
            "food_left_ug_per_ml": found["nutrient"][-1],
        }
    if view.mode not in ("culture", "rivals"):
        numbers |= {"white_cells_at_the_end": found["immune"][-1], "eaten_by_white_cells": found["eaten"][-1]}
    if view.mode == "drop":
        numbers["share_of_100_repeats_without_bacteria"] = meta["sterile_share"]
        numbers["divisions"] = found["divided"][-1]
        if view.values["rival"]:
            numbers["rival_at_the_end"] = found["rival"][-1]
        if found["food"]:
            numbers["food_left_ug_per_ml"] = found["food"][-1]
            numbers["share_of_food_left"] = found["food"][-1] / found["food"][0]
    thresholds = {
        THRESHOLD_NAMES.get(key, f"{key}_per_ml_or_gram"): value
        for key, value in meta["thresholds"].items()
        if value is not None
    }
    return {key: shorten(value) for key, value in numbers.items()} | {
        "thresholds": {key: shorten(value) for key, value in thresholds.items()},
        "warning": warning(view),
    }


def shorten(value: object) -> object:
    return float(f"{value:.4g}") if isinstance(value, float) else value


def view_name(view: View) -> str:
    v = view.values
    named = v.get("phage", "custom")
    phage = f", phage {named} on {phage_facts(named)['host']}" if named != "custom" else ""
    if view.mode == "rivals":
        return f"two species competing for {v['glucose']:g} ug/mL glucose at a flow of {v['flow']:g} per hour{phage}"
    if view.mode == "body":
        return f"{virus_facts(v['virus'])['name']} over {v['days']:g} days"
    if view.mode == "drop":
        return f"drop with {v['bacteria']} bacteria, {v['phages']} phages and {v['cells']} white cells{phage}"
    if view.mode == "culture":
        kind = "chemostat" if v["flow"] else "closed flask"
        return f"{kind} with {v['glucose']:g} ug/mL glucose{phage}"
    return f"infection with {v['defence']}% defence and {v['phages']:.2g} phages per g{phage}"


def file_name(view: View) -> str:
    return view.mode


def warning(view: View) -> dict | None:
    meta, _ = run(view)
    if meta["level"] == "ok":
        return None
    message = {
        "caution": "Read this result with caution.",
        "unreliable": "This result is probably wrong.",
    }[meta["level"]]
    return {"level": meta["level"], "message": message, "reasons": list(meta["reasons"])}
