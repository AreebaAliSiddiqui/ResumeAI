"""Cover letters and recruiter messages: checks, limits, exports and isolation."""

from __future__ import annotations

import json
import os
import uuid
from pathlib import Path
from typing import Any

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from resumeai_llm.gateway import LlmGateway
from resumeai_llm.providers import ChatRequest, Completion
from sqlalchemy import inspect, select

from resumeai_api.db.base import Base
from resumeai_api.db.session import create_db_engine
from resumeai_api.models import JobPosting, JobRecord, Letter, TailorRun
from resumeai_api.models.ai_usage import AiUsageDay
from test_resume_exports import _finish, _Storage
from test_resumes_api import _build_app
from test_tailor_run_migrations import _alembic_config

CONTENT: dict[str, Any] = {
    "basics": {"name": "Amelia Hart", "email": "amelia@example.com"},
    "work": [
        {
            "id": "w",
            "name": "Northwind",
            "position": "Engineer",
            "startDate": "2021-06",
            "highlights": [{"id": "b", "text": "Moved 3 services to <strong>Kubernetes</strong>"}],
        }
    ],
}
GOOD = "At Northwind I moved 3 services to Kubernetes."
INVENTED = "At Northwind I cut costs by 40%."


class _Provider:
    name = "test"
    model = "static"

    def __init__(self) -> None:
        self.replies: dict[str, Any] = {
            "cover_letter": {"paragraphs": [GOOD]},
            "recruiter_message": {"subject": "SRE role", "body": f"Hi, {GOOD}"},
            "truth_guard_letter": {"flags": []},
        }
        self.tasks: list[str] = []
        self.sent: list[str] = []

    def complete(self, request: ChatRequest, timeout: float) -> Completion:
        self.tasks.append(request.schema_name)
        self.sent.append("\n".join(message.content for message in request.messages))
        reply = self.replies[request.schema_name]
        return Completion(reply if isinstance(reply, str) else json.dumps(reply))


class _App:
    def __init__(self, tmp_path: Path) -> None:
        self.client, self.alice, self.bob = _build_app(tmp_path)
        self.provider = _Provider()
        self.state = self.client.app.state  # type: ignore[attr-defined]
        self.state.llm_gateway = LlmGateway([self.provider])
        self.state.storage_service = _Storage()
        self.resume_id = self.create_resume("CV")
        with self.state.session_factory() as session:
            job = JobPosting(
                user_id=self.alice.id,
                title="SRE",
                company="Fabrikam",
                description="x",
                requirements=[
                    {"id": "t", "text": "AWS", "priority": "must_have", "keywords": ["AWS"]}
                ],
            )
            session.add(job)
            session.commit()
            self.job_id = str(job.id)

    def create_resume(self, title: str) -> str:
        body = {"title": title, "content": CONTENT}
        return str(self.client.post("/v1/resumes", json=body).json()["id"])

    def write(self, kind: str = "cover_letter", code: int = 200, **more: Any) -> dict[str, Any]:
        body = {"kind": kind, "resume_id": self.resume_id, "tone": "friendly", "length": "short"}
        body |= more
        resp = self.client.post(f"/v1/jobs/{self.job_id}/letters", json=body)
        assert resp.status_code == code, resp.text
        return dict(resp.json()["letter"] if code == 200 else resp.json())

    def save(self, letter: dict[str, Any], body: str, code: int = 200, **more: Any) -> Any:
        resp = self.client.put(f"/v1/letters/{letter['id']}", json={"body": body, **more})
        assert resp.status_code == code, resp.text
        return resp.json()

    def check(self, letter: dict[str, Any]) -> dict[str, Any]:
        resp = self.client.post(f"/v1/letters/{letter['id']}/check")
        assert resp.status_code == 200
        return dict(resp.json())

    def listed(self) -> dict[str, Any]:
        return dict(self.client.get(f"/v1/jobs/{self.job_id}/letters").json())

    def export(self, letter: dict[str, Any], export_format: str = "pdf") -> Any:
        url = f"/v1/letters/{letter['id']}/exports"
        return self.client.post(url, json={"format": export_format})

    def runs(self) -> int:
        with self.state.session_factory() as session:
            return session.scalar(select(AiUsageDay.runs)) or 0


@pytest.fixture
def app(tmp_path: Path) -> _App:
    return _App(tmp_path)


def test_letters_are_saved_per_job_and_linked_to_the_resume(app: _App) -> None:
    first = app.write()
    assert (first["status"], first["resume_id"]) == ("passed", app.resume_id)
    assert (first["tone"], first["length"], first["character_limit"]) == ("friendly", "short", None)
    assert first["body"].splitlines() == ["Dear Hiring Manager,", GOOD, "Sincerely,", "Amelia Hart"]
    message = app.write("linkedin")
    assert message["character_limit"] == 300
    # Writing again replaces the letter of the same kind.
    assert app.write()["id"] == first["id"]
    assert {letter["kind"] for letter in app.listed()["letters"]} == {"cover_letter", "linkedin"}
    assert app.runs() == 3


def test_a_letter_in_another_language_keeps_it(app: _App) -> None:
    text = "Bei Northwind habe ich 3 Dienste nach Kubernetes umgezogen."
    app.provider.replies["cover_letter"] = {"paragraphs": [text]}
    letter = app.write(language="de")
    assert (letter["language"], letter["status"]) == ("de", "passed")
    assert letter["body"].startswith("Sehr geehrte Damen und Herren,")
    pages = app.client.get(f"/v1/letters/{letter['id']}/preview").json()["pages"]
    assert '<html lang="de">' in next(iter(pages.values()))
    # The check of an edit follows the language too: 1.200 is a number with a thousand in it.
    saved = app.save(letter, f"{text} Das spart 1.200 Euro.")
    assert saved["status"] == "unverified"
    checked = app.check(letter)
    assert (checked["status"], checked["flags"][0]["value"]) == ("blocked", "1200")
    app.write(language="xx", code=422)


def test_tailored_resumes_come_first(app: _App) -> None:
    tailored = app.create_resume("Tailored")
    app.create_resume("Newest")
    with app.state.session_factory() as session:
        session.add(
            TailorRun(
                user_id=app.alice.id,
                resume_id=uuid.UUID(app.resume_id),
                job_posting_id=uuid.UUID(app.job_id),
                resume_snapshot={},
                saved_resume_id=uuid.UUID(tailored),
            )
        )
        session.commit()
    resumes = app.listed()["resumes"]
    assert next((r["title"], r["tailored"]) for r in resumes) == ("Tailored", True)
    assert not any(r["tailored"] for r in resumes[1:])


def test_only_a_passed_letter_can_be_exported(app: _App) -> None:
    app.provider.replies["cover_letter"] = {"paragraphs": [INVENTED]}
    letter = app.write()
    assert (letter["status"], letter["flags"][0]["value"]) == ("blocked", "40%")
    assert app.export(letter).status_code == 422

    # An edit needs a new check, and the rules alone do not cost an AI run.
    letter = app.save(letter, INVENTED.replace("40", "50"))
    assert (letter["status"], letter["flags"]) == ("unverified", [])
    assert app.export(letter).status_code == 422
    assert app.check(letter)["flags"][0]["value"] == "50%"
    assert app.runs() == 1

    app.save(letter, GOOD)
    assert app.check(letter)["status"] == "passed"
    assert app.runs() == 2
    # Nothing to do when the text was checked before.
    assert app.check(letter)["status"] == "passed"
    assert app.runs() == 2
    resp = app.export(letter)
    assert resp.status_code == 202
    assert resp.json()["filename"] == "Cover letter - SRE - Fabrikam.pdf"

    # Formatting does not change what the letter says, but an edit does.
    assert app.save(letter, GOOD.replace("Northwind", "<strong>Northwind</strong>"))["status"] == (
        "passed"
    )
    assert app.save(letter, f"{GOOD} I like it.")["status"] == "unverified"
    assert app.export(letter).status_code == 422


def test_a_changed_or_deleted_resume_needs_a_new_check(app: _App) -> None:
    letter = app.write()
    resume = app.client.get(f"/v1/resumes/{app.resume_id}").json()
    # A new design keeps the verdict.
    resume["content"]["meta"]["style"] = {"accentColor": "#1D4E89"}
    url = f"/v1/resumes/{app.resume_id}"
    saved = app.client.put(
        url, json={"version": 1, "title": "CV", "content": resume["content"]}
    ).json()
    assert app.listed()["letters"][0]["status"] == "passed"
    saved["content"]["work"][0]["highlights"] = []
    app.client.put(url, json={"version": 2, "title": "CV", "content": saved["content"]})
    assert app.listed()["letters"][0]["status"] == "unverified"
    assert app.check(letter)["status"] == "blocked"

    app.client.delete(url)
    left = app.listed()["letters"][0]
    assert (left["status"], left["resume_id"]) == ("unverified", None)
    assert left["body"] == letter["body"]
    assert app.export(letter).status_code == 422
    assert app.client.post(f"/v1/letters/{letter['id']}/check").status_code == 422
    assert app.write(code=404)["detail"] == "Resume not found."


def test_limits_of_messages(app: _App) -> None:
    linkedin, email = app.write("linkedin"), app.write("email")
    assert (linkedin["subject"], email["subject"]) == ("", "SRE role")
    assert app.save(linkedin, "x" * 300)["body"] == "x" * 300
    assert "300" in app.save(linkedin, "x" * 301, 422)["detail"]
    # Emojis count twice, as they do on LinkedIn.
    app.save(linkedin, "👋" * 151, 422)
    app.save(email, "Hello", 422, subject="x" * 101)
    app.save(email, " ", 422)
    assert app.save(email, "a\n\nb", subject="New\nsubject")["subject"] == "New subject"
    assert app.export(email).status_code == 422


@pytest.mark.parametrize("name", ["Zorblat", "zorblat quimby"])
def test_the_name_on_the_resume_is_hidden_from_the_provider(app: _App, name: str) -> None:
    """Also when it is not the account name, and does not look like a name."""
    content = {**CONTENT, "basics": {**CONTENT["basics"], "name": name}}
    url = f"/v1/resumes/{app.resume_id}"
    app.client.put(url, json={"version": 1, "title": "CV", "content": content})
    letter = app.write()
    app.save(letter, f"{GOOD}\nThank you.\n{name}")
    app.provider.sent.clear()
    assert app.check(letter)["status"] == "passed"
    assert len(app.provider.sent) == 1
    assert "zorblat" not in app.provider.sent[0].lower()


def test_failures_are_not_charged(app: _App) -> None:
    app.provider.replies["truth_guard_letter"] = "not json"
    letter = app.write()
    assert letter["status"] == "unverified"
    assert app.check(letter)["status"] == "unverified"
    assert app.runs() == 0
    app.provider.replies["cover_letter"] = "not json"
    app.write(code=503)
    assert app.runs() == 0
    # The saved letter is still there.
    assert app.listed()["letters"][0]["body"] == letter["body"]


def test_exports_use_the_design_and_are_removed(app: _App) -> None:
    letter = app.write()
    app.save(letter, letter["body"].replace("Kubernetes", "<em>Kubernetes</em>"))
    preview = app.client.get(f"/v1/letters/{letter['id']}/preview").json()
    [html] = preview["pages"].values()
    assert '<section class="letter">' in html
    assert "<h2" not in html
    assert "<em>Kubernetes</em>" in html
    assert "Amelia Hart</h1>" in html

    pdf, docx = app.export(letter).json(), app.export(letter, "docx").json()
    assert app.export(letter).json()["id"] == pdf["id"]
    with app.state.session_factory() as session:
        payload = session.get(JobRecord, uuid.UUID(docx["id"])).payload
    assert payload["view"]["sections"][0]["key"] == "letter"
    _finish(app.client, app.alice, pdf["id"])
    url = f"/v1/letters/{letter['id']}/exports/{pdf['id']}"
    assert app.client.get(url).json()["download_url"].startswith("https://storage.test/outputs/")
    # It does not count as an export of the resume.
    assert app.client.get(f"/v1/resumes/{app.resume_id}/exports/{pdf['id']}").status_code == 404

    app.client.delete(f"/v1/jobs/{app.job_id}")
    with app.state.session_factory() as session:
        assert session.scalars(select(JobRecord)).all() == []


def test_other_users_see_nothing(app: _App) -> None:
    letter = app.write()
    export_id = app.export(letter).json()["id"]
    client, url = app.client, f"/v1/letters/{letter['id']}"
    client._active_user["current"] = app.bob  # type: ignore[attr-defined]
    body = {"kind": "email", "resume_id": app.resume_id}
    responses = [
        client.get(f"/v1/jobs/{app.job_id}/letters"),
        client.post(f"/v1/jobs/{app.job_id}/letters", json=body),
        client.put(url, json={"body": "Mine"}),
        client.post(f"{url}/check"),
        client.get(f"{url}/preview"),
        client.post(f"{url}/exports", json={"format": "pdf"}),
        client.get(f"{url}/exports/{export_id}"),
        client.delete(url),
    ]
    assert [resp.status_code for resp in responses] == [404] * len(responses)
    client._active_user["current"] = app.alice  # type: ignore[attr-defined]
    assert client.delete(url).status_code == 204
    assert app.listed()["letters"] == []


@pytest.mark.skipif(not os.environ.get("TEST_DATABASE_URL"), reason="TEST_DATABASE_URL is not set")
def test_migration_matches_the_model_postgres() -> None:
    db_url = os.environ["TEST_DATABASE_URL"]
    cfg = _alembic_config(db_url)
    command.upgrade(cfg, "head")
    engine = create_db_engine(db_url)
    try:
        command.downgrade(cfg, "0010_facts_and_interview")
        assert "letters" not in inspect(engine).get_table_names()
        command.upgrade(cfg, "head")
        with engine.connect() as conn:
            diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
        assert not [item for item in map(str, diff) if Letter.__tablename__ in item]
    finally:
        engine.dispose()
