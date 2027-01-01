"""How Quick Tailor jobs use the LLM gateway, and what happens when it fails."""

import io
import json
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any
from unittest.mock import MagicMock

import pytest
from docx import Document
from resumeai_llm.errors import FailureKind, ProviderError
from resumeai_llm.gateway import LlmGateway
from resumeai_llm.providers import ChatRequest, Completion

from resumeai_worker.llm import MAX_RESUME_CHARS
from resumeai_worker.settings import WorkerSettings
from resumeai_worker.tailor import PROVIDERS_BUSY_ERROR, process_next_tailor_job

RESUME = """Jane Doe
jane@example.com | +1 555 010 0199

EXPERIENCE
Engineer at Acme, built Python services with Jane's team"""


class _Provider:
    name = "fake"
    model = "fake-1"

    def __init__(self, reply: str | FailureKind) -> None:
        self.reply = reply
        self.requests: list[ChatRequest] = []

    def complete(self, request: ChatRequest, timeout: float) -> Completion:
        self.requests.append(request)
        if not self.reply.startswith("{"):
            raise ProviderError(self.reply)  # type: ignore[arg-type]
        return Completion(self.reply, 100, 50)


def _reply(text: str) -> str:
    return json.dumps({"resume_text": text, "gaps": ["Kubernetes"]})


def _run(
    provider: _Provider | None, resume: str = RESUME, environment: str = "local", **payload: Any
) -> tuple[list[tuple[str, tuple[Any, ...]]], MagicMock]:
    """Run one job. Returns the SQL statements after the claim, and the storage."""
    document = Document()
    for line in resume.splitlines():
        document.add_paragraph(line)
    buffer = io.BytesIO()
    document.save(buffer)
    storage = MagicMock()
    storage.download_bytes.return_value = buffer.getvalue()
    conn = MagicMock()
    conn.execute.return_value.fetchone.return_value = {
        "id": uuid.uuid4(),
        "user_id": uuid.uuid4(),
        "user_name": "Jane Doe",
        "payload": {
            "object_key": "uploads/raw.docx",
            "original_filename": "cv.docx",
            "job_description": "Python engineer with Kubernetes",
            "queued_at": datetime.now(UTC).isoformat(),
            **payload,
        },
    }
    gateway = LlmGateway([provider] if provider else [], sleep=lambda _seconds: None)
    settings = WorkerSettings(
        environment=environment,
        redis_url="redis://queue.example.com",
        auth_secret="x" * 32,
        app_url="https://app.example.com",
    )
    assert process_next_tailor_job(settings, gateway, conn=conn, storage=storage)
    return [call.args for call in conn.execute.call_args_list[1:]], storage


def test_personal_data_is_hidden_and_the_result_reports_it() -> None:
    provider = _Provider(_reply("[PERSON_1]\n[EMAIL_1] | [PHONE_1]\n**Python** engineer"))
    statements, _ = _run(provider)

    sent = str(provider.requests[0])
    assert "Jane" not in sent and "example.com" not in sent and "555" not in sent

    result = statements[-1][1][0].obj
    assert result["tailored_text"] == (
        "Jane Doe\njane@example.com | +1 555 010 0199\nPython engineer"
    )
    assert result["gaps"] == ["Kubernetes"]
    # "Jane Doe" and "Jane".
    assert result["privacy"]["redactions"] == {"person": 2, "email": 1, "phone": 1}
    assert result["privacy"]["provider"] == "fake"
    assert "[PERSON_1]" in result["privacy"]["sent_text"]
    assert "Jane" not in result["privacy"]["sent_text"]

    [call] = [params for sql, params in statements if "INSERT INTO llm_calls" in sql]
    assert call[3:8] == ("quick_tailor", "v2", "fake", "fake-1", "ok")
    assert call[9:] == (100, 50)


def test_the_job_says_which_language_to_write() -> None:
    for payload, name in (({"language": "es"}, "Spanish"), ({}, "The language of the resume")):
        provider = _Provider(_reply("[PERSON_1]\n[EMAIL_1] | [PHONE_1]"))
        _run(provider, **payload)
        assert f"<language>{name}</language>" in str(provider.requests[0])


def test_busy_providers_put_the_job_back_in_the_queue() -> None:
    statements, storage = _run(_Provider("rate_limited"))
    sql, (run_after, result, _job_id) = statements[-1]
    assert "status = 'queued'" in sql
    assert timedelta(seconds=30) < run_after - datetime.now(UTC) < timedelta(minutes=31)
    assert result.obj["stage"] == "waiting"
    storage.upload_bytes.assert_not_called()


def test_job_fails_after_waiting_for_hours() -> None:
    queued_at = (datetime.now(UTC) - timedelta(hours=6)).isoformat()
    statements, _ = _run(_Provider("server_error"), queued_at=queued_at)
    sql, params = statements[-1]
    assert "status = 'failed'" in sql
    # The failed run is given back to the user.
    assert "runs = usage.runs - 1" in sql
    assert params[0] == PROVIDERS_BUSY_ERROR


@pytest.mark.parametrize(
    ("reply", "message"),
    [
        ("auth", "did not return a usable resume"),
        ("truncated", "cut off"),
        ("{}", "did not return a usable resume"),
        (_reply("\u0000 \n"), "did not return a usable resume"),
    ],
)
def test_lasting_failures_have_clear_messages(reply: str, message: str) -> None:
    statements, storage = _run(_Provider(reply))
    assert "status = 'failed'" in statements[-1][0]
    assert message in statements[-1][1][0]
    storage.upload_bytes.assert_not_called()


def test_long_resumes_and_missing_keys_send_nothing() -> None:
    provider = _Provider(_reply("unused"))
    statements, _ = _run(provider, resume="word " * (MAX_RESUME_CHARS // 5 + 1))
    assert "too long" in statements[-1][1][0]
    assert provider.requests == []

    statements, _ = _run(None, environment="production")
    assert "temporarily unavailable" in statements[-1][1][0]

    statements, _ = _run(None)
    result = statements[-1][1][0].obj
    assert result["tailored_text"].startswith("LOCAL PREVIEW")
    assert result["privacy"] is None
