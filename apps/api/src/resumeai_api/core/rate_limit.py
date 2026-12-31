"""Valkey/Redis-backed rate limiting per user and per IP."""

import ipaddress
import time
from collections import defaultdict
from dataclasses import dataclass
from typing import Protocol

import anyio
from fastapi import Response
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp

DEFAULT_TRUSTED_PROXY_CIDRS = (
    "127.0.0.1/32",
    "::1/128",
    "10.0.0.0/8",
    "172.16.0.0/12",
    "192.168.0.0/16",
)

_ATOMIC_INCR_EXPIRE_LUA = """
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
local ttl = redis.call('TTL', KEYS[1])
if ttl < 0 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
  ttl = tonumber(ARGV[1])
end
return {current, ttl}
"""

# The key may have expired in the meantime. A plain DECR would then create one that never expires.
_GIVE_BACK_LUA = """
if tonumber(redis.call('GET', KEYS[1]) or '0') > 0 then
  redis.call('DECR', KEYS[1])
end
return 0
"""


class RateLimitStore(Protocol):
    """Abstract sliding/fixed-window counter store."""

    def increment(self, key: str, window_seconds: int) -> tuple[int, int]:
        """Increment key count and return (current_count, ttl_seconds)."""
        ...

    def give_back(self, key: str) -> None:
        """Undo one increment. The window still ends at the same time."""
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

    def give_back(self, key: str) -> None:
        count, expires_at = self._buckets.get(key, (0, 0.0))
        if count > 0:
            self._buckets[key] = (count - 1, expires_at)


class RedisRateLimitStore:
    """Valkey / Redis fixed-window rate limiter using an atomic Lua script."""

    def __init__(self, redis_url: str) -> None:
        import redis

        self._client = redis.Redis.from_url(redis_url, decode_responses=True, socket_timeout=1.0)
        self._script = self._client.register_script(_ATOMIC_INCR_EXPIRE_LUA)
        self._give_back = self._client.register_script(_GIVE_BACK_LUA)

    def increment(self, key: str, window_seconds: int) -> tuple[int, int]:
        result = self._script(keys=[key], args=[window_seconds])
        count = int(result[0])
        ttl = int(result[1])
        return count, max(1, ttl)

    def give_back(self, key: str) -> None:
        self._give_back(keys=[key])


@dataclass(frozen=True)
class RateLimitConfig:
    """Rate limiting parameters."""

    limit: int = 120
    window_seconds: int = 60
    trusted_proxy_cidrs: tuple[str, ...] = DEFAULT_TRUSTED_PROXY_CIDRS


def _is_trusted_proxy(
    ip_str: str,
    networks: tuple[ipaddress.IPv4Network | ipaddress.IPv6Network, ...],
) -> bool:
    try:
        addr = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    return any(addr in net for net in networks)


def _extract_client_ip(
    request: Request,
    trusted_networks: tuple[ipaddress.IPv4Network | ipaddress.IPv6Network, ...],
) -> str:
    peer_ip = request.client.host if request.client else "unknown"
    if not _is_trusted_proxy(peer_ip, trusted_networks):
        return peer_ip

    caddy_ip = request.headers.get("X-Client-IP", "").strip()
    if caddy_ip:
        return caddy_ip

    forwarded = request.headers.get("X-Forwarded-For", "").strip()
    if forwarded:
        hops = [hop.strip() for hop in forwarded.split(",") if hop.strip()]
        for hop in reversed(hops):
            if not _is_trusted_proxy(hop, trusted_networks):
                return hop
        if hops:
            return hops[-1]

    return peer_ip


_DEFAULT_TRUSTED_NETWORKS = tuple(
    ipaddress.ip_network(cidr) for cidr in DEFAULT_TRUSTED_PROXY_CIDRS
)


def get_client_ip(request: Request) -> str:
    """The address of the visitor, also behind our own proxies."""
    return _extract_client_ip(request, _DEFAULT_TRUSTED_NETWORKS)


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Enforces per-user and per-IP rate limits, returning 429 with Retry-After."""

    EXEMPT_PATHS = frozenset({"/healthz", "/readyz", "/metrics"})

    def __init__(self, app: ASGIApp, store: RateLimitStore, config: RateLimitConfig) -> None:
        super().__init__(app)
        self._store = store
        self._config = config
        self._trusted_networks = tuple(
            ipaddress.ip_network(cidr, strict=False) for cidr in config.trusted_proxy_cidrs
        )

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        if request.url.path in self.EXEMPT_PATHS:
            return await call_next(request)

        user_id = getattr(request.state, "user_id", None)
        if user_id:
            subject = f"rl:user:{user_id}"
        else:
            subject = f"rl:ip:{_extract_client_ip(request, self._trusted_networks)}"

        count, retry_after = await anyio.to_thread.run_sync(
            self._store.increment, subject, self._config.window_seconds
        )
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
