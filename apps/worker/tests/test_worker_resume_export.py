"""Tests for resume exports: Gotenberg requests, DOCX templates and job handling."""

import io
import os
import uuid
import zipfile
from typing import Any
from unittest.mock import MagicMock

import httpx
import pytest
from docx import Document
from pypdf import PdfReader, PdfWriter

from resumeai_worker.resume_docx import TEMPLATE_SLUGS, render_resume_docx
from resumeai_worker.resume_export import UNEXPECTED_ERROR, process_next_resume_export
from resumeai_worker.settings import WorkerSettings

SETTINGS = WorkerSettings(environment="local", gotenberg_url="http://gotenberg:3000/")
STYLE: dict[str, Any] = {
    "template": "clean-classic",
    "accent": "#AB12CD",
    "page_width_mm": 215.9,
    "page_height_mm": 279.4,
    "margin_mm": 12.7,
    "font_pt": 10.0,
    "line_height": 1.4,
    "section_gap_pt": 12.0,
    "docx_heading_font": "Georgia",
    "docx_body_font": "Calibri",
}


def _section(**values: Any) -> dict[str, Any]:
    return {"title": "Section", "paragraphs": [], "entries": [], "lines": [], **values}


VIEW: dict[str, Any] = {
    "name": "Łukasz 李 <Dąbrowski>",
    "headline": "R&D Engineer",
    "contacts": [{"text": "l@example.com", "url": ""}, {"text": "Kraków", "url": ""}],
    "sections": [
        _section(title="Summary", paragraphs=["Builds {{ things }} & more."]),
        _section(
            title="Experience",
            entries=[
                {
                    "title": "Engineer",
                    "subtitle": "A & B",
                    "dates": "2020 – Present",  # noqa: RUF001
                    "paragraphs": ["Platform team."],
                    "bullets": ["Shipped <it>", "Led four people"],
                }
            ],
        ),
        _section(title="Skills", lines=[{"label": "Code", "text": "Python, SQL"}]),
    ],
}
EMPTY_VIEW: dict[str, Any] = {"name": "", "headline": "", "contacts": [], "sections": []}


def _pdf(pages: int) -> bytes:
    writer = PdfWriter()
    for _ in range(pages):
        writer.add_blank_page(width=200, height=200)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def test_every_template_has_a_docx_twin() -> None:
    assert {
        "clean-classic",
        "modern-minimal",
        "executive-serif",
        "compact-professional",
        "bold-accent",
    } == TEMPLATE_SLUGS


@pytest.mark.parametrize("slug", sorted(TEMPLATE_SLUGS))
def test_docx_content_and_design(slug: str) -> None:
    doc = Document(io.BytesIO(render_resume_docx(VIEW, {**STYLE, "template": slug}, "My CV")))
    assert [(p.style.name, p.text) for p in doc.paragraphs if p.style is not None] == [
        ("Resume Name", "Łukasz 李 <Dąbrowski>"),
        ("Resume Headline", "R&D Engineer"),
        ("Resume Contacts", "l@example.com | Kraków"),
        ("Resume Section", "Summary"),
        ("Resume Body", "Builds {{ things }} & more."),
        ("Resume Section", "Experience"),
        ("Resume Entry", "Engineer, A & B\t2020 – Present"),  # noqa: RUF001
        ("Resume Body", "Platform team."),
        ("List Bullet", "Shipped <it>"),
        ("List Bullet", "Led four people"),
        ("Resume Section", "Skills"),
        ("Resume Body", "Code: Python, SQL"),
    ]
    page = doc.sections[0]
    assert page.page_width is not None and round(page.page_width.mm, 1) == 215.9
    assert page.left_margin is not None and round(page.left_margin.mm, 1) == 12.7
    assert str(doc.styles["Resume Name"].font.color.rgb) == "AB12CD"
    assert doc.styles["Normal"].font.name == "Calibri"
    assert doc.core_properties.title == "My CV"


def test_docx_handles_empty_and_very_long_resumes() -> None:
    empty = Document(io.BytesIO(render_resume_docx(EMPTY_VIEW, STYLE, "Empty")))
    assert "".join(p.text for p in empty.paragraphs) == ""
    entry = VIEW["sections"][1]["entries"][0]
    long_view = {**VIEW, "sections": [_section(entries=[entry] * 300)]}
    long = Document(io.BytesIO(render_resume_docx(long_view, STYLE, "Long")))
    assert sum(p.text.startswith("Engineer, A & B") for p in long.paragraphs) == 300


class _Database:
    """Answers the worker's queries for one queued job."""

    def __init__(self, payload: dict[str, Any], *, survives: bool = True) -> None:
        self.job: dict[str, Any] = {"id": uuid.uuid4(), "user_id": uuid.uuid4(), "payload": payload}
        self.survives = survives
        self.calls: list[tuple[str, Any]] = []
        self.rollback = MagicMock()
        self.commit = MagicMock()

    def execute(self, sql: str, params: Any = None) -> MagicMock:
        self.calls.append((sql, params))
        cursor = MagicMock(rowcount=1 if self.survives else 0)
        cursor.fetchone.return_value = self.job
        return cursor

    def params(self, start: str) -> Any:
        return next(params for sql, params in self.calls if sql.startswith(start))


def _payload(export_format: str) -> dict[str, Any]:
    return {
        "format": export_format,
        "object_key": f"outputs/u/resumes/r/key.{export_format}",
        "filename": f"CV.{export_format}",
        "style": STYLE,
        "html": "<p>Zoë</p>",
        "view": VIEW,
    }


def _run(database: _Database, handler: Any) -> MagicMock:
    storage = MagicMock()
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        conn: Any = database
        assert process_next_resume_export(SETTINGS, conn=conn, storage=storage, client=client)
    return storage


def test_pdf_export_uses_the_chosen_page_and_counts_pages() -> None:
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, content=_pdf(3))

    database = _Database(_payload("pdf"))
    storage = _run(database, handler)
    assert str(requests[0].url) == "http://gotenberg:3000/forms/chromium/convert/html"
    body = requests[0].read().decode("utf-8")
    assert 'name="paperWidth"\r\n\r\n8.5\r\n' in body
    assert 'name="marginTop"\r\n\r\n0.5\r\n' in body
    assert 'filename="index.html"' in body and "Zoë" in body
    assert storage.upload_bytes.call_args.args[2] == "application/pdf"
    assert database.params("UPDATE jobs SET status = 'done'")[0].obj == {"page_count": 3}
    assert database.params("INSERT INTO files")[3] == "CV.pdf"


def test_thumbnail_and_docx_exports() -> None:
    urls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        urls.append(request.url.path)
        return httpx.Response(200, content=b"\x89PNG")

    storage = _run(_Database(_payload("thumbnail")), handler)
    assert urls == ["/forms/chromium/screenshot/html"]
    assert storage.upload_bytes.call_args.args[1:] == (b"\x89PNG", "image/png")

    storage = _run(_Database(_payload("docx")), handler)
    assert len(urls) == 1
    assert zipfile.is_zipfile(io.BytesIO(storage.upload_bytes.call_args.args[1]))


def test_service_failures_give_clear_messages() -> None:
    def timeout(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=request)

    database = _Database(_payload("pdf"))
    storage = _run(database, timeout)
    assert "too long" in database.params("UPDATE jobs SET status = 'failed'")[0]
    storage.upload_bytes.assert_not_called()

    database = _Database(_payload("pdf"))
    _run(database, lambda _request: httpx.Response(503))
    assert "busy" in database.params("UPDATE jobs SET status = 'failed'")[0]

    database = _Database(_payload("pdf"))
    _run(database, lambda _request: httpx.Response(200, content=b"not a pdf"))
    assert database.params("UPDATE jobs SET status = 'failed'")[0] == UNEXPECTED_ERROR


def test_file_is_removed_when_the_resume_was_deleted_meanwhile() -> None:
    database = _Database(_payload("docx"), survives=False)
    storage = _run(database, lambda _request: httpx.Response(500))
    storage.delete_object.assert_called_once_with("outputs/u/resumes/r/key.docx")
    assert not any(sql.startswith("INSERT INTO files") for sql, _ in database.calls)


def test_nothing_queued() -> None:
    conn = MagicMock()
    conn.execute.return_value.fetchone.return_value = None
    assert process_next_resume_export(SETTINGS, conn=conn) is False


@pytest.mark.skipif("TEST_GOTENBERG_URL" not in os.environ, reason="needs a running Gotenberg")
@pytest.mark.parametrize("slug", sorted(TEMPLATE_SLUGS))
def test_libreoffice_opens_every_docx(slug: str) -> None:
    docx = render_resume_docx(VIEW, {**STYLE, "template": slug}, "My CV")
    response = httpx.post(
        f"{os.environ['TEST_GOTENBERG_URL']}/forms/libreoffice/convert",
        files={"files": ("cv.docx", docx)},
        timeout=60,
    )
    response.raise_for_status()
    pages = PdfReader(io.BytesIO(response.content)).pages
    assert len(pages) == 1
    text = pages[0].extract_text()
    assert "Dąbrowski" in text and "Led four people" in text


@pytest.mark.parametrize("slug", sorted(TEMPLATE_SLUGS))
def test_letters_keep_their_formatting_and_have_no_heading(slug: str) -> None:
    link = 'See <a href="https://example.com/?a=1&amp;b=2">my work</a> &amp; more'
    html = ["Dear Hiring Manager,", "I <strong>moved <em>it</em></strong>.", link]
    plain = ["Dear Hiring Manager,", "I moved it.", "See my work & more"]
    section = _section(key="letter", title="", paragraphs=plain, paragraphs_html=html)
    data = render_resume_docx(
        {**VIEW, "sections": [section]}, {**STYLE, "template": slug}, "Letter"
    )
    doc = Document(io.BytesIO(data))
    assert not [
        p for p in doc.paragraphs if p.style is not None and p.style.name == "Resume Section"
    ]
    body = [p for p in doc.paragraphs if p.style is not None and p.style.name == "Resume Body"]
    assert [p.text for p in body] == plain
    assert [(r.text, r.bold, r.italic) for r in body[1].runs] == [
        ("I ", None, None),
        ("moved ", True, None),
        ("it", True, True),
        (".", None, None),
    ]
    assert body[2].hyperlinks[0].address == "https://example.com/?a=1&b=2"
    assert body[0].paragraph_format.space_after
