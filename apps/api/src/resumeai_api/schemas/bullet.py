"""Schemas for the Bullet Strength meter and its rewrites."""

import uuid
from typing import Literal

from pydantic import BaseModel, Field

from resumeai_api.schemas.ai import PrivacyReport
from resumeai_api.schemas.resume import ResumeDocument
from resumeai_api.schemas.tailor_run import TruthFlagSchema

BulletCriterion = Literal["action_verb", "result", "relevance", "length"]
BulletLevel = Literal["strong", "fair", "weak"]


class BulletCriterionScore(BaseModel):
    """One part of the score, with advice."""

    key: BulletCriterion
    label: str
    score: int = Field(..., ge=0)
    max_score: int = Field(..., gt=0)
    level: BulletLevel
    message: str


class BulletStrength(BaseModel):
    """How strong a bullet is, from 0 to 100."""

    score: int = Field(..., ge=0, le=100)
    level: BulletLevel
    criteria: list[BulletCriterionScore]
    matched_terms: list[str] = Field(
        default_factory=list, description="Terms of the job that the bullet mentions."
    )


class BulletInput(BaseModel):
    id: str = Field(..., min_length=1, max_length=128)
    text: str = Field(default="", max_length=20_000)


class ScoreBulletsRequest(BaseModel):
    """Bullets as they are in the editor, saved or not."""

    bullets: list[BulletInput] = Field(..., max_length=1000)
    job_posting_id: uuid.UUID | None = None


class ScoreBulletsResponse(BaseModel):
    """Scores by bullet ID. Empty bullets have none."""

    scores: dict[str, BulletStrength]


class RewriteBulletRequest(BaseModel):
    """The resume as it is in the editor, and the bullet to rewrite."""

    content: ResumeDocument
    bullet_id: str = Field(..., min_length=1, max_length=128)
    job_posting_id: uuid.UUID | None = None


class BulletRewriteSchema(BaseModel):
    """A suggested rewrite. Only a ``passed`` one may be applied."""

    text: str
    rationale: str
    status: Literal["passed", "blocked", "unverified"]
    flags: list[TruthFlagSchema]
    strength: BulletStrength


class RewriteBulletResponse(BaseModel):
    original_text: str
    original_strength: BulletStrength
    rewrites: list[BulletRewriteSchema]
    privacy: PrivacyReport
