"""Schemas for the fact bank, Gap Coach bullets and interview prep."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from resumeai_api.schemas.ai import PrivacyReport
from resumeai_api.schemas.bullet import BulletStrength
from resumeai_api.schemas.tailor_run import TruthFlagSchema

FactText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
CheckStatus = Literal["passed", "blocked", "unverified"]
PracticeRating = Literal["again", "almost", "got_it"]


class CreateFactRequest(BaseModel):
    """A fact, with the question and requirement it answers when it came from Gap Coach."""

    text: FactText
    question: str | None = Field(default=None, max_length=500)
    requirement: str | None = Field(default=None, max_length=1000)
    job_posting_id: uuid.UUID | None = None


class UpdateFactRequest(BaseModel):
    text: FactText


class FactResponse(BaseModel):
    id: uuid.UUID
    text: str
    question: str | None
    requirement: str | None
    job_posting_id: uuid.UUID | None
    created_at: datetime
    updated_at: datetime


class FactBulletsRequest(BaseModel):
    """The facts to write bullets from, and the requirement they should meet."""

    fact_ids: list[uuid.UUID] = Field(..., min_length=1, max_length=20)
    job_posting_id: uuid.UUID | None = None
    requirement_id: str | None = Field(default=None, max_length=64)


class FactBulletSchema(BaseModel):
    """A suggested bullet. Only a ``passed`` one may be added to a resume."""

    text: str
    rationale: str
    fact_ids: list[uuid.UUID] = Field(
        ..., description="The facts it was checked against. Store them as factIds of the bullet."
    )
    status: CheckStatus
    flags: list[TruthFlagSchema]
    strength: BulletStrength


class FactBulletsResponse(BaseModel):
    bullets: list[FactBulletSchema]
    privacy: PrivacyReport


class StarAnswer(BaseModel):
    """A part is empty when none of the facts cover it."""

    situation: str = ""
    task: str = ""
    action: str = ""
    result: str = ""


class InterviewQuestionResponse(BaseModel):
    id: uuid.UUID
    requirement: str
    question: str
    answer: StarAnswer | None
    fact_ids: list[uuid.UUID]
    answer_outdated: bool = Field(
        ..., description="A fact behind the answer was edited or deleted since."
    )
    rating: PracticeRating | None
    practice_count: int
    practiced_at: datetime | None


class InterviewPrepResponse(BaseModel):
    job_posting_id: uuid.UUID
    job_title: str
    job_company: str | None
    questions: list[InterviewQuestionResponse]
    requirements_without_questions: int


class DraftAnswerResponse(BaseModel):
    """The question as it is now, and the new draft. Only a ``passed`` draft was saved."""

    question: InterviewQuestionResponse
    status: Literal["passed", "blocked", "unverified", "empty"]
    draft: StarAnswer
    flags: list[TruthFlagSchema]
    privacy: PrivacyReport


class RateQuestionRequest(BaseModel):
    rating: PracticeRating
