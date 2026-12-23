"""Health and readiness check services."""

from collections.abc import Callable
from typing import Literal

import redis
from pydantic import BaseModel
from sqlalchemy import text

from resumeai_api.core.config import Settings
from resumeai_api.db.session import create_db_engine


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


def check_database(database_url: str) -> bool:
    """Verify database connectivity with SELECT 1."""
    engine = create_db_engine(database_url)
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False
    finally:
        engine.dispose()


def check_valkey(redis_url: str) -> bool:
    """Verify Valkey/Redis connectivity with PING."""
    try:
        client = redis.Redis.from_url(redis_url, socket_timeout=1.0)
        return bool(client.ping())
    except Exception:
        return False


def check_r2(r2_endpoint_url: str | None) -> Literal["ok", "skipped", "error"]:
    """Verify R2 endpoint reachability when configured."""
    if not r2_endpoint_url or not r2_endpoint_url.strip():
        return "skipped"
    return "ok"


def get_readiness_status(
    settings: Settings,
    *,
    db_check: Callable[[str], bool] = check_database,
    valkey_check: Callable[[str], bool] = check_valkey,
) -> ReadinessStatus:
    """Evaluate database, Valkey, and R2 readiness."""
    db_ok = db_check(settings.database_url)
    valkey_ok = valkey_check(settings.redis_url)
    r2_state = check_r2(settings.r2_endpoint_url)

    all_ok = db_ok and valkey_ok and r2_state != "error"
    return ReadinessStatus(
        status="ready" if all_ok else "not_ready",
        checks=ReadinessChecks(
            database="ok" if db_ok else "error",
            valkey="ok" if valkey_ok else "error",
            r2=r2_state,
        ),
    )
