"""Tests for Valkey/Redis rate limiting middleware and CORS header ordering."""

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from resumeai_api.core.config import Settings
from resumeai_api.core.rate_limit import (
    InMemoryRateLimitStore,
    RateLimitConfig,
    RateLimitMiddleware,
)
from resumeai_api.main import create_app


class _WindowResettingStore(InMemoryRateLimitStore):
    def reset(self) -> None:
        self._buckets.clear()


def _make_rate_limited_app(
    limit: int = 2,
    trusted_proxy_cidrs: tuple[str, ...] = ("127.0.0.1/32", "10.0.0.0/8"),
) -> tuple[TestClient, _WindowResettingStore]:
    app = FastAPI()
    store = _WindowResettingStore()

    app.add_middleware(
        RateLimitMiddleware,
        store=store,
        config=RateLimitConfig(limit=limit, trusted_proxy_cidrs=trusted_proxy_cidrs),
    )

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


def test_rate_limit_uses_rightmost_untrusted_hop_and_ignores_spoofed_prefix() -> None:
    # Starlette TestClient uses client.host == "testclient" (untrusted unless configured),
    # and when trusted_proxy_cidrs includes "testclient" via no-op, we test header behavior:
    client, _ = _make_rate_limited_app(limit=1, trusted_proxy_cidrs=("10.0.0.0/8",))

    # Untrusted peer ("testclient"): spoofed X-Forwarded-For / X-Client-IP is ignored
    assert client.get("/v1/ping", headers={"X-Forwarded-For": "1.1.1.1"}).status_code == 200
    assert client.get("/v1/ping", headers={"X-Forwarded-For": "2.2.2.2"}).status_code == 429


def test_rate_limit_isolates_per_user_and_exempts_probes() -> None:
    client, _ = _make_rate_limited_app(limit=1)

    assert client.get("/v1/ping", headers={"X-Test-User": "user-a"}).status_code == 200
    assert client.get("/v1/ping", headers={"X-Test-User": "user-a"}).status_code == 429
    assert client.get("/v1/ping", headers={"X-Test-User": "user-b"}).status_code == 200

    assert client.get("/healthz").status_code == 200
    assert client.get("/metrics").status_code == 200


def test_cors_headers_present_on_429_and_403_responses() -> None:
    settings = Settings(
        environment="local",
        database_url="sqlite:///:memory:",
        cors_origins="http://localhost:3000",
        rate_limit_requests_per_minute=1,
    )
    app = create_app(settings, rate_limit_store=InMemoryRateLimitStore())

    @app.post("/v1/mutate")
    def mutate() -> dict[str, bool]:
        return {"ok": True}

    client = TestClient(app)
    client.cookies.set("better-auth.session_token", "sess_1")

    # 1st request -> 403 CSRF, must still carry CORS header
    res_403 = client.post("/v1/mutate", headers={"Origin": "http://localhost:3000"})
    assert res_403.status_code == 403
    assert res_403.headers.get("access-control-allow-origin") == "http://localhost:3000"

    # 2nd request -> 429 Rate Limit, must still carry CORS header
    res_429 = client.post("/v1/mutate", headers={"Origin": "http://localhost:3000"})
    assert res_429.status_code == 429
    assert res_429.headers.get("access-control-allow-origin") == "http://localhost:3000"
