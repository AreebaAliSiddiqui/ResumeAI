"""Tests for /healthz (liveness) and /readyz (readiness) endpoints."""

from fastapi.testclient import TestClient

from resumeai_api.core.config import Settings
from resumeai_api.main import create_app


def _make_client(*, db_ok: bool = True, valkey_ok: bool = True) -> TestClient:
    settings = Settings(environment="local", database_url="sqlite:///:memory:")
    app = create_app(settings)
    app.state.db_check = lambda _url: db_ok
    app.state.valkey_check = lambda _url: valkey_ok
    return TestClient(app)


def test_healthz_returns_ok() -> None:
    client = _make_client()
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "environment": "local"}


def test_readyz_returns_200_when_dependencies_healthy() -> None:
    client = _make_client(db_ok=True, valkey_ok=True)
    response = client.get("/readyz")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ready",
        "checks": {"database": "ok", "valkey": "ok", "r2": "skipped"},
    }


def test_readyz_returns_503_when_database_unreachable() -> None:
    client = _make_client(db_ok=False, valkey_ok=True)
    response = client.get("/readyz")
    assert response.status_code == 503
    assert response.json() == {
        "status": "not_ready",
        "checks": {"database": "error", "valkey": "ok", "r2": "skipped"},
    }


def test_readyz_returns_503_when_valkey_unreachable() -> None:
    client = _make_client(db_ok=True, valkey_ok=False)
    response = client.get("/readyz")
    assert response.status_code == 503
    assert response.json() == {
        "status": "not_ready",
        "checks": {"database": "ok", "valkey": "error", "r2": "skipped"},
    }
