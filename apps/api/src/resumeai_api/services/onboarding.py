"""Guided tour progress, closed tips, the sample resume and the feedback widget."""

import uuid
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from resumeai_api.models.admin import Feedback, OnboardingState
from resumeai_api.schemas.onboarding import (
    FeedbackReceipt,
    OnboardingResponse,
    SendFeedbackRequest,
    TourStatus,
    UpdateOnboardingRequest,
)
from resumeai_api.schemas.resume import CreateResumeRequest, ResumeDocument, ResumeResponse
from resumeai_api.services.resumes import create_resume

DAILY_FEEDBACK_LIMIT = 20
MAX_DISMISSED_TIPS = 50
SAMPLE_TITLE = "Sample resume"

# A made-up person. example.com and 555-01xx numbers belong to nobody.
SAMPLE_RESUME = ResumeDocument.model_validate(
    {
        "basics": {
            "name": "Alex Sample",
            "label": "Product Engineer",
            "email": "alex@example.com",
            "phone": "+1 555 0100",
            "summary": "Engineer with six years of experience in building web products, from the "
            "first customer interviews to running them in production.",
            "location": {"city": "Toronto", "countryCode": "CA"},
        },
        "work": [
            {
                "name": "Northwind Traders",
                "position": "Senior Product Engineer",
                "startDate": "2022-03",
                "highlights": [
                    {"text": "Cut checkout time by 35% by replacing three forms with one page."},
                    {"text": "Led a team of four that moved billing to a new payment provider."},
                    {"text": "Responsible for helping with various dashboards."},
                ],
            },
            {
                "name": "Fabrikam",
                "position": "Software Engineer",
                "startDate": "2019-06",
                "endDate": "2022-02",
                "highlights": [
                    {"text": "Built a reporting API in Python that serves 2 million calls a day."},
                    {"text": "Wrote the tests that brought failed releases from 12% to 3%."},
                ],
            },
        ],
        "education": [
            {
                "institution": "Example University",
                "studyType": "BSc",
                "area": "Computer Science",
                "startDate": "2015",
                "endDate": "2019",
            }
        ],
        "skills": [
            {"name": "Languages", "keywords": ["TypeScript", "Python", "SQL"]},
            {"name": "Tools", "keywords": ["React", "PostgreSQL", "Docker"]},
        ],
    }
)


def _to_response(row: OnboardingState | None) -> OnboardingResponse:
    if row is None:
        return OnboardingResponse(tour_status="not_started", tour_step=0, dismissed_tips=[])
    return OnboardingResponse(
        tour_status=row.tour_status,
        tour_step=row.tour_step,
        dismissed_tips=row.dismissed_tips,
    )


def get_onboarding(session: Session, user_id: uuid.UUID) -> OnboardingResponse:
    return _to_response(
        session.scalar(select(OnboardingState).where(OnboardingState.user_id == user_id))
    )


def _locked_state(session: Session, user_id: uuid.UUID) -> OnboardingState:
    query = select(OnboardingState).where(OnboardingState.user_id == user_id).with_for_update()
    row = session.scalar(query)
    if row is not None:
        return row
    try:
        with session.begin_nested():
            row = OnboardingState(
                user_id=user_id, tour_status="not_started", tour_step=0, dismissed_tips=[]
            )
            session.add(row)
        return row
    except IntegrityError:
        # Another request created it at the same time.
        return session.scalars(query).one()


def update_onboarding(
    session: Session, user_id: uuid.UUID, payload: UpdateOnboardingRequest
) -> OnboardingResponse:
    row = _locked_state(session, user_id)
    tour_status: TourStatus | None = payload.tour_status
    if tour_status is not None:
        row.tour_status = tour_status
    if payload.tour_step is not None:
        row.tour_step = payload.tour_step
    tips = [] if payload.reset_tips else list(row.dismissed_tips)
    if payload.dismiss_tip and payload.dismiss_tip not in tips:
        tips.append(payload.dismiss_tip)
    row.dismissed_tips = tips[-MAX_DISMISSED_TIPS:]
    session.commit()
    return _to_response(row)


def create_sample_resume(session: Session, user_id: uuid.UUID) -> ResumeResponse:
    return create_resume(
        session, user_id, CreateResumeRequest(title=SAMPLE_TITLE, content=SAMPLE_RESUME)
    )


def send_feedback(
    session: Session, user_id: uuid.UUID, payload: SendFeedbackRequest
) -> FeedbackReceipt:
    sent = session.scalar(
        select(func.count(Feedback.id)).where(
            Feedback.user_id == user_id,
            Feedback.created_at > datetime.now(UTC) - timedelta(days=1),
        )
    )
    if (sent or 0) >= DAILY_FEEDBACK_LIMIT:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="You sent a lot of feedback today. Please try again tomorrow.",
        )
    row = Feedback(
        id=uuid.uuid4(),
        user_id=user_id,
        category=payload.category,
        message=payload.message,
        page=payload.page,
    )
    session.add(row)
    session.commit()
    return FeedbackReceipt(id=row.id)
