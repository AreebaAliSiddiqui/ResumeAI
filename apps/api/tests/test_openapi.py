"""API health endpoint and OpenAPI schema drift tests."""

import json
from pathlib import Path

from fastapi.testclient import TestClient

from resumeai_api.core.config import Settings
from resumeai_api.main import create_app


def _make_app() -> TestClient:
    settings = Settings(environment="local", database_url="sqlite:///:memory:")
    return TestClient(create_app(settings))


def test_healthz_endpoint_returns_ok() -> None:
    client = _make_app()
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "environment": "local"}


def test_exported_openapi_matches_live_app() -> None:
    openapi_path = Path(__file__).resolve().parent.parent / "openapi.json"
    assert openapi_path.is_file(), "Run scripts/export_openapi.py to generate openapi.json"

    exported = json.loads(openapi_path.read_text(encoding="utf-8"))
    live = _make_app().app.openapi()  # type: ignore[attr-defined]
    assert exported == live
