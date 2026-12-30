from __future__ import annotations

import base64
import io
import re
from pathlib import Path

import pytest
from flask.testing import FlaskClient
from pypdf import PdfReader

from web import views
from web.app import create_app
from web.pictures import png
from web.report import value_at

PAGE = Path(__file__).resolve().parents[1] / "web"
SPOT = "data:image/png;base64," + base64.b64encode(png(b"\x20\x40\x80" * 48, 8, 6)).decode()
CURVES = {
    "drop": ["total", "infected"],
    "culture": ["susceptible", "phages"],
    "rivals": ["susceptible", "rival"],
    "infection": ["susceptible", "phages"],
    "body": ["target", "exposed", "virus"],
}


@pytest.fixture(scope="module")
def client() -> FlaskClient:
    return create_app().test_client()


def named(names: list[str]) -> list[dict]:
    return [{"name": name, "label": name.capitalize(), "colour": "#338ced"} for name in names]


def order_for(link: str, shares: tuple[float, ...] = (0, 0.5, 1)) -> dict:
    mode = views.view_from_link(link).mode
    return {
        "link": link,
        "address": f"http://localhost:8000/#{link}",
        "unit": "per mL",
        "moments": [
            {"share": share, "title": f"Moment {n}", "clock": f"{n} h", "picture": SPOT}
            for n, share in enumerate(shares)
        ],
        "curve": named(CURVES[mode]),
        "counts": named([name for name in CURVES[mode] if name != "total"]),
        "tallies": named(["died" if mode == "body" else "lysed"]),
        "settings": [{"name": "The place", "rows": [["Length", "90"]]}],
        "run": {
            "title": "A run <b>& its name</b>",
            "story": ["Above 6.5 × 10⁷ bacteria they lose ground."],
            "numbers": [["Most bacteria", "72", "in the drop"]],
            "equations": [SPOT],
            "letters": "$S$ bacteria, $R^{*}$ sugar",
            "sources": ["Somebody and others, 2001"],
            "gaps": ["One number is missing."],
        },
    }


def pages_of(client: FlaskClient, order: dict) -> PdfReader:
    answer = client.post("/api/report.pdf", json=order)
    assert answer.status_code == 200, answer.text
    assert answer.mimetype == "application/pdf"
    return PdfReader(io.BytesIO(answer.data))


def words_of(reader: PdfReader) -> str:
    return " ".join(" ".join(page.extract_text() for page in reader.pages).split())


@pytest.mark.parametrize("mode", list(CURVES))
def test_the_report_works_in_every_mode(client: FlaskClient, mode: str) -> None:
    words = words_of(pages_of(client, order_for(f"mode={mode}")))
    for expected in ("A run <b>& its name</b>", "1. Moment 0, 0 h", "3. Moment 2", "Settings of this run", "Somebody"):
        assert expected in words
    assert f"http://localhost:8000/#mode={mode}" in words


@pytest.mark.parametrize("look", ["scale=linear", "theory=false"])
def test_the_report_follows_the_display_settings(client: FlaskClient, look: str) -> None:
    mode = "culture" if "scale" in look else "drop"
    words = words_of(pages_of(client, order_for(f"mode={mode}&{look}")))
    assert "the equations" not in words


def test_the_counts_come_from_the_run_and_not_from_the_page(client: FlaskClient) -> None:
    link = "mode=drop&phages=8&seed=4"
    found = views.arrays(views.run(views.view_from_link(link)))
    words = words_of(pages_of(client, order_for(link)))
    assert f"Lysed {round(found['lysed'][-1])}" in words
    middle = value_at(found["infected"], 0.5)
    assert min(found["infected"]) < middle < max(found["infected"])
    assert f"Infected {round(middle)}" in words
    assert "Number of the run: 4." in words


def test_every_picture_is_in_the_report(client: FlaskClient) -> None:
    order = order_for("mode=drop", tuple(n / 10 for n in range(11)))
    reader = pages_of(client, order)
    assert "11. Moment 10, 10 h" in words_of(reader)


def test_the_warning_goes_into_the_report(client: FlaskClient) -> None:
    assert "Read this result with caution" in words_of(pages_of(client, order_for("mode=body")))
    assert "This result is probably wrong" in words_of(pages_of(client, order_for("mode=drop&phages=8&stick=30")))


@pytest.mark.parametrize(
    "change",
    [
        {"moments": []},
        {"moments": [{"share": 2, "title": "", "clock": "", "picture": SPOT}]},
        {"moments": [{"share": 0, "title": "", "clock": "", "picture": "data:image/png;base64,AAAA"}]},
        {"moments": [{"share": 0}]},
        {"moments": "none"},
        {"curve": [{"name": "dragons", "label": "Dragons", "colour": "#338ced"}]},
        {"curve": [{"name": "total", "label": "All", "colour": "red"}]},
        {"settings": ["one"]},
        {"run": {"numbers": [["alone"]]}},
        {"run": []},
        {"link": "mode=tank"},
    ],
)
def test_a_broken_order_is_refused(client: FlaskClient, change: dict) -> None:
    answer = client.post("/api/report.pdf", json={**order_for("mode=drop"), **change})
    assert answer.status_code == 400
    assert answer.json["error"]


def test_a_request_without_an_order_is_refused(client: FlaskClient) -> None:
    assert client.post("/api/report.pdf", data="hello").status_code == 400


def test_a_script_address_is_not_printed(client: FlaskClient) -> None:
    order = {**order_for("mode=drop"), "address": "javascript:alert(1)"}
    assert "javascript" not in words_of(pages_of(client, order))


def test_the_page_is_in_english_and_lets_the_browser_translate_it(client: FlaskClient) -> None:
    page = client.get("/").text
    assert '<html lang="en">' in page
    assert "notranslate" not in page
    scripts = "".join(path.read_text(encoding="utf-8") for path in (PAGE / "static" / "js").glob("*.js"))
    assert not re.search(r"[áéíóúñ¿¡]", page + scripts)


def test_every_control_has_a_name_for_the_report(client: FlaskClient) -> None:
    page = client.get("/").text
    assert not re.search(r'class="segmented"(?![^>]*aria-label)', page)
