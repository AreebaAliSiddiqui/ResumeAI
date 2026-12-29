"""Pydantic schemas for job import, job library, and Match Radar."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from resumeai_api.schemas.ai import PrivacyReport

RequirementPriority = Literal["must_have", "nice_to_have"]
RequirementStatus = Literal["met", "partial", "missing"]


class JobRequirementItem(BaseModel):
    """Single extracted must-have or nice-to-have requirement from a job description."""

    id: str = Field(..., min_length=1, max_length=64)
    text: str = Field(..., min_length=1, max_length=1000)
    priority: RequirementPriority = "must_have"
    keywords: list[str] = Field(default_factory=list)


class FetchJobUrlRequest(BaseModel):
    """Request to fetch and clean a job posting URL server-side without saving yet."""

    url: str = Field(..., min_length=1, max_length=2048)


class FetchJobUrlResponse(BaseModel):
    """Cleaned job text and inferred metadata extracted from a public job URL."""

    url: str
    final_url: str
    title: str | None = None
    company: str | None = None
    location: str | None = None
    description: str


class CreateJobPostingRequest(BaseModel):
    """Create a job posting from pasted text or a server-fetched URL."""

    title: str | None = Field(default=None, max_length=255)
    company: str | None = Field(default=None, max_length=255)
    location: str | None = Field(default=None, max_length=255)
    description: str | None = Field(default=None, max_length=80_000)
    url: str | None = Field(default=None, max_length=2048)
    use_llm: bool = True

    @model_validator(mode="after")
    def validate_source(self) -> "CreateJobPostingRequest":
        has_text = bool(self.description and self.description.strip())
        has_url = bool(self.url and self.url.strip())
        if not has_text and not has_url:
            raise ValueError("Provide either pasted job description text or a job posting URL.")
        return self


class UpdateJobPostingRequest(BaseModel):
    """Update editable job posting metadata and/or description."""

    title: str | None = Field(default=None, max_length=255)
    company: str | None = Field(default=None, max_length=255)
    location: str | None = Field(default=None, max_length=255)
    description: str | None = Field(default=None, max_length=80_000)
    use_llm: bool = True


class JobPostingSummaryResponse(BaseModel):
    """Compact job library card representation."""

    id: uuid.UUID
    title: str
    company: str | None = None
    location: str | None = None
    source_url: str | None = None
    source_type: str
    must_have_count: int
    nice_to_have_count: int
    created_at: datetime
    updated_at: datetime


class JobPostingResponse(BaseModel):
    """Full saved job posting with extracted requirements."""

    id: uuid.UUID
    title: str
    company: str | None = None
    location: str | None = None
    source_url: str | None = None
    source_type: str
    description: str
    requirements: list[JobRequirementItem]
    privacy: PrivacyReport | None = None
    created_at: datetime
    updated_at: datetime


class MatchEvidenceItem(BaseModel):
    """Verifiable resume line/bullet snippet supporting a requirement status."""

    chunk_id: str
    field_path: str
    section: str
    label: str
    snippet: str
    similarity: float = Field(..., ge=0.0, le=1.0)


class RequirementMatchResult(BaseModel):
    """Evaluation of a single requirement with status chip, reason, and evidence snippets."""

    requirement_id: str
    text: str
    priority: RequirementPriority
    status: RequirementStatus
    reason: str
    best_similarity: float = Field(default=0.0, ge=0.0, le=1.0)
    evidence: list[MatchEvidenceItem] = Field(default_factory=list)


class MatchCountsSummary(BaseModel):
    """Grouped requirement status counts."""

    must_have_met: int = 0
    must_have_partial: int = 0
    must_have_missing: int = 0
    nice_to_have_met: int = 0
    nice_to_have_partial: int = 0
    nice_to_have_missing: int = 0


class RunMatchRadarRequest(BaseModel):
    """Run Match Radar for a saved job against a target resume."""

    resume_id: uuid.UUID
    use_llm: bool = True


class MatchAnalysisResponse(BaseModel):
    """Full Match Radar score card, explanation, and grouped requirement evaluations."""

    id: uuid.UUID
    job_posting_id: uuid.UUID
    resume_id: uuid.UUID
    resume_version: int
    job_title: str
    job_company: str | None = None
    score: int = Field(..., ge=0, le=100)
    explanation: str
    counts: MatchCountsSummary
    requirements: list[RequirementMatchResult]
    used_llm: bool = False
    privacy: PrivacyReport | None = None
    updated_at: datetime
