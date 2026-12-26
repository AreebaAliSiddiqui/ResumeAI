"""Quick Tailor job endpoints and Server-Sent Events progress stream."""

import asyncio
import json
import uuid
from collections.abc import AsyncGenerator
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse

from resumeai_api.core.auth import get_current_user
from resumeai_api.models.user import User
from resumeai_api.schemas.ai import PrivacyReport
from resumeai_api.services.storage import StorageService, get_optional_storage_service
from resumeai_api.services.tailor import (
    CreateTailorJobRequest,
    TailorJobResponse,
    create_tailor_job,
    get_tailor_job,
    get_tailor_privacy,
    list_tailor_jobs,
    retry_tailor_job,
)

router = APIRouter(prefix="/v1/tailor/jobs", tags=["tailor"])


OptionalStorage = Annotated[StorageService | None, Depends(get_optional_storage_service)]

STREAM_POLL_SECONDS = 1.0
STREAM_MAX_POLLS = 600
KEEPALIVE_EVERY_POLLS = 15


@router.post(
    "",
    response_model=TailorJobResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Create and queue a Quick Tailor job",
)
def start_tailor_job(
    payload: CreateTailorJobRequest,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> TailorJobResponse:
    with request.app.state.session_factory() as session:
        return create_tailor_job(
            session, user.id, payload, request.app.state.settings.ai_daily_run_limit
        )


@router.get(
    "",
    response_model=list[TailorJobResponse],
    summary="List Quick Tailor jobs and signed outputs",
)
def get_tailor_jobs(
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
    storage: OptionalStorage,
) -> list[TailorJobResponse]:
    with request.app.state.session_factory() as session:
        return list_tailor_jobs(session, user.id, storage)


@router.get(
    "/{job_id}",
    response_model=TailorJobResponse,
    summary="Get Quick Tailor job status and signed outputs",
)
def read_tailor_job(
    job_id: uuid.UUID,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
    storage: OptionalStorage,
) -> TailorJobResponse:
    with request.app.state.session_factory() as session:
        return get_tailor_job(session, user.id, job_id, storage)


@router.get(
    "/{job_id}/privacy",
    response_model=PrivacyReport,
    summary="Show the redacted text that a Quick Tailor job sent to the AI provider",
)
def read_tailor_privacy(
    job_id: uuid.UUID,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> PrivacyReport:
    with request.app.state.session_factory() as session:
        return get_tailor_privacy(session, user.id, job_id)


@router.post(
    "/{job_id}/retry",
    response_model=TailorJobResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Retry a failed Quick Tailor job",
)
def retry_job(
    job_id: uuid.UUID,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> TailorJobResponse:
    with request.app.state.session_factory() as session:
        return retry_tailor_job(
            session, user.id, job_id, request.app.state.settings.ai_daily_run_limit
        )


@router.get(
    "/{job_id}/events",
    summary="Stream Quick Tailor job progress over Server-Sent Events",
)
async def stream_tailor_job_events(
    job_id: uuid.UUID,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
    storage: OptionalStorage,
) -> StreamingResponse:
    def load_snapshot() -> TailorJobResponse:
        with request.app.state.session_factory() as session:
            return get_tailor_job(session, user.id, job_id, storage)

    # Loaded before the response starts, so an unknown job is a normal 404.
    first = await run_in_threadpool(load_snapshot)

    async def event_stream() -> AsyncGenerator[str, None]:
        snapshot = first
        last_signature = ""
        for poll in range(STREAM_MAX_POLLS):
            signature = (
                f"{snapshot.status}:{snapshot.stage}:{snapshot.progress}:{snapshot.run_after}"
            )
            if signature != last_signature:
                last_signature = signature
                yield f"event: progress\ndata: {snapshot.model_dump_json()}\n\n"
            elif poll % KEEPALIVE_EVERY_POLLS == 0:
                yield ": keep-alive\n\n"
            if snapshot.status in ("done", "failed"):
                return
            await asyncio.sleep(STREAM_POLL_SECONDS)
            if await request.is_disconnected():
                return
            try:
                snapshot = await run_in_threadpool(load_snapshot)
            except HTTPException:
                # The job was deleted, for example with its account.
                return
        yield f"event: timeout\ndata: {json.dumps({'id': str(job_id)})}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
