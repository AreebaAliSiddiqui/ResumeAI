"""Build the docxtpl resume templates that mirror the HTML templates.

Run after changing a layout: ``uv run python scripts/build_docx_templates.py``. Fonts, colours,
sizes and the page size are applied when a resume is exported, so only layout lives here.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from docx import Document
from docx.document import Document as DocumentObject
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.styles.style import ParagraphStyle

OUTPUT_DIR = Path(__file__).resolve().parent.parent / "src" / "resumeai_worker" / "docx_templates"


@dataclass(frozen=True)
class Layout:
    centered: bool = False
    bold_name: bool = True
    bold_sections: bool = True
    uppercase_sections: bool = False
    # Border position, line type and width in eighths of a point.
    section_border: tuple[str, str, int] | None = None
    header_border: tuple[str, str, int] | None = None


LAYOUTS = {
    "clean-classic": Layout(uppercase_sections=True, section_border=("bottom", "single", 6)),
    "modern-minimal": Layout(
        bold_name=False, bold_sections=False, section_border=("top", "single", 4)
    ),
    "executive-serif": Layout(
        centered=True, bold_name=False, header_border=("bottom", "double", 6)
    ),
    "compact-professional": Layout(section_border=("bottom", "single", 12)),
    "bold-accent": Layout(
        section_border=("left", "single", 24), header_border=("top", "single", 36)
    ),
}


def _border(style: ParagraphStyle, side: str, line: str, width: int) -> None:
    borders = OxmlElement("w:pBdr")
    edge = OxmlElement(f"w:{side}")
    for name, value in (("val", line), ("sz", str(width)), ("space", "4"), ("color", "auto")):
        edge.set(qn(f"w:{name}"), value)
    borders.append(edge)
    # Word requires the elements of a paragraph's properties in a fixed order.
    style.element.get_or_add_pPr().insert_element_before(
        borders, "w:shd", "w:tabs", "w:spacing", "w:ind", "w:jc", "w:outlineLvl"
    )


def _add_styles(doc: DocumentObject, layout: Layout) -> None:
    for name in ("Name", "Headline", "Contacts", "Section", "Entry", "Body"):
        style = doc.styles.add_style(f"Resume {name}", WD_STYLE_TYPE.PARAGRAPH)
        assert isinstance(style, ParagraphStyle)
        style.base_style = doc.styles["Normal"]
        if layout.centered and name in ("Name", "Headline", "Contacts", "Section"):
            style.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
        style.paragraph_format.keep_with_next = name in ("Section", "Entry")
    doc.styles["Resume Name"].font.bold = layout.bold_name
    section = doc.styles["Resume Section"]
    section.font.bold = layout.bold_sections
    section.font.all_caps = layout.uppercase_sections
    # Lets Word's navigation pane, screen readers and ATS parsers see the sections as headings.
    outline = OxmlElement("w:outlineLvl")
    outline.set(qn("w:val"), "0")
    section.element.get_or_add_pPr().append(outline)
    if layout.section_border:
        _border(section, *layout.section_border)
    if layout.header_border:
        side = layout.header_border[0]
        target = doc.styles["Resume Name" if side == "top" else "Resume Contacts"]
        _border(target, *layout.header_border)


def build_template(layout: Layout) -> DocumentObject:
    doc = Document()
    _add_styles(doc, layout)

    def line(text: str, style: str = "Resume Body") -> None:
        doc.add_paragraph(text, style=style)

    line("{%p if view.name %}")
    line("{{ view.name }}", "Resume Name")
    line("{%p endif %}")
    line("{%p if view.headline %}")
    line("{{ view.headline }}", "Resume Headline")
    line("{%p endif %}")
    line("{%p if contacts %}")
    line("{{ contacts }}", "Resume Contacts")
    line("{%p endif %}")
    line("{%p for section in view.sections %}")
    line("{%p if section.title %}")
    line("{{ section.title }}", "Resume Section")
    line("{%p endif %}")
    line("{%p for text in section.paragraphs %}")
    line("{{ text }}")
    line("{%p endfor %}")
    line("{%p for item in section.lines %}")
    paragraph = doc.add_paragraph(style="Resume Body")
    paragraph.add_run("{% if item.label %}{{ item.label }}: {% endif %}").bold = True
    paragraph.add_run("{{ item.text }}")
    line("{%p endfor %}")
    line("{%p for entry in section.entries %}")
    paragraph = doc.add_paragraph(style="Resume Entry")
    paragraph.add_run("{{ entry.title }}").bold = True
    paragraph.add_run("{% if entry.subtitle %}, {{ entry.subtitle }}{% endif %}")
    paragraph.add_run("{% if entry.dates %}\t{{ entry.dates }}{% endif %}")
    line("{%p for text in entry.paragraphs %}")
    line("{{ text }}")
    line("{%p endfor %}")
    line("{%p for bullet in entry.bullets %}")
    line("{{ bullet }}", "List Bullet")
    line("{%p endfor %}")
    line("{%p endfor %}")
    line("{%p endfor %}")
    return doc


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    for slug, layout in LAYOUTS.items():
        build_template(layout).save(str(OUTPUT_DIR / f"{slug}.docx"))


if __name__ == "__main__":
    main()
