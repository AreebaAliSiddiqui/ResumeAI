"""Tests for Valkey/Redis rate limiting middleware."""

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from resumeai_api.core.rate_limit import (
    InMemoryRateLimitStore,
    RateLimitConfig,
    RateLimitMiddleware,
)


class _WindowResettingStore(InMemoryRateLimitStore):
    def reset(self) -> None:
        self._buckets.clear()


def _make_rate_limited_app(limit: int = 2) -> tuple[TestClient, _WindowResettingStore]:
    app = FastAPI()
    store = _WindowResettingStore()

    app.add_middleware(RateLimitMiddleware, store=store, config=RateLimitConfig(limit=limit))

    @app.middleware("http")
    async def attach_user(request: Request, call_next: object) -> object:
        user_id = request.headers.get("X-Test-User")
        if user_id:
            request.state.user_id = user_id
        return await call_next(request)  # type: ignore[operator]

    @app.get("/v1/ping")
    def ping() -> dict[str, bool]:
        return {"ok": True}

    @app.get("/healthz")
    def healthz() -> dict[str, bool]:
        return {"ok": True}

    @app.get("/metrics")
    def metrics() -> dict[str, bool]:
        return {"ok": True}

    return TestClient(app), store


def test_rate_limit_returns_429_with_retry_after_and_recovers() -> None:
    client, store = _make_rate_limited_app(limit=2)

    assert client.get("/v1/ping").status_code == 200
    assert client.get("/v1/ping").status_code == 200

    blocked = client.get("/v1/ping")
    assert blocked.status_code == 429
    assert int(blocked.headers["Retry-After"]) >= 1

    store.reset()
    assert client.get("/v1/ping").status_code == 200


def test_rate_limit_isolates_per_user_and_forwarded_ip_and_exempts_probes() -> None:
    client, _ = _make_rate_limited_app(limit=1)

    assert client.get("/v1/ping", headers={"X-Test-User": "user-a"}).status_code == 200
    assert client.get("/v1/ping", headers={"X-Test-User": "user-a"}).status_code == 429
    assert client.get("/v1/ping", headers={"X-Test-User": "user-b"}).status_code == 200

    assert client.get("/v1/ping", headers={"X-Forwarded-For": "198.51.100.10"}).status_code == 200
    assert client.get("/v1/ping", headers={"X-Forwarded-For": "198.51.100.10"}).status_code == 429
    assert client.get("/v1/ping", headers={"X-Forwarded-For": "198.51.100.11"}).status_code == 200

    assert client.get("/healthz").status_code == 200
    assert client.get("/metrics").status_code == 200
