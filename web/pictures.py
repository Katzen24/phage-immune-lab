from __future__ import annotations

import struct
import zlib

import phage_engine as engine

from web.views import SPECS, View, doses, drop_setup, parse_taps
from web.viruses import virus_kind, virus_values

FLOORS = {"culture": 0.1, "rivals": 0.1, "infection": 1.0, "body": 1e-3}


def png(pixels: bytes, width: int, height: int) -> bytes:
    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    stride = 3 * width
    rows = b"".join(b"\0" + pixels[start : start + stride] for start in range(0, len(pixels), stride))
    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    body = chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(rows, 6)) + chunk(b"IEND", b"")
    return b"\x89PNG\r\n\x1a\n" + body


PLACES = {"culture": "flask", "rivals": "flask", "infection": "lung"}


def picture(view: View, width: int, height: int, moment: float | None = None) -> bytes:
    values = view.values
    spec = SPECS[view.mode](values)
    if view.mode == "drop":
        minute = values["minutes"] / 2 if moment is None else moment
        taps = parse_taps(values["taps"])
        pixels = engine.drop_pixels(spec, drop_setup(values), taps, minute / 60, width, height)
    elif view.mode == "body":
        kind = virus_kind(values["virus"])
        if kind == "skin":
            floor = virus_values(values["virus"])["floor"]
            pixels = engine.epithelium_pixels(spec, float(values["days"]), floor, width, height)
        else:
            pixels = engine.body_pixels(spec, float(values["days"]), FLOORS["body"], width, height, kind)
    else:
        plan = doses(view.mode, values)
        floor = FLOORS[view.mode]
        pixels = engine.chart_pixels(spec, plan, float(values["hours"]), floor, width, height, PLACES[view.mode])
    return png(pixels, width, height)
