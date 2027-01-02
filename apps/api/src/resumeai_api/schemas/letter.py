"""Schemas for cover letters and recruiter messages."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field
from resumeai_llm.languages import Language

from resumeai_api.schemas.ai import PrivacyReport
from resumeai_api.schemas.tailor_run import TruthFlagSchema

LetterKind = Literal["cover_letter", "linkedin", "email"]
LetterTone = Literal["professional", "friendly", "confident"]
LetterLength = Literal["short", "medium", "long"]


class WriteLetterRequest(BaseModel):
    """Write a letter, replacing the saved one of the same kind."""

    kind: LetterKind
    resume_id: uuid.UUID
    tone: LetterTone = "professional"
    length: LetterLength = Field(default="medium", description="Only used for cover letters.")
    language: Language = "en"


class UpdateLetterRequest(BaseModel):
    subject: str = Field(default="", max_length=1000)
    body: str = Field(
        ...,
        max_length=20_000,
        description="One paragraph per line with inline HTML in a cover letter, else plain text.",
    )


class LetterExportRequest(BaseModel):
    format: Literal["pdf", "docx"]


class LetterResponse(BaseModel):
    """A letter may only be exported or copied while its status is ``passed``."""

    id: uuid.UUID
    kind: LetterKind
    resume_id: uuid.UUID | None = Field(..., description="Empty once the resume is deleted.")
    tone: LetterTone
    length: LetterLength
    language: Language
    subject: str
    body: str
    status: Literal["passed", "blocked", "unverified"] = Field(
        ..., description="Unverified until checked, and again after a change of text or resume."
    )
    flags: list[TruthFlagSchema]
    character_limit: int | None
    updated_at: datetime


class WriteLetterResponse(BaseModel):
    letter: LetterResponse
    privacy: PrivacyReport


class LetterResume(BaseModel):
    id: uuid.UUID
    title: str
    tailored: bool = Field(..., description="Saved from a tailor run for this job.")


class JobLettersResponse(BaseModel):
    job_posting_id: uuid.UUID
    job_title: str
    job_company: str | None
    letters: list[LetterResponse]
    resumes: list[LetterResume] = Field(..., description="Tailored for this job first.")
    subject_limit: int
