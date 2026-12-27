from __future__ import annotations

import base64
import binascii
import io
import math
import re
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date

from reportlab.graphics.shapes import Circle, Drawing, Line, Polygon, PolyLine, Rect, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Flowable, Image, KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from web.pictures import FLOORS
from web.views import BadParameter, View, arrays, run, warning

MOST_MOMENTS = 16
MOST_PIXELS = 4_000_000
MOST_TEXT = 1500
MOST_ITEMS = 60
FORMATS = ("JPEG", "PNG")
WIDTH = A4[0] - 36 * mm
POINTS_PER_PIXEL = 10.5 / 40
INK, SOFT, RULE = colors.HexColor("#1b2433"), colors.HexColor("#5c6980"), colors.HexColor("#cfd7e4")
LEVELS = {"caution": ("#fff4dc", "#b47a06"), "unreliable": ("#fde6e4", "#c0392b")}
ON_PAPER = {"exposed": "#7485a6"}
BODY = ParagraphStyle("body", fontName="Helvetica", fontSize=9.5, leading=13.5, textColor=INK, spaceAfter=4)
SMALL = ParagraphStyle("small", parent=BODY, fontSize=8, leading=11, textColor=SOFT, spaceAfter=0)
CELL = ParagraphStyle("cell", parent=BODY, fontSize=8.5, leading=11, spaceAfter=0)
RIGHT = ParagraphStyle("right", parent=CELL, alignment=2)
TITLE = ParagraphStyle("title", parent=BODY, fontName="Helvetica-Bold", fontSize=20, leading=25)
HEAD = ParagraphStyle(
    "head", parent=BODY, fontName="Helvetica-Bold", fontSize=12.5, leading=17, spaceBefore=9, keepWithNext=1
)
FLUSH = (("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0))
MOMENT = ParagraphStyle("moment", parent=BODY, fontName="Helvetica-Bold", fontSize=11, leading=15)
RAISED = str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹⁻", "0123456789-")


@dataclass(frozen=True)
class Series:
    name: str
    label: str
    colour: colors.Color


@dataclass(frozen=True)
class Moment:
    share: float
    title: str
    clock: str
    picture: bytes


def plain(value: object) -> str:
    return str(value)[:MOST_TEXT]


def text(value: object) -> str:
    safe = plain(value).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    safe = re.sub(r"[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+", lambda found: f"<super>{found[0].translate(RAISED)}</super>", safe)
    return safe.replace("−", "-").replace("∞", '<font name="Symbol">\u221e</font>').replace("φ", "phi")


def letters(value: object) -> str:
    marked = re.sub(r"\$([^$]+)\$", r"<i>\1</i>", text(value))
    return marked.replace("^{*}", "<super>*</super>")


def amount(value: float) -> str:
    if value == 0:
        return "0"
    if value >= 1e5 or value < 0.01:
        power = math.floor(math.log10(value) + 1e-9)
        front = float(f"{value / 10**power:.2g}")
        if front == 10:
            front, power = 1.0, power + 1
        return f"{'' if front == 1 else f'{front:g} × '}10<super>{power}</super>"
    if value >= 100:
        return f"{round(value):,}"
    return f"{float(f'{value:.{3 if value >= 10 else 2}g}'):g}"


def part(source: dict, name: str, kind: type) -> object:
    found = source.get(name, kind())
    if not isinstance(found, kind):
        raise BadParameter(f"'{name}' has the wrong shape in the report")
    return found[:MOST_ITEMS] if isinstance(found, list) else found


def picture_of(raw: object) -> bytes:
    try:
        data = base64.b64decode(str(raw).partition(",")[2], validate=True)
        image = ImageReader(io.BytesIO(data))
        width, height = image.getSize()
        known = image._image.format in FORMATS
    except (binascii.Error, OSError, ValueError, SyntaxError):
        raise BadParameter("a picture of the report cannot be read") from None
    if not known or width * height > MOST_PIXELS:
        raise BadParameter("a picture of the report is too large or not a PNG or JPEG")
    return data


def read_moments(order: dict) -> list[Moment]:
    listed = part(order, "moments", list)
    if not 1 <= len(listed) <= MOST_MOMENTS:
        raise BadParameter(f"the report needs between 1 and {MOST_MOMENTS} moments")
    moments = []
    for entry in listed:
        try:
            share = float(entry["share"])
            moment = Moment(share, plain(entry["title"]), plain(entry["clock"]), picture_of(entry["picture"]))
        except (KeyError, TypeError, ValueError) as error:
            if isinstance(error, BadParameter):
                raise
            raise BadParameter("each moment needs a share, a title, a clock and a picture") from None
        if not 0 <= share <= 1:
            raise BadParameter("the share of a moment lies between 0 and 1")
        moments.append(moment)
    return sorted(moments, key=lambda moment: moment.share)


def read_series(order: dict, name: str, found: dict) -> list[Series]:
    series = []
    for entry in part(order, name, list):
        key = entry.get("name") if isinstance(entry, dict) else None
        colour = str(entry.get("colour", "")) if isinstance(entry, dict) else ""
        if key not in found or not re.fullmatch(r"#[0-9a-f]{6}", colour):
            raise BadParameter(f"'{name}' names a curve that this run does not have")
        series.append(Series(key, plain(entry.get("label", key)), colors.HexColor(ON_PAPER.get(key, colour))))
    return series


def value_at(values: tuple, share: float) -> float:
    place = share * (len(values) - 1)
    index = min(len(values) - 2, int(place))
    return values[index] + (place - index) * (values[index + 1] - values[index])


def steps(high: float, count: int) -> list[float]:
    raw = high / count
    base = 10 ** math.floor(math.log10(raw))
    step = next((size * base for size in (1, 2, 2.5, 5) if size * base >= raw * (1 - 1e-9)), 10 * base)
    return [index * step for index in range(int(high / step + 1e-9) + 1)]


def label(x: float, y: float, words: str, **look) -> String:
    return String(x, y, words, **{"fontName": "Helvetica", "fillColor": INK, **look})


class Curve:
    def __init__(self, view: View, found: dict, series: list[Series]) -> None:
        self.found, self.series = found, series
        self.times = found["day" if view.mode == "body" else "time"]
        self.drop = view.mode == "drop"
        self.logarithmic = not self.drop and view.look["scale"] == "log"
        self.floor = FLOORS.get(view.mode, 0.0)
        end = self.times[-1]
        if view.mode == "body":
            self.factor, self.unit = 1.0, "days"
        elif end <= 9:
            self.factor, self.unit = 60.0, "minutes"
        elif end > 240:
            self.factor, self.unit = 1 / 24, "days"
        else:
            self.factor, self.unit = 1.0, "hours"
        self.theory = self.drop and view.look["theory"]
        listed = [max(found[item.name]) for item in series]
        if self.theory:
            listed += [max(found["band_high"]), max(found["theory"])]
        self.peak = max(*listed, 10 * self.floor, 1.0)

    def frame(self, sheet: Drawing, box: tuple[float, float, float, float]) -> tuple[Callable, Callable]:
        left, bottom, width, height = box
        end = self.times[-1]
        low = math.floor(math.log10(self.floor)) if self.logarithmic else 0
        high = max(low + 1, math.ceil(math.log10(self.peak) + 0.02)) if self.logarithmic else 1.05 * self.peak

        def across(time: float) -> float:
            return left + width * time / end

        def up(value: float) -> float:
            height_of = math.log10(max(value, self.floor)) if self.logarithmic else value
            return bottom + height * (height_of - low) / (high - low)

        if self.logarithmic:
            every = max(1, math.ceil((high - low + 1) / (height / 14)))
            ticks = [(10.0**power, "10", str(power)) for power in range(low, high + 1, every)]
        else:
            ticks = [(tick, f"{tick:,g}" if tick < 1e5 else f"{tick:.1e}", "") for tick in steps(high, 4)]
        for value, words, power in ticks:
            y = up(value)
            sheet.add(Line(left, y, left + width, y, strokeColor=RULE, strokeWidth=0.4))
            wide = 4 * len(power)
            sheet.add(label(left - 5 - wide, y - 2.5, words, fontSize=7, textAnchor="end", fillColor=SOFT))
            sheet.add(label(left - 4 - wide, y + 0.5, power, fontSize=5.5, fillColor=SOFT))
        for tick in steps(end * self.factor, max(2, int(width / 55))):
            sheet.add(label(across(tick / self.factor), bottom - 10, f"{tick:g}", fontSize=7, textAnchor="middle"))
        sheet.add(label(left + width, bottom - 19, self.unit, fontSize=7, textAnchor="end", fillColor=SOFT))
        return across, up

    def lines(self, values: tuple, across: Callable, up: Callable, until: float) -> list[list[float]]:
        floor = self.floor if self.logarithmic else 0.0
        pieces, piece = [], []
        for time, value in zip(self.times, values, strict=True):
            if time > until:
                break
            if value >= floor:
                piece += [across(time), up(value)]
            elif piece:
                pieces.append([*piece, across(time), up(floor)])
                piece = []
        return [found for found in (*pieces, piece) if len(found) >= 4]

    def draw(self, width: float, height: float, moments: list[Moment], until: float = 1.0) -> Drawing:
        sheet = Drawing(width, height)
        box = (30, 24, width - 36, height - 24 - (16 if moments else 4))
        across, up = self.frame(sheet, box)
        end = self.times[-1]
        if self.theory:
            band = [
                (across(time), up(high))
                for time, high in zip(self.found["band_time"], self.found["band_high"], strict=True)
            ]
            lower = [
                (across(time), up(low))
                for time, low in zip(self.found["band_time"], self.found["band_low"], strict=True)
            ]
            corners = [value for point in (*band, *reversed(lower)) for value in point]
            sheet.add(Polygon(corners, fillColor=colors.HexColor("#e6ebf4"), strokeColor=None))
            for piece in self.lines(self.found["theory"], across, up, end):
                sheet.add(PolyLine(piece, strokeColor=SOFT, strokeWidth=0.9, strokeDashArray=[3, 3]))
        for item in self.series:
            values = self.found[item.name]
            if until < 1:
                for piece in self.lines(values, across, up, end):
                    sheet.add(PolyLine(piece, strokeColor=item.colour, strokeWidth=0.9, strokeOpacity=0.25))
            for piece in self.lines(values, across, up, until * end):
                sheet.add(PolyLine(piece, strokeColor=item.colour, strokeWidth=1.5))
        if until < 1:
            x = across(until * end)
            sheet.add(Line(x, box[1], x, box[1] + box[3], strokeColor=INK, strokeWidth=0.6))
        for number, moment in enumerate(moments, 1):
            x = across(moment.share * end)
            sheet.add(Line(x, box[1], x, height - 12, strokeColor=INK, strokeWidth=0.5, strokeDashArray=[2, 2]))
            sheet.add(Circle(x, height - 7, 6, fillColor=INK, strokeColor=None))
            sheet.add(label(x, height - 9.6, str(number), fontSize=7.5, textAnchor="middle", fillColor=colors.white))
        return sheet


def key_of(series: list[Series], theory: bool) -> Paragraph:
    marks = [
        f'<font color="{item.colour.hexval().replace("0x", "#")}"><b>—</b></font> {text(item.label)}' for item in series
    ]
    if theory:
        marks.append("- - the equations")
        marks.append("grey band: 8 out of 10 repeats")
    return Paragraph("&nbsp;&nbsp; ".join(marks), CELL)


def dot(colour: colors.Color) -> Drawing:
    mark = Drawing(8, 8)
    mark.add(Rect(0.5, 0, 7, 7, rx=3.5, ry=3.5, fillColor=colour, strokeColor=None))
    return mark


def ruled(rows: list[list], widths: list[float], extra: tuple = ()) -> Table:
    style = [
        ("LINEBELOW", (0, 0), (-1, -1), 0.4, RULE),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 2.4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3.2),
        ("LEFTPADDING", (0, 0), (0, -1), 0),
        *extra,
    ]
    return Table(rows, colWidths=widths, style=TableStyle(style), hAlign="LEFT")


def counts_at(
    moment: Moment, view: View, found: dict, counts: list[Series], tallies: list[Series], width: float
) -> Table:
    def write(name: str) -> str:
        value = value_at(found[name], moment.share)
        if view.mode == "drop":
            return f"{round(value):,}"
        return amount(0.0 if value < FLOORS[view.mode] else value)

    rows = [
        [dot(item.colour), Paragraph(text(item.label), CELL), Paragraph(f"<b>{write(item.name)}</b>", RIGHT)]
        for item in counts
    ]
    rows += [["", Paragraph(text(item.label), CELL), Paragraph(write(item.name), RIGHT)] for item in tallies]
    return ruled(rows, [12, width - 12 - 22 * mm, 22 * mm])


def banner(view: View) -> list[Flowable]:
    found = warning(view)
    if found is None:
        return []
    back, edge = LEVELS[found["level"]]
    body = [Paragraph(f"<b>{text(found['message'])}</b>", BODY)]
    body += [Paragraph(text(reason), CELL) for reason in found["reasons"]]
    box = [("BACKGROUND", (0, 0), (-1, -1), back), ("BOX", (0, 0), (-1, -1), 0.8, edge)]
    return [Table([[body]], colWidths=[WIDTH], style=TableStyle(box), hAlign="LEFT"), Spacer(1, 6)]


def numbers_table(numbers: list) -> Table:
    cells = []
    for entry in numbers:
        if not isinstance(entry, list) or not 2 <= len(entry) <= 3:
            raise BadParameter("each number of the report needs a name and a value")
        note = f' <font size="7.5" color="#5c6980">{text(entry[2])}</font>' if len(entry) == 3 and entry[2] else ""
        cells.append([Paragraph(text(entry[0]), SMALL), Paragraph(f"<b>{text(entry[1])}</b>{note}", BODY)])
    rows = [cells[start : start + 3] for start in range(0, len(cells), 3)]
    rows[-1] += [""] * (3 - len(rows[-1]))
    style = [
        *FLUSH,
        ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
    ]
    return Table(rows, colWidths=[WIDTH / 3] * 3, style=TableStyle(style), hAlign="LEFT")


def settings_table(groups: list) -> Table:
    if not all(isinstance(group, dict) for group in groups):
        raise BadParameter("the settings of the report have the wrong shape")
    tall = [1 + len(part(group, "rows", list)) for group in groups]
    cut = min(range(1, len(groups) + 1), key=lambda place: max(sum(tall[:place]), sum(tall[place:])))
    columns = [groups[:cut], groups[cut:]]
    gap = 6 * mm
    wide = (WIDTH - gap) / 2
    sides = [settings_column(side, wide) if side else "" for side in columns]
    style = [
        *FLUSH,
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
    ]
    return Table([[sides[0], "", sides[1]]], colWidths=[wide, gap, wide], style=TableStyle(style), hAlign="LEFT")


def settings_column(groups: list[dict], width: float) -> Table:
    cells: list[list] = []
    heads = []
    for group in groups:
        heads.append(len(cells))
        cells.append([Paragraph(f"<b>{text(group.get('name', ''))}</b>", CELL), ""])
        for row in part(group, "rows", list):
            if not isinstance(row, list) or len(row) != 2:
                raise BadParameter("each setting of the report needs a name and a value")
            cells.append([Paragraph(text(row[0]), CELL), Paragraph(text(row[1]), RIGHT)])
    shaded = tuple(("BACKGROUND", (0, row), (-1, row), colors.HexColor("#eef2f8")) for row in heads)
    padded = ("LEFTPADDING", (0, 0), (0, -1), 4)
    return ruled(cells, [0.64 * width, 0.36 * width], (*shaded, padded))


def formula(raw: object) -> Image:
    data = picture_of(raw)
    width, height = (POINTS_PER_PIXEL * size for size in ImageReader(io.BytesIO(data)).getSize())
    scale = min(1.0, WIDTH / width)
    return Image(io.BytesIO(data), scale * width, scale * height, hAlign="LEFT")


def storyboard(
    moments: list[Moment], view: View, found: dict, curve: Curve, counts: list[Series], tallies: list[Series]
) -> list[Flowable]:
    story: list[Flowable] = []
    alone = len(moments) == 1
    for number, moment in enumerate(moments, 1):
        wide, tall = ImageReader(io.BytesIO(moment.picture)).getSize()
        room = (150 if alone else 106) * mm if view.mode == "drop" else (96 if alone else 72) * mm
        picture = Image(io.BytesIO(moment.picture), room, min(room * tall / wide, 150 * mm))
        heading = Paragraph(f"{number}. {text(moment.title)}, {text(moment.clock)}", MOMENT)
        beside = WIDTH - room - 5 * mm
        if view.mode == "drop" and alone:
            story.append(
                KeepTogether([heading, picture, Spacer(1, 6), counts_at(moment, view, found, counts, tallies, WIDTH)])
            )
            continue
        column: list[Flowable] = [heading, counts_at(moment, view, found, counts, tallies, beside)]
        if view.mode != "drop":
            column += [Spacer(1, 5), curve.draw(beside, 30 * mm, [], moment.share)]
        style = [
            *FLUSH,
            ("RIGHTPADDING", (0, 0), (-1, -1), 0),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ]
        story.append(
            Table([[picture, column]], colWidths=[room + 5 * mm, beside], style=TableStyle(style), hAlign="LEFT")
        )
    return story


def footer(canvas: Canvas, document: SimpleDocTemplate) -> None:
    canvas.setFont("Helvetica", 7.5)
    canvas.setFillColor(SOFT)
    canvas.drawString(18 * mm, 9 * mm, "Phage Immune Lab. A tool for learning, not a medical one.")
    canvas.drawRightString(A4[0] - 18 * mm, 9 * mm, f"Page {document.page}")


def report_pdf(view: View, order: dict) -> bytes:
    found = arrays(run(view))
    if view.mode != "body":
        parts = [found["susceptible"], found["infected"], found["resistant"]]
        if view.mode == "drop":
            parts.append(found["rival"])
        found["total"] = tuple(sum(row) for row in zip(*parts, strict=True))
    moments = read_moments(order)
    curve = Curve(view, found, read_series(order, "curve", found))
    counts, tallies = (read_series(order, name, found) for name in ("counts", "tallies"))
    told = part(order, "run", dict)
    title = plain(told.get("title") or "Phage Immune Lab")
    seed = f" Number of the run: {view.values['seed']}." if view.mode == "drop" else ""
    story: list[Flowable] = [
        Paragraph(text(title), TITLE),
        Paragraph(f"Phage Immune Lab, {date.today().isoformat()}.{seed}", SMALL),
        Spacer(1, 7),
        *banner(view),
        *(Paragraph(text(line), BODY) for line in part(told, "story", list)),
        Paragraph("Results", HEAD),
        numbers_table(part(told, "numbers", list)) if part(told, "numbers", list) else Spacer(1, 1),
        KeepTogether(
            [
                Paragraph(f"The whole run, {text(order.get('unit', ''))}", HEAD),
                curve.draw(WIDTH, 62 * mm, moments),
                key_of(curve.series, curve.theory),
                Paragraph("The numbered lines are the moments shown in the pictures.", SMALL),
            ]
        ),
    ]
    pictures = storyboard(moments, view, found, curve, counts, tallies)
    story += [KeepTogether([Paragraph("The run in pictures", HEAD), pictures[0]]), *pictures[1:]]
    if caption := order.get("caption"):
        story.append(Paragraph(text(caption), SMALL))
    if groups := part(order, "settings", list):
        story += [Paragraph("Settings of this run", HEAD), settings_table(groups)]
    address = plain(order.get("address", ""))
    if re.fullmatch(r"https?://[^\s\"<>]+", address):
        story += [
            Paragraph("Repeat it", HEAD),
            Paragraph(
                "The same settings always give the same run. With the program running, this link opens it:", BODY
            ),
            Paragraph(f'<link href="{text(address)}" color="#1f63c0">{text(address)}</link>', CELL),
        ]
    if equations := part(told, "equations", list):
        shown = [formula(raw) for raw in equations]
        spaced = [piece for image in shown for piece in (image, Spacer(1, 5))]
        story += [
            KeepTogether([Paragraph("The equations", HEAD), *spaced, Paragraph(letters(told.get("letters", "")), CELL)])
        ]
    sources = [Paragraph(text(line), BODY) for line in part(told, "sources", list) if line]
    if gaps := part(told, "gaps", list):
        sources.append(Paragraph("What is missing or uncertain:", BODY))
        sources += [Paragraph(text(gap), BODY, bulletText="•") for gap in gaps]
    if sources:
        story += [Paragraph("Where the numbers come from", HEAD), *sources]
    if told.get("slowed"):
        story += [Paragraph("What is slowed down", HEAD), Paragraph(text(told["slowed"]), BODY)]
    data = io.BytesIO()
    document = SimpleDocTemplate(
        data,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=15 * mm,
        bottomMargin=16 * mm,
        title=title,
        author="Phage Immune Lab",
    )
    document.build(story, onFirstPage=footer, onLaterPages=footer)
    return data.getvalue()
