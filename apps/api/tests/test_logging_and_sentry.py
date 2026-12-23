"""Tests for structured JSON logging, request ID propagation, and Sentry PII scrubbing."""

import json
import logging

from fastapi.testclient import TestClient

from resumeai_api.core.config import Settings
from resumeai_api.core.logging import REQUEST_ID_HEADER, JsonLogFormatter, request_id_var
from resumeai_api.core.observability import before_send_scrub, scrub_pii
from resumeai_api.main import create_app


def test_request_id_header_is_propagated_and_logged_as_json() -> None:
    settings = Settings(environment="local", database_url="sqlite:///:memory:")
    client = TestClient(create_app(settings))

    res = client.get("/healthz", headers={REQUEST_ID_HEADER: "req-trace-123"})
    assert res.status_code == 200
    assert res.headers[REQUEST_ID_HEADER] == "req-trace-123"

    formatter = JsonLogFormatter(service="resumeai-api", environment="local")
    token = request_id_var.set("req-trace-123")
    try:
        record = logging.LogRecord(
            name="resumeai_api.test",
            level=logging.INFO,
            pathname=__file__,
            lineno=1,
            msg="hello world",
            args=(),
            exc_info=None,
        )
        parsed = json.loads(formatter.format(record))
    finally:
        request_id_var.reset(token)

    assert parsed["service"] == "resumeai-api"
    assert parsed["request_id"] == "req-trace-123"
    assert parsed["message"] == "hello world"


def test_sentry_pii_scrubbing_removes_emails_phones_tuples_and_resume_text() -> None:
    event = {
        "message": "Error processing alex.mercer@example.com or +1 (415) 555-0199",
        "extra": {
            "resume_text": "Confidential resume content for Alex Mercer",
            "email": "alex.mercer@example.com",
            "breadcrumbs": ("called alex.mercer@example.com",),
            "job_id": "job_42",
        },
        "tags": {"release": "0.1.0"},
    }
    cleaned = before_send_scrub(event, {})
    serialized = json.dumps(cleaned)
    assert "alex.mercer@example.com" not in serialized
    assert "555-0199" not in serialized
    assert "Confidential resume content" not in serialized
    assert cleaned["extra"]["job_id"] == "job_42"
    assert scrub_pii(("a@b.com",)) == ("[REDACTED]",)
