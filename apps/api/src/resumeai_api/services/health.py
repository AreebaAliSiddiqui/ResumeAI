"""Health check service."""

from pydantic import BaseModel

from resumeai_api.core.config import Settings


class HealthStatus(BaseModel):
    """Response payload for the API liveness endpoint."""

    status: str
    environment: str


def get_health_status(settings: Settings) -> HealthStatus:
    """Return the service liveness status."""
    return HealthStatus(status="ok", environment=settings.environment)
