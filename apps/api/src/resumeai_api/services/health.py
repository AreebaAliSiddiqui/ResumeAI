"""Health and readiness check services."""

import urllib.error
import urllib.request
from collections.abc import Callable
from typing import Literal
from urllib.parse import urlparse

import redis
from pydantic import BaseModel
from sqlalchemy import Engine, text

from resumeai_api.core.config import Settings


class HealthStatus(BaseModel):
    """Response payload for the API liveness endpoint."""

    status: str
    environment: str


class ReadinessChecks(BaseModel):
    """Dependency check statuses for /readyz."""

    database: Literal["ok", "error"]
    valkey: Literal["ok", "error"]
    r2: Literal["ok", "skipped", "error"]


class ReadinessStatus(BaseModel):
    """Response payload for the API readiness endpoint."""

    status: Literal["ready", "not_ready"]
    checks: ReadinessChecks


def get_health_status(settings: Settings) -> HealthStatus:
    """Return the service liveness status."""
    return HealthStatus(status="ok", environment=settings.environment)


def check_database_engine(engine: Engine) -> bool:
    """Verify database connectivity on the shared SQLAlchemy engine."""
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


def check_valkey(redis_url: str) -> bool:
    """Verify Valkey/Redis connectivity with PING."""
    try:
        client = redis.Redis.from_url(redis_url, socket_timeout=1.0)
        try:
            return bool(client.ping())
        finally:
            client.close()
    except Exception:
        return False


def check_r2_endpoint(r2_endpoint_url: str | None) -> Literal["ok", "skipped", "error"]:
    """Verify R2 endpoint reachability when configured (4xx auth response counts as reachable)."""
    if not r2_endpoint_url or not r2_endpoint_url.strip():
        return "skipped"
    parsed = urlparse(r2_endpoint_url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return "error"
    req = urllib.request.Request(r2_endpoint_url.strip(), method="HEAD")
    try:
        with urllib.request.urlopen(req, timeout=2.0) as resp:
            return "ok" if resp.status < 500 else "error"
    except urllib.error.HTTPError as exc:
        return "ok" if exc.code < 500 else "error"
    except Exception:
        return "error"


def get_readiness_status(
    settings: Settings,
    *,
    engine: Engine,
    db_check: Callable[[Engine], bool] = check_database_engine,
    valkey_check: Callable[[str], bool] = check_valkey,
    r2_check: Callable[[str | None], Literal["ok", "skipped", "error"]] = check_r2_endpoint,
) -> ReadinessStatus:
    """Evaluate database, Valkey, and R2 readiness."""
    db_ok = db_check(engine)
    valkey_ok = valkey_check(settings.redis_url)
    r2_state = r2_check(settings.r2_endpoint_url)

    all_ok = db_ok and valkey_ok and r2_state != "error"
    return ReadinessStatus(
        status="ready" if all_ok else "not_ready",
        checks=ReadinessChecks(
            database="ok" if db_ok else "error",
            valkey="ok" if valkey_ok else "error",
            r2=r2_state,
        ),
    )
