"""Environment configuration for the ResumeAI worker service."""

from typing import Literal
from urllib.parse import urlparse

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

LOCAL_REDIS_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})


class WorkerSettings(BaseSettings):
    """Typed worker configuration loaded from environment variables.

    Refuses to start in ``staging`` or ``production`` when ``REDIS_URL`` is
    missing, empty, or points to localhost.
    """

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    environment: Literal["local", "staging", "production"] = "local"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"
    redis_url: str | None = None
    database_url: str | None = None
    r2_endpoint_url: str | None = None
    r2_region: str = "auto"
    r2_bucket_name: str | None = None
    r2_access_key_id: str | None = None
    r2_secret_access_key: str | None = None
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: str | None = None
    email_from: str = "noreply@tailor.example.com"
    sentry_dsn: str | None = None
    release_version: str = "0.1.0"
    health_port: int = 8001
    export_poll_seconds: float = 5.0
    tailor_poll_seconds: float = 2.0
    resume_export_poll_seconds: float = 1.0
    gotenberg_url: str = "http://localhost:3000"
    render_timeout_seconds: float = 60.0
    export_retention_days: int = 30
    upload_retention_hours: int = 24
    deleted_resume_retention_days: int = Field(default=30, ge=1)
    llm_api_base_url: str = "https://api.openai.com/v1"
    llm_api_key: str | None = None
    llm_model: str = "gpt-4o-mini"
    llm_timeout_seconds: float = 90.0
    max_upload_bytes: int = 10 * 1024 * 1024

    @model_validator(mode="after")
    def validate_required_settings(self) -> "WorkerSettings":
        if self.environment == "local":
            if self.redis_url is None:
                self.redis_url = "redis://localhost:6379/0"
            return self

        if not self.redis_url or not self.redis_url.strip():
            raise ValueError(
                f"Refusing to start worker in '{self.environment}' environment. "
                "Missing required setting: REDIS_URL"
            )
        parsed = urlparse(self.redis_url.strip())
        if parsed.hostname in LOCAL_REDIS_HOSTS:
            raise ValueError(
                f"Refusing to start worker in '{self.environment}' environment. "
                "REDIS_URL must not point to localhost."
            )
        return self
