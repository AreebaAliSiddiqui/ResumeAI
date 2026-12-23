"""Tests for worker structured logging, Sentry PII scrubbing, and health/readiness."""

import json
import logging

from resumeai_worker.health import get_worker_health, get_worker_readiness
from resumeai_worker.logging import WorkerJsonFormatter, request_id_var
from resumeai_worker.observability import before_send_scrub
from resumeai_worker.settings import WorkerSettings


def test_worker_json_logging_includes_request_id() -> None:
    formatter = WorkerJsonFormatter(environment="local")
    token = request_id_var.set("req-worker-99")
    try:
        record = logging.LogRecord(
            name="resumeai_worker.test",
            level=logging.INFO,
            pathname=__file__,
            lineno=1,
            msg="job started",
            args=(),
            exc_info=None,
        )
        parsed = json.loads(formatter.format(record))
    finally:
        request_id_var.reset(token)

    assert parsed["service"] == "resumeai-worker"
    assert parsed["request_id"] == "req-worker-99"
    assert parsed["message"] == "job started"


def test_worker_sentry_scrubs_pii() -> None:
    cleaned = before_send_scrub(
        {"message": "Failed for user@example.com", "extra": {"resume_text": "secret cv"}}, {}
    )
    assert "user@example.com" not in json.dumps(cleaned)
    assert "secret cv" not in json.dumps(cleaned)


def test_worker_health_and_readiness() -> None:
    settings = WorkerSettings(environment="local")
    assert get_worker_health(settings).status == "ok"
    assert get_worker_readiness(settings, valkey_check=lambda _u: True).status == "ready"
    assert get_worker_readiness(settings, valkey_check=lambda _u: False).status == "not_ready"
