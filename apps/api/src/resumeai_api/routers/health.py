"""Health and readiness routes."""

from fastapi import APIRouter, Request, Response

from resumeai_api.core.config import Settings
from resumeai_api.services.health import (
    HealthStatus,
    ReadinessStatus,
    get_health_status,
    get_readiness_status,
)

router = APIRouter(tags=["health"])


@router.get("/healthz", response_model=HealthStatus, summary="Liveness check")
def healthz(request: Request) -> HealthStatus:
    settings: Settings = request.app.state.settings
    return get_health_status(settings)


@router.get(
    "/readyz",
    response_model=ReadinessStatus,
    summary="Readiness check",
    responses={503: {"model": ReadinessStatus, "description": "Dependency unreachable"}},
)
def readyz(request: Request, response: Response) -> ReadinessStatus:
    settings: Settings = request.app.state.settings
    result = get_readiness_status(
        settings,
        engine=request.app.state.db_engine,
        db_check=request.app.state.db_check,
        valkey_check=request.app.state.valkey_check,
        r2_check=request.app.state.r2_check,
    )
    if result.status != "ready":
        response.status_code = 503
    return result
