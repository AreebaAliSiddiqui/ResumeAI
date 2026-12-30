"""Problem PDFs for ATS Lens, drawn in code, with the flags that each one has to raise."""

import io
from collections.abc import Callable

from PIL import Image
from reportlab.lib.pagesizes import LETTER  # type: ignore[import-untyped]
from reportlab.lib.utils import ImageReader  # type: ignore[import-untyped]
from reportlab.pdfgen.canvas import Canvas  # type: ignore[import-untyped]
from reportlab.platypus import Table  # type: ignore[import-untyped]

WIDTH, HEIGHT = LETTER
BODY = [
    "Experience",
    "Backend Engineer, Northwind",
    "- Built the billing service in Python and cut failed payments by 35 percent",
    "- Moved four services to PostgreSQL without any downtime for customers",
    "Education",
    "BSc Computer Science, University of Leeds",
    "Skills",
    "Python, SQL, Docker",
]


def _save(draw: Callable[[Canvas], None]) -> bytes:
    buffer = io.BytesIO()
    canvas = Canvas(buffer, pagesize=LETTER, invariant=True)
    draw(canvas)
    canvas.save()
    return buffer.getvalue()


def _lines(canvas: Canvas, lines: list[str], x: float, top: float, step: float = 16) -> None:
    canvas.setFont("Helvetica", 10)
    for index, line in enumerate(lines):
        canvas.drawString(x, HEIGHT - top - index * step, line)


def _name(canvas: Canvas) -> None:
    canvas.setFont("Helvetica-Bold", 20)
    canvas.drawString(72, HEIGHT - 80, "Ada Lovelace")
    _lines(canvas, ["ada@example.com | +1 555 010 0199"], 72, 100)


def _picture(size: int) -> ImageReader:
    return ImageReader(Image.new("RGB", (size, size), "#164534"))


def _page(canvas: Canvas) -> None:
    _name(canvas)
    _lines(canvas, BODY, 72, 130)


def resume_pdf(body: list[str]) -> bytes:
    """A plain one-column resume with this text under the name."""

    def draw(canvas: Canvas) -> None:
        _name(canvas)
        _lines(canvas, body, 72, 130)

    return _save(draw)


def clean() -> bytes:
    def draw(canvas: Canvas) -> None:
        _page(canvas)
        # Dates at the right edge, a rule and a coloured bar are fine.
        canvas.setFont("Helvetica", 10)
        for index, dates in enumerate(
            ["2020 - Present", "2018 - 2020", "2017", "Jan 2016", "2015"]
        ):
            canvas.drawRightString(WIDTH - 72, HEIGHT - 146 - index * 16, dates)
        canvas.line(72, HEIGHT - 116, WIDTH - 72, HEIGHT - 116)
        canvas.rect(0, HEIGHT - 6, WIDTH, 6, fill=1)

    return _save(draw)


def sidebar_right() -> bytes:
    def draw(canvas: Canvas) -> None:
        _name(canvas)
        _lines(canvas, [line[:45] for line in BODY], 72, 130)
        _lines(canvas, ["Skills", "Python", "Docker", "SQL", "Languages", "English"], 400, 130)

    return _save(draw)


def sidebar_left() -> bytes:
    def draw(canvas: Canvas) -> None:
        # A narrow column whose lines do not line up with the text beside it.
        _lines(canvas, ["Contact", "Leeds", "Skills", "Python", "SQL", "Docker"], 40, 90, 21)
        _lines(canvas, BODY, 200, 87, 15)

    return _save(draw)


def skills_table() -> bytes:
    def draw(canvas: Canvas) -> None:
        _page(canvas)
        table = Table(
            [["Skill", "Level"], ["Python", "Expert"], ["SQL", "Advanced"]],
            style=[("GRID", (0, 0), (-1, -1), 0.5, "black")],
        )
        table.wrapOn(canvas, 300, 200)
        table.drawOn(canvas, 72, HEIGHT - 340)

    return _save(draw)


def photo() -> bytes:
    def draw(canvas: Canvas) -> None:
        _page(canvas)
        canvas.drawImage(_picture(200), WIDTH - 160, HEIGHT - 120, 80, 80)

    return _save(draw)


def image_icons() -> bytes:
    def draw(canvas: Canvas) -> None:
        _page(canvas)
        canvas.drawImage(_picture(32), 58, HEIGHT - 101, 10, 10)

    return _save(draw)


def vector_icons() -> bytes:
    def draw(canvas: Canvas) -> None:
        _page(canvas)
        canvas.circle(60, HEIGHT - 97, 6, fill=1)

    return _save(draw)


def symbol_icons() -> bytes:
    def draw(canvas: Canvas) -> None:
        _page(canvas)
        # ZapfDingbats draws its own telephone and envelope.
        canvas.setFont("ZapfDingbats", 10)
        canvas.drawString(56, HEIGHT - 100, "\u260e\u2709")

    return _save(draw)


def word_header() -> bytes:
    def draw(canvas: Canvas) -> None:
        _lines(canvas, ["ada@example.com | +1 555 010 0199"], 72, 44)
        canvas.setFont("Helvetica-Bold", 20)
        canvas.drawString(72, HEIGHT - 90, "Ada Lovelace")
        _lines(canvas, BODY, 72, 130)

    return _save(draw)


def page_footer() -> bytes:
    def draw(canvas: Canvas) -> None:
        _page(canvas)
        _lines(canvas, ["References on request"], 72, HEIGHT - 40)

    return _save(draw)


def repeated_footer() -> bytes:
    def draw(canvas: Canvas) -> None:
        for number in (1, 2):
            if number == 1:
                _name(canvas)
            # The text runs down to the footer, so only the repetition gives it away.
            _lines(canvas, [f"- Delivered project {i} on time" for i in range(38)], 72, 130)
            _lines(canvas, [f"Ada Lovelace - page {number}"], 72, HEIGHT - 46)
            canvas.showPage()

    return _save(draw)


def scan() -> bytes:
    return _save(lambda canvas: canvas.drawImage(_picture(400), 0, 0, WIDTH, HEIGHT))


def everything() -> bytes:
    def draw(canvas: Canvas) -> None:
        _lines(canvas, ["Confidential resume of Ada Lovelace"], 72, 24)
        _name(canvas)
        canvas.drawImage(_picture(200), WIDTH - 160, HEIGHT - 120, 80, 80)
        canvas.drawImage(_picture(32), 58, HEIGHT - 101, 10, 10)
        _lines(canvas, [line[:45] for line in BODY], 72, 130)
        _lines(canvas, ["Awards", "Best paper", "Top seller", "Dean's list"], 400, 130)
        table = Table(
            [["Skill", "Level"], ["Python", "Expert"]],
            style=[("GRID", (0, 0), (-1, -1), 0.5, "black")],
        )
        table.wrapOn(canvas, 300, 200)
        table.drawOn(canvas, 72, HEIGHT - 340)

    return _save(draw)


FIXTURES: dict[str, tuple[Callable[[], bytes], set[str]]] = {
    "clean": (clean, set()),
    "sidebar_right": (sidebar_right, {"multi_column"}),
    "sidebar_left": (sidebar_left, {"multi_column"}),
    "skills_table": (skills_table, {"table"}),
    "photo": (photo, {"image"}),
    "image_icons": (image_icons, {"icon"}),
    "vector_icons": (vector_icons, {"icon"}),
    "symbol_icons": (symbol_icons, {"icon"}),
    "word_header": (word_header, {"header_footer"}),
    "page_footer": (page_footer, {"header_footer"}),
    "repeated_footer": (repeated_footer, {"header_footer"}),
    "scan": (scan, {"no_text", "image"}),
    "everything": (everything, {"multi_column", "table", "image", "icon", "header_footer"}),
}
