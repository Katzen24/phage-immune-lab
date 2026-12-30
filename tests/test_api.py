from __future__ import annotations

import csv
import io
import json
import struct

import pytest
from flask.testing import FlaskClient

from web.app import create_app
from web.config import Settings
from web.live import AGENT_HEADER

PNG = b"\x89PNG\r\n\x1a\n"


@pytest.fixture(scope="module")
def client() -> FlaskClient:
    return create_app().test_client()


def unpack(body: bytes) -> tuple[dict, dict]:
    size = struct.unpack_from("<I", body)[0]
    meta = json.loads(body[4 : 4 + size])
    offset = 4 + size
    arrays = {}
    for name, kind, length in meta["layout"]:
        arrays[name] = struct.unpack_from(f"<{length}{'f' if kind == 'f32' else 'I'}", body, offset)
        offset += 4 * length
    assert offset == len(body)
    return meta, arrays


def test_page_loads_without_outside_resources(client: FlaskClient) -> None:
    page = client.get("/").text
    assert "Phage Immune Lab" in page
    assert 'src="http' not in page
    assert 'href="http' not in page
    for path in ("js/main.js", "style.css", "icon.svg", "vendor/katex/katex.min.js"):
        assert client.get(f"/static/{path}").status_code == 200


def test_drop_payload_is_complete(client: FlaskClient) -> None:
    meta, arrays = unpack(client.get("/api/run?mode=drop&minutes=40").data)
    frames = len(arrays["time"])
    assert arrays["time"][-1] == pytest.approx(40 / 60)
    assert len(arrays["bacteria_ends"]) == len(arrays["phage_ends"]) == len(arrays["immune_ends"]) == frames
    assert len(arrays["bacteria_cells"]) == 3 * arrays["bacteria_ends"][-1]
    assert len(arrays["phage_cells"]) == 2 * arrays["phage_ends"][-1]
    assert len(arrays["event_names"]) == len(arrays["event_places"])
    assert all(low <= high for low, high in zip(arrays["band_low"], arrays["band_high"], strict=True))
    assert 0 <= meta["sterile_share"] <= 1


@pytest.mark.parametrize("mode", ["culture", "infection"])
def test_curves_payload_is_complete(client: FlaskClient, mode: str) -> None:
    meta, arrays = unpack(client.get(f"/api/run?mode={mode}").data)
    assert {len(values) for values in arrays.values()} == {601}
    assert min(min(values) for values in arrays.values()) >= 0
    assert meta["outcome"] in ("cleared", "standoff")


@pytest.mark.parametrize("path", ["/api/run?mode=drop&seed=4", "/api/run?mode=infection"])
def test_the_same_link_gives_the_same_bytes(path: str) -> None:
    first, second = (create_app().test_client().get(path).data for _ in range(2))
    assert first == second


@pytest.mark.parametrize(
    "query",
    [
        "mode=tank",
        "mode=drop&bacteria=100000",
        "mode=drop&bacteria=nan",
        "mode=drop&medium=honey",
        "mode=drop&hunting=yes",
        "mode=drop&taps=x,1,2,3,4",
        "mode=drop&taps=p,1,2,3",
        "mode=drop&taps=p,one,2,3,4",
        "mode=drop&taps=p,1,500,3,4",
        "mode=drop&taps=b,1,20,30,9000",
        "mode=drop&taps=" + "p,1,2,3,4;" * 30,
        "mode=culture&hours=1e9",
        "mode=infection&defence=-1",
        "mode=infection&phages=inf",
        "mode=infection&scale=cubic",
    ],
)
def test_bad_requests_get_a_readable_error(client: FlaskClient, query: str) -> None:
    for path in ("run", "summary", "picture.png", "table.csv"):
        response = client.get(f"/api/{path}?{query}")
        assert response.status_code == 400
        assert response.json["error"]


def test_the_warning_travels_with_the_numbers(client: FlaskClient) -> None:
    assert client.get("/api/summary?mode=infection").json["warning"]["level"] == "caution"
    assert client.get("/api/summary?mode=infection&hours=240").json["warning"]["level"] == "unreliable"
    assert client.get("/api/summary?mode=drop&phages=8&stick=30").json["warning"]["level"] == "unreliable"
    assert client.get("/api/summary?mode=drop").json["warning"] is None


def test_the_table_holds_the_whole_run(client: FlaskClient) -> None:
    response = client.get("/api/table.csv?mode=infection")
    assert 'filename="infection.csv"' in response.headers["Content-Disposition"]
    rows = list(csv.DictReader(io.StringIO(response.text)))
    assert len(rows) == 601
    assert float(rows[0]["susceptible_per_g"]) == pytest.approx(7.4e7)
    assert float(rows[-1]["time_hours"]) == pytest.approx(96)
    assert float(rows[-1]["susceptible_per_g"]) == 0


def test_the_map_shows_where_treatment_fails(client: FlaskClient) -> None:
    found = client.get("/api/map?mode=infection").json
    columns = len(found["across"])
    assert len(found["codes"]) == columns * len(found["up"])
    no_defence, full_defence = found["codes"][0], found["codes"][-columns]
    assert found["outcomes"][no_defence] == "resistant"
    assert found["outcomes"][full_defence] == "cleared"
    assert client.get("/api/map?mode=drop").status_code == 400


@pytest.mark.parametrize("mode", ["drop", "culture", "infection"])
def test_pictures_have_the_size_asked_for(client: FlaskClient, mode: str) -> None:
    image = client.get(f"/api/picture.png?mode={mode}&width=320&height=200").data
    assert image.startswith(PNG)
    assert struct.unpack(">II", image[16:24]) == (320, 200)
    assert client.get(f"/api/picture.png?mode={mode}&width=9000").status_code == 400


def test_qr_codes_only_hold_web_addresses(client: FlaskClient) -> None:
    assert b"<svg" in client.get("/api/qr.svg?text=http://192.168.1.20:8000/%23mode%3Ddrop").data
    assert client.get("/api/qr.svg?text=javascript:alert(1)").status_code == 400


def test_the_page_knows_the_shared_address() -> None:
    settings = Settings("127.0.0.1", 8000, 4, "http://192.168.1.20:8000")
    assert '"publicUrl": "http://192.168.1.20:8000"' in create_app(settings).test_client().get("/").text


def test_only_a_local_agent_can_move_the_page() -> None:
    client = create_app().test_client()
    order = {"link": "mode=infection&defence=25", "action": "ran a weak defence"}
    headers = {AGENT_HEADER: "1"}
    outside = {"REMOTE_ADDR": "192.168.1.50"}
    assert client.post("/api/agent", json=order).status_code == 403
    assert client.post("/api/agent", json=order, headers=headers, environ_overrides=outside).status_code == 403
    assert client.get("/api/agent").json["version"] == 0
    assert client.post("/api/agent", json=order, headers=headers).status_code == 200
    assert client.post("/api/agent", json={"link": "mode=drop&burst=9999"}, headers=headers).status_code == 400
    assert client.get("/api/agent").json == {"version": 1, **order}


def test_a_competition_payload_carries_both_species(client: FlaskClient) -> None:
    meta, arrays = unpack(client.get("/api/run?mode=rivals").data)
    assert set(arrays) >= {"susceptible", "rival", "nutrient", "poisoned"}
    assert meta["thresholds"]["winner"] in ("first", "rival", "both")
    assert arrays["rival"][-1] > arrays["susceptible"][-1]


def test_a_virus_payload_carries_cells_and_virus(client: FlaskClient) -> None:
    meta, arrays = unpack(client.get("/api/run?mode=body&days=14").data)
    assert set(arrays) == {"day", "target", "exposed", "shedding", "virus", "defence", "caught", "died"}
    assert arrays["day"][-1] == 14
    assert meta["level"] != "ok"
    assert any("medical" in reason for reason in meta["reasons"])


def test_the_page_offers_every_virus(client: FlaskClient) -> None:
    page = client.get("/").text
    for name in ("influenza", "hiv", "hpv"):
        assert f'value="{name}"' in page


def test_every_mode_opens_with_numbers_the_engine_accepts(client: FlaskClient) -> None:
    from web import views

    for mode, defaults in views.DEFAULTS.items():
        query = {"mode": mode, **{key: value for key, value in defaults.items() if not isinstance(value, bool)}}
        assert client.get("/api/run", query_string=query).status_code == 200, mode


def test_the_food_map_has_one_value_per_square(client: FlaskClient) -> None:
    meta, arrays = unpack(client.get("/api/run?mode=drop&minutes=40").data)
    across, down = meta["food_map"]
    stride = meta["food_map_stride"]
    frames = -(-len(arrays["time"]) // stride)
    assert len(arrays["food_map"]) == across * down * frames


def test_the_food_map_is_left_out_when_room_sets_the_limit(client: FlaskClient) -> None:
    _, arrays = unpack(client.get("/api/run?mode=drop&minutes=40&limit=room").data)
    assert not arrays["food_map"]
