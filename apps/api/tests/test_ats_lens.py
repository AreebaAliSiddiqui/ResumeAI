"""ATS Lens: every known problem in the fixture set is flagged, and clean PDFs are not."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from fastapi import HTTPException

from ats_fixtures import FIXTURES, clean, resume_pdf, scan
from resumeai_api.models.job import JobRecord
from resumeai_api.schemas.resume import ResumeDocument
from resumeai_api.services import ats_lens
from resumeai_api.services.ats_lens import PENALTIES, analyze_pdf
from test_resume_exports import _client, _finish, _Storage

RESUME: dict[str, Any] = {
    "basics": {"name": "Ada Lovelace", "email": "ada@example.com", "phone": "+1 555 010 0199"},
    "work": [{"position": "Backend Engineer", "name": "Northwind"}],
    "education": [{"studyType": "BSc Computer Science", "institution": "University of Leeds"}],
    "skills": [{"name": "Skills", "keywords": ["Python", "SQL", "Docker"]}],
}


@pytest.mark.parametrize("name", FIXTURES)
def test_known_problems_are_flagged_and_nothing_else(name: str) -> None:
    build, expected = FIXTURES[name]
    pdf = build()
    report = analyze_pdf(pdf)
    assert {flag.kind for flag in report.flags} == expected
    lost = sum(points for kind, points in PENALTIES.items() if kind in expected)
    assert report.score == max(0, 100 - lost)
    assert all(flag.pages for flag in report.flags)
    assert analyze_pdf(pdf) == report


def test_repeated_footer_is_found_on_every_page() -> None:
    report = analyze_pdf(FIXTURES["repeated_footer"][0]())
    assert report.page_count == 2
    assert report.flags[0].pages == [1, 2]
    assert report.flags[0].examples == ["Ada Lovelace - page 1", "Ada Lovelace - page 2"]


def test_text_order_and_fields() -> None:
    report = analyze_pdf(clean(), ResumeDocument.model_validate(RESUME))
    assert [line.text for line in report.lines[:3]] == [
        "Ada Lovelace",
        "ada@example.com | +1 555 010 0199",
        "Experience",
    ]
    fields = {field.key: field for field in report.fields}
    assert {fields[key].status for key in ("name", "email", "phone", "skills")} == {"found"}
    assert fields["phone"].extracted == "+1 555 010 0199"
    assert report.score == 100


def test_current_role_without_an_end_date_is_counted() -> None:
    work = [
        {"position": "Backend Engineer", "name": "Northwind", "startDate": "2021-03"},
        {
            "position": "Software Engineer",
            "name": "Contoso",
            "startDate": "2018-06",
            "endDate": "2021-02",
        },
    ]
    doc = ResumeDocument.model_validate({**RESUME, "work": work})
    lines = [
        "EXPERIENCE",
        "Backend Engineer, Northwind 2021-03",
        "Built billing APIs in Python",
        "Software Engineer, Contoso 2018-06 - 2021-02",
        "Moved services to Kubernetes",
    ]

    def experience(body: list[str]) -> tuple[str, str | None]:
        fields = {field.key: field for field in analyze_pdf(resume_pdf(body), doc).fields}
        return fields["work"].status, fields["work"].extracted

    assert experience(lines) == ("found", "2 entries")
    # A role whose heading was lost is still reported.
    assert experience([lines[0], *lines[2:]]) == ("unclear", "1 entry")


def test_lost_fields_lower_the_score() -> None:
    changed = {**RESUME, "basics": {"name": "Ada Lovelace", "email": "other@example.com"}}
    report = analyze_pdf(clean(), ResumeDocument.model_validate(changed))
    assert [flag.title for flag in report.flags] == ["Email not found"]
    assert report.score == 90
    assert analyze_pdf(scan(), ResumeDocument.model_validate(RESUME)).score == 0


def test_long_pdfs_are_cut_off(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ats_lens, "MAX_LINES", 2)
    report = analyze_pdf(clean())
    assert len(report.lines) == 2 and report.truncated


class _PdfStorage(_Storage):
    data: bytes | None = None

    def read_object(self, object_key: str, max_bytes: int) -> bytes:
        if self.data is None:
            raise HTTPException(404, detail="The file is no longer in storage.")
        return self.data


def test_ats_endpoint(tmp_path: Path) -> None:
    client, alice, bob, resume_id = _client(tmp_path)
    storage = _PdfStorage()
    client.app.state.storage_service = storage  # type: ignore[attr-defined]
    exports = f"/v1/resumes/{resume_id}/exports"
    job_id = client.post(exports, json={"format": "pdf"}).json()["id"]
    url = f"{exports}/{job_id}/ats"

    assert client.get(url).status_code == 409  # not rendered yet
    _finish(client, alice, job_id)
    assert client.get(url).status_code == 404  # deleted from storage
    storage.data = b"not a pdf"
    assert client.get(url).status_code == 422
    storage.data = clean()
    body = client.get(url).json()
    assert body["page_count"] == 1
    assert body["lines"][0] == {"page": 1, "text": "Ada Lovelace"}

    docx = client.post(exports, json={"format": "docx"}).json()["id"]
    assert client.get(f"{exports}/{docx}/ats").status_code == 422

    client._active_user["current"] = bob  # type: ignore[attr-defined]
    assert client.get(url).status_code == 404
    client._active_user["current"] = alice  # type: ignore[attr-defined]

    # The file no longer shows what is saved.
    resume = client.get(f"/v1/resumes/{resume_id}").json()
    resume["content"]["basics"]["label"] = "Changed"
    client.put(f"/v1/resumes/{resume_id}", json={"version": 1, "content": resume["content"]})
    stale = client.get(url)
    assert stale.status_code == 409 and "changed" in stale.json()["detail"]
    with client.app.state.session_factory() as session:  # type: ignore[attr-defined]
        assert session.query(JobRecord).count() == 2
