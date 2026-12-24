"""Environment-validated configuration for the ResumeAI API."""

from typing import Literal
from urllib.parse import urlparse

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

Environment = Literal["local", "staging", "production"]

MIN_AUTH_SECRET_LENGTH = 32
LOCAL_REDIS_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})


class Settings(BaseSettings):
    """Typed application settings loaded from environment variables.

    Refuses to initialise when required secrets are missing or weak in
    ``staging`` and ``production`` environments.
    """

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    environment: Environment = "local"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"

    database_url: str = Field(..., min_length=1, description="SQLAlchemy database connection URL.")
    redis_url: str = Field(
        default="redis://localhost:6379/0",
        description="Valkey / Redis connection URL for rate limiting and queues.",
    )
    r2_endpoint_url: str | None = Field(
        default=None, description="Cloudflare R2 S3-compatible endpoint URL."
    )
    r2_bucket_name: str | None = Field(default=None, description="Cloudflare R2 bucket name.")
    r2_region: str = Field(default="auto", description="S3 region for object storage.")
    r2_access_key_id: str | None = Field(default=None, description="Object storage access key.")
    r2_secret_access_key: str | None = Field(default=None, description="Object storage secret.")
    auth_secret: str | None = Field(default=None, description="Signing secret for authentication.")
    better_auth_jwks_url: str | None = Field(
        default=None, description="JWKS URL for verifying Better Auth JWTs."
    )
    cors_origins: str = "http://localhost:3000"
    sentry_dsn: str | None = Field(default=None, description="Sentry DSN for error tracking.")
    release_version: str = Field(default="0.1.0", description="Release tag for observability.")
    rate_limit_requests_per_minute: int = Field(default=120, ge=1)
    max_upload_bytes: int = Field(default=10 * 1024 * 1024, ge=1)
    upload_ttl_hours: int = Field(default=24, ge=1)
    llm_api_base_url: str = Field(default="https://api.openai.com/v1")
    llm_api_key: str | None = Field(default=None)
    llm_model: str = Field(default="gpt-4o-mini")
    llm_timeout_seconds: float = Field(default=60.0, gt=0)

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @model_validator(mode="after")
    def validate_required_secrets(self) -> "Settings":
        if self.environment in ("staging", "production"):
            missing: list[str] = []
            if not self.auth_secret or len(self.auth_secret.strip()) < MIN_AUTH_SECRET_LENGTH:
                missing.append(
                    f"AUTH_SECRET (must be at least {MIN_AUTH_SECRET_LENGTH} characters)"
                )
            if not self.better_auth_jwks_url or not self.better_auth_jwks_url.strip():
                missing.append("BETTER_AUTH_JWKS_URL")
            if self.database_url.strip().lower().startswith("sqlite"):
                missing.append("DATABASE_URL (must be PostgreSQL in staging/production)")
            parsed_redis = urlparse(self.redis_url.strip())
            if not self.redis_url.strip() or parsed_redis.hostname in LOCAL_REDIS_HOSTS:
                missing.append("REDIS_URL (must be non-local Valkey/Redis in staging/production)")
            if "*" in self.cors_origin_list:
                missing.append("CORS_ORIGINS (wildcard '*' is not allowed in staging/production)")
            if missing:
                joined = ", ".join(missing)
                raise ValueError(
                    f"Refusing to start in '{self.environment}' environment. "
                    f"Missing or invalid required settings: {joined}"
                )
        return self


def load_settings() -> Settings:
    """Load and validate application settings from the current environment."""
    return Settings()
