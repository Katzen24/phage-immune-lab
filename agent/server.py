from __future__ import annotations

from typing import Annotated, Any, Literal

from mcp.server import MCPServer
from mcp.server.mcpserver import Image
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations
from pydantic import Field

from agent.page import Page
from web import views
from web.pictures import picture
from web.views import BadParameter, View

INSTRUCTIONS = (
    "Tools of Phage Immune Lab, a simulator of bacteria, the phages that infect them and white blood cells. "
    "run_drop follows individuals in a tiny drop, run_flask, run_rivals and run_infection solve equations for "
    "populations of bacteria, and run_virus follows one human virus inside one patient. "
    "Each run returns its numbers and shows the experiment on the page if the page is open. "
    "change_experiment, map_endings and export_image act on the last experiment. Sixteen measured phages can be "
    'chosen by name with change_experiment, for example {"phage": "T7"}; each one brings its own host and its '
    "own numbers. "
    "If an answer has a warning, always tell the user. "
    "The infection is a published mouse model and run_virus is a published within-host model, both for learning. "
    "Never present either as advice for treating anybody."
)
READS = ToolAnnotations(read_only_hint=True, open_world_hint=False)
MOVES_THE_PAGE = ToolAnnotations(
    read_only_hint=False, destructive_hint=False, idempotent_hint=True, open_world_hint=False
)
STARTS = "run_drop, run_flask, run_rivals, run_infection or run_virus"


class Desk:
    def __init__(self, page: Page) -> None:
        self.page = page
        self.view: View | None = None

    def show(self, view: View, action: str) -> dict[str, Any]:
        numbers = views.summary(view)
        self.view = view
        alert = numbers.pop("warning")
        report: dict[str, Any] = {"experiment": views.view_name(view)}
        if alert:
            report["warning"] = alert
        return report | {"numbers": numbers, "page": self.page.show(view, action), "link": self.page.link(view)}

    def last(self) -> View:
        if self.view is None:
            raise ToolError(f"nothing has been run yet. Call {STARTS} first")
        return self.view


def parsed(**params: object) -> View:
    try:
        return views.parse_view({key: views.as_text(value) for key, value in params.items() if value is not None})
    except BadParameter as error:
        raise ToolError(str(error)) from None


def settings_of(view: View) -> dict[str, str]:
    choices = views.CHOICES[view.mode] | views.CHOICES["look"]
    known = {}
    for key, value in {**view.values, **view.look}.items():
        if key in choices:
            known[key] = f"{key} ({' | '.join(choices[key])})"
        elif isinstance(value, bool):
            known[key] = f"{key} (true | false)"
        elif key in views.RANGES[view.mode]:
            low, high = views.RANGES[view.mode][key]
            known[key] = f"{key} ({low:g} to {high:g})"
    return known


def bands(view: View) -> dict[str, Any]:
    found = views.outcome_map(view)
    columns = len(found["across"])
    rows = []
    for index, height in enumerate(found["up"]):
        codes = found["codes"][columns * index : columns * (index + 1)]
        runs: list[dict[str, Any]] = []
        for value, code in zip(found["across"], codes, strict=True):
            ending = found["outcomes"][code]
            if runs and runs[-1]["ending"] == ending:
                runs[-1]["to"] = views.shorten(value)
            else:
                runs.append({"ending": ending, "from": views.shorten(value), "to": views.shorten(value)})
        rows.append({found["y"]: views.shorten(height), "along": runs})
    return {"moved": [found["x"], found["y"]], "simulations": len(found["codes"]), "rows": rows}


def create_server(page: Page | None = None) -> MCPServer:
    server = MCPServer("phage-immune-lab", instructions=INSTRUCTIONS, version="1.0.0")
    desk = Desk(page or Page())

    @server.tool(
        title="Run a drop",
        description=(
            "Follow every bacterium, phage and white cell in a drop of 100 by 70 by 20 micrometres. "
            "Chance matters here: another seed is another run of the same experiment."
        ),
        annotations=MOVES_THE_PAGE,
    )
    def run_drop(
        bacteria: Annotated[int, Field(description="Bacteria at the start", ge=0, le=250)] = 60,
        phages: Annotated[int, Field(description="Phages added", ge=0, le=500)] = 8,
        white_cells: Annotated[int, Field(description="Neutrophils", ge=0, le=12)] = 2,
        rival_bacteria: Annotated[
            int, Field(description="A second species that eats the same food and that phages ignore", ge=0, le=100)
        ] = 0,
        food_for: Annotated[
            int, Field(description="How many divisions the food in the drop can pay for", ge=40, le=450)
        ] = 260,
        minutes: Annotated[int, Field(description="Length of the run", ge=20, le=480)] = 90,
        medium: Annotated[
            Literal["liquid", "gel"], Field(description="In a gel bacteria do not swim and phages open a hole")
        ] = "liquid",
        mutation_percent: Annotated[
            float, Field(description="Divisions that give a mutant phages cannot infect, in percent", ge=0, le=10)
        ] = 0.0,
        seed: Annotated[int, Field(description="Number of the run", ge=1, le=9999)] = 1,
    ) -> dict[str, Any]:
        view = parsed(
            mode="drop",
            bacteria=bacteria,
            phages=phages,
            cells=white_cells,
            rival=rival_bacteria,
            room=food_for,
            minutes=minutes,
            medium=medium,
            mutation=mutation_percent,
            seed=seed,
        )
        return desk.show(view, f"ran {views.view_name(view)}")

    @server.tool(
        title="Run a flask",
        description=(
            "Bacteria and phages in a glucose medium. With flow it is a chemostat, without flow a closed flask. "
            "Amounts are per mL."
        ),
        annotations=MOVES_THE_PAGE,
    )
    def run_flask(
        glucose: Annotated[float, Field(description="Sugar supplied, micrograms per mL", ge=0.01, le=100)] = 0.1,
        flow: Annotated[float, Field(description="Volumes replaced per hour, 0 closes it", ge=0, le=1.5)] = 0.2,
        bacteria: Annotated[float, Field(description="Bacteria per mL at the start", ge=1, le=1e9)] = 1e4,
        phages: Annotated[float, Field(description="Phages per mL added, 0 for none", ge=0, le=1e10)] = 1e4,
        mutation: Annotated[
            float,
            Field(description="Resistant mutants per division; 2.85e-8 is realistic", ge=0, le=0.01),
        ] = 0.0,
        hours: Annotated[int, Field(description="Length of the run", ge=5, le=1000)] = 200,
    ) -> dict[str, Any]:
        view = parsed(
            mode="culture",
            glucose=glucose,
            flow=flow,
            bacteria=bacteria,
            phages=phages,
            mutation=mutation,
            hours=hours,
        )
        return desk.show(view, f"ran {views.view_name(view)}")

    @server.tool(
        title="Run an infection",
        description=(
            "Mouse lung infected with Pseudomonas, with white cells and phage treatment. Amounts are per gram. "
            "For learning only: the warning must reach the user."
        ),
        annotations=MOVES_THE_PAGE,
    )
    def run_infection(
        defence_percent: Annotated[
            int, Field(description="White cells compared with a healthy mouse; 0 is none", ge=0, le=200)
        ] = 100,
        bacteria: Annotated[float, Field(description="Bacteria per gram at the start", ge=1, le=1e10)] = 7.4e7,
        phages: Annotated[float, Field(description="Phages per gram in each dose, 0 for none", ge=0, le=1e12)] = 7.4e8,
        first_dose_hours: Annotated[float, Field(description="Hours until the first dose", ge=0, le=240)] = 2.0,
        doses: Annotated[int, Field(description="Number of doses", ge=1, le=8)] = 1,
        resistant_percent: Annotated[
            float, Field(description="Bacteria that the phage cannot infect from the start", ge=0, le=100)
        ] = 0.0,
        hours: Annotated[int, Field(description="Length of the run", ge=12, le=480)] = 96,
    ) -> dict[str, Any]:
        view = parsed(
            mode="infection",
            defence=defence_percent,
            bacteria=bacteria,
            phages=phages,
            start=first_dose_hours,
            doses=doses,
            resistant=resistant_percent,
            hours=hours,
        )
        return desk.show(view, f"ran {views.view_name(view)}")

    @server.tool(
        title="Run two species against each other",
        description=(
            "Two kinds of bacteria sharing one sugar supply in a chemostat. Each has its own speed and its own "
            "hunger, so one of them usually takes everything. Phages attack the first species only. Amounts per mL."
        ),
        annotations=MOVES_THE_PAGE,
    )
    def run_rivals(
        glucose: Annotated[float, Field(description="Sugar supplied, micrograms per mL", ge=0.01, le=100)] = 0.5,
        flow: Annotated[float, Field(description="Volumes replaced per hour, 0 closes it", ge=0, le=1.5)] = 0.25,
        first_minutes_to_divide: Annotated[
            float, Field(description="Minutes the first species needs to divide with plenty of food", ge=12, le=600)
        ] = 53.83,
        first_half_sugar: Annotated[
            float, Field(description="Sugar at which the first species grows at half speed, µg/mL", ge=0.001, le=10)
        ] = 0.0727,
        rival_minutes_to_divide: Annotated[
            float, Field(description="Minutes the rival needs to divide with plenty of food", ge=12, le=600)
        ] = 92.42,
        rival_half_sugar: Annotated[
            float, Field(description="Sugar at which the rival grows at half speed, µg/mL", ge=0.001, le=10)
        ] = 0.02,
        phages: Annotated[float, Field(description="Phages per mL against the first species", ge=0, le=1e10)] = 0.0,
        hours: Annotated[int, Field(description="Length of the run", ge=5, le=2000)] = 400,
    ) -> dict[str, Any]:
        view = parsed(
            mode="rivals",
            glucose=glucose,
            flow=flow,
            doubling=first_minutes_to_divide,
            half=first_half_sugar,
            rival_doubling=rival_minutes_to_divide,
            rival_half=rival_half_sugar,
            phages=phages,
            hours=hours,
        )
        return desk.show(view, f"ran {views.view_name(view)}")

    @server.tool(
        title="Run a virus inside a patient",
        description=(
            "One human virus in one patient. Influenza is a run of days in the airway, with the cells it infects "
            "and the virus it sheds. HPV 16 is a run of years in a patch of skin or mucosa, layer by layer. The "
            "rates come from published fits. For learning only: the warning must reach the user, and no answer may "
            "be presented as medical advice."
        ),
        annotations=MOVES_THE_PAGE,
    )
    def run_virus(
        virus: Annotated[str, Field(description=f"One of: {', '.join(views.CHOICES['body']['virus'])}")] = "influenza",
        days: Annotated[
            int | None, Field(description="Length of the run, by default the length the paper covers", ge=1, le=4000)
        ] = None,
        blocked_percent: Annotated[
            float, Field(description="Share of the virus a treatment blocks, 0 for none", ge=0, le=100)
        ] = 0.0,
        treatment_day: Annotated[float, Field(description="Day the treatment starts", ge=0, le=3000)] = 2.0,
        blocking: Annotated[
            Literal["entry", "output"],
            Field(description="Whether it blocks cells being infected or virus being made. Influenza only"),
        ] = "output",
        killer_cells: Annotated[bool, Field(description="Add a generic immune response. Influenza only")] = False,
    ) -> dict[str, Any]:
        if virus not in views.CHOICES["body"]["virus"]:
            raise ToolError(f"virus must be one of {', '.join(views.CHOICES['body']['virus'])}")
        view = parsed(
            mode="body",
            virus=virus,
            days=days,
            blocks=blocked_percent,
            treat_day=treatment_day,
            blocking=blocking,
            defence=killer_cells,
        )
        return desk.show(view, f"ran {views.view_name(view)}")

    @server.tool(
        title="Change the experiment",
        description=(
            "Run the last experiment again with other settings. Give only what changes, for example "
            '{"burst": 40, "latency": 30}. A wrong name returns the list of settings with their limits.'
        ),
        annotations=MOVES_THE_PAGE,
    )
    def change_experiment(
        settings: Annotated[dict[str, float | bool | str], Field(description="Setting names and their new values")],
    ) -> dict[str, Any]:
        view = desk.last()
        known = settings_of(view)
        if not settings or any(key not in known for key in settings):
            raise ToolError(f"the settings of this experiment are: {', '.join(known.values())}")
        try:
            changed = view.changed(**settings)
        except BadParameter as error:
            raise ToolError(str(error)) from None
        return desk.show(changed, f"changed {', '.join(settings)} of {views.view_name(changed)}")

    @server.tool(
        title="Map the endings",
        description=(
            "Repeat the last flask, rivals or infection hundreds of times and report how each run ends. The flask "
            "and the rivals move glucose and flow, the infection moves the hour of the first dose and the defence. "
            "The other settings stay. It does not work for a drop or for a virus in a patient."
        ),
        annotations=READS,
    )
    def map_endings() -> dict[str, Any]:
        view = desk.last()
        try:
            return bands(view)
        except BadParameter as error:
            raise ToolError(str(error)) from None

    @server.tool(
        title="Export an image",
        description="Render the last experiment as a PNG and return it in the answer. Nothing is written to disk.",
        annotations=READS,
        structured_output=False,
    )
    def export_image(
        width: Annotated[int, Field(description="Width in pixels", ge=160, le=1200)] = 800,
        minute: Annotated[int | None, Field(description="Moment of a drop, half way if left out", ge=0, le=480)] = None,
    ) -> list[str | Image]:
        view = desk.last()
        alert = views.warning(view)
        caption = views.view_name(view) + (f". Warning: {alert['message']}" if alert else "")
        moment = None if minute is None or view.mode != "drop" else min(minute, view.values["minutes"])
        return [caption, Image(data=picture(view, width, round(0.7 * width), moment=moment), format="png")]

    return server
