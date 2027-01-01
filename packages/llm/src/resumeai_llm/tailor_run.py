"""Structured Tailor Run proposal generation and semantic Truth Guard verification."""

from __future__ import annotations

import json
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, Field

from resumeai_llm.gateway import CallRecord, GatewayResult, LlmGateway
from resumeai_llm.languages import describe_language
from resumeai_llm.truth_guard import FlagKind, SourceEvidence, TruthFlag

PROPOSALS_TASK = "tailor_run"
SEMANTIC_TASK = "truth_guard_semantic"

SemanticStatus = Literal["passed", "flagged", "unverified"]


class TailorTargetInput(BaseModel):
    """One addressable resume target sent to the tailor_run prompt."""

    target_id: str
    section: str
    entry_label: str = ""
    original_text: str
    employer: str | None = None
    title: str | None = None
    start_date: str | None = None
    end_date: str | None = None


class TailorProposalItem(BaseModel):
    """One proposal returned by the LLM for a specific target_id."""

    target_id: str = Field(min_length=1)
    proposed_text: str = Field(min_length=1)
    rationale: str = Field(default="")


class TailorProposalsOutput(BaseModel):
    """Reply to the ``tailor_run`` prompt."""

    proposals: list[TailorProposalItem]


class SemanticFlagItem(BaseModel):
    """One unsupported claim reported by the semantic Truth Guard call."""

    kind: FlagKind = "semantic"
    value: str = Field(min_length=1)
    reason: str = Field(min_length=1)


class SemanticCheckOutput(BaseModel):
    """Reply to the ``truth_guard_semantic`` prompt."""

    flags: list[SemanticFlagItem]


@dataclass(frozen=True)
class SemanticCheckResult:
    """Normalised outcome of the second-pass semantic Truth Guard check."""

    status: SemanticStatus
    flags: list[TruthFlag]
    error: str | None = None


def _make_proposals_checker(
    expected_ids: set[str],
) -> Callable[[TailorProposalsOutput, Mapping[str, str]], None]:
    def _check(output: TailorProposalsOutput, _inputs: Mapping[str, str]) -> None:
        seen_ids: set[str] = set()
        duplicates: list[str] = []
        for item in output.proposals:
            if not item.proposed_text.strip():
                raise ValueError(f"proposed_text is empty for target_id '{item.target_id}'")
            if item.target_id in seen_ids:
                duplicates.append(item.target_id)
            seen_ids.add(item.target_id)
        if duplicates:
            raise ValueError(f"duplicate target_id(s): {', '.join(sorted(set(duplicates)))}")
        unknown = sorted(seen_ids - expected_ids)
        if unknown:
            raise ValueError(f"unknown target_id(s): {', '.join(unknown)}")
        missing = sorted(expected_ids - seen_ids)
        if missing:
            raise ValueError(f"missing target_id(s): {', '.join(missing)}")

    return _check


def generate_tailor_proposals(
    gateway: LlmGateway,
    targets: list[TailorTargetInput],
    job_description: str,
    *,
    tone: str = "balanced",
    length: str = "same",
    language: str = "auto",
    known_names: Iterable[str] = (),
    deadline_seconds: float = 300.0,
    on_call: Callable[[CallRecord], None] | None = None,
) -> GatewayResult[TailorProposalsOutput]:
    """Generate one proposal per target bullet/summary with strict ID validation."""
    expected_ids = {t.target_id for t in targets}
    targets_payload = [
        {
            "target_id": t.target_id,
            "section": t.section,
            "entry_label": t.entry_label,
            "employer": t.employer,
            "title": t.title,
            "start_date": t.start_date,
            "end_date": t.end_date,
            "original_text": t.original_text,
        }
        for t in targets
    ]
    return gateway.run(
        PROPOSALS_TASK,
        {
            "tone": tone,
            "length": length,
            "language": describe_language(language),
            "job_description": job_description,
            "targets_json": json.dumps(targets_payload, ensure_ascii=False),
        },
        TailorProposalsOutput,
        resume_input="targets_json",
        known_names=known_names,
        check=_make_proposals_checker(expected_ids),
        deadline_seconds=deadline_seconds,
        on_call=on_call,
    )


def run_semantic_check(
    gateway: LlmGateway,
    proposal_text: str,
    evidence: SourceEvidence,
    *,
    task: str = SEMANTIC_TASK,
    extra_inputs: Mapping[str, str] | None = None,
    known_names: Iterable[str] = (),
    deadline_seconds: float = 45.0,
    on_call: Callable[[CallRecord], None] | None = None,
) -> SemanticCheckResult:
    """Run the second LLM call for semantic Truth Guard verification.

    Any error, timeout, or invalid/missing result returns ``status='unverified'``
    (never raises) so the caller can let the user retry the check or reject the proposal.
    """
    if not proposal_text.strip():
        return SemanticCheckResult(status="unverified", flags=[], error="empty proposal text")

    evidence_text = evidence.combined_text()
    try:
        result = gateway.run(
            task,
            {
                **(extra_inputs or {}),
                "source_evidence": evidence_text,
                "proposed_text": proposal_text,
            },
            SemanticCheckOutput,
            resume_input="source_evidence",
            known_names=known_names,
            deadline_seconds=deadline_seconds,
            on_call=on_call,
        )
    except Exception as exc:
        return SemanticCheckResult(
            status="unverified",
            flags=[],
            error=f"{type(exc).__name__}: {exc}"[:300],
        )

    flags: list[TruthFlag] = []
    dropped = False
    for item in result.output.flags:
        value = item.value.strip()
        reason = item.reason.strip()
        if not value or not reason:
            dropped = True
            continue
        flags.append(
            TruthFlag(
                kind=item.kind,
                value=value,
                reason=reason,
                source="semantic",
                confirmed=False,
            )
        )
    if dropped:
        return SemanticCheckResult(
            status="unverified",
            flags=flags,
            error="Semantic check returned an incomplete flag entry.",
        )
    if flags:
        return SemanticCheckResult(status="flagged", flags=flags)
    return SemanticCheckResult(status="passed", flags=[])
