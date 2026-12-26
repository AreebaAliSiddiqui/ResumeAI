"""Daily AI limits, and resume import through the LLM gateway."""

import json
import uuid
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from resumeai_llm.errors import ProviderError
from resumeai_llm.gateway import LlmGateway
from resumeai_llm.providers import ChatRequest, Completion
from sqlalchemy import select

from resumeai_api.models.ai_usage import AiUsageDay, LlmCall
from resumeai_api.models.job import JobRecord
from resumeai_api.models.user import User
from resumeai_api.services.ai_usage import refund_ai_run, require_ai_run, reserve_ai_run
from resumeai_api.services.tailor import QUICK_TAILOR_JOB_TYPE
from test_resumes_api import _build_app
from test_uploads_and_tailor import _setup

RESUME = "Grace Hopper\ngrace@example.com\n\nEXPERIENCE\nEngineer at Acme\n- Built compilers"
REPLY = {
    "basics": {"name": "[PERSON_1]", "email": "[EMAIL_1]"},
    "work": [{"name": "Acme", "position": "Engineer", "highlights": [{"text": "Built compilers"}]}],
    "education": [],
    "skills": [],
    "projects": [],
    "certificates": [],
    "languages": [],
    "volunteer": [],
    "confidence": [
        {"field": "basics.name", "score": 1.4},
        {"field": "work.0.startDate", "score": 0.2},
    ],
}


class _Provider:
    name = "fake"
    model = "fake-1"

    def __init__(self, reply: dict[str, Any] | None) -> None:
        self.reply = reply
        self.requests: list[ChatRequest] = []

    def complete(self, request: ChatRequest, timeout: float) -> Completion:
        self.requests.append(request)
        if self.reply is None:
            raise ProviderError("auth")
        return Completion(json.dumps(self.reply), 10, 20)


def _app(tmp_path: Path, provider: _Provider, limit: int = 10) -> tuple[TestClient, Any]:
    client, _, _ = _build_app(tmp_path)
    state = client.app.state  # type: ignore[attr-defined]
    state.settings.gemini_api_key = "test-key"
    state.settings.ai_daily_run_limit = limit
    state.llm_gateway = LlmGateway([provider], sleep=lambda _seconds: None)
    return client, state.session_factory


def _import(client: TestClient) -> Any:
    response = client.post("/v1/resumes/import/text", json={"text": RESUME})
    assert response.status_code == 200, response.text
    return response.json()


def test_import_hides_personal_data_and_restores_it(tmp_path: Path) -> None:
    provider = _Provider(REPLY)
    client, session_factory = _app(tmp_path, provider)
    body = _import(client)

    sent = str(provider.requests[0])
    assert "Grace" not in sent and "Hopper" not in sent and "grace@" not in sent
    # The model is not asked for the ids that the app generates.
    assert '"id"' not in json.dumps(provider.requests[0].schema)

    assert body["used_llm"] is True
    assert body["content"]["basics"]["name"] == "Grace Hopper"
    assert body["content"]["basics"]["email"] == "grace@example.com"
    assert body["content"]["work"][0]["highlights"][0]["id"]
    assert body["confidence"] == {"basics.name": 1.0, "work.0.startDate": 0.2}
    assert body["low_confidence_fields"] == ["work.0.startDate"]
    assert body["privacy"]["redactions"] == {"person": 1, "email": 1}
    assert "[PERSON_1]" in body["privacy"]["sent_text"]

    assert client.get("/v1/ai/usage").json()["used"] == 1
    with session_factory() as session:
        [call] = session.scalars(select(LlmCall)).all()
        assert (call.task, call.status, call.input_tokens) == ("resume_import", "ok", 10)


def test_failed_import_falls_back_and_is_not_counted(tmp_path: Path) -> None:
    client, session_factory = _app(tmp_path, _Provider(None))
    body = _import(client)
    assert body["used_llm"] is False
    assert body["privacy"] is None
    assert body["content"]["basics"]["email"] == "grace@example.com"
    assert "LLM structuring was unavailable" in " ".join(body["warnings"])
    assert client.get("/v1/ai/usage").json()["used"] == 0
    with session_factory() as session:
        assert session.scalar(select(LlmCall.status)) == "auth"


def test_import_works_without_ai_when_the_limit_is_reached(tmp_path: Path) -> None:
    provider = _Provider(REPLY)
    client, _ = _app(tmp_path, provider, limit=1)
    assert _import(client)["used_llm"] is True
    body = _import(client)
    assert body["used_llm"] is False
    assert "used all AI runs for today" in " ".join(body["warnings"])
    assert len(provider.requests) == 1


def test_usage_counts_up_to_the_limit_and_resets_at_midnight_utc(tmp_path: Path) -> None:
    client, _, _ = _build_app(tmp_path)
    session_factory = client.app.state.session_factory  # type: ignore[attr-defined]
    usage = client.get("/v1/ai/usage").json()
    assert (usage["limit"], usage["used"], usage["remaining"]) == (10, 0, 10)
    tomorrow = datetime.now(UTC).date() + timedelta(days=1)
    assert datetime.fromisoformat(usage["resets_at"]) == datetime.combine(
        tomorrow, time.min, tzinfo=UTC
    )

    with session_factory() as session:
        user_id = session.scalar(select(User.id).where(User.email == "alice@example.com"))
        # Yesterday's runs do not count.
        session.add(AiUsageDay(user_id=user_id, day=date(2020, 1, 1), runs=2))
        today = reserve_ai_run(session, user_id, 2)
        assert today is not None
        assert reserve_ai_run(session, user_id, 2) == today
        with pytest.raises(HTTPException) as error:
            require_ai_run(session, user_id, 2)
        assert error.value.status_code == 429
        assert 0 < int((error.value.headers or {})["Retry-After"]) <= 86_400
        refund_ai_run(session, user_id, today)
        assert reserve_ai_run(session, user_id, 2) == today


def test_quick_tailor_limit_waiting_state_and_privacy_report() -> None:
    client, storage, session_factory, user, other = _setup()
    client.app.state.settings.ai_daily_run_limit = 1  # type: ignore[attr-defined]
    headers = {"Authorization": f"Bearer {user.id}"}
    key = f"uploads/{user.id}/{uuid.uuid4()}.pdf"
    storage.objects[key] = b"%PDF-1.4 resume"
    file_id = client.post(
        "/v1/uploads/confirm",
        json={"object_key": key, "original_filename": "cv.pdf", "content_type": "application/pdf"},
        headers=headers,
    ).json()["id"]
    payload = {"file_id": file_id, "job_description": "Python engineer wanted for our team"}
    created = client.post("/v1/tailor/jobs", json=payload, headers=headers)
    assert created.status_code == 202, created.text
    job_id = created.json()["id"]
    url = f"/v1/tailor/jobs/{job_id}"

    refused = client.post("/v1/tailor/jobs", json=payload, headers=headers)
    assert refused.status_code == 429
    assert "all 1 AI runs" in refused.json()["detail"]
    assert int(refused.headers["Retry-After"]) > 0
    with session_factory() as session:
        assert len(session.scalars(select(JobRecord)).all()) == 1

    def change(**fields: Any) -> dict[str, Any]:
        with session_factory() as session:
            job = session.get_one(JobRecord, uuid.UUID(job_id))
            assert job.job_type == QUICK_TAILOR_JOB_TYPE
            assert job.payload and job.payload["quota_day"] and job.payload["queued_at"]
            for name, value in fields.items():
                setattr(job, name, value)
            session.commit()
        body: dict[str, Any] = client.get(url, headers=headers).json()
        return body

    later = datetime.now(UTC) + timedelta(minutes=5)
    waiting = change(run_after=later, result={"stage": "waiting", "progress": 60})
    assert waiting["stage"] == "waiting"
    assert waiting["run_after"]

    # A failed job needs a new run, and none is left.
    change(status="failed", error_message="No")
    assert client.post(f"{url}/retry", headers=headers).status_code == 429
    assert client.get(f"{url}/privacy", headers=headers).status_code == 404

    report = {"redactions": {"email": 1}, "provider": "p", "model": "m", "sent_text": "[EMAIL_1]"}
    done = change(
        status="done", result={"tailored_text": "Text", "gaps": ["Go"], "privacy": report}
    )
    assert done["gaps"] == ["Go"]
    assert done["redactions"] == {"email": 1}
    assert done["run_after"] is None
    # The text that was sent is only loaded when the user asks for it.
    assert "[EMAIL_1]" not in json.dumps(done)
    assert client.get(f"{url}/privacy", headers=headers).json() == report
    stranger = {"Authorization": f"Bearer {other.id}"}
    assert client.get(f"{url}/privacy", headers=stranger).status_code == 404
