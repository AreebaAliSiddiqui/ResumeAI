"""Tests for environment-validated API configuration."""

import pytest
from pydantic import ValidationError

from resumeai_api.core.config import Settings


def test_local_settings_accept_sqlite_without_auth_secrets() -> None:
    settings = Settings(environment="local", database_url="sqlite:///:memory:")
    assert settings.environment == "local"
    assert settings.cors_origin_list == ["http://localhost:3000"]


def test_missing_database_url_fails_fast() -> None:
    with pytest.raises(ValidationError, match="database_url"):
        Settings(environment="local", database_url="")


@pytest.mark.parametrize("env", ["staging", "production"])
def test_non_local_environment_refuses_missing_secrets(env: str) -> None:
    with pytest.raises(ValidationError, match="AUTH_SECRET") as exc_info:
        Settings(
            environment=env,
            database_url="postgresql+psycopg://user:pass@db:5432/resumeai",
            auth_secret=None,
            better_auth_jwks_url=None,
        )
    message = str(exc_info.value)
    assert "AUTH_SECRET" in message
    assert "BETTER_AUTH_JWKS_URL" in message


@pytest.mark.parametrize("env", ["staging", "production"])
def test_non_local_environment_rejects_short_auth_secret_and_sqlite(env: str) -> None:
    with pytest.raises(ValidationError) as exc_info:
        Settings(
            environment=env,
            database_url="  SQLITE:///local.db  ",
            auth_secret="too-short",
            better_auth_jwks_url="https://app.example.com/api/auth/jwks",
            cors_origins="*",
        )
    message = str(exc_info.value)
    assert "AUTH_SECRET" in message
    assert "DATABASE_URL" in message
    assert "CORS_ORIGINS" in message


@pytest.mark.parametrize("env", ["staging", "production"])
def test_non_local_environment_accepts_complete_valid_config(env: str) -> None:
    settings = Settings(
        environment=env,
        database_url="postgresql+psycopg://user:pass@db:5432/resumeai",
        redis_url="rediss://valkey.internal:6379/0",
        auth_secret="a" * 32,
        better_auth_jwks_url="https://app.example.com/api/auth/jwks",
        cors_origins="https://app.example.com, https://admin.example.com",
    )
    assert settings.environment == env
    assert settings.cors_origin_list == [
        "https://app.example.com",
        "https://admin.example.com",
    ]
