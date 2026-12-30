"""Fills the DOCX resume templates and applies the user's design settings."""

import io
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

from docx.enum.text import WD_TAB_ALIGNMENT
from docx.opc.constants import RELATIONSHIP_TYPE
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Emu, Mm, Pt, RGBColor
from docxtpl import DocxTemplate  # type: ignore[import-untyped]

TEMPLATES_DIR = Path(__file__).resolve().parent / "docx_templates"
TEMPLATE_SLUGS = frozenset(path.stem for path in TEMPLATES_DIR.glob("*.docx"))

# Size relative to the body text, matching the HTML templates.
RELATIVE_SIZES = {"Resume Name": 2.3, "Resume Headline": 1.15, "Resume Section": 1.15}
HEADING_STYLES = ("Resume Name", "Resume Section")


def _set_font(style: Any, family: str) -> None:
    style.font.name = family
    fonts = style.element.rPr.rFonts
    # Word picks a font per script, so names with accents or Cyrillic need these as well.
    for script in ("w:hAnsi", "w:cs", "w:eastAsia"):
        fonts.set(qn(script), family)


def _apply_design(doc: Any, style: dict[str, Any]) -> None:
    accent = str(style["accent"]).lstrip("#").upper()
    font_pt = float(style["font_pt"])
    gap = float(style["section_gap_pt"])
    margin = Mm(float(style["margin_mm"]))

    page = doc.sections[0]
    page.page_width = Mm(float(style["page_width_mm"]))
    page.page_height = Mm(float(style["page_height_mm"]))
    page.left_margin = page.right_margin = page.top_margin = page.bottom_margin = margin

    normal = doc.styles["Normal"]
    _set_font(normal, str(style["docx_body_font"]))
    normal.font.size = Pt(font_pt)
    normal.paragraph_format.space_before = Pt(0)
    normal.paragraph_format.space_after = Pt(0)
    normal.paragraph_format.line_spacing = float(style["line_height"]) * 0.85

    for name, scale in RELATIVE_SIZES.items():
        doc.styles[name].font.size = Pt(round(font_pt * scale * 2) / 2)
    for name in HEADING_STYLES:
        _set_font(doc.styles[name], str(style["docx_heading_font"]))
        doc.styles[name].font.color.rgb = RGBColor.from_string(accent)
    for name in ("Resume Name", "Resume Contacts", "Resume Section"):
        for edge in doc.styles[name].element.iterfind(f".//{qn('w:pBdr')}/*"):
            edge.set(qn("w:color"), accent)

    section_format = doc.styles["Resume Section"].paragraph_format
    section_format.space_before = Pt(gap)
    section_format.space_after = Pt(gap / 3)
    entry_format = doc.styles["Resume Entry"].paragraph_format
    entry_format.space_before = Pt(font_pt * 0.5)
    text_width = Emu(page.page_width - 2 * margin)
    entry_format.tab_stops.add_tab_stop(text_width, WD_TAB_ALIGNMENT.RIGHT)


class _InlineWriter(HTMLParser):
    """Writes bold, italic and linked text, which the API has already sanitised."""

    def __init__(self, paragraph: Any) -> None:
        super().__init__(convert_charrefs=True)
        self._paragraph = paragraph
        self._bold = self._italic = 0
        self._link: Any = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in ("b", "strong"):
            self._bold += 1
        elif tag in ("i", "em"):
            self._italic += 1
        elif tag == "a":
            target = self._paragraph.part.relate_to(
                dict(attrs).get("href") or "", RELATIONSHIP_TYPE.HYPERLINK, is_external=True
            )
            self._link = OxmlElement("w:hyperlink")
            self._link.set(qn("r:id"), target)
            self._paragraph._p.append(self._link)

    def handle_endtag(self, tag: str) -> None:
        if tag in ("b", "strong"):
            self._bold -= 1
        elif tag in ("i", "em"):
            self._italic -= 1
        elif tag == "a":
            self._link = None

    def handle_data(self, data: str) -> None:
        run = self._paragraph.add_run(data)
        run.bold, run.italic = bool(self._bold) or None, bool(self._italic) or None
        if self._link is not None:
            run.underline = True
            self._link.append(run._r)


def _format_letter(doc: Any, section: dict[str, Any], font_pt: float) -> None:
    """Add the space between paragraphs and the inline formatting that the template leaves out."""
    paragraphs = [p for p in doc.paragraphs if p.style.name == "Resume Body"]
    for paragraph, html in zip(paragraphs, section["paragraphs_html"], strict=True):
        paragraph.paragraph_format.space_after = Pt(font_pt * 0.9)
        paragraph.clear()
        writer = _InlineWriter(paragraph)
        writer.feed(html)
        writer.close()


def render_resume_docx(view: dict[str, Any], style: dict[str, Any], title: str) -> bytes:
    """Render the resume's display structure with the DOCX twin of its HTML template."""
    slug = str(style["template"])
    if slug not in TEMPLATE_SLUGS:
        raise ValueError(f"No DOCX template for {slug!r}")
    template = DocxTemplate(str(TEMPLATES_DIR / f"{slug}.docx"))
    contacts = " | ".join(contact["text"] for contact in view["contacts"])
    template.render({"view": view, "contacts": contacts}, autoescape=True)
    _apply_design(template.docx, style)
    for section in view["sections"]:
        if section.get("key") == "letter":
            _format_letter(template.docx, section, float(style["font_pt"]))
    template.docx.core_properties.title = title[:255]
    template.docx.core_properties.author = str(view["name"])[:255]
    buffer = io.BytesIO()
    template.save(buffer)
    return buffer.getvalue()
