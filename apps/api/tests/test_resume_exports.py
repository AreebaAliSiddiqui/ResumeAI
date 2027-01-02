"""Tests for resume rendering, exports, caching and isolation."""

from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from resumeai_llm.languages import LANGUAGES
from sqlalchemy import select

from resumeai_api.models.file import FileRecord
from resumeai_api.models.job import JobRecord
from resumeai_api.models.user import User
from resumeai_api.rendering.design import TEMPLATES, resolve_style
from resumeai_api.rendering.headings import HEADINGS
from resumeai_api.rendering.render import render_html, render_json, render_text
from resumeai_api.rendering.view import build_view, safe_url
from resumeai_api.schemas.resume import ResumeDocument, ResumeStyle
from test_resumes_api import _build_app

CONTENT: dict[str, Any] = {
    "basics": {
        "name": "Łukasz <script>alert(1)</script>",
        "label": "Engineer",
        "email": "l@example.com",
        "url": "javascript:alert(1)",
        "summary": "Builds things.",
        "profiles": [{"network": "GitHub", "url": "https://github.com/luk"}],
    },
    "work": [
        {
            "id": "w1",
            "position": "Engineer",
            "name": "A & B",
            "startDate": "2020",
            "endDate": "Present",
            "highlights": [{"id": "b1", "text": "Shipped it", "confidence": 0.4}, {"text": " "}],
        },
        {"id": "w2"},
    ],
    "skills": [{"name": "Skills", "keywords": ["Python", "SQL"]}],
    "meta": {"sectionOrder": ["skills", "unknown", "work"]},
}


class _Storage:
    def create_presigned_download_url(
        self, object_key: str, filename: str, expires_in: int = 3600
    ) -> str:
        return f"https://storage.test/{object_key}?name={filename}"


def _client(tmp_path: Path) -> tuple[TestClient, User, User, str]:
    client, alice, bob = _build_app(tmp_path)
    client.app.state.storage_service = _Storage()  # type: ignore[attr-defined]
    created = client.post("/v1/resumes", json={"title": "CV: 2026/27", "content": CONTENT}).json()
    return client, alice, bob, created["id"]


def _finish(client: TestClient, user: User, job_id: str) -> None:
    """Record the result the worker would save."""
    with client.app.state.session_factory() as session:  # type: ignore[attr-defined]
        job = session.get(JobRecord, uuid.UUID(job_id))
        job.status, job.result = "done", {"page_count": 2}
        session.add(
            FileRecord(
                user_id=user.id,
                object_key=job.payload["object_key"],
                original_filename="cv.pdf",
                content_type="application/pdf",
                size_bytes=1,
                purpose="resume_export",
            )
        )
        session.commit()


@pytest.mark.parametrize("slug", TEMPLATES)
def test_html_escapes_content_and_drops_unsafe_links(slug: str) -> None:
    doc = ResumeDocument.model_validate(CONTENT)
    html = render_html(build_view(doc), resolve_style(slug, ResumeStyle()), embed_fonts=False)
    assert "<script>" not in html
    assert 'href="javascript' not in html
    assert 'href="https://github.com/luk"' in html
    assert "A &amp; B" in html
    assert f'class="page {slug}"' in html


def test_view_order_and_empty_content() -> None:
    view = build_view(ResumeDocument.model_validate(CONTENT))
    # Saved order first, then the sections it does not mention.
    assert [s["key"] for s in view["sections"]] == ["skills", "work", "basics"]
    work = view["sections"][1]["entries"]
    assert len(work) == 1 and work[0]["bullets"] == ["Shipped it"]
    empty = build_view(ResumeDocument())
    assert empty["sections"] == []
    assert "<main" in render_html(empty, resolve_style(None, ResumeStyle()), embed_fonts=False)


def test_headings_follow_the_language_of_the_resume() -> None:
    assert all(words.keys() == HEADINGS["en"].keys() for words in HEADINGS.values())
    assert set(HEADINGS) == set(LANGUAGES)
    content = {"work": [{"id": "w", "name": "Northwind"}], "education": [{"score": "1,3"}]}
    for locale, titles in [
        ("de-AT", ["Berufserfahrung", "Ausbildung"]),
        ("ja", ["Experience", "Education"]),
    ]:
        doc = ResumeDocument.model_validate({**content, "meta": {"locale": locale}})
        assert [section["title"] for section in build_view(doc)["sections"]] == titles


def test_safe_url() -> None:
    assert safe_url("example.com/me") == "https://example.com/me"
    for bad in ("javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "http://[", None):
        assert safe_url(bad) == ""


def test_text_and_json_exports() -> None:
    doc = ResumeDocument.model_validate(CONTENT)
    text = render_text(build_view(doc))
    assert "EXPERIENCE\nEngineer - A & B\n2020 – Present\n- Shipped it" in text  # noqa: RUF001
    data = json.loads(render_json(doc))
    assert data["work"][0]["highlights"] == ["Shipped it"]
    assert "confidence" not in json.dumps(data) and "id" not in data["work"][0]


def test_preview_endpoint_and_fonts(tmp_path: Path) -> None:
    client, _, _, _ = _client(tmp_path)
    content = {**CONTENT, "meta": {"style": {"pageSize": "Letter", "accentColor": "#ff0000"}}}
    resp = client.post(
        "/v1/render/preview", json={"content": content, "template_slugs": list(TEMPLATES)}
    )
    assert resp.status_code == 200
    body = resp.json()
    assert set(body["pages"]) == set(TEMPLATES)
    assert body["page_width_mm"] == 215.9
    page = body["pages"]["bold-accent"]
    assert "--accent:#ff0000" in page
    font = page.split('url("')[1].split('"')[0]
    font_resp = client.get(font)
    assert font_resp.status_code == 200 and font_resp.content[:4] == b"wOF2"
    assert client.get("/v1/render/fonts/inter-LICENSE.txt").status_code == 404

    for bad in ({"accentColor": "red;}body{display:none"}, {"fontPair": "comic"}):
        bad_content = {**CONTENT, "meta": {"style": bad}}
        payload = {"content": bad_content, "template_slugs": ["clean-classic"]}
        assert client.post("/v1/render/preview", json=payload).status_code == 422
    unknown = {"content": CONTENT, "template_slugs": ["nope"]}
    assert client.post("/v1/render/preview", json=unknown).status_code == 422


def test_export_is_queued_reused_and_invalidated(tmp_path: Path) -> None:
    client, alice, _, resume_id = _client(tmp_path)
    url = f"/v1/resumes/{resume_id}/exports"
    first = client.post(url, json={"format": "pdf"})
    assert first.status_code == 202
    job = first.json()
    assert job["status"] == "queued" and job["download_url"] is None
    assert client.post(url, json={"format": "pdf"}).json()["id"] == job["id"]
    assert client.post(url, json={"format": "docx"}).json()["id"] != job["id"]

    _finish(client, alice, job["id"])
    done = client.get(f"{url}/{job['id']}").json()
    assert done["page_count"] == 2
    assert done["filename"] == "CV 2026 27.pdf"
    assert f"/resumes/{resume_id}/" in done["download_url"]
    assert client.post(url, json={"format": "pdf"}).json()["id"] == job["id"]

    # A changed design is a different file.
    resume = client.get(f"/v1/resumes/{resume_id}").json()
    resume["content"]["meta"]["style"]["density"] = "compact"
    saved = client.put(
        f"/v1/resumes/{resume_id}", json={"version": 1, "content": resume["content"]}
    )
    assert saved.status_code == 200
    assert client.post(url, json={"format": "pdf"}).json()["id"] != job["id"]


def test_expired_file_is_rendered_again(tmp_path: Path) -> None:
    client, alice, _, resume_id = _client(tmp_path)
    url = f"/v1/resumes/{resume_id}/exports"
    job = client.post(url, json={"format": "pdf"}).json()
    _finish(client, alice, job["id"])
    with client.app.state.session_factory() as session:  # type: ignore[attr-defined]
        record = session.scalar(select(FileRecord))
        record.expires_at = record.created_at
        session.commit()
    assert client.post(url, json={"format": "pdf"}).json()["id"] != job["id"]


def test_exports_are_private_and_removed_with_the_resume(tmp_path: Path) -> None:
    client, alice, bob, resume_id = _client(tmp_path)
    url = f"/v1/resumes/{resume_id}/exports"
    job = client.post(url, json={"format": "pdf"}).json()
    _finish(client, alice, job["id"])

    client._active_user["current"] = bob  # type: ignore[attr-defined]
    assert client.post(url, json={"format": "pdf"}).status_code == 404
    assert client.get(f"{url}/{job['id']}").status_code == 404
    assert client.get(f"/v1/resumes/{resume_id}/download/json").status_code == 404

    client._active_user["current"] = alice  # type: ignore[attr-defined]
    text = client.get(f"/v1/resumes/{resume_id}/download/text")
    assert "attachment" in text.headers["content-disposition"]
    assert "Łukasz" in text.text
    assert client.delete(f"/v1/resumes/{resume_id}").status_code == 204
    with client.app.state.session_factory() as session:  # type: ignore[attr-defined]
        assert session.scalar(select(JobRecord)) is None
        assert session.scalar(select(FileRecord)).expires_at is not None
