"""One-click bullet rewrites that pass through Truth Guard."""

import uuid
from typing import TYPE_CHECKING

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from resumeai_api.models.job_posting import JobPosting
from resumeai_api.models.user import User
from resumeai_api.rendering.view import plain_inline
from resumeai_api.schemas.ai import PrivacyReport
from resumeai_api.schemas.bullet import (
    BulletRewriteSchema,
    RewriteBulletRequest,
    RewriteBulletResponse,
    ScoreBulletsRequest,
    ScoreBulletsResponse,
)
from resumeai_api.schemas.job_posting import JobRequirementItem
from resumeai_api.schemas.resume import ResumeDocument
from resumeai_api.schemas.tailor_run import TruthFlagSchema
from resumeai_api.services.ai_usage import add_llm_calls, refund_ai_run, require_ai_run
from resumeai_api.services.bullet_strength import score_bullet

if TYPE_CHECKING:
    from resumeai_llm.gateway import CallRecord, LlmGateway
    from resumeai_llm.truth_guard import SourceEvidence

MAX_BULLET_CHARS = 2000
MAX_REQUIREMENTS_SENT = 15


def _load_requirements(
    session: Session, user_id: uuid.UUID, job_id: uuid.UUID | None
) -> list[JobRequirementItem]:
    if job_id is None:
        return []
    job = session.scalar(
        select(JobPosting).where(JobPosting.id == job_id, JobPosting.user_id == user_id)
    )
    if job is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Job posting not found.")
    return [JobRequirementItem.model_validate(item) for item in job.requirements or []]


def score_bullets(
    session: Session, user_id: uuid.UUID, payload: ScoreBulletsRequest
) -> ScoreBulletsResponse:
    requirements = _load_requirements(session, user_id, payload.job_posting_id)
    scored = ((item.id, score_bullet(item.text, requirements)) for item in payload.bullets)
    return ScoreBulletsResponse(scores={key: score for key, score in scored if score is not None})


def _find_evidence(
    doc: ResumeDocument, bullet_id: str, requirements: list[JobRequirementItem]
) -> "SourceEvidence | None":
    """The bullet and the facts of its entry, which are all that a rewrite may use."""
    from resumeai_llm.truth_guard import SourceEvidence

    entries = [
        *((w.highlights, w.name, w.position, w.startDate, w.endDate) for w in doc.work),
        *((p.highlights, p.name, "", p.startDate, p.endDate) for p in doc.projects),
        *(
            (v.highlights, v.organization, v.position, v.startDate, v.endDate)
            for v in doc.volunteer
        ),
    ]
    for highlights, name, title, start, end in entries:
        for bullet in highlights:
            if bullet.id == bullet_id:
                skills = [k for s in doc.skills for k in (s.name, *s.keywords) if k.strip()]
                terms = [k for r in requirements for k in (r.text, *r.keywords)]
                return SourceEvidence(
                    source_texts=(" ".join(plain_inline(bullet.text).split()),),
                    employer=name.strip() or None,
                    title=title.strip() or None,
                    start_date=start,
                    end_date=end,
                    # Only the names to look for. They do not count as evidence.
                    resume_skills=tuple(skills),
                    job_terms=tuple(terms),
                )
    return None


def rewrite_resume_bullet(
    session: Session,
    user: User,
    payload: RewriteBulletRequest,
    gateway: "LlmGateway | None",
    ai_daily_limit: int,
) -> RewriteBulletResponse:
    """Suggest rewrites for one bullet. Costs one AI run, unless nothing useful came back."""
    from resumeai_llm.bullet_rewrite import rewrite_bullet
    from resumeai_llm.errors import LlmError

    user_id, user_name = user.id, user.name
    requirements = _load_requirements(session, user_id, payload.job_posting_id)
    evidence = _find_evidence(payload.content, payload.bullet_id, requirements)
    if evidence is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="This bullet is not in the resume."
        )
    original = evidence.source_texts[0]
    strength = score_bullet(original, requirements)
    if strength is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Write something in this bullet first."
        )
    if len(original) > MAX_BULLET_CHARS:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="This bullet is too long to rewrite. Split it into shorter ones first.",
        )
    if gateway is None:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail="AI rewrites are not available right now."
        )

    day = require_ai_run(session, user_id, ai_daily_limit)
    # Commits the run, and frees the connection during the slow calls.
    session.commit()
    calls: list[CallRecord] = []

    def settle(*, refund: bool) -> None:
        add_llm_calls(session, user_id, calls)
        if refund:
            refund_ai_run(session, user_id, day)
        session.commit()

    try:
        result = rewrite_bullet(
            gateway,
            evidence,
            # Not the missing result: asking for a number would invite an invented one.
            weak_points=[
                item.message
                for item in strength.criteria
                if item.key in ("action_verb", "length") and item.level != "strong"
            ],
            job_requirements=[item.text for item in requirements[:MAX_REQUIREMENTS_SENT]],
            known_names=[name for name in (payload.content.basics.name, user_name) if name],
            on_call=calls.append,
        )
    except LlmError as exc:
        settle(refund=True)
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The AI service could not rewrite this bullet. Please try again in a minute.",
        ) from exc
    except Exception:
        settle(refund=True)
        raise
    # A rewrite that could not be checked cannot be used, so it is not charged for.
    settle(refund=all(item.status == "unverified" for item in result.rewrites))

    rewrites = [
        BulletRewriteSchema(
            text=item.text,
            rationale=item.rationale,
            status=item.status,
            flags=[TruthFlagSchema.model_validate(flag.to_dict()) for flag in item.flags],
            strength=item_strength,
        )
        for item in result.rewrites
        if (item_strength := score_bullet(item.text, requirements)) is not None
    ]
    rewrites.sort(key=lambda item: (item.status != "passed", -item.strength.score))
    generation = result.generation
    return RewriteBulletResponse(
        original_text=original,
        original_strength=strength,
        rewrites=rewrites,
        privacy=PrivacyReport(
            redactions=generation.redactions,
            provider=generation.provider,
            model=generation.model,
            sent_text=generation.sent_text,
        ),
    )
