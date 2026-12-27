from __future__ import annotations

import io
import json
import logging
import secrets
import struct
from dataclasses import asdict
from functools import lru_cache
from urllib.parse import parse_qsl, urlparse

import phage_engine as engine
import segno
from flask import Flask, Response, jsonify, render_template, request

from web import params, views
from web.config import Settings, load_settings
from web.examples import EXAMPLES, example_list
from web.live import AGENT_HEADER, AgentBoard
from web.network import shareable_hosts
from web.phages import PHAGES, phage_facts, phage_values
from web.pictures import picture
from web.report import report_pdf
from web.viruses import VIRUSES, virus_facts

LARGEST_REPORT = 24 * 1024 * 1024


@lru_cache(maxsize=1)
def validation_report() -> list[dict]:
    return engine.validate()


@lru_cache(maxsize=len(EXAMPLES))
def example_picture(name: str) -> bytes:
    link = next((link for key, _, _, link in EXAMPLES if key == name), None)
    if link is None:
        raise params.BadParameter(f"there is no example called '{name}'")
    view = views.view_from_link(link)
    moment = view.values["minutes"] * 0.36 if view.mode == "drop" else None
    return picture(view, 176, 132, labels=False, moment=moment)


def binary(payload: tuple[dict, bytes]) -> Response:
    meta, buffers = payload
    header = json.dumps(meta).encode()
    header += b" " * (-len(header) % 4)
    body = struct.pack("<I", len(header)) + header + buffers
    return Response(body, mimetype="application/octet-stream")


def create_app(settings: Settings | None = None) -> Flask:
    app = Flask(__name__)
    board = AgentBoard()
    settings = settings or load_settings()
    instance = secrets.token_hex(8)
    app.json.sort_keys = False

    @app.errorhandler(ValueError)
    def bad_request(error: ValueError) -> tuple[Response, int]:
        return jsonify(error=str(error)), 400

    @app.after_request
    def add_headers(response: Response) -> Response:
        response.headers["Cache-Control"] = "no-cache"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.get("/")
    def index() -> str:
        boot = {
            "field": {"width": engine.DROP_WIDTH, "height": engine.DROP_HEIGHT, "depth": engine.DROP_DEPTH},
            "food": {"volume": engine.DROP_VOLUME, "yield": views.CELLS_PER_UG, "half": views.SUGAR_HALF},
            "lens": {"eclipse": views.ECLIPSE_SHARE},
            "defaults": {**views.DEFAULTS, "look": views.LOOK},
            "choices": views.CHOICES,
            "ranges": views.RANGES,
            "tapLimits": views.TAP_LIMITS,
            "mostTaps": views.MAX_TAPS,
            "examples": example_list(),
            "publicUrl": settings.public_url,
            "instance": instance,
            "viruses": {key: virus_facts(key) | {"values": views.settings_of_virus(key)} for key in VIRUSES},
            "phages": {key: phage_facts(key) | {"values": phage_values(key)} for key in PHAGES},
        }
        names = [(key, entry["name"]) for key, entry in VIRUSES.items()]
        listed = (
            (key, f"{entry['name']} on {entry['host'].split(' with')[0]}")
            for key, entry in PHAGES.items()
            if entry["simulated"]
        )
        known = [("custom", "Set by hand"), *listed]
        return render_template("index.html", boot=boot, viruses=names, phages=known)

    @app.get("/healthz")
    def health() -> Response:
        return jsonify(status="ok")

    @app.get("/api/instance")
    def instance_id() -> Response:
        response = jsonify(id=instance)
        response.headers["Access-Control-Allow-Origin"] = "*"
        return response

    @app.get("/api/addresses")
    def addresses() -> Response:
        return jsonify(hosts=shareable_hosts(settings.computer_name, settings.in_container))

    @app.get("/api/validation")
    def validation() -> Response:
        return jsonify(validation_report())

    @app.get("/api/run")
    def run() -> Response:
        return binary(views.run(views.parse_view(request.args)))

    @app.get("/api/summary")
    def summary() -> Response:
        return jsonify(views.summary(views.parse_view(request.args)))

    @app.get("/api/map")
    def outcome_map() -> Response:
        return jsonify(views.outcome_map(views.parse_view(request.args)))

    @app.get("/api/table.csv")
    def table() -> Response:
        view = views.parse_view(request.args)
        headers = {"Content-Disposition": f'attachment; filename="{view.mode}.csv"'}
        return Response(views.table(view), mimetype="text/csv", headers=headers)

    @app.post("/api/report.pdf")
    def report() -> Response:
        request.max_content_length = LARGEST_REPORT
        order = request.get_json(silent=True)
        if not isinstance(order, dict):
            raise params.BadParameter("the report needs a run and its moments, as JSON")
        view = views.view_from_link(str(order.get("link", "")))
        headers = {"Content-Disposition": f'attachment; filename="phage-lab-{view.mode}.pdf"'}
        return Response(report_pdf(view, order), mimetype="application/pdf", headers=headers)

    @app.get("/api/picture.png")
    def view_picture() -> Response:
        width = params.integer(request.args, "width", 960, 64, 1920)
        height = params.integer(request.args, "height", 672, 64, 1440)
        minute = params.integer(request.args, "minute", -1, -1, 480)
        view = views.parse_view(request.args)
        image = picture(view, width, height, moment=None if minute < 0 else minute)
        return Response(image, mimetype="image/png")

    @app.get("/api/examples/<name>.png")
    def example(name: str) -> Response:
        return Response(example_picture(name), mimetype="image/png")

    @app.get("/api/qr.svg")
    def qr_code() -> Response:
        text = request.args.get("text", "")
        if urlparse(text).scheme not in ("http", "https") or len(text) > 1200:
            raise params.BadParameter("text must be a web address of at most 1200 characters")
        image = io.BytesIO()
        segno.make(text, error="l", micro=False).save(
            image, kind="svg", scale=4, border=3, light="#fff", dark="#10151e"
        )
        return Response(image.getvalue(), mimetype="image/svg+xml")

    @app.get("/api/agent")
    def agent_view() -> Response:
        return jsonify(asdict(board.current()))

    @app.post("/api/agent")
    def publish_agent_view() -> tuple[Response, int] | Response:
        if request.remote_addr not in ("127.0.0.1", "::1") or AGENT_HEADER not in request.headers:
            return jsonify(error="only the agent server on this computer can do that"), 403
        sent = request.get_json(silent=True) or {}
        view = views.parse_view(dict(parse_qsl(str(sent.get("link", "")))))
        return jsonify(asdict(board.publish(view.link(), str(sent.get("action", ""))[:200])))

    return app


def main() -> None:
    from waitress import serve

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("waitress.queue").setLevel(logging.ERROR)
    settings = load_settings()
    logging.info("open http://localhost:%d", settings.port)
    serve(create_app(settings), host=settings.host, port=settings.port, threads=settings.threads)


if __name__ == "__main__":
    main()
