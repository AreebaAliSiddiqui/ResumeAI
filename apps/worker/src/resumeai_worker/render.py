"""DOCX and PDF resume rendering helpers."""

import io

from docx import Document
from reportlab.lib.pagesizes import LETTER  # type: ignore[import-untyped]
from reportlab.lib.styles import getSampleStyleSheet  # type: ignore[import-untyped]
from reportlab.lib.units import inch  # type: ignore[import-untyped]
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer  # type: ignore[import-untyped]


def render_docx(tailored_text: str, title: str = "Tailored Resume") -> bytes:
    """Render tailored resume text into a clean DOCX document."""
    doc = Document()
    doc.add_heading(title, level=1)
    for block in tailored_text.splitlines():
        line = block.strip()
        if not line:
            continue
        if line.isupper() and len(line) <= 64:
            doc.add_heading(line.title(), level=2)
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
    styles = getSampleStyleSheet()
    story = [
        Paragraph(_escape_xml(title), styles["Heading1"]),
        Spacer(1, 8),
    ]
    for block in tailored_text.splitlines():
        line = block.strip()
        if not line:
            story.append(Spacer(1, 6))
            continue
        if line.isupper() and len(line) <= 64:
            story.append(Paragraph(_escape_xml(line.title()), styles["Heading2"]))
        else:
            story.append(Paragraph(_escape_xml(line), styles["Normal"]))
    doc.build(story)
    return buf.getvalue()


def _escape_xml(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
