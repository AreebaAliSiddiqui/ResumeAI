"""Environment-validated configuration for the ResumeAI API."""

from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

Environment = Literal["local", "staging", "production"]

MIN_AUTH_SECRET_LENGTH = 32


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
    auth_secret: str | None = Field(default=None, description="Signing secret for authentication.")
    better_auth_jwks_url: str | None = Field(
        default=None, description="JWKS URL for verifying Better Auth JWTs."
    )
    cors_origins: str = "http://localhost:3000"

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
