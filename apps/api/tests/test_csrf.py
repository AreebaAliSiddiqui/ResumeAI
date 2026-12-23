"""Tests for CSRF protection on cookie-authenticated requests."""

from fastapi.testclient import TestClient

from resumeai_api.core.config import Settings
from resumeai_api.core.csrf import CSRF_COOKIE_NAME, CSRF_HEADER_NAME
from resumeai_api.main import create_app


def _make_csrf_client() -> TestClient:
    settings = Settings(environment="local", database_url="sqlite:///:memory:")
    app = create_app(settings)

    @app.post("/v1/test-mutate")
    def mutate() -> dict[str, bool]:
        return {"mutated": True}

    return TestClient(app)


def test_cookie_authenticated_mutation_requires_matching_csrf_token() -> None:
    client = _make_csrf_client()
    client.cookies.set("better-auth.session_token", "sess_123")

    missing = client.post("/v1/test-mutate")
    assert missing.status_code == 403

    mismatch = client.post(
        "/v1/test-mutate",
        headers={CSRF_HEADER_NAME: "wrong"},
    )
    assert mismatch.status_code == 403

    client.cookies.set(CSRF_COOKIE_NAME, "valid-csrf-token")
    valid = client.post(
        "/v1/test-mutate",
        headers={CSRF_HEADER_NAME: "valid-csrf-token"},
    )
    assert valid.status_code == 200
    assert valid.json() == {"mutated": True}


def test_bearer_authenticated_mutation_is_exempt_from_csrf() -> None:
    client = _make_csrf_client()
    client.cookies.set("better-auth.session_token", "sess_123")

    res = client.post(
        "/v1/test-mutate",
        headers={"Authorization": "Bearer jwt-token"},
    )
    assert res.status_code == 200
