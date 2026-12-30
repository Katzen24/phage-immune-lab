from __future__ import annotations

from hashlib import sha256

import numpy as np
import phage_engine as engine
import pytest
from scipy.integrate import solve_ivp

from web import views


def solved(link: str) -> dict[str, np.ndarray]:
    return {name: np.array(values) for name, values in views.arrays(views.run(views.view_from_link(link))).items()}


@pytest.mark.parametrize("defence", [100, 25])
def test_the_mouse_lung_agrees_with_scipy(defence: int) -> None:
    growth, capacity, attack, crowding = 60 * np.log(2) / 55.45, 1e10, 5.4e-8, 1.5e7
    ceiling = 2.4e7 * defence / 100

    def rates(_: float, y: np.ndarray) -> list[float]:
        s, r, p, w = y
        total = s + r
        born = growth * max(0.0, 1 - total / capacity)
        caught = attack * p / (1 + p / crowding) * s
        eaten = 8.2e-8 * w / (1 + total / 4.1e7)
        return [
            born * s * (1 - 2.85e-8) - caught - eaten * s,
            born * r + 2.85e-8 * born * s - eaten * r,
            99 * caught - 0.07 * p,
            0.97 * w * (1 - w / ceiling) * total / (total + 1e7),
        ]

    start = [7.4e7, 0.0, 0.0, 2.7e6 * defence / 100]
    options = {"method": "LSODA", "rtol": 1e-10, "atol": 1e-6}
    before = solve_ivp(rates, (0, 2), start, **options).y[:, -1]
    before[2] += 7.4e8
    found = solved(f"mode=infection&defence={defence}&hours=96")
    chosen = (found["time"] > 2.01) & (found["time"] < 10)
    hours = found["time"][chosen]
    reference = solve_ivp(rates, (2, hours[-1]), before, t_eval=hours, **options).y
    for name, exact in zip(("susceptible", "phages", "immune"), reference[[0, 2, 3]], strict=True):
        assert np.abs(found[name][chosen] / exact - 1).max() < 1e-4, name


def test_the_chemostat_agrees_with_scipy() -> None:
    stages, pace = 20, 20 / 0.6
    growth = 60 * np.log(2) / 53.83

    def rates(_: float, y: np.ndarray) -> np.ndarray:
        sugar, s, p, waiting = y[0], y[1], y[2], y[3:]
        speed = growth * sugar / (0.0727 + sugar)
        caught = 3e-7 * p * s
        arriving = np.concatenate(([caught], pace * waiting[:-1]))
        return np.concatenate(
            (
                [
                    0.2 * (0.1 - sugar) - speed * s / 5e5,
                    speed * s - caught - 0.2 * s,
                    80 * pace * waiting[-1] - caught - 0.2 * p,
                ],
                arriving - (pace + 0.2) * waiting,
            )
        )

    found = solved("mode=culture")
    start = np.concatenate(([0.1, 1e4, 1e4], np.zeros(stages)))
    reference = solve_ivp(rates, (0, 200), start, method="LSODA", t_eval=found["time"], rtol=1e-9, atol=1e-9).y
    for name, exact in (("nutrient", reference[0]), ("susceptible", reference[1]), ("phages", reference[2])):
        assert np.abs(found[name] / exact - 1).max() < 1e-3, name
    assert np.abs(found["infected"][5:] / reference[3:].sum(axis=0)[5:] - 1).max() < 1e-3


def test_a_seed_gives_the_same_drop_on_every_computer() -> None:
    link = "mode=drop&mutation=2&cells=19&phages=8&minutes=240&bacteria=80&seed=27"
    cells = views.arrays(views.run(views.view_from_link(link)))["bacteria_cells"]
    assert sha256(",".join(map(str, cells)).encode()).hexdigest()[:16] == "d6551c12d4ca8a5b"


def test_every_check_of_the_accuracy_report_passes() -> None:
    report = engine.validate()
    assert len(report) == 28
    assert all(check["passes"] for check in report), report


def test_missing_numbers_are_named() -> None:
    with pytest.raises(KeyError, match="growth"):
        engine.population({"capacity": 1.0}, [], 10.0, 10, "infection", 1.0)
    with pytest.raises(ValueError, match="cannot|can be added|called"):
        spec = views.infection_spec(views.DEFAULTS["infection"])
        engine.population(spec, [(1.0, "poison", 5.0)], 10.0, 10, "infection", 1.0)


@pytest.mark.parametrize("size", [(8, 100), (100, 9000)])
def test_absurd_pictures_are_refused(size: tuple[int, int]) -> None:
    values = views.DEFAULTS["drop"]
    with pytest.raises(ValueError, match="pixels"):
        engine.drop_pixels(views.drop_spec(values), views.drop_setup(values), [], 0.5, *size)
