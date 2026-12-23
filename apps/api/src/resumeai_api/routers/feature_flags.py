"""Feature flag read routes."""

import uuid

from fastapi import APIRouter, Request
from pydantic import BaseModel

from resumeai_api.services.feature_flags import is_enabled

router = APIRouter(prefix="/v1/feature-flags", tags=["feature-flags"])


class FeatureFlagStatus(BaseModel):
    """Evaluated feature flag state."""

    key: str
    enabled: bool


@router.get("/{flag_key}", response_model=FeatureFlagStatus, summary="Evaluate feature flag")
def get_feature_flag(
    flag_key: str,
    request: Request,
    user_id: uuid.UUID | None = None,
) -> FeatureFlagStatus:
    session_factory = request.app.state.session_factory
    with session_factory() as session:
        enabled = is_enabled(session, flag_key, user_id=user_id)
    return FeatureFlagStatus(key=flag_key, enabled=enabled)
