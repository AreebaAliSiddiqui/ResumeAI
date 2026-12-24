"""DOCX and PDF resume rendering helpers."""

import io
from functools import lru_cache
from pathlib import Path

from docx import Document
from reportlab.lib.pagesizes import LETTER  # type: ignore[import-untyped]
from reportlab.lib.styles import getSampleStyleSheet  # type: ignore[import-untyped]
from reportlab.lib.units import inch  # type: ignore[import-untyped]
from reportlab.pdfbase import pdfmetrics  # type: ignore[import-untyped]
from reportlab.pdfbase.ttfonts import TTFont  # type: ignore[import-untyped]
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer  # type: ignore[import-untyped]

MAX_HEADING_CHARS = 64

# (regular, bold). The built-in PDF fonts turn letters such as "Ł" or "ą" into black boxes.
UNICODE_FONT_FILES = (
    (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ),
    ("C:/Windows/Fonts/arial.ttf", "C:/Windows/Fonts/arialbd.ttf"),
    (
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    ),
)


@lru_cache(maxsize=1)
def resolve_fonts() -> tuple[str, str]:
    """Register the first available Unicode font and return its (regular, bold) names."""
    for regular, bold in UNICODE_FONT_FILES:
        if Path(regular).is_file() and Path(bold).is_file():
            pdfmetrics.registerFont(TTFont("Resume", regular))
            pdfmetrics.registerFont(TTFont("Resume-Bold", bold))
            return ("Resume", "Resume-Bold")
    return ("Helvetica", "Helvetica-Bold")


def _is_heading(line: str) -> bool:
    return line.isupper() and len(line) <= MAX_HEADING_CHARS


def render_docx(tailored_text: str, title: str = "Tailored Resume") -> bytes:
    """Render tailored resume text into a clean DOCX document."""
    doc = Document()
    doc.core_properties.title = title[:255]
    for block in tailored_text.splitlines():
        line = block.strip()
        if not line:
            continue
        if _is_heading(line):
            doc.add_heading(line, level=2)
        else:
            doc.add_paragraph(line)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def render_pdf(tailored_text: str, title: str = "Tailored Resume") -> bytes:
    """Render tailored resume text into a clean, readable PDF document."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=LETTER,
        leftMargin=0.75 * inch,
        rightMargin=0.75 * inch,
        topMargin=0.75 * inch,
        bottomMargin=0.75 * inch,
        title=title,
    )
    regular, bold = resolve_fonts()
    styles = getSampleStyleSheet()
    styles["Normal"].fontName = regular
    styles["Normal"].leading = 14
    styles["Heading2"].fontName = bold
    story = []
    for block in tailored_text.splitlines():
        line = block.strip()
        if not line:
            story.append(Spacer(1, 6))
            continue
        style = styles["Heading2"] if _is_heading(line) else styles["Normal"]
        story.append(Paragraph(_escape_xml(line), style))
    doc.build(story)
    return buf.getvalue()


def _escape_xml(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
