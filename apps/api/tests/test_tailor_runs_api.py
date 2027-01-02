"""API tests for Tailor Runs: ownership 404s, decisions, revisions, Save atomicity."""

from __future__ import annotations

import copy
import json
import uuid
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from resumeai_llm.gateway import LlmGateway
from resumeai_llm.providers import ChatRequest, Completion
from sqlalchemy import select
from sqlalchemy.orm import Session

from resumeai_api.core.auth import get_current_user
from resumeai_api.core.config import Settings
from resumeai_api.main import create_app
from resumeai_api.models import JobPosting, Resume, ResumeVersion, TailorRun, User
from resumeai_api.schemas.tailor_run import SaveTailorRunRequest
from resumeai_api.services.tailor_runs import save_tailor_run


class _StaticProvider:
    name = "test"
    model = "static-1"

    def __init__(self, reply: dict[str, object]) -> None:
        self._reply = reply

    def complete(self, request: ChatRequest, timeout: float) -> Completion:
        return Completion(json.dumps(self._reply))


def _make_client(tmp_path: Path) -> tuple[TestClient, object, User, User]:
    db_url = f"sqlite:///{(tmp_path / 'tailor_runs_api.db').as_posix()}"
    api_root = Path(__file__).resolve().parent.parent
    cfg = Config(str(api_root / "alembic.ini"))
    cfg.set_main_option("script_location", str(api_root / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(cfg, "head")

    settings = Settings(environment="local", database_url=db_url, ai_daily_run_limit=20)
    app = create_app(settings)

    user_a = User(id=uuid.uuid4(), name="Alice", email="alice@example.com")
    user_b = User(id=uuid.uuid4(), name="Bob", email="bob@example.com")
    with app.state.session_factory() as session:
        session.add_all([user_a, user_b])
        session.commit()

    active = {"user": user_a}

    def _override_user() -> User:
        return active["user"]

    app.dependency_overrides[get_current_user] = _override_user
    client = TestClient(app)
    client._active = active  # type: ignore[attr-defined]
    return client, app.state.session_factory, user_a, user_b


def _as(client: TestClient, user: User) -> None:
    client._active["user"] = user  # type: ignore[attr-defined]


def _seed_resume_and_job(
    session_factory: object, owner_email: str = "alice@example.com"
) -> tuple[uuid.UUID, uuid.UUID, dict[str, object]]:
    content: dict[str, object] = {
        "basics": {"name": "Alice", "summary": "Backend engineer building Python APIs."},
        "work": [
            {
                "id": "w1",
                "name": "Acme",
                "position": "Software Engineer",
                "startDate": "2021-01",
                "endDate": "2024-06",
                "highlights": [
                    {"id": "b1", "text": "Cut checkout latency by 35% using Redis caching."},
                    {"id": "b2", "text": "Built REST APIs in Python and PostgreSQL."},
                ],
            }
        ],
        "skills": [{"id": "s1", "name": "Backend", "keywords": ["Python", "PostgreSQL", "Redis"]}],
    }
    with session_factory() as session:  # type: ignore[operator]
        owner = session.execute(select(User).where(User.email == owner_email)).scalar_one()
        resume = Resume(user_id=owner.id, title="Main Resume", content=copy.deepcopy(content))
        job = JobPosting(
            user_id=owner.id,
            title="Backend Engineer",
            description="Python, PostgreSQL, Kubernetes",
            requirements=[{"id": "r1", "text": "Kubernetes", "priority": "must"}],
        )
        session.add_all([resume, job])
        session.commit()
        return resume.id, job.id, content


def _seed_completed_run(
    session_factory: object,
    resume_id: uuid.UUID,
    job_id: uuid.UUID,
    proposals: list[dict[str, object]],
    *,
    status: str = "completed",
    owner_email: str = "alice@example.com",
) -> uuid.UUID:
    with session_factory() as session:  # type: ignore[operator]
        owner = session.execute(select(User).where(User.email == owner_email)).scalar_one()
        resume = session.get(Resume, resume_id)
        assert resume is not None
        run = TailorRun(
            user_id=owner.id,
            resume_id=resume_id,
            job_posting_id=job_id,
            status=status,
            resume_snapshot=copy.deepcopy(resume.content),
            proposals=proposals,
            decision_history=[],
            revision=2,
        )
        session.add(run)
        session.commit()
        return run.id


def _clean_proposal(
    target_id: str = "b1",
    original: str = "Cut checkout latency by 35% using Redis caching.",
    proposed: str = "Reduced checkout latency by 35 percent using Redis caching.",
    *,
    decision: str = "pending",
    semantic_status: str = "passed",
    flags: list[dict[str, object]] | None = None,
    rules_ran: bool = True,
) -> dict[str, object]:
    return {
        "target_id": target_id,
        "section": "work",
        "entry_id": "w1",
        "entry_label": "Acme — Software Engineer",
        "source_ids": [target_id],
        "original_text": original,
        "proposed_text": proposed,
        "edited_text": None,
        "rationale": "Stronger verb.",
        "decision": decision,
        "rules_ran": rules_ran,
        "flags": flags or [],
        "semantic_status": semantic_status,
        "semantic_error": None,
    }


def test_every_tailor_run_route_returns_404_for_other_user(tmp_path: Path) -> None:
    client, sf, user_a, user_b = _make_client(tmp_path)
    resume_id, job_id, _ = _seed_resume_and_job(sf)
    run_id = _seed_completed_run(sf, resume_id, job_id, [_clean_proposal()], status="failed")

    _as(client, user_b)
    assert client.get("/v1/tailor/runs").json() == []
    assert client.get(f"/v1/tailor/runs/{run_id}").status_code == 404
    assert client.get(f"/v1/tailor/runs/{run_id}/privacy").status_code == 404
    assert client.post(f"/v1/tailor/runs/{run_id}/retry").status_code == 404
    assert (
        client.post(
            f"/v1/tailor/runs/{run_id}/decisions",
            json={"revision": 2, "action": "accept", "target_id": "b1"},
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/v1/tailor/runs/{run_id}/semantic-check",
            json={"revision": 2, "target_id": "b1"},
        ).status_code
        == 404
    )
    assert client.post(f"/v1/tailor/runs/{run_id}/save", json={"revision": 2}).status_code == 404
    assert client.get(f"/v1/tailor/runs/{run_id}/events").status_code == 404
    assert (
        client.post(
            "/v1/tailor/runs",
            json={"resume_id": str(resume_id), "job_posting_id": str(job_id)},
        ).status_code
        == 404
    )

    _as(client, user_a)
    assert client.get(f"/v1/tailor/runs/{run_id}").status_code == 200


def test_stale_revision_refused_and_reject_all_matches_snapshot(tmp_path: Path) -> None:
    client, sf, _user_a, _user_b = _make_client(tmp_path)
    resume_id, job_id, original_content = _seed_resume_and_job(sf)
    run_id = _seed_completed_run(sf, resume_id, job_id, [_clean_proposal()])

    stale = client.post(
        f"/v1/tailor/runs/{run_id}/decisions",
        json={"revision": 1, "action": "accept", "target_id": "b1"},
    )
    assert stale.status_code == 409

    acc = client.post(
        f"/v1/tailor/runs/{run_id}/decisions",
        json={"revision": 2, "action": "accept_all"},
    )
    assert acc.status_code == 200
    rev = acc.json()["revision"]

    rej = client.post(
        f"/v1/tailor/runs/{run_id}/decisions",
        json={"revision": rev, "action": "reject_all"},
    )
    assert rej.status_code == 200
    rev = rej.json()["revision"]
    assert rej.json()["resume_snapshot"] == original_content

    saved = client.post(f"/v1/tailor/runs/{run_id}/save", json={"revision": rev})
    assert saved.status_code == 200
    saved_id = uuid.UUID(saved.json()["saved_resume_id"])

    with sf() as session:  # type: ignore[operator]
        saved_resume = session.get(Resume, saved_id)
        orig_resume = session.get(Resume, resume_id)
        assert saved_resume is not None
        assert orig_resume is not None
        assert saved_resume.content == original_content
        assert orig_resume.content == original_content


def test_save_refused_for_pending_flagged_and_unverified(tmp_path: Path) -> None:
    client, sf, _user_a, _user_b = _make_client(tmp_path)
    resume_id, job_id, _ = _seed_resume_and_job(sf)

    run_pending = _seed_completed_run(sf, resume_id, job_id, [_clean_proposal(decision="pending")])
    r1 = client.post(f"/v1/tailor/runs/{run_pending}/save", json={"revision": 2})
    assert r1.status_code == 409
    assert "b1" in r1.json()["detail"]["pending_target_ids"]

    flagged = _clean_proposal(
        decision="pending",
        flags=[
            {
                "kind": "tech",
                "value": "Kubernetes",
                "reason": "Not in source.",
                "source": "rule",
                "confirmed": False,
            }
        ],
    )
    run_flagged = _seed_completed_run(sf, resume_id, job_id, [flagged])
    acc_all = client.post(
        f"/v1/tailor/runs/{run_flagged}/decisions",
        json={"revision": 2, "action": "accept_all"},
    )
    assert acc_all.status_code == 200
    assert acc_all.json()["proposals"][0]["flags"][0]["confirmed"] is False
    r2 = client.post(
        f"/v1/tailor/runs/{run_flagged}/save",
        json={"revision": acc_all.json()["revision"]},
    )
    assert r2.status_code == 409
    assert "b1" in r2.json()["detail"]["unconfirmed_flag_target_ids"]

    unv = _clean_proposal(decision="accepted", semantic_status="unverified")
    run_unv = _seed_completed_run(sf, resume_id, job_id, [unv])
    confirm = client.post(
        f"/v1/tailor/runs/{run_unv}/decisions",
        json={"revision": 2, "action": "confirm_flags", "target_id": "b1"},
    )
    assert confirm.status_code == 409
    r3 = client.post(f"/v1/tailor/runs/{run_unv}/save", json={"revision": 2})
    assert r3.status_code == 409
    assert "b1" in r3.json()["detail"]["unverified_target_ids"]


def test_injected_failure_mid_save_rolls_back_everything(tmp_path: Path) -> None:
    _client, sf, user_a, _user_b = _make_client(tmp_path)
    resume_id, job_id, _ = _seed_resume_and_job(sf)
    run_id = _seed_completed_run(sf, resume_id, job_id, [_clean_proposal(decision="accepted")])

    def _boom(_session: Session, _resume: Resume) -> None:
        raise RuntimeError("injected mid-save failure")

    with (
        sf() as session,  # type: ignore[operator]
        pytest.raises(RuntimeError, match="injected mid-save failure"),
    ):
        save_tailor_run(
            session,
            user_a.id,
            run_id,
            SaveTailorRunRequest(revision=2),
            after_resume_insert=_boom,
        )

    with sf() as session:  # type: ignore[operator]
        resumes = session.execute(select(Resume)).scalars().all()
        versions = session.execute(select(ResumeVersion)).scalars().all()
        run = session.get(TailorRun, run_id)
        assert len(resumes) == 1
        assert len(versions) == 0
        assert run is not None and run.saved_resume_id is None


def test_a_resume_tailored_in_another_language_gets_its_headings(tmp_path: Path) -> None:
    client, sf, _user_a, _user_b = _make_client(tmp_path)
    resume_id, job_id, _ = _seed_resume_and_job(sf)
    for decision, locale in (("accepted", "de"), ("rejected", None)):
        run_id = _seed_completed_run(sf, resume_id, job_id, [_clean_proposal(decision=decision)])
        with sf() as session:  # type: ignore[operator]
            run = session.get(TailorRun, run_id)
            assert run is not None
            assert run.language == "auto"
            run.language = "de"
            session.commit()
        saved = client.post(f"/v1/tailor/runs/{run_id}/save", json={"revision": 2})
        assert saved.status_code == 200, saved.text
        with sf() as session:  # type: ignore[operator]
            resume = session.get(Resume, uuid.UUID(saved.json()["saved_resume_id"]))
            assert resume is not None
            # Nothing was translated in the second one, so its headings stay as they were.
            assert (resume.content.get("meta") or {}).get("locale") == locale


def test_repeated_save_returns_same_resume_and_edit_reruns_checks(tmp_path: Path) -> None:
    client, sf, _user_a, _user_b = _make_client(tmp_path)
    client.app.state.llm_gateway = LlmGateway([_StaticProvider({"flags": []})])  # type: ignore[attr-defined]
    resume_id, job_id, _ = _seed_resume_and_job(sf)
    prop = _clean_proposal(
        decision="accepted",
        flags=[
            {
                "kind": "tech",
                "value": "Kubernetes",
                "reason": "Unsupported.",
                "source": "rule",
                "confirmed": True,
            }
        ],
    )
    run_id = _seed_completed_run(sf, resume_id, job_id, [prop])

    edited = client.post(
        f"/v1/tailor/runs/{run_id}/decisions",
        json={
            "revision": 2,
            "action": "edit",
            "target_id": "b1",
            "edited_text": "Cut checkout latency by 35% using Redis caching and AWS.",
        },
    )
    assert edited.status_code == 200
    data = edited.json()
    assert data["proposals"][0]["decision"] == "edited"
    assert any(
        f["kind"] == "tech" and f["value"].lower() == "aws" and f["confirmed"] is False
        for f in data["proposals"][0]["flags"]
    )

    conf = client.post(
        f"/v1/tailor/runs/{run_id}/decisions",
        json={"revision": data["revision"], "action": "confirm_flags", "target_id": "b1"},
    )
    assert conf.status_code == 200
    rev = conf.json()["revision"]

    s1 = client.post(f"/v1/tailor/runs/{run_id}/save", json={"revision": rev})
    assert s1.status_code == 200
    s2 = client.post(f"/v1/tailor/runs/{run_id}/save", json={"revision": rev})
    assert s2.status_code == 200
    assert s1.json()["saved_resume_id"] == s2.json()["saved_resume_id"]
    assert s2.json()["already_saved"] is True


def test_create_list_privacy_retry_undo_semantic_and_sse_events(tmp_path: Path) -> None:
    client, sf, _user_a, _user_b = _make_client(tmp_path)
    client.app.state.llm_gateway = LlmGateway([_StaticProvider({"flags": []})])  # type: ignore[attr-defined]
    resume_id, job_id, _ = _seed_resume_and_job(sf)

    # Create queues a tailor run with a stable snapshot.
    created = client.post(
        "/v1/tailor/runs",
        json={
            "resume_id": str(resume_id),
            "job_posting_id": str(job_id),
            "tone": "concise",
            "length": "shorter",
        },
    )
    assert created.status_code == 202
    created_id = created.json()["id"]
    assert created.json()["status"] == "queued"

    # List returns the created run, and privacy returns a dict.
    listed = client.get("/v1/tailor/runs")
    assert listed.status_code == 200
    assert any(r["id"] == created_id for r in listed.json())
    assert client.get(f"/v1/tailor/runs/{created_id}/privacy").status_code == 200

    # Retrying a non-failed run returns 409.
    assert client.post(f"/v1/tailor/runs/{created_id}/retry").status_code == 409

    # Completed run: SSE streams progress event and closes cleanly.
    done_id = _seed_completed_run(
        sf,
        resume_id,
        job_id,
        [_clean_proposal(decision="pending", semantic_status="unverified")],
        status="completed",
    )
    with client.stream("GET", f"/v1/tailor/runs/{done_id}/events") as stream:
        assert stream.status_code == 200
        body = "".join(stream.iter_text())
    assert "event: progress" in body
    assert '"status":"completed"' in body

    # Retry semantic check clears unverified status.
    retried_sem = client.post(
        f"/v1/tailor/runs/{done_id}/semantic-check",
        json={"revision": 2, "target_id": "b1"},
    )
    assert retried_sem.status_code == 200
    assert retried_sem.json()["proposals"][0]["semantic_status"] == "passed"
    rev = retried_sem.json()["revision"]

    # Accept then undo restores pending state.
    acc = client.post(
        f"/v1/tailor/runs/{done_id}/decisions",
        json={"revision": rev, "action": "accept", "target_id": "b1"},
    )
    assert acc.status_code == 200
    assert acc.json()["proposals"][0]["decision"] == "accepted"

    undone = client.post(
        f"/v1/tailor/runs/{done_id}/decisions",
        json={"revision": acc.json()["revision"], "action": "undo"},
    )
    assert undone.status_code == 200
    assert undone.json()["proposals"][0]["decision"] == "pending"

    # Reject a failed run then retry succeeds.
    failed_id = _seed_completed_run(sf, resume_id, job_id, [], status="failed")
    requeued = client.post(f"/v1/tailor/runs/{failed_id}/retry")
    assert requeued.status_code == 202
    assert requeued.json()["status"] == "queued"


def test_edit_then_accept_restores_proposed_flags_and_blocks_non_completed_save(
    tmp_path: Path,
) -> None:
    client, sf, _user_a, _user_b = _make_client(tmp_path)
    client.app.state.llm_gateway = LlmGateway([_StaticProvider({"flags": []})])  # type: ignore[attr-defined]
    resume_id, job_id, _ = _seed_resume_and_job(sf)

    # Non-completed runs (queued, processing, failed) refuse Save/decisions/semantic-check with 409.
    for bad_status in ("queued", "processing", "failed"):
        rid = _seed_completed_run(sf, resume_id, job_id, [_clean_proposal()], status=bad_status)
        assert client.post(f"/v1/tailor/runs/{rid}/save", json={"revision": 2}).status_code == 409
        assert (
            client.post(
                f"/v1/tailor/runs/{rid}/decisions",
                json={"revision": 2, "action": "accept", "target_id": "b1"},
            ).status_code
            == 409
        )
        assert (
            client.post(
                f"/v1/tailor/runs/{rid}/semantic-check",
                json={"revision": 2, "target_id": "b1"},
            ).status_code
            == 409
        )

    # Flagged AI proposal -> Edit to clean text -> Accept must restore original flag!
    flagged_prop = _clean_proposal(
        proposed="Cut checkout latency by 90% as CTO using Kafka.",
        decision="pending",
        flags=[
            {
                "kind": "tech",
                "value": "Kafka",
                "reason": "Not in source.",
                "source": "rule",
                "confirmed": False,
            }
        ],
    )
    run_id = _seed_completed_run(sf, resume_id, job_id, [flagged_prop])

    # Null byte in edit is rejected cleanly with 422.
    null_res = client.post(
        f"/v1/tailor/runs/{run_id}/decisions",
        json={"revision": 2, "action": "edit", "target_id": "b1", "edited_text": "hi\x00there"},
    )
    assert null_res.status_code == 422

    # Clean edit produces 0 flags.
    edited = client.post(
        f"/v1/tailor/runs/{run_id}/decisions",
        json={
            "revision": 2,
            "action": "edit",
            "target_id": "b1",
            "edited_text": "Cut checkout latency by 35% using Redis caching.",
        },
    )
    assert edited.status_code == 200
    assert edited.json()["proposals"][0]["flags"] == []

    # Switching back to Accept restores the original AI proposal's unconfirmed Kafka flag.
    accepted = client.post(
        f"/v1/tailor/runs/{run_id}/decisions",
        json={"revision": edited.json()["revision"], "action": "accept", "target_id": "b1"},
    )
    assert accepted.status_code == 200
    assert any(
        f["value"] == "Kafka" and f["confirmed"] is False
        for f in accepted.json()["proposals"][0]["flags"]
    )
    assert (
        client.post(
            f"/v1/tailor/runs/{run_id}/save",
            json={"revision": accepted.json()["revision"]},
        ).status_code
        == 409
    )
