"""AI usage endpoint."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request

from resumeai_api.core.auth import get_current_user
from resumeai_api.models.user import User
from resumeai_api.schemas.ai import AiUsageResponse
from resumeai_api.services.ai_usage import get_ai_usage

router = APIRouter(prefix="/v1/ai", tags=["ai"])


@router.get("/usage", response_model=AiUsageResponse, summary="AI runs used and left today")
def read_ai_usage(
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> AiUsageResponse:
    with request.app.state.session_factory() as session:
        return get_ai_usage(session, user.id, request.app.state.settings.ai_daily_run_limit)
