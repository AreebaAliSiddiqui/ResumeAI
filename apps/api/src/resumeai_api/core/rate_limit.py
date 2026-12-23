"""Valkey/Redis-backed rate limiting per user and per IP."""

import time
from collections import defaultdict
from dataclasses import dataclass
from typing import Protocol

from fastapi import Response
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp


class RateLimitStore(Protocol):
    """Abstract sliding/fixed-window counter store."""

    def increment(self, key: str, window_seconds: int) -> tuple[int, int]:
        """Increment key count and return (current_count, ttl_seconds)."""
        ...


class InMemoryRateLimitStore:
    """Local fallback store for unit tests and local dev."""

    def __init__(self) -> None:
        self._buckets: dict[str, tuple[int, float]] = defaultdict(lambda: (0, 0.0))

    def increment(self, key: str, window_seconds: int) -> tuple[int, int]:
        now = time.monotonic()
        count, expires_at = self._buckets[key]
        if now >= expires_at:
            expires_at = now + window_seconds
            count = 1
        else:
            count += 1
        self._buckets[key] = (count, expires_at)
        ttl = max(1, int(expires_at - now) + 1)
        return count, ttl


class RedisRateLimitStore:
    """Valkey / Redis fixed-window rate limiter using INCR + EXPIRE."""

    def __init__(self, redis_url: str) -> None:
        import redis

        self._client = redis.Redis.from_url(redis_url, decode_responses=True, socket_timeout=1.0)

    def increment(self, key: str, window_seconds: int) -> tuple[int, int]:
        pipe = self._client.pipeline()
        pipe.incr(key)
        pipe.ttl(key)
        count_raw, ttl_raw = pipe.execute()
        count = int(count_raw)
        ttl = int(ttl_raw)
        if ttl < 0:
            self._client.expire(key, window_seconds)
            ttl = window_seconds
        return count, max(1, ttl)


@dataclass(frozen=True)
class RateLimitConfig:
    """Rate limiting parameters."""

    limit: int = 120
    window_seconds: int = 60


def _extract_client_ip(request: Request) -> str:
    forwarded = request.headers.get("X-Forwarded-For", "").strip()
    if forwarded:
        first_hop = forwarded.split(",")[0].strip()
        if first_hop:
            return first_hop
    real_ip = request.headers.get("X-Real-IP", "").strip()
    if real_ip:
        return real_ip
    return request.client.host if request.client else "unknown"


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Enforces per-user and per-IP rate limits, returning 429 with Retry-After."""

    EXEMPT_PATHS = frozenset({"/healthz", "/readyz", "/metrics"})

    def __init__(self, app: ASGIApp, store: RateLimitStore, config: RateLimitConfig) -> None:
        super().__init__(app)
        self._store = store
        self._config = config

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        if request.url.path in self.EXEMPT_PATHS:
            return await call_next(request)

        user_id = getattr(request.state, "user_id", None)
        subject = f"rl:user:{user_id}" if user_id else f"rl:ip:{_extract_client_ip(request)}"

        count, retry_after = self._store.increment(subject, self._config.window_seconds)
        if count > self._config.limit:
            return JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded. Please retry later."},
                headers={"Retry-After": str(retry_after)},
            )

        response = await call_next(request)
        response.headers["X-RateLimit-Limit"] = str(self._config.limit)
        response.headers["X-RateLimit-Remaining"] = str(max(0, self._config.limit - count))
        return response
