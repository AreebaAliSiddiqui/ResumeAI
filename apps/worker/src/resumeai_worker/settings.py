"""Environment configuration for the ResumeAI worker service."""

from typing import Literal
from urllib.parse import urlparse

from pydantic import model_validator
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
