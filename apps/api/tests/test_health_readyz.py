"""Tests for /healthz, /readyz, and /metrics endpoints."""

from typing import Literal

from fastapi.testclient import TestClient

from resumeai_api.core.config import Settings
from resumeai_api.main import create_app


def _make_client(
    *,
    db_ok: bool = True,
    valkey_ok: bool = True,
    r2_state: Literal["ok", "skipped", "error"] = "skipped",
) -> TestClient:
    settings = Settings(environment="local", database_url="sqlite:///:memory:")
    app = create_app(settings)
    app.state.db_check = lambda _engine: db_ok
    app.state.valkey_check = lambda _url: valkey_ok
    app.state.r2_check = lambda _url: r2_state
    return TestClient(app)


def test_healthz_returns_ok_and_records_bounded_prometheus_metrics() -> None:
    client = _make_client()
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "environment": "local"}

    # Unmatched 404 path should collapse to path="unmatched" rather than unbounded cardinality
    assert client.get("/does-not-exist-scan-123").status_code == 404

    metrics_res = client.get("/metrics")
    assert metrics_res.status_code == 200
    assert "resumeai_http_requests_total" in metrics_res.text
    assert 'path="/healthz"' in metrics_res.text
    assert 'path="unmatched"' in metrics_res.text
    assert "/does-not-exist-scan-123" not in metrics_res.text


def test_readyz_returns_200_when_dependencies_healthy() -> None:
    client = _make_client(db_ok=True, valkey_ok=True, r2_state="ok")
    response = client.get("/readyz")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ready",
        "checks": {"database": "ok", "valkey": "ok", "r2": "ok"},
    }


def test_readyz_returns_503_when_database_unreachable() -> None:
    client = _make_client(db_ok=False, valkey_ok=True)
    response = client.get("/readyz")
    assert response.status_code == 503
    assert response.json()["checks"]["database"] == "error"


def test_readyz_returns_503_when_valkey_or_r2_unreachable() -> None:
    client_valkey = _make_client(db_ok=True, valkey_ok=False)
    assert client_valkey.get("/readyz").status_code == 503

    client_r2 = _make_client(db_ok=True, valkey_ok=True, r2_state="error")
    res_r2 = client_r2.get("/readyz")
    assert res_r2.status_code == 503
    assert res_r2.json()["checks"]["r2"] == "error"
