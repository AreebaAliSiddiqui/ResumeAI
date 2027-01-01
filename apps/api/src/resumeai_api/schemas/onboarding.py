"""Schemas for the guided tour, tips and the feedback widget."""

import uuid
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from resumeai_api.schemas.admin import FeedbackCategory

TourStatus = Literal["not_started", "in_progress", "paused", "completed", "skipped"]
TipId = Annotated[str, StringConstraints(pattern=r"^[a-z0-9-]{1,64}$")]


class OnboardingResponse(BaseModel):
    tour_status: TourStatus
    tour_step: int
    dismissed_tips: list[str]


class UpdateOnboardingRequest(BaseModel):
    """Only the fields that are sent are changed."""

    tour_status: TourStatus | None = None
    tour_step: int | None = Field(default=None, ge=0, le=50)
    dismiss_tip: TipId | None = None
    reset_tips: bool = False


class SendFeedbackRequest(BaseModel):
    category: FeedbackCategory
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]
    page: Annotated[str, StringConstraints(max_length=255, pattern=r"^/[^?#]*$")] | None = None


class FeedbackReceipt(BaseModel):
    id: uuid.UUID
