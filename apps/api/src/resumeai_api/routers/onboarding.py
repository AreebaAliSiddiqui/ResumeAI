"""Guided tour, tips, sample resume, feedback widget and the announcement banner."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request, status

from resumeai_api.core.auth import get_current_user
from resumeai_api.models.user import User
from resumeai_api.schemas.admin import AnnouncementResponse
from resumeai_api.schemas.onboarding import (
    FeedbackReceipt,
    OnboardingResponse,
    SendFeedbackRequest,
    UpdateOnboardingRequest,
)
from resumeai_api.schemas.resume import ResumeResponse
from resumeai_api.services import admin, onboarding

router = APIRouter(prefix="/v1", tags=["onboarding"])

CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("/onboarding", response_model=OnboardingResponse, summary="Tour progress and tips")
def get_onboarding(request: Request, user: CurrentUser) -> OnboardingResponse:
    with request.app.state.session_factory() as session:
        return onboarding.get_onboarding(session, user.id)


@router.patch("/onboarding", response_model=OnboardingResponse, summary="Save tour progress")
def patch_onboarding(
    payload: UpdateOnboardingRequest, request: Request, user: CurrentUser
) -> OnboardingResponse:
    with request.app.state.session_factory() as session:
        return onboarding.update_onboarding(session, user.id, payload)


@router.post(
    "/onboarding/sample-resume",
    response_model=ResumeResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a made-up resume to try things out with",
)
def post_sample_resume(request: Request, user: CurrentUser) -> ResumeResponse:
    with request.app.state.session_factory() as session:
        return onboarding.create_sample_resume(session, user.id)


@router.post(
    "/feedback",
    response_model=FeedbackReceipt,
    status_code=status.HTTP_201_CREATED,
    summary="Send feedback to the admins",
)
def post_feedback(
    payload: SendFeedbackRequest, request: Request, user: CurrentUser
) -> FeedbackReceipt:
    with request.app.state.session_factory() as session:
        return onboarding.send_feedback(session, user.id, payload)


@router.get(
    "/announcement",
    response_model=AnnouncementResponse | None,
    summary="The current announcement, if there is one. Public.",
)
def get_announcement(request: Request) -> AnnouncementResponse | None:
    with request.app.state.session_factory() as session:
        return admin.get_announcement(session)
