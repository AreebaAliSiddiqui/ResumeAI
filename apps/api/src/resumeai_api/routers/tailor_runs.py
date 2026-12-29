"""Structured Tailor Run endpoints, decisions, Truth Guard checks, SSE, and atomic Save."""

import asyncio
import json
import uuid
from collections.abc import AsyncGenerator
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse

from resumeai_api.core.auth import get_current_user
from resumeai_api.core.llm import get_llm_gateway
from resumeai_api.models.user import User
from resumeai_api.schemas.tailor_run import (
    CreateTailorRunRequest,
    ProposalDecisionRequest,
    RetrySemanticCheckRequest,
    SaveTailorRunRequest,
    SaveTailorRunResponse,
    TailorRunResponse,
)
from resumeai_api.services.tailor_runs import (
    apply_decision,
    create_tailor_run,
    get_tailor_run,
    get_tailor_run_privacy,
    list_tailor_runs,
    retry_semantic_check_for_proposal,
    retry_tailor_run,
    save_tailor_run,
)

router = APIRouter(prefix="/v1/tailor/runs", tags=["tailor-runs"])

STREAM_POLL_SECONDS = 1.0
STREAM_MAX_POLLS = 600
KEEPALIVE_EVERY_POLLS = 15


@router.post(
    "",
    response_model=TailorRunResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Create and queue a structured tailor run",
)
def start_tailor_run(
    payload: CreateTailorRunRequest,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> TailorRunResponse:
    with request.app.state.session_factory() as session:
        return create_tailor_run(
            session, user.id, payload, request.app.state.settings.ai_daily_run_limit
        )


@router.get(
    "",
    response_model=list[TailorRunResponse],
    summary="List the current user's tailor runs",
)
def get_all_tailor_runs(
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> list[TailorRunResponse]:
    with request.app.state.session_factory() as session:
        return list_tailor_runs(session, user.id)


@router.get(
    "/{run_id}",
    response_model=TailorRunResponse,
    summary="Get a tailor run with snapshot, proposals, and Truth Guard flags",
)
def read_tailor_run(
    run_id: uuid.UUID,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> TailorRunResponse:
    with request.app.state.session_factory() as session:
        return get_tailor_run(session, user.id, run_id)


@router.get(
    "/{run_id}/privacy",
    response_model=dict[str, object],
    summary="Show the redacted text sent to the AI provider for a tailor run",
)
def read_tailor_run_privacy(
    run_id: uuid.UUID,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> dict[str, object]:
    with request.app.state.session_factory() as session:
        return get_tailor_run_privacy(session, user.id, run_id)


@router.post(
    "/{run_id}/retry",
    response_model=TailorRunResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Retry a failed tailor run",
)
def post_retry_tailor_run(
    run_id: uuid.UUID,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> TailorRunResponse:
    with request.app.state.session_factory() as session:
        return retry_tailor_run(
            session, user.id, run_id, request.app.state.settings.ai_daily_run_limit
        )


@router.post(
    "/{run_id}/decisions",
    response_model=TailorRunResponse,
    summary="Apply a decision, edit, flag confirmation, bulk action, or undo",
)
def post_tailor_run_decision(
    run_id: uuid.UUID,
    payload: ProposalDecisionRequest,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> TailorRunResponse:
    gateway = get_llm_gateway(request.app) if payload.action == "edit" else None
    with request.app.state.session_factory() as session:
        return apply_decision(
            session,
            user.id,
            run_id,
            payload,
            gateway=gateway,
            user_name=user.name,
            ai_daily_limit=request.app.state.settings.ai_daily_run_limit,
        )


@router.post(
    "/{run_id}/semantic-check",
    response_model=TailorRunResponse,
    summary="Re-run the semantic Truth Guard check for a proposal",
)
def post_retry_semantic_check(
    run_id: uuid.UUID,
    payload: RetrySemanticCheckRequest,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> TailorRunResponse:
    gateway = get_llm_gateway(request.app)
    with request.app.state.session_factory() as session:
        return retry_semantic_check_for_proposal(
            session,
            user.id,
            run_id,
            payload,
            gateway=gateway,
            user_name=user.name,
            ai_daily_limit=request.app.state.settings.ai_daily_run_limit,
        )


@router.post(
    "/{run_id}/save",
    response_model=SaveTailorRunResponse,
    summary="Atomically save a verified tailor run as a new resume",
)
def post_save_tailor_run(
    run_id: uuid.UUID,
    payload: SaveTailorRunRequest,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> SaveTailorRunResponse:
    with request.app.state.session_factory() as session:
        return save_tailor_run(session, user.id, run_id, payload)


@router.get(
    "/{run_id}/events",
    summary="Stream tailor run progress over Server-Sent Events",
)
async def stream_tailor_run_events(
    run_id: uuid.UUID,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> StreamingResponse:
    def load_snapshot() -> TailorRunResponse:
        with request.app.state.session_factory() as session:
            return get_tailor_run(session, user.id, run_id)

    first = await run_in_threadpool(load_snapshot)

    async def event_stream() -> AsyncGenerator[str, None]:
        snapshot = first
        last_signature = ""
        for poll in range(STREAM_MAX_POLLS):
            signature = f"{snapshot.status}:{snapshot.revision}:{len(snapshot.proposals)}"
            if signature != last_signature:
                last_signature = signature
                yield f"event: progress\ndata: {snapshot.model_dump_json()}\n\n"
            elif poll % KEEPALIVE_EVERY_POLLS == 0:
                yield ": keep-alive\n\n"
            if snapshot.status in ("completed", "failed"):
                return
            await asyncio.sleep(STREAM_POLL_SECONDS)
            if await request.is_disconnected():
                return
            try:
                snapshot = await run_in_threadpool(load_snapshot)
            except HTTPException:
                return
        yield f"event: timeout\ndata: {json.dumps({'id': str(run_id)})}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
