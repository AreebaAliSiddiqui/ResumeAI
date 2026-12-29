"""Fact bank, and bullets written from it that pass through Truth Guard."""

import uuid
from typing import TYPE_CHECKING

from fastapi import HTTPException, status
from resumeai_llm.facts import FactSource, write_fact_bullets
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from resumeai_api.models.fact import Fact
from resumeai_api.models.job_posting import JobPosting
from resumeai_api.models.user import User
from resumeai_api.schemas.ai import PrivacyReport
from resumeai_api.schemas.fact import (
    CreateFactRequest,
    FactBulletSchema,
    FactBulletsRequest,
    FactBulletsResponse,
    FactResponse,
    UpdateFactRequest,
)
from resumeai_api.schemas.job_posting import JobRequirementItem
from resumeai_api.schemas.tailor_run import TruthFlagSchema
from resumeai_api.services.ai_usage import charged_ai_run
from resumeai_api.services.bullet_strength import score_bullet

if TYPE_CHECKING:
    from resumeai_llm.gateway import LlmGateway

MAX_FACTS = 500


def to_fact_response(fact: Fact) -> FactResponse:
    return FactResponse.model_validate(fact, from_attributes=True)


def get_owned_job(session: Session, user_id: uuid.UUID, job_id: uuid.UUID) -> JobPosting:
    job = session.scalar(
        select(JobPosting).where(JobPosting.id == job_id, JobPosting.user_id == user_id)
    )
    if job is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Job posting not found.")
    return job


def _get_owned_fact(session: Session, user_id: uuid.UUID, fact_id: uuid.UUID) -> Fact:
    fact = session.scalar(select(Fact).where(Fact.id == fact_id, Fact.user_id == user_id))
    if fact is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Fact not found.")
    return fact


def list_facts(session: Session, user_id: uuid.UUID) -> list[Fact]:
    """All facts, newest first."""
    return list(
        session.scalars(
            select(Fact)
            .where(Fact.user_id == user_id)
            .order_by(Fact.created_at.desc(), Fact.id.desc())
        )
    )


def create_fact(session: Session, user_id: uuid.UUID, payload: CreateFactRequest) -> FactResponse:
    if payload.job_posting_id is not None:
        get_owned_job(session, user_id, payload.job_posting_id)
    count = session.scalar(select(func.count()).select_from(Fact).where(Fact.user_id == user_id))
    if (count or 0) >= MAX_FACTS:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"The fact bank holds up to {MAX_FACTS} facts. Delete some first.",
        )
    fact = Fact(
        user_id=user_id,
        job_posting_id=payload.job_posting_id,
        requirement=(payload.requirement or "").strip() or None,
        question=(payload.question or "").strip() or None,
        text=payload.text,
    )
    session.add(fact)
    session.commit()
    return to_fact_response(fact)


def update_fact(
    session: Session, user_id: uuid.UUID, fact_id: uuid.UUID, payload: UpdateFactRequest
) -> FactResponse:
    fact = _get_owned_fact(session, user_id, fact_id)
    fact.text = payload.text
    session.commit()
    return to_fact_response(fact)


def delete_fact(session: Session, user_id: uuid.UUID, fact_id: uuid.UUID) -> None:
    session.delete(_get_owned_fact(session, user_id, fact_id))
    session.commit()


def to_sources(facts: list[Fact]) -> list[FactSource]:
    return [FactSource(str(fact.id), fact.text, fact.question or "") for fact in facts]


def require_gateway(gateway: "LlmGateway | None") -> "LlmGateway":
    if gateway is None:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail="AI writing is not available right now."
        )
    return gateway


def write_bullets(
    session: Session,
    user: User,
    payload: FactBulletsRequest,
    gateway: "LlmGateway | None",
    ai_daily_limit: int,
) -> FactBulletsResponse:
    """Suggest bullets from the user's facts. Costs one AI run, unless none could be checked."""
    user_id, user_name = user.id, user.name
    requirement: JobRequirementItem | None = None
    if payload.job_posting_id is not None:
        job = get_owned_job(session, user_id, payload.job_posting_id)
        items = [JobRequirementItem.model_validate(item) for item in job.requirements or []]
        requirement = next((r for r in items if r.id == payload.requirement_id), None)

    wanted = list(dict.fromkeys(payload.fact_ids))
    rows = session.scalars(select(Fact).where(Fact.user_id == user_id, Fact.id.in_(wanted)))
    found = {fact.id: fact for fact in rows}
    if len(found) != len(wanted):
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="A fact was not found.")
    sources = to_sources([found[fact_id] for fact_id in wanted])
    llm = require_gateway(gateway)

    with charged_ai_run(
        session, user_id, ai_daily_limit, "The AI service could not write bullets."
    ) as run:
        result = write_fact_bullets(
            llm,
            sources,
            requirement=requirement.text if requirement else "",
            keywords=requirement.keywords if requirement else (),
            known_names=[user_name] if user_name else [],
            on_call=run.calls.append,
        )
        run.refund = bool(result.bullets) and all(
            bullet.status == "unverified" for bullet in result.bullets
        )

    scored = [
        FactBulletSchema(
            text=bullet.text,
            rationale=bullet.rationale,
            fact_ids=[uuid.UUID(fact_id) for fact_id in bullet.fact_ids],
            status=bullet.status,
            flags=[TruthFlagSchema.model_validate(flag.to_dict()) for flag in bullet.flags],
            strength=strength,
        )
        for bullet in result.bullets
        if (strength := score_bullet(bullet.text, [requirement] if requirement else []))
    ]
    scored.sort(key=lambda item: (item.status != "passed", -item.strength.score))
    generation = result.generation
    return FactBulletsResponse(
        bullets=scored,
        privacy=PrivacyReport(
            redactions=generation.redactions,
            provider=generation.provider,
            model=generation.model,
            sent_text=generation.sent_text,
        ),
    )
