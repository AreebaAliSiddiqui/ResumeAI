"""Liveness (/healthz) and readiness (/readyz) checks for ResumeAI Worker."""

from collections.abc import Callable
from typing import Literal

import redis
from pydantic import BaseModel

from resumeai_worker.settings import WorkerSettings


class WorkerHealthStatus(BaseModel):
    status: Literal["ok"]
    environment: str


class WorkerReadinessStatus(BaseModel):
    status: Literal["ready", "not_ready"]
    valkey: Literal["ok", "error"]


def check_valkey(redis_url: str) -> bool:
    """Ping Valkey/Redis to verify queue connectivity."""
    try:
        client = redis.Redis.from_url(redis_url, socket_timeout=1.0)
        return bool(client.ping())
    except Exception:
        return False


def get_worker_health(settings: WorkerSettings) -> WorkerHealthStatus:
    return WorkerHealthStatus(status="ok", environment=settings.environment)


def get_worker_readiness(
    settings: WorkerSettings,
    *,
    valkey_check: Callable[[str], bool] = check_valkey,
) -> WorkerReadinessStatus:
    url = settings.redis_url or ""
    ok = bool(url) and valkey_check(url)
    return WorkerReadinessStatus(
        status="ready" if ok else "not_ready",
        valkey="ok" if ok else "error",
    )
