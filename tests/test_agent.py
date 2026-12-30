from __future__ import annotations

import asyncio
import json
import sys
from collections.abc import Iterator
from pathlib import Path
from threading import Thread
from typing import Any
from urllib.request import urlopen

import pytest
from mcp.client import Client
from mcp.client.stdio import StdioServerParameters, stdio_client
from werkzeug.serving import make_server

from agent.page import Page
from agent.server import create_server
from web.app import create_app

ROOT = Path(__file__).resolve().parents[1]
OFFLINE = "http://127.0.0.1:9"


def talk(*calls: tuple[str, dict], page: str = OFFLINE) -> list[Any]:
    async def session() -> list[Any]:
        async with Client(create_server(Page(page))) as client:
            return [await client.call_tool(name, arguments) for name, arguments in calls]

    return asyncio.run(session())


def answer(result: Any) -> dict:
    assert not result.is_error, result.content
    return json.loads(result.content[0].text)


@pytest.fixture
def running_page() -> Iterator[str]:
    server = make_server("127.0.0.1", 0, create_app())
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{server.port}"
    server.shutdown()
    thread.join()


TOOLS = {
    "run_drop",
    "run_flask",
    "run_rivals",
    "run_infection",
    "run_virus",
    "change_experiment",
    "map_endings",
    "export_image",
}


def test_the_server_offers_exactly_the_agreed_tools() -> None:
    async def names() -> dict[str, dict]:
        async with Client(create_server(Page(OFFLINE))) as client:
            return {tool.name: tool.input_schema for tool in (await client.list_tools()).tools}

    tools = asyncio.run(names())
    assert set(tools) == TOOLS
    parameters = {key for schema in tools.values() for key in schema["properties"]}
    assert not {key for key in parameters if any(word in key for word in ("path", "file", "url", "command"))}


def test_a_drop_reports_what_happened_to_the_bacteria() -> None:
    first, again, other = (
        answer(result)["numbers"] for result in talk(*[("run_drop", {"seed": s}) for s in (1, 1, 2)])
    )
    assert first == again != other
    assert first["ending"] == "cleared"
    assert first["burst_by_phages"] + first["eaten_by_white_cells"] > 60


def test_the_chemostat_settles_at_the_threshold() -> None:
    (result,) = talk(("run_flask", {"hours": 1000}))
    numbers = answer(result)["numbers"]
    assert numbers["ending"] == "standoff"
    assert numbers["thresholds"]["proliferation_per_ml_or_gram"] == pytest.approx(9527, rel=1e-3)


def test_the_infection_always_carries_its_warning() -> None:
    cured, weak, image = talk(
        ("run_infection", {}),
        ("change_experiment", {"settings": {"defence": 25}}),
        ("export_image", {"width": 200}),
    )
    assert answer(cured)["numbers"]["ending"] == "cleared"
    assert answer(weak)["numbers"]["ending"] == "resistant"
    for report in (answer(cured), answer(weak)):
        assert "mice" in report["warning"]["reasons"][0]
    assert "Warning" in image.content[0].text


def test_the_map_covers_every_simulation() -> None:
    _, result = talk(("run_infection", {}), ("map_endings", {}))
    found = answer(result)
    assert found["moved"] == ["start", "defence"]
    assert found["rows"][0]["along"][0]["ending"] == "resistant"
    assert found["rows"][-1]["along"][0]["ending"] == "cleared"


def test_the_image_comes_inside_the_answer() -> None:
    _, result = talk(("run_drop", {"minutes": 30}), ("export_image", {"width": 200, "minute": 10}))
    assert result.content[1].type == "image"
    assert result.content[1].mime_type == "image/png"
    assert result.content[1].data.startswith("iVBORw0KGgo")


@pytest.mark.parametrize(
    ("calls", "reason"),
    [
        ([("change_experiment", {"settings": {"burst": 5}})], "nothing has been run"),
        ([("map_endings", {})], "nothing has been run"),
        ([("export_image", {})], "nothing has been run"),
        ([("run_drop", {}), ("map_endings", {})], "not for the drop"),
        ([("run_drop", {}), ("change_experiment", {"settings": {}})], "burst (2 to 4000)"),
        ([("run_drop", {}), ("change_experiment", {"settings": {"glucose": 1}})], "medium (liquid | gel)"),
        ([("run_drop", {}), ("change_experiment", {"settings": {"burst": 9000}})], "between 2 and 400"),
        ([("run_drop", {}), ("change_experiment", {"settings": {"hunting": "perhaps"}})], "true or false"),
    ],
)
def test_mistakes_get_a_reason_the_agent_can_act_on(calls: list, reason: str) -> None:
    result = talk(*calls)[-1]
    assert result.is_error
    assert reason in result.content[0].text


def test_an_open_page_receives_the_experiment(running_page: str) -> None:
    calls = [("run_infection", {"defence_percent": 50}), ("change_experiment", {"settings": {"start": 10}})]
    last = answer(talk(*calls, page=running_page)[-1])
    assert "now shows" in last["page"]
    with urlopen(f"{running_page}/api/agent") as response:
        board = json.load(response)
    assert board["version"] == 2
    assert board["link"] == "mode=infection&defence=50&start=10.0"


def test_it_works_without_the_page() -> None:
    assert "not running" in answer(talk(("run_drop", {"minutes": 20}))[0])["page"]


def test_the_configured_command_speaks_mcp() -> None:
    async def session() -> dict:
        command = StdioServerParameters(command=sys.executable, args=["-m", "agent"], cwd=ROOT, env={"PORT": "9"})
        async with Client(stdio_client(command)) as client:
            return answer(await client.call_tool("run_infection", {}))

    assert asyncio.run(session())["numbers"]["bacteria_gone_after_hours"] == pytest.approx(15.2, abs=0.05)


def test_the_rivals_tool_reports_who_wins() -> None:
    [result] = talk(("run_rivals", {}))
    numbers = answer(result)["numbers"]
    assert numbers["thresholds"]["species_with_the_lower_food_need"] == "rival"
    assert numbers["rival_at_the_end"] > numbers["first_species_at_the_end"]


def test_the_virus_tool_always_warns() -> None:
    [result] = talk(("run_virus", {"virus": "hpv", "days": 200}))
    report = answer(result)
    assert any("medical" in reason for reason in report["warning"]["reasons"])
    assert report["numbers"]["virus"].startswith("Human papillomavirus")
    assert report["numbers"]["known_gaps"]


def test_an_unknown_virus_is_refused() -> None:
    [result] = talk(("run_virus", {"virus": "rhinovirus"}))
    assert result.is_error
    assert "influenza" in result.content[0].text


def test_the_virus_tool_has_no_map() -> None:
    [_, result] = talk(("run_virus", {}), ("map_endings", {}))
    assert result.is_error
    assert "virus" in result.content[0].text


def test_a_virus_runs_for_as_long_as_its_paper_followed_it() -> None:
    [result] = talk(("run_virus", {"virus": "hpv"}))
    assert "1095 days" in answer(result)["experiment"]
