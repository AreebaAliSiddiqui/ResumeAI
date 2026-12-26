"""Import tests for layouts real resumes use, checking exact entries rather than minimums."""

# ruff: noqa: RUF001

from __future__ import annotations

import io

import pytest
from docx import Document as DocxDocument

from resumeai_api.schemas.resume import ResumeDocument
from resumeai_api.services.import_pipeline.parsers import normalize_text, parse_docx
from resumeai_api.services.import_pipeline.structurer import structure_from_text

ACME = ("Senior Engineer", "Acme Corp", "Jan 2020", "Present", ["Built billing", "Led four people"])
BETA = ("Engineer", "Beta Ltd", "Jan 2017", "Dec 2019", ["Built search", "Cut costs by 20%"])

LAYOUTS = {
    "dates_below_title": """EXPERIENCE
Senior Engineer, Acme Corp
Jan 2020 - Present
• Built billing
• Led four people
Engineer, Beta Ltd
Jan 2017 - Dec 2019
• Built search
• Cut costs by 20%""",
    "dates_on_title_line": """EXPERIENCE
Senior Engineer - Acme Corp (Jan 2020 - Present)
• Built billing
• Led four people
Engineer - Beta Ltd (Jan 2017 - Dec 2019)
• Built search
• Cut costs by 20%""",
    "company_first": """EXPERIENCE
Acme Corp
Senior Engineer    Jan 2020 – Present
• Built billing
• Led four people
Beta Ltd
Engineer    Jan 2017 – Dec 2019
• Built search
• Cut costs by 20%""",
    "company_below_title_and_dates": """EXPERIENCE
Senior Engineer | Jan 2020 - Present
Acme Corp
• Built billing
• Led four people

Engineer | Jan 2017 - Dec 2019
Beta Ltd
• Built search
• Cut costs by 20%""",
    "three_line_header": """EXPERIENCE
Senior Engineer
Acme Corp
Jan 2020 - Present
• Built billing
• Led four people
Engineer
Beta Ltd
Jan 2017 - Dec 2019
• Built search
• Cut costs by 20%""",
    "dates_first": """EXPERIENCE
Jan 2020 - Present
Senior Engineer, Acme Corp
• Built billing
• Led four people
Jan 2017 - Dec 2019
Engineer, Beta Ltd
• Built search
• Cut costs by 20%""",
}


def _work(doc: ResumeDocument) -> list[tuple[str, str, str | None, str | None, list[str]]]:
    return [
        (w.position, w.name, w.startDate, w.endDate, [h.text for h in w.highlights])
        for w in doc.work
    ]


@pytest.mark.parametrize("layout", LAYOUTS)
@pytest.mark.parametrize("spacing", ["\n", "\n\n"])
def test_jobs_are_split_exactly(layout: str, spacing: str) -> None:
    text = LAYOUTS[layout]
    if spacing == "\n\n":
        text = "\n\n".join(line for line in text.splitlines() if line)
    assert _work(structure_from_text(text).document) == [ACME, BETA]


def test_docx_list_items_become_bullets() -> None:
    doc = DocxDocument()
    for line in LAYOUTS["dates_below_title"].splitlines():
        if line.startswith("• "):
            doc.add_paragraph(line[2:], style="List Bullet")
        else:
            doc.add_paragraph(line)
    buf = io.BytesIO()
    doc.save(buf)
    text, warnings = parse_docx(buf.getvalue())
    assert warnings == []
    assert _work(structure_from_text(text).document) == [ACME, BETA]


def test_wrapped_bullets_are_rejoined() -> None:
    doc = structure_from_text(
        "EXPERIENCE\nEngineer, Acme\nJan 2020 - Present\n• Built a platform used by\n"
        "three million people\n• Led hiring\nAnalyst, Beta\n2017 - 2019\n• Wrote reports"
    ).document
    assert [[h.text for h in w.highlights] for w in doc.work] == [
        ["Built a platform used by three million people", "Led hiring"],
        ["Wrote reports"],
    ]


def test_undated_jobs_are_split_on_blank_lines() -> None:
    doc = structure_from_text(
        "EXPERIENCE\nEngineer - Acme\n• Built it\n\nAnalyst - Beta\n• Wrote reports"
    ).document
    assert [(w.position, w.name) for w in doc.work] == [("Engineer", "Acme"), ("Analyst", "Beta")]


@pytest.mark.parametrize(
    "text",
    [
        "MSc Computing, MIT\n2015 - 2017\nBSc Computing, UCL\n2012 - 2015",
        "MIT\nMSc Computing\n2015 - 2017\nUCL\nBSc Computing\n2012 - 2015",
        "MSc Computing - MIT (2017)\nBSc Computing - UCL (2015)",
        "MSc Computing - MIT (2017)\n\nBSc Computing - UCL (2015)",
    ],
)
def test_degrees_are_split(text: str) -> None:
    doc = structure_from_text(f"EDUCATION\n{text}").document
    assert [e.endDate for e in doc.education] == ["2017", "2015"]
    assert [{e.studyType, e.institution} for e in doc.education] == [
        {"MSc Computing", "MIT"},
        {"BSc Computing", "UCL"},
    ]


def test_projects_volunteering_and_symbol_font_bullets() -> None:
    text = normalize_text(
        "PROJECTS\nAlpha\n(cid:127) Did alpha\nBeta\n\uf0b7 Did beta\n"
        "VOLUNTEERING\nMentor - Code Club (2019 - 2021)\n• Taught Python"
    )
    doc = structure_from_text(text).document
    assert [(p.name, [h.text for h in p.highlights]) for p in doc.projects] == [
        ("Alpha", ["Did alpha"]),
        ("Beta", ["Did beta"]),
    ]
    assert [(v.position, v.organization) for v in doc.volunteer] == [("Mentor", "Code Club")]
