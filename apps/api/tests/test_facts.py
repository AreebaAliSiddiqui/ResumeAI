"""Fact bank, bullets from facts and interview prep. All of it is private to its owner."""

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
from fastapi.testclient import TestClient
from resumeai_llm.gateway import LlmGateway
from resumeai_llm.providers import ChatRequest, Completion
from sqlalchemy import inspect, select, text

from resumeai_api.db.base import Base
from resumeai_api.db.session import create_db_engine, create_session_factory
from resumeai_api.models import Fact, InterviewQuestion, JobPosting, User
from resumeai_api.models.ai_usage import AiUsageDay
from resumeai_api.schemas.resume import ResumeDocument
from test_resumes_api import _build_app
from test_tailor_run_migrations import _alembic_config

REQUIREMENTS = [
    {"id": "n", "text": "AWS", "priority": "nice_to_have", "keywords": ["AWS"]},
    {"id": "k", "text": "Kubernetes", "priority": "must_have", "keywords": ["Kubernetes"]},
]
FACT = "I moved 3 services to Kubernetes"


class _Provider:
    name = "test"
    model = "static"

    def __init__(self) -> None:
        self.replies: dict[str, Any] = {"truth_guard_semantic": {"flags": []}}
        self.requests: list[ChatRequest] = []

    def complete(self, request: ChatRequest, timeout: float) -> Completion:
        self.requests.append(request)
        reply = self.replies[request.schema_name]
        return Completion(reply if isinstance(reply, str) else json.dumps(reply))


class _App:
    def __init__(self, tmp_path: Path) -> None:
        self.client, alice, self.bob = _build_app(tmp_path)
        self.provider = _Provider()
        self.state = self.client.app.state  # type: ignore[attr-defined]
        self.state.llm_gateway = LlmGateway([self.provider])
        with self.state.session_factory() as session:
            job = JobPosting(
                user_id=alice.id, title="SRE", description="x", requirements=REQUIREMENTS
            )
            session.add(job)
            session.commit()
            self.job_id = str(job.id)

    def add(self, fact: str = FACT, requirement: str = "Kubernetes") -> str:
        body = {
            "text": fact,
            "question": "Which work was it?",
            "requirement": requirement,
            "job_posting_id": self.job_id,
        }
        resp = self.client.post("/v1/facts", json=body)
        assert resp.status_code == 201
        return str(resp.json()["id"])

    def questions(self) -> dict[str, Any]:
        self.provider.replies["interview_questions"] = {
            "questions": [
                {"requirement_id": "R1", "question": "When did you use Kubernetes?"},
                {"requirement_id": "R2", "question": "When did you use AWS?"},
            ]
        }
        resp = self.client.post(f"/v1/jobs/{self.job_id}/interview")
        assert resp.status_code == 200
        return dict(resp.json())

    def runs(self) -> int:
        with self.state.session_factory() as session:
            return session.scalar(select(AiUsageDay.runs)) or 0

    def become_bob(self) -> TestClient:
        self.client._active_user["current"] = self.bob  # type: ignore[attr-defined]
        return self.client


@pytest.fixture
def app(tmp_path: Path) -> _App:
    return _App(tmp_path)


def _star(**parts: Any) -> dict[str, Any]:
    empty = {"situation": "", "task": "", "action": "", "result": "", "source_ids": ["F1"]}
    return {**empty, **parts}


def test_fact_crud(app: _App) -> None:
    first, second = app.add(f"  {FACT} "), app.add("I ran on-call", "AWS")
    client = app.client
    assert [fact["id"] for fact in client.get("/v1/facts").json()] == [second, first]
    assert client.patch(f"/v1/facts/{first}", json={"text": "Edited"}).json()["text"] == "Edited"
    assert client.delete(f"/v1/facts/{second}").status_code == 204
    [left] = client.get("/v1/facts").json()
    assert (left["text"], left["requirement"]) == ("Edited", "Kubernetes")

    for value in (" ", "x" * 2001):
        assert client.post("/v1/facts", json={"text": value}).status_code == 422
        assert client.patch(f"/v1/facts/{first}", json={"text": value}).status_code == 422

    # A fact is kept when the job it was collected for is deleted.
    assert client.delete(f"/v1/jobs/{app.job_id}").status_code == 204


def test_fact_bank_is_limited(app: _App, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("resumeai_api.services.facts.MAX_FACTS", 1)
    app.add()
    assert app.client.post("/v1/facts", json={"text": "One more"}).status_code == 422


def test_other_users_see_nothing(app: _App) -> None:
    fact_id = app.add()
    question_id = app.questions()["questions"][0]["id"]
    client = app.become_bob()
    assert client.get("/v1/facts").json() == []
    rating = {"rating": "again"}
    responses = [
        client.patch(f"/v1/facts/{fact_id}", json={"text": "Mine"}),
        client.delete(f"/v1/facts/{fact_id}"),
        client.post("/v1/facts", json={"text": "Mine", "job_posting_id": app.job_id}),
        client.post("/v1/facts/bullets", json={"fact_ids": [fact_id]}),
        client.get(f"/v1/jobs/{app.job_id}/interview"),
        client.post(f"/v1/jobs/{app.job_id}/interview"),
        client.post(f"/v1/interview-questions/{question_id}/draft"),
        client.post(f"/v1/interview-questions/{question_id}/rating", json=rating),
        client.delete(f"/v1/interview-questions/{question_id}"),
    ]
    assert [resp.status_code for resp in responses] == [404] * len(responses)


def test_bullets_link_to_the_facts_they_were_checked_against(app: _App) -> None:
    kubernetes, other = app.add(), app.add("Releases took 10 minutes instead of an hour")
    good, invented = "Moved 3 services to Kubernetes", "Moved 3 services to Kubernetes on AWS"
    app.provider.replies["fact_bullets"] = {
        "bullets": [
            {"text": invented, "rationale": "", "source_ids": ["F1", "F2"]},
            {"text": good, "rationale": "Shows it.", "source_ids": ["F1"]},
        ]
    }
    body = {
        "fact_ids": [kubernetes, other],
        "job_posting_id": app.job_id,
        "requirement_id": "k",
    }
    resp = app.client.post("/v1/facts/bullets", json=body)
    assert resp.status_code == 200
    first, second = resp.json()["bullets"]
    assert (first["text"], first["status"], first["fact_ids"]) == (good, "passed", [kubernetes])
    assert (second["status"], second["flags"][0]["value"]) == ("blocked", "aws")
    assert app.runs() == 1

    # The link survives saving the resume.
    bullet = {"id": "b", "text": good, "factIds": first["fact_ids"]}
    content = {"work": [{"id": "w", "name": "Northwind", "highlights": [bullet]}]}
    saved = app.client.post("/v1/resumes", json={"title": "CV", "content": content}).json()
    assert saved["content"]["work"][0]["highlights"][0]["factIds"] == [kubernetes]
    old = ResumeDocument.model_validate({"work": [{"highlights": [{"id": "b", "text": "x"}]}]})
    assert old.work[0].highlights[0].factIds == []


def test_failed_and_unchecked_bullets_are_not_charged(app: _App) -> None:
    body = {"fact_ids": [app.add()]}
    item = {"text": "Moved 3 services to Kubernetes", "rationale": "", "source_ids": ["F1"]}
    app.provider.replies.update(fact_bullets={"bullets": [item]}, truth_guard_semantic="not json")
    [bullet] = app.client.post("/v1/facts/bullets", json=body).json()["bullets"]
    assert bullet["status"] == "unverified"
    app.provider.replies["fact_bullets"] = "not json"
    assert app.client.post("/v1/facts/bullets", json=body).status_code == 503
    assert app.runs() == 0

    # Facts without any experience are an answer, not a failure.
    app.provider.replies["fact_bullets"] = {"bullets": []}
    assert app.client.post("/v1/facts/bullets", json=body).json()["bullets"] == []
    assert app.runs() == 1
    app.state.settings.ai_daily_run_limit = 1
    assert app.client.post("/v1/facts/bullets", json=body).status_code == 429
    app.state.llm_gateway = None
    assert app.client.post("/v1/facts/bullets", json=body).status_code == 503


def test_questions_are_added_only_where_there_are_none(app: _App) -> None:
    url = f"/v1/jobs/{app.job_id}/interview"
    assert app.client.get(url).json()["requirements_without_questions"] == 2
    prep = app.questions()
    # Must-haves come first.
    assert [q["requirement"] for q in prep["questions"]] == ["Kubernetes", "AWS"]
    assert prep["requirements_without_questions"] == 0
    assert app.client.post(url).status_code == 422
    assert app.runs() == 1

    first, second = prep["questions"]
    rate = f"/v1/interview-questions/{first['id']}/rating"
    assert app.client.post(rate, json={"rating": "great"}).status_code == 422
    app.client.post(rate, json={"rating": "again"})
    rated = app.client.post(rate, json={"rating": "got_it"}).json()
    assert (rated["rating"], rated["practice_count"]) == ("got_it", 2)

    assert app.client.delete(f"/v1/interview-questions/{second['id']}").status_code == 204
    one = {"requirement_id": "R1", "question": "How do you use AWS?"}
    app.provider.replies["interview_questions"] = {"questions": [one]}
    again = app.client.post(url)
    assert again.status_code == 200
    kept = next(q for q in again.json()["questions"] if q["id"] == first["id"])
    assert kept["rating"] == "got_it"


def test_answers_come_from_facts_and_notice_changes(app: _App) -> None:
    question = app.questions()["questions"][0]
    draft_url = f"/v1/interview-questions/{question['id']}/draft"
    assert app.client.post(draft_url).status_code == 422
    app.add("I ran on-call", "AWS")
    fact_id = app.add()

    app.provider.replies["star_answer"] = _star(action="I moved 3 services to Kubernetes.")
    result = app.client.post(draft_url).json()
    # The fact about this requirement is sent first, although it is not the newest in general.
    assert result["status"] == "passed" and result["question"]["fact_ids"] == [fact_id]
    assert result["question"]["answer"]["action"] == "I moved 3 services to Kubernetes."
    assert result["question"]["answer"]["result"] == ""

    # A blocked draft is shown, but does not replace the saved answer.
    app.provider.replies["star_answer"] = _star(result="Costs fell by 40%.")
    blocked = app.client.post(draft_url).json()
    assert blocked["status"] == "blocked" and blocked["flags"][0]["kind"] == "number"
    assert blocked["question"]["answer"] == result["question"]["answer"]
    app.provider.replies["star_answer"] = _star(source_ids=[])
    assert app.client.post(draft_url).json()["status"] == "empty"

    def outdated() -> bool:
        prep = app.client.get(f"/v1/jobs/{app.job_id}/interview").json()
        return bool(prep["questions"][0]["answer_outdated"])

    assert not outdated()
    app.client.patch(f"/v1/facts/{fact_id}", json={"text": "I moved 2 services"})
    assert outdated()
    app.client.patch(f"/v1/facts/{fact_id}", json={"text": FACT})
    assert not outdated()
    app.client.delete(f"/v1/facts/{fact_id}")
    assert outdated()


@pytest.mark.skipif(not os.environ.get("TEST_DATABASE_URL"), reason="TEST_DATABASE_URL is not set")
def test_migration_is_reversible_with_rows_postgres() -> None:
    db_url = os.environ["TEST_DATABASE_URL"]
    cfg = _alembic_config(db_url)
    command.upgrade(cfg, "head")
    engine = create_db_engine(db_url)
    user_id = uuid.uuid4()
    try:
        with create_session_factory(engine)() as session:
            session.add(User(id=user_id, name="A", email=f"{user_id}@example.com"))
            session.flush()
            job = JobPosting(user_id=user_id, title="SRE", description="x", requirements=[])
            session.add(job)
            session.flush()
            session.add_all(
                [
                    Fact(user_id=user_id, job_posting_id=job.id, text=FACT),
                    InterviewQuestion(
                        user_id=user_id, job_posting_id=job.id, requirement="K", question="Q?"
                    ),
                ]
            )
            session.commit()
            session.delete(job)
            session.commit()
            [fact] = session.scalars(select(Fact).where(Fact.user_id == user_id))
            assert fact.job_posting_id is None
            query = select(InterviewQuestion).where(InterviewQuestion.user_id == user_id)
            assert session.scalars(query).all() == []

        command.downgrade(cfg, "0009_tailor_runs")
        assert not {"facts", "interview_questions"} & set(inspect(engine).get_table_names())
        command.upgrade(cfg, "head")
        # The models and the migration describe the same tables.
        with engine.connect() as conn:
            diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
        assert not [item for item in map(str, diff) if "facts" in item or "interview" in item]
    finally:
        with engine.begin() as conn:
            conn.execute(text("DELETE FROM users WHERE id = :id"), {"id": user_id})
        engine.dispose()
