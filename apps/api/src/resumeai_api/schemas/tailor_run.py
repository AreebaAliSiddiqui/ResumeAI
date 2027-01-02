"""Pydantic schemas for structured Tailor Runs, proposals, Truth Guard flags, and Save."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field
from resumeai_llm.languages import TailorLanguage

TailorTone = Literal["concise", "balanced", "confident"]
TailorLength = Literal["shorter", "same", "longer"]
TailorRunStatus = Literal["queued", "processing", "completed", "failed"]
ProposalDecision = Literal["pending", "accepted", "edited", "rejected"]
SemanticStatus = Literal["passed", "flagged", "unverified"]
FlagKind = Literal["number", "date", "title", "employer", "tech", "semantic"]


class TruthFlagSchema(BaseModel):
    """One deterministic or semantic Truth Guard flag attached to a proposal."""

    kind: FlagKind
    value: str
    reason: str
    source: Literal["rule", "semantic"] = "rule"
    confirmed: bool = False


class TailorProposalSchema(BaseModel):
    """One addressable proposal inside a tailor run."""

    target_id: str
    section: str
    entry_id: str | None = None
    entry_label: str = ""
    source_ids: list[str]
    original_text: str
    proposed_text: str
    edited_text: str | None = None
    rationale: str = ""
    decision: ProposalDecision = "pending"
    rules_ran: bool = False
    flags: list[TruthFlagSchema] = Field(default_factory=list)
    semantic_status: SemanticStatus = "unverified"
    semantic_error: str | None = None
    # Separate check snapshots so Accept after Edit never reuses edited check results.
    proposed_rules_ran: bool | None = None
    proposed_flags: list[TruthFlagSchema] | None = None
    proposed_semantic_status: SemanticStatus | None = None
    proposed_semantic_error: str | None = None
    edited_rules_ran: bool | None = None
    edited_flags: list[TruthFlagSchema] | None = None
    edited_semantic_status: SemanticStatus | None = None
    edited_semantic_error: str | None = None


class TailorRunCounts(BaseModel):
    """Summary counts shown beside Save and in the change summary."""

    total: int
    pending: int
    accepted: int
    edited: int
    rejected: int
    flagged_unconfirmed: int
    unverified: int


class CreateTailorRunRequest(BaseModel):
    resume_id: uuid.UUID
    job_posting_id: uuid.UUID
    tone: TailorTone = "balanced"
    length: TailorLength = "same"
    language: TailorLanguage = Field(
        default="auto", description="Keeps the language of the resume by default."
    )


class ProposalDecisionRequest(BaseModel):
    revision: int = Field(ge=1)
    action: Literal[
        "accept",
        "reject",
        "edit",
        "confirm_flags",
        "accept_all",
        "reject_all",
        "undo",
    ]
    target_id: str | None = None
    edited_text: str | None = Field(default=None, max_length=2000)


class RetrySemanticCheckRequest(BaseModel):
    revision: int = Field(ge=1)
    target_id: str


class SaveTailorRunRequest(BaseModel):
    revision: int = Field(ge=1)
    title: str | None = Field(default=None, max_length=255)


class SaveTailorRunResponse(BaseModel):
    run_id: uuid.UUID
    saved_resume_id: uuid.UUID
    title: str
    version: int
    already_saved: bool = False


class TailorRunResponse(BaseModel):
    id: uuid.UUID
    resume_id: uuid.UUID
    job_posting_id: uuid.UUID
    tone: TailorTone
    length: TailorLength
    language: TailorLanguage
    status: TailorRunStatus
    source_resume_version: int
    revision: int
    saved_resume_id: uuid.UUID | None = None
    resume_snapshot: dict[str, object]
    proposals: list[TailorProposalSchema]
    counts: TailorRunCounts
    error_message: str | None = None
    provider: str | None = None
    model: str | None = None
    privacy_report: dict[str, object] | None = None
    created_at: datetime
    updated_at: datetime
    can_undo: bool = False
