"""Tests for P1.2 resume library (rename, duplicate, soft-delete/restore) and editor rendering."""

from __future__ import annotations

from pathlib import Path

from resumeai_api.rendering.design import resolve_style
from resumeai_api.rendering.render import render_html, render_text
from resumeai_api.rendering.view import build_view
from resumeai_api.schemas.resume import ResumeDocument, ResumeStyle
from test_resumes_api import _build_app


def test_rename_duplicate_and_soft_delete_restore_preserves_versions(tmp_path: Path) -> None:
    client, _alice, bob = _build_app(tmp_path)

    created = client.post(
        "/v1/resumes",
        json={"title": "Staff Engineer CV", "start_blank": True},
    )
    assert created.status_code == 201
    resume_id = created.json()["id"]

    # Save v2 so multiple versions exist before soft-delete
    updated = client.put(
        f"/v1/resumes/{resume_id}",
        json={"version": 1, "content": {"basics": {"name": "Alice"}}},
    )
    assert updated.status_code == 200
    assert updated.json()["version"] == 2

    # Rename -> v3
    renamed = client.patch(f"/v1/resumes/{resume_id}", json={"title": "Principal CV"})
    assert renamed.status_code == 200
    assert renamed.json()["title"] == "Principal CV"
    assert renamed.json()["version"] == 3

    # Duplicate -> new resume with v1
    duplicated = client.post(f"/v1/resumes/{resume_id}/duplicate")
    assert duplicated.status_code == 201
    assert duplicated.json()["title"] == "Principal CV (Copy)"
    assert duplicated.json()["id"] != resume_id

    # Soft-delete hides it from list/get, then restore brings back resume + all 3 versions
    assert client.delete(f"/v1/resumes/{resume_id}").status_code == 204
    assert client.get(f"/v1/resumes/{resume_id}").status_code == 404
    listed_ids = [item["id"] for item in client.get("/v1/resumes").json()]
    assert resume_id not in listed_ids

    restored = client.post(f"/v1/resumes/{resume_id}/restore")
    assert restored.status_code == 200
    assert restored.json()["title"] == "Principal CV"
    versions = client.get(f"/v1/resumes/{resume_id}/versions").json()
    assert [v["version"] for v in versions] == [3, 2, 1]

    # Bob cannot rename, duplicate, or restore Alice's resume
    client._active_user["current"] = bob  # type: ignore[attr-defined]
    assert client.patch(f"/v1/resumes/{resume_id}", json={"title": "Hack"}).status_code == 404
    assert client.post(f"/v1/resumes/{resume_id}/duplicate").status_code == 404
    assert client.post(f"/v1/resumes/{resume_id}/restore").status_code == 404


def test_hidden_sections_and_inline_rich_text_sanitization() -> None:
    doc = ResumeDocument.model_validate(
        {
            "basics": {"name": "Alice", "summary": "Writes <strong>clean</strong> code."},
            "work": [
                {
                    "id": "w1",
                    "position": "Engineer",
                    "name": "Acme",
                    "highlights": [
                        {
                            "id": "b1",
                            "text": (
                                "Built <strong>fast</strong> <em>APIs</em> with "
                                '<a href="https://example.com">docs</a> '
                                '<a href="javascript:alert(1)">bad</a> '
                                "<script>alert(1)</script>"
                            ),
                        }
                    ],
                }
            ],
            "skills": [{"id": "s1", "name": "Skills", "keywords": ["Python"]}],
            "meta": {"hiddenSections": ["skills"]},
        }
    )
    view = build_view(doc)
    assert [s["key"] for s in view["sections"]] == ["basics", "work"]

    html = render_html(view, resolve_style(None, ResumeStyle()), embed_fonts=False)
    assert "<strong>fast</strong>" in html
    assert "<em>APIs</em>" in html
    assert '<a href="https://example.com">docs</a>' in html
    assert "javascript:" not in html
    assert "<script>" not in html

    text = render_text(view)
    assert "Built fast APIs with docs bad" in text
    assert "<strong>" not in text


def test_plain_text_and_paragraphs_survive_rendering() -> None:
    doc = ResumeDocument.model_validate(
        {
            "basics": {"name": "Alice", "summary": "R&D lead\n<strong>Q&amp;A</strong> host"},
            "work": [
                {
                    "id": "w1",
                    "name": "Acme",
                    "highlights": [
                        {"id": "b1", "text": "Uses List<String> & Map<A> daily"},
                        {"id": "b2", "text": "<p>First.</p><p>Second.</p>"},
                    ],
                }
            ],
        }
    )
    view = build_view(doc)
    assert view["sections"][0]["paragraphs"] == ["R&D lead", "Q&A host"]
    assert view["sections"][1]["entries"][0]["bullets"] == [
        "Uses List<String> & Map<A> daily",
        "First. Second.",
    ]
    html = render_html(view, resolve_style(None, ResumeStyle()), embed_fonts=False)
    assert "R&amp;D lead" in html
    assert "&amp;amp;" not in html
    assert "List&lt;String&gt; &amp; Map&lt;A&gt;" in html
