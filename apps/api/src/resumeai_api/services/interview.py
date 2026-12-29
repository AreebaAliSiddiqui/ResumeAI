"""Interview prep: likely questions per requirement, STAR drafts and practice progress."""

import hashlib
import re
import uuid
from datetime import UTC, datetime
from typing import TYPE_CHECKING, get_args

from fastapi import HTTPException, status
from resumeai_llm.facts import write_interview_questions, write_star_answer
from sqlalchemy import select
from sqlalchemy.orm import Session

from resumeai_api.models.fact import Fact, InterviewQuestion
from resumeai_api.models.job_posting import JobPosting
from resumeai_api.models.user import User
from resumeai_api.schemas.ai import PrivacyReport
from resumeai_api.schemas.fact import (
    DraftAnswerResponse,
    InterviewPrepResponse,
    InterviewQuestionResponse,
    PracticeRating,
    StarAnswer,
)
from resumeai_api.schemas.job_posting import JobRequirementItem
from resumeai_api.schemas.tailor_run import TruthFlagSchema
from resumeai_api.services.ai_usage import charged_ai_run
from resumeai_api.services.facts import get_owned_job, list_facts, require_gateway, to_sources

if TYPE_CHECKING:
    from resumeai_llm.gateway import LlmGateway

# Requirements per run. The rest follow in the next one.
MAX_REQUIREMENTS_PER_RUN = 10
MAX_FACTS_PER_ANSWER = 20
RATINGS = frozenset(get_args(PracticeRating))


def _key(text: str) -> str:
    return " ".join(text.casefold().split())


def _hash(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def _to_response(row: InterviewQuestion, fact_hashes: dict[str, str]) -> InterviewQuestionResponse:
    sources = row.answer_sources or []
    return InterviewQuestionResponse(
        id=row.id,
        requirement=row.requirement,
        question=row.question,
        answer=StarAnswer.model_validate(row.answer) if row.answer else None,
        # Deleted facts have nothing to link to.
        fact_ids=[uuid.UUID(s["id"]) for s in sources if s["id"] in fact_hashes],
        answer_outdated=any(fact_hashes.get(s["id"]) != s["hash"] for s in sources),
        rating=row.rating if row.rating in RATINGS else None,
        practice_count=row.practice_count,
        practiced_at=row.practiced_at,
    )


def _fact_hashes(facts: list[Fact]) -> dict[str, str]:
    return {str(fact.id): _hash(fact.text) for fact in facts}


def _list_questions(
    session: Session, user_id: uuid.UUID, job_id: uuid.UUID
) -> list[InterviewQuestion]:
    return list(
        session.scalars(
            select(InterviewQuestion)
            .where(InterviewQuestion.user_id == user_id, InterviewQuestion.job_posting_id == job_id)
            .order_by(
                InterviewQuestion.position, InterviewQuestion.created_at, InterviewQuestion.id
            )
        )
    )


def _uncovered(job: JobPosting, questions: list[InterviewQuestion]) -> list[tuple[int, str]]:
    """Requirements without a question, with their position. Must-haves come first."""
    covered = {_key(row.requirement) for row in questions}
    items = [JobRequirementItem.model_validate(item) for item in job.requirements or []]
    items.sort(key=lambda item: item.priority != "must_have")
    found: list[tuple[int, str]] = []
    for position, item in enumerate(items):
        if _key(item.text) not in covered:
            covered.add(_key(item.text))
            found.append((position, item.text))
    return found


def get_prep(session: Session, user_id: uuid.UUID, job_id: uuid.UUID) -> InterviewPrepResponse:
    job = get_owned_job(session, user_id, job_id)
    rows = _list_questions(session, user_id, job_id)
    hashes = _fact_hashes(list_facts(session, user_id))
    return InterviewPrepResponse(
        job_posting_id=job.id,
        job_title=job.title,
        job_company=job.company,
        questions=[_to_response(row, hashes) for row in rows],
        requirements_without_questions=len(_uncovered(job, rows)),
    )


def generate_questions(
    session: Session,
    user: User,
    job_id: uuid.UUID,
    gateway: "LlmGateway | None",
    ai_daily_limit: int,
) -> InterviewPrepResponse:
    """Add questions for requirements that have none. Existing ones keep their progress."""
    user_id, user_name = user.id, user.name
    job = get_owned_job(session, user_id, job_id)
    wanted = _uncovered(job, _list_questions(session, user_id, job_id))[:MAX_REQUIREMENTS_PER_RUN]
    if not wanted:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Every requirement of this job already has questions."
            if job.requirements
            else "This job has no requirements to ask about.",
        )
    job_title = job.title
    llm = require_gateway(gateway)
    with charged_ai_run(
        session, user_id, ai_daily_limit, "The AI service could not write questions."
    ) as run:
        written = write_interview_questions(
            llm,
            {str(position): text for position, text in wanted},
            job_title=job_title,
            known_names=[user_name] if user_name else [],
            on_call=run.calls.append,
        )

    # The job may have been deleted, or another tab may have added questions in the meantime.
    job = get_owned_job(session, user_id, job_id)
    still_open = {
        _key(text) for _, text in _uncovered(job, _list_questions(session, user_id, job_id))
    }
    texts = {str(position): text for position, text in wanted}
    session.add_all(
        InterviewQuestion(
            user_id=user_id,
            job_posting_id=job_id,
            requirement=texts[position],
            question=question,
            position=int(position),
            answer_sources=[],
        )
        for position, question in written
        if _key(texts[position]) in still_open
    )
    session.commit()
    return get_prep(session, user_id, job_id)


def _get_owned_question(
    session: Session, user_id: uuid.UUID, question_id: uuid.UUID
) -> InterviewQuestion:
    row = session.scalar(
        select(InterviewQuestion).where(
            InterviewQuestion.id == question_id, InterviewQuestion.user_id == user_id
        )
    )
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Question not found.")
    return row


def _pick_facts(facts: list[Fact], requirement: str, question: str) -> list[Fact]:
    """The facts most likely to help: about this requirement first, then by shared words."""
    words = {w for w in re.findall(r"[\w+#]+", _key(f"{requirement} {question}")) if len(w) > 2}

    def rank(fact: Fact) -> tuple[bool, int]:
        shared = words.intersection(
            re.findall(r"[\w+#]+", _key(f"{fact.requirement or ''} {fact.text}"))
        )
        return _key(fact.requirement or "") != _key(requirement), -len(shared)

    # The sort is stable, so newer facts win a tie.
    return sorted(facts, key=rank)[:MAX_FACTS_PER_ANSWER]


def draft_answer(
    session: Session,
    user: User,
    question_id: uuid.UUID,
    gateway: "LlmGateway | None",
    ai_daily_limit: int,
) -> DraftAnswerResponse:
    """Draft a STAR answer from the fact bank. It is only saved when it passes Truth Guard."""
    user_id, user_name = user.id, user.name
    row = _get_owned_question(session, user_id, question_id)
    facts = _pick_facts(list_facts(session, user_id), row.requirement, row.question)
    if not facts:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Your fact bank is empty. Add a fact first, so the answer has a source.",
        )
    sources, sent_hashes = to_sources(facts), _fact_hashes(facts)
    question, requirement = row.question, row.requirement
    llm = require_gateway(gateway)
    with charged_ai_run(
        session, user_id, ai_daily_limit, "The AI service could not draft an answer."
    ) as run:
        result = write_star_answer(
            llm,
            question,
            sources,
            requirement=requirement,
            known_names=[user_name] if user_name else [],
            on_call=run.calls.append,
        )
        run.refund = result.status == "unverified"

    # It may have been deleted during the slow calls.
    row = _get_owned_question(session, user_id, question_id)
    draft = StarAnswer.model_validate(result.parts)
    if result.status == "passed":
        row.answer = draft.model_dump()
        # The hashes of what was sent, so an edit made in the meantime counts as a change.
        row.answer_sources = [{"id": key, "hash": sent_hashes[key]} for key in result.fact_ids]
        session.commit()
    generation = result.generation
    return DraftAnswerResponse(
        question=_to_response(row, _fact_hashes(list_facts(session, user_id))),
        status=result.status,
        draft=draft,
        flags=[TruthFlagSchema.model_validate(flag.to_dict()) for flag in result.flags],
        privacy=PrivacyReport(
            redactions=generation.redactions,
            provider=generation.provider,
            model=generation.model,
            sent_text=generation.sent_text,
        ),
    )


def rate_question(
    session: Session, user_id: uuid.UUID, question_id: uuid.UUID, rating: PracticeRating
) -> InterviewQuestionResponse:
    row = _get_owned_question(session, user_id, question_id)
    row.rating = rating
    row.practice_count += 1
    row.practiced_at = datetime.now(UTC)
    session.commit()
    return _to_response(row, _fact_hashes(list_facts(session, user_id)))


def delete_question(session: Session, user_id: uuid.UUID, question_id: uuid.UUID) -> None:
    session.delete(_get_owned_question(session, user_id, question_id))
    session.commit()
