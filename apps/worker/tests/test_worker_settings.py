"""Tests for environment-validated worker configuration."""

import pytest
from pydantic import ValidationError

from resumeai_worker import WorkerSettings


def test_worker_settings_defaults() -> None:
    settings = WorkerSettings()
    assert settings.environment == "local"
    assert settings.log_level == "INFO"
    assert settings.redis_url == "redis://localhost:6379/0"


@pytest.mark.parametrize("env", ["staging", "production"])
def test_worker_settings_requires_redis_url_in_non_local(env: str) -> None:
    with pytest.raises(ValidationError, match="REDIS_URL"):
        WorkerSettings(environment=env, redis_url=None)


@pytest.mark.parametrize("env", ["staging", "production"])
@pytest.mark.parametrize(
    "url",
    [
        "",
        "   ",
        "redis://localhost:6379/0",
        "redis://127.0.0.1:6379/0",
    ],
)
def test_worker_settings_rejects_empty_or_local_redis_in_non_local(env: str, url: str) -> None:
    with pytest.raises(ValidationError, match="REDIS_URL"):
        WorkerSettings(environment=env, redis_url=url)


@pytest.mark.parametrize("env", ["staging", "production"])
def test_worker_settings_accepts_remote_redis_url(env: str) -> None:
    settings = WorkerSettings(
        environment=env,
        redis_url="rediss://default:secret@valkey.internal:6380/0",
    )
    assert settings.environment == env
    assert settings.redis_url == "rediss://default:secret@valkey.internal:6380/0"
