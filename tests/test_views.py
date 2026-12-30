from __future__ import annotations

import re
import struct
from pathlib import Path
from urllib.parse import parse_qsl

import pytest

from web import views
from web.app import create_app
from web.examples import EXAMPLES

LESSONS = Path(__file__).resolve().parents[1] / "web" / "static" / "js" / "lessons.js"
ENDINGS = {
    "chain": "cleared",
    "guards": "cleared",
    "outnumbered": "persistent",
    "survivor": "resistant",
    "rescue": "cleared",
    "dinner": "persistent",
    "swap": "rival",
    "cycles": "standoff",
    "rich": "cleared",
    "resistance": "resistant",
    "washout": "cleared",
    "together": "cleared",
    "untreated": "persistent",
    "defenceless": "resistant",
    "weak": "resistant",
    "late": "cleared",
    "mutants": "resistant",
}


@pytest.mark.parametrize("link", [link for _, _, _, link in EXAMPLES])
def test_example_links_survive_a_round_trip(link: str) -> None:
    view = views.view_from_link(link)
    assert views.parse_view(dict(parse_qsl(view.link()))) == view


def second(link: str) -> list[str]:
    parts = re.findall(r"b\.([a-z]+=[^&]*)", link)
    return ["&".join(parts)] if parts else []


def test_lesson_links_use_known_settings() -> None:
    links = re.findall(r'"(mode=[^"]+)"', LESSONS.read_text(encoding="utf-8"))
    assert len(links) > 10
    sides = [side for link in links for side in ("&".join(re.findall(r"(?<![.\w])[a-z]+=[^&]*", link)), *second(link))]
    for link in sides:
        view = views.view_from_link(link)
        asked = dict(parse_qsl(link))
        known = {"mode": view.mode, **view.values, **view.look}
        assert asked.keys() <= known.keys(), link


@pytest.mark.parametrize(("name", "ending"), ENDINGS.items())
def test_examples_end_the_way_their_text_says(name: str, ending: str) -> None:
    link = next(link for key, _, _, link in EXAMPLES if key == name)
    assert views.run(views.view_from_link(link))[0]["outcome"] == ending


@pytest.mark.parametrize("name", [name for name, _, _, _ in EXAMPLES])
def test_every_example_has_a_picture(name: str) -> None:
    response = create_app().test_client().get(f"/api/examples/{name}.png")
    assert struct.unpack(">II", response.data[16:24]) == (224, 140)


def test_a_drop_with_a_tap_starts_like_the_one_without() -> None:
    alone, helped = (
        views.arrays(views.run(views.view_from_link(link))) for link in ("mode=drop", "mode=drop&taps=w,30,50,35,3")
    )
    before = sum(time < 0.499 for time in alone["time"])
    assert alone["susceptible"][:before] == helped["susceptible"][:before]
    assert helped["immune"][-1] == alone["immune"][-1] + 3


def test_every_setting_has_limits_that_hold_its_default() -> None:
    for mode, defaults in views.DEFAULTS.items():
        for key, value in defaults.items():
            if isinstance(value, bool | str):
                continue
            low, high = views.RANGES[mode][key]
            assert low <= value <= high, (mode, key)


def test_the_rival_wins_when_it_needs_less_sugar() -> None:
    numbers = views.summary(views.parse_view({"mode": "rivals"}))
    assert numbers["thresholds"]["species_with_the_lower_food_need"] == "rival"
    assert numbers["first_species_at_the_end"] == 0
    assert numbers["rival_at_the_end"] > 1e5
    floor = numbers["thresholds"]["food_left_by_the_rival_ug_per_ml"]
    assert numbers["food_left_ug_per_ml"] == pytest.approx(floor, rel=1e-3)


def test_a_faster_flow_turns_the_competition_around() -> None:
    numbers = views.summary(views.parse_view({"mode": "rivals", "flow": "0.42"}))
    assert numbers["thresholds"]["species_with_the_lower_food_need"] == "first"
    assert numbers["rival_at_the_end"] == 0
    assert numbers["first_species_at_the_end"] > 1e5


def test_phages_on_the_winner_let_both_species_stay() -> None:
    numbers = views.summary(views.parse_view({"mode": "rivals", "flow": "0.4", "phages": "1e4", "hours": "800"}))
    assert numbers["first_species_at_the_end"] > 1
    assert numbers["rival_at_the_end"] > 1
    assert numbers["phages_at_the_end"] > 1


def test_the_winner_map_covers_every_ending() -> None:
    found = views.outcome_map(views.parse_view({"mode": "rivals"}))
    assert found["outcomes"] == ["nobody", "first", "rival", "together"]
    assert set(found["codes"]) == {0, 1, 2, 3}


def test_a_virus_link_keeps_only_what_the_study_does_not_say() -> None:
    view = views.parse_view({"mode": "body", "virus": "hpv", "days": "200"})
    assert view.link() == "mode=body&virus=hpv&days=200"
    assert view.values["burst"] == 1e4
    assert view.values["mucus"] == 1.18


def test_each_virus_carries_its_own_numbers() -> None:
    for name in views.CHOICES["body"]["virus"]:
        numbers = views.summary(views.parse_view({"mode": "body", "virus": name}))
        assert numbers["source"]
        assert numbers["known_gaps"]
        assert numbers["most_virions" if name == "hpv" else "most_virus"] > 0


def test_influenza_runs_out_of_cells_in_days_and_hpv_takes_years() -> None:
    flu = views.summary(views.parse_view({"mode": "body"}))
    hpv = views.summary(views.parse_view({"mode": "body", "virus": "hpv"}))
    assert 1 < flu["day_of_the_peak"] < 3
    assert flu["share_of_target_cells_left"] < 0.01
    assert hpv["day_of_the_peak"] > 100
    assert hpv["most_virions"] > 0


def test_hiv_peaks_in_weeks_and_then_keeps_a_set_point() -> None:
    numbers = views.summary(views.parse_view({"mode": "body", "virus": "hiv"}))
    arrays = views.arrays(views.run(views.parse_view({"mode": "body", "virus": "hiv"})))
    assert 14 < numbers["day_of_the_peak"] < 35
    assert numbers["most_virus"] > 1e3
    settled = arrays["virus"][-1]
    assert settled > 1
    assert settled < numbers["most_virus"] / 5
    assert arrays["target"][-1] < 10


def test_each_kind_of_virus_draws_its_own_scene() -> None:
    from web.pictures import picture

    seen = {
        name: picture(views.parse_view({"mode": "body", "virus": name}), 120, 80)
        for name in views.CHOICES["body"]["virus"]
    }
    assert len(set(seen.values())) == len(seen)


def test_blocking_the_virus_early_saves_the_cells() -> None:
    treated = views.summary(views.parse_view({"mode": "body", "blocks": "99", "treat_day": "1"}))
    plain = views.summary(views.parse_view({"mode": "body"}))
    assert treated["most_virus"] < plain["most_virus"]
    assert treated["share_of_target_cells_left"] > 100 * plain["share_of_target_cells_left"]


def test_the_table_of_a_virus_is_written_in_days() -> None:
    rows = views.table(views.parse_view({"mode": "body", "days": "10"})).splitlines()
    assert rows[0].startswith("time_days,target_cells_in_the_upper_airway")
    assert len(rows) == views.POINTS + 1
    assert float(rows[-1].split(",")[0]) == 10.0


def test_a_virus_has_no_map_and_no_doses() -> None:
    view = views.parse_view({"mode": "body"})
    assert views.doses("body", view.values) == []
    with pytest.raises(views.BadParameter):
        views.outcome_map(view)


def test_a_named_phage_brings_its_measured_numbers() -> None:
    view = views.parse_view({"mode": "culture", "phage": "T7"})
    assert view.values["burst"] == 260
    assert view.values["latency"] == 13
    assert view.link() == "mode=culture&phage=T7"
    changed = views.parse_view({"mode": "culture", "phage": "T7", "burst": "100"})
    assert changed.link() == "mode=culture&burst=100&phage=T7"


def test_every_catalogued_phage_runs_in_every_mode_that_offers_one() -> None:
    from web.phages import PHAGES, RUNNABLE

    assert len(PHAGES) == 17
    assert len(RUNNABLE) == 16
    for mode in ("culture", "rivals", "infection"):
        for name in RUNNABLE:
            numbers = views.summary(views.parse_view({"mode": mode, "phage": name, "hours": "60"}))
            assert numbers["most_bacteria"] > 0


def test_every_catalogued_phage_names_its_source_and_its_gaps() -> None:
    from web.phages import PHAGES

    for entry in PHAGES.values():
        assert entry["source"] and entry["link"].startswith("https://")
        assert entry["gaps"]
        assert entry["host"].startswith(("Escherichia", "Pseudomonas"))


def test_the_phage_that_never_bursts_cannot_be_chosen() -> None:
    assert "M13" not in views.CHOICES["culture"]["phage"]
    with pytest.raises(views.BadParameter):
        views.parse_view({"mode": "culture", "phage": "M13"})


def test_a_link_to_the_drop_grows_on_food_unless_it_asks_for_room() -> None:
    fed = views.parse_view({"mode": "drop", "phages": "0", "cells": "0", "room": "150", "minutes": "240"})
    crowded = views.view_from_link(f"{fed.link()}&limit=room")
    assert fed.values["limit"] == "food"
    assert "limit" not in fed.link()
    left = views.arrays(views.run(fed))["food"]
    assert left[0] == pytest.approx(views.drop_food(fed.values), rel=1e-6)
    assert left[-1] < 0.01 * left[0]
    assert not any(views.arrays(views.run(crowded))["food"])


def test_no_more_bacteria_are_born_than_the_food_can_make() -> None:
    values = {
        "mode": "drop",
        "phages": "0",
        "cells": "0",
        "bacteria": "30",
        "rival": "30",
        "room": "200",
        "minutes": "300",
    }
    found = views.arrays(views.run(views.parse_view(values)))
    alive = found["susceptible"][-1] + found["rival"][-1]
    assert 250 <= alive <= 260


def test_the_faster_eater_takes_more_of_the_meal() -> None:
    found = views.arrays(views.run(views.view_from_link(next(link for key, _, _, link in EXAMPLES if key == "dinner"))))
    assert found["susceptible"][-1] > 1.5 * found["rival"][-1]


def test_phages_never_touch_the_rival() -> None:
    link = next(link for key, _, _, link in EXAMPLES if key == "swap")
    found = views.arrays(views.run(views.view_from_link(link)))
    assert found["susceptible"][-1] == 0
    assert all(later >= earlier for earlier, later in zip(found["rival"], found["rival"][1:], strict=False))


def test_the_eclipse_leaves_time_to_build_a_burst() -> None:
    until_the_burst = views.ECLIPSE_MINUTES / views.ECLIPSE_SHARE
    assert until_the_burst == pytest.approx(14 + 110 / 13.7, rel=1e-6)


def test_the_table_of_the_drop_lists_the_food_and_the_rival() -> None:
    header = views.table(views.view_from_link("mode=drop&rival=10&minutes=30")).splitlines()[0]
    assert "food" in header or "nutrient" in header
    assert "rival" in header
