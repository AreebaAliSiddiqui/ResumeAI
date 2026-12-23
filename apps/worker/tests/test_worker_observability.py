"""Tests for worker structured logging, Sentry PII scrubbing, and HTTP /healthz & /readyz."""

import json
import logging
import threading
import urllib.error
import urllib.request
from pathlib import Path

from resumeai_worker.__main__ import main as worker_main
from resumeai_worker.health import (
    check_database,
    check_r2_endpoint,
    check_valkey,
    create_health_http_server,
    get_worker_health,
    get_worker_readiness,
)
from resumeai_worker.logging import WorkerJsonFormatter, configure_worker_logging, request_id_var
from resumeai_worker.observability import before_send_scrub, init_worker_sentry, scrub_pii
from resumeai_worker.settings import WorkerSettings


def test_worker_json_logging_includes_request_id() -> None:
    configure_worker_logging(level="INFO", environment="local")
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
    assert init_worker_sentry(WorkerSettings(environment="local", sentry_dsn=None)) is False
    cleaned = before_send_scrub(
        {
            "message": "Failed for user@example.com (+1-415-555-0199)",
            "extra": {"resume_text": "secret cv", "items": ["a@b.com"], "tup": ("c@d.com",)},
        },
        {},
    )
    serialized = json.dumps(cleaned)
    assert "user@example.com" not in serialized
    assert "555-0199" not in serialized
    assert "secret cv" not in serialized
    assert scrub_pii(123) == 123


def test_worker_dependency_check_helpers(tmp_path: Path) -> None:
    assert check_database(None) == "skipped"
    sqlite_file = tmp_path / "worker_check.db"
    assert check_database(f"sqlite:///{sqlite_file.as_posix()}") == "ok"
    assert check_database("postgresql://invalid:5432/nope") == "error"

    assert check_r2_endpoint(None) == "skipped"
    assert check_r2_endpoint("not-a-url") == "error"
    assert check_valkey("redis://127.0.0.1:1/0") is False


def test_worker_entrypoint_starts_and_stops_cleanly(monkeypatch: object) -> None:
    monkeypatch.setenv("HEALTH_PORT", "0")  # type: ignore[attr-defined]
    stop = threading.Event()
    stop.set()
    worker_main(stop_event=stop)


def test_worker_health_and_readiness_http_endpoints() -> None:
    settings = WorkerSettings(environment="local", database_url="sqlite:///:memory:")
    assert get_worker_health(settings).status == "ok"
    ready = get_worker_readiness(settings, valkey_check=lambda _u: True, db_check=lambda _d: "ok")
    assert ready.status == "ready"
    not_ready = get_worker_readiness(
        settings, valkey_check=lambda _u: True, db_check=lambda _d: "error"
    )
    assert not_ready.status == "not_ready"

    server = create_health_http_server(
        settings,
        host="127.0.0.1",
        port=0,
        valkey_check=lambda _u: True,
        db_check=lambda _d: "ok",
    )
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        port = server.server_address[1]
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/healthz", timeout=2) as resp:
            assert resp.status == 200
            assert json.loads(resp.read())["status"] == "ok"

        with urllib.request.urlopen(f"http://127.0.0.1:{port}/readyz", timeout=2) as resp:
            assert resp.status == 200
            assert json.loads(resp.read())["status"] == "ready"

        try:
            urllib.request.urlopen(f"http://127.0.0.1:{port}/unknown", timeout=2)
        except urllib.error.HTTPError as exc:
            assert exc.code == 404
    finally:
        server.shutdown()
        server.server_close()

    unhealthy_server = create_health_http_server(
        settings,
        host="127.0.0.1",
        port=0,
        valkey_check=lambda _u: False,
        db_check=lambda _d: "ok",
    )
    thread2 = threading.Thread(target=unhealthy_server.serve_forever, daemon=True)
    thread2.start()
    try:
        port2 = unhealthy_server.server_address[1]
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{port2}/readyz", timeout=2)
            raise AssertionError("Expected HTTP 503")
        except urllib.error.HTTPError as exc:
            assert exc.code == 503
    finally:
        unhealthy_server.shutdown()
        unhealthy_server.server_close()
