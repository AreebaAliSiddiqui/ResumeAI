"""Health and liveness routes."""

from fastapi import APIRouter, Request

from resumeai_api.core.config import Settings
from resumeai_api.services.health import HealthStatus, get_health_status

router = APIRouter(tags=["health"])


@router.get("/healthz", response_model=HealthStatus, summary="Liveness check")
def healthz(request: Request) -> HealthStatus:
    settings: Settings = request.app.state.settings
    return get_health_status(settings)
