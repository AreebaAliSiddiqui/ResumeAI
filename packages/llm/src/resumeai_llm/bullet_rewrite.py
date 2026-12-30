"""One-click rewrites of a single resume bullet, each checked by Truth Guard."""

from __future__ import annotations

import re
import time
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, Field

from resumeai_llm.gateway import CallRecord, GatewayResult, LlmGateway
from resumeai_llm.tailor_run import run_semantic_check
from resumeai_llm.truth_guard import SourceEvidence, TruthFlag, validate_proposal

TASK = "bullet_rewrite"
MAX_REWRITES = 3
SEMANTIC_DEADLINE_SECONDS = 30.0

RewriteStatus = Literal["passed", "blocked", "unverified"]


class BulletRewriteItem(BaseModel):
    """One rewrite returned by the LLM."""

    text: str = Field(min_length=1)
    rationale: str = Field(default="")


class BulletRewritesOutput(BaseModel):
    """Reply to the ``bullet_rewrite`` prompt."""

    rewrites: list[BulletRewriteItem]


@dataclass(frozen=True)
class CheckedRewrite:
    """A rewrite and the verdict of Truth Guard. Only ``passed`` ones may be applied."""

    text: str
    rationale: str
    status: RewriteStatus
    flags: list[TruthFlag]


@dataclass(frozen=True)
class RewriteResult:
    rewrites: list[CheckedRewrite]
    generation: GatewayResult[BulletRewritesOutput]


def clean_bullet(text: str) -> str:
    """One line of plain text, without the bullet symbols and bold markers some models add."""
    line = " ".join(text.split())
    line = re.sub(r"\*\*(.+?)\*\*", r"\1", line)
    return re.sub(r"^(?:[-*]\s+|•\s*)", "", line)


def _check(output: BulletRewritesOutput, _inputs: Mapping[str, str]) -> None:
    if not any(clean_bullet(item.text) for item in output.rewrites):
        raise ValueError("rewrites needs at least one item with text")


def check_against_source(
    gateway: LlmGateway,
    text: str,
    evidence: SourceEvidence,
    *,
    seconds_left: float,
    known_names: Iterable[str] = (),
    on_call: Callable[[CallRecord], None] | None = None,
) -> tuple[RewriteStatus, list[TruthFlag]]:
    """Run the Truth Guard rules, and the semantic check when they find nothing."""
    flags = validate_proposal(text, evidence)
    if flags:
        return "blocked", flags
    if seconds_left <= 0:
        return "unverified", []
    semantic = run_semantic_check(
        gateway,
        text,
        evidence,
        known_names=known_names,
        deadline_seconds=min(seconds_left, SEMANTIC_DEADLINE_SECONDS),
        on_call=on_call,
    )
    if semantic.flags:
        return "blocked", semantic.flags
    return ("passed" if semantic.status == "passed" else "unverified"), []


def rewrite_bullet(
    gateway: LlmGateway,
    evidence: SourceEvidence,
    *,
    weak_points: Sequence[str] = (),
    job_requirements: Sequence[str] = (),
    known_names: Iterable[str] = (),
    deadline_seconds: float = 90.0,
    on_call: Callable[[CallRecord], None] | None = None,
) -> RewriteResult:
    """Suggest rewrites of the bullet in ``evidence`` and check each against it.

    A rewrite that breaks a rule is blocked without asking the model for a second opinion. One that
    could not be checked in time is ``unverified``, never ``passed``.
    """
    deadline = time.monotonic() + deadline_seconds
    names = list(known_names)
    original = clean_bullet(" ".join(evidence.source_texts))
    role = " at ".join(part for part in (evidence.title, evidence.employer) if part)
    generation = gateway.run(
        TASK,
        {
            "role": role or "Not given",
            "weak_points": "\n".join(f"- {point}" for point in weak_points) or "None",
            "job_requirements": "\n".join(f"- {item}" for item in job_requirements) or "None",
            "bullet": original,
        },
        BulletRewritesOutput,
        # No resume_input: that is for text that starts with contact details.
        known_names=names,
        check=_check,
        deadline_seconds=deadline_seconds,
        on_call=on_call,
    )

    seen = {original.casefold(), ""}
    rewrites: list[CheckedRewrite] = []
    for item in generation.output.rewrites:
        text = clean_bullet(item.text)
        if text.casefold() in seen or len(rewrites) == MAX_REWRITES:
            continue
        seen.add(text.casefold())
        status, flags = check_against_source(
            gateway,
            text,
            evidence,
            seconds_left=deadline - time.monotonic(),
            known_names=names,
            on_call=on_call,
        )
        rewrites.append(CheckedRewrite(text, item.rationale.strip(), status, flags))
    return RewriteResult(rewrites, generation)
