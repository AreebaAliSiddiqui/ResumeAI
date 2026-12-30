"""Per-user daily AI limit. Days start at midnight UTC."""

import uuid
from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from typing import TYPE_CHECKING

from fastapi import HTTPException, status
from resumeai_llm.errors import LlmError
from sqlalchemy import CursorResult, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from resumeai_api.models.ai_usage import AiUsageDay, LlmCall
from resumeai_api.schemas.ai import AiUsageResponse

if TYPE_CHECKING:
    from resumeai_llm.gateway import CallRecord


def _reset_after(day: date) -> datetime:
    return datetime.combine(day + timedelta(days=1), time.min, tzinfo=UTC)


def get_ai_usage(session: Session, user_id: uuid.UUID, limit: int) -> AiUsageResponse:
    today = datetime.now(UTC).date()
    used = (
        session.scalar(
            select(AiUsageDay.runs).where(AiUsageDay.user_id == user_id, AiUsageDay.day == today)
        )
        or 0
    )
    return AiUsageResponse(
        limit=limit, used=used, remaining=max(0, limit - used), resets_at=_reset_after(today)
    )


def _add_run(session: Session, user_id: uuid.UUID, day: date, limit: int) -> bool:
    # The condition is part of the update, so parallel requests cannot pass the limit.
    result: CursorResult[tuple[object, ...]] = session.execute(  # type: ignore[assignment]
        update(AiUsageDay)
        .where(AiUsageDay.user_id == user_id, AiUsageDay.day == day, AiUsageDay.runs < limit)
        .values(runs=AiUsageDay.runs + 1)
    )
    return result.rowcount == 1


def reserve_ai_run(session: Session, user_id: uuid.UUID, limit: int) -> date | None:
    """Count a run, unless the limit is reached. The caller commits.

    Returns the day the run was counted on, or None when no runs are left.
    """
    today = datetime.now(UTC).date()
    if _add_run(session, user_id, today, limit):
        return today
    try:
        with session.begin_nested():
            session.add(AiUsageDay(user_id=user_id, day=today, runs=1))
        return today
    except IntegrityError:
        # The row exists: the limit is reached, or another request has just created it.
        return today if _add_run(session, user_id, today, limit) else None


def refund_ai_run(session: Session, user_id: uuid.UUID, day: date) -> None:
    """Give back a run that failed. The caller commits."""
    session.execute(
        update(AiUsageDay)
        .where(AiUsageDay.user_id == user_id, AiUsageDay.day == day, AiUsageDay.runs > 0)
        .values(runs=AiUsageDay.runs - 1)
    )


def require_ai_run(session: Session, user_id: uuid.UUID, limit: int) -> date:
    """Count a run, or refuse the request with 429."""
    day = reserve_ai_run(session, user_id, limit)
    if day is None:
        now = datetime.now(UTC)
        wait = _reset_after(now.date()) - now
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"You have used all {limit} AI runs for today. New runs start at midnight UTC.",
            headers={"Retry-After": str(int(wait.total_seconds()) + 1)},
        )
    return day


@dataclass
class ChargedRun:
    """Set ``refund`` when the result turned out to be of no use."""

    calls: "list[CallRecord]" = field(default_factory=list)
    refund: bool = False


@contextmanager
def charged_ai_run(
    session: Session, user_id: uuid.UUID, limit: int, failure: str
) -> Iterator[ChargedRun]:
    """Count one AI run around slow LLM calls, and give it back when they fail.

    Commits first, which frees the database connection. An LLM error becomes a 503 with
    ``failure`` as the message.
    """
    day = require_ai_run(session, user_id, limit)
    session.commit()
    run = ChargedRun()

    def settle(*, refund: bool) -> None:
        add_llm_calls(session, user_id, run.calls)
        if refund:
            refund_ai_run(session, user_id, day)
        session.commit()

    try:
        yield run
    except LlmError as exc:
        settle(refund=True)
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail=f"{failure} Please try again in a minute."
        ) from exc
    except Exception:
        settle(refund=True)
        raise
    settle(refund=run.refund)


def add_llm_calls(session: Session, user_id: uuid.UUID, calls: Iterable["CallRecord"]) -> None:
    """Store the metadata of LLM calls. The caller commits."""
    session.add_all(
        LlmCall(
            user_id=user_id,
            task=call.task,
            prompt_version=call.prompt_version,
            provider=call.provider,
            model=call.model,
            status=call.status,
            latency_ms=call.latency_ms,
            input_tokens=call.input_tokens,
            output_tokens=call.output_tokens,
        )
        for call in calls
    )
