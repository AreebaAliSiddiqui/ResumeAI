"""Quick Tailor job endpoints and Server-Sent Events progress stream."""

import asyncio
import json
import uuid
from collections.abc import AsyncGenerator
from typing import Annotated

from fastapi import APIRouter, Depends, Request, status
from fastapi.responses import StreamingResponse

from resumeai_api.core.auth import get_current_user
from resumeai_api.models.user import User
from resumeai_api.services.storage import StorageService, build_storage_service
from resumeai_api.services.tailor import (
    CreateTailorJobRequest,
    TailorJobResponse,
    create_tailor_job,
    get_tailor_job,
    list_tailor_jobs,
    retry_tailor_job,
)

router = APIRouter(prefix="/v1/tailor/jobs", tags=["tailor"])


def _resolve_optional_storage(request: Request) -> StorageService | None:
    injected: StorageService | None = getattr(request.app.state, "storage_service", None)
    if injected is not None:
        return injected
    return build_storage_service(request.app.state.settings)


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
        return create_tailor_job(session, user.id, payload)


@router.get(
    "",
    response_model=list[TailorJobResponse],
    summary="List Quick Tailor jobs and signed outputs",
)
def get_tailor_jobs(
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> list[TailorJobResponse]:
    storage = _resolve_optional_storage(request)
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
) -> TailorJobResponse:
    storage = _resolve_optional_storage(request)
    with request.app.state.session_factory() as session:
        return get_tailor_job(session, user.id, job_id, storage)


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
        return retry_tailor_job(session, user.id, job_id)


@router.get(
    "/{job_id}/events",
    summary="Stream Quick Tailor job progress over Server-Sent Events",
)
async def stream_tailor_job_events(
    job_id: uuid.UUID,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> StreamingResponse:
    storage = _resolve_optional_storage(request)
    session_factory = request.app.state.session_factory

    async def event_stream() -> AsyncGenerator[str, None]:
        last_signature = ""
        for _ in range(300):
            if await request.is_disconnected():
                break
            with session_factory() as session:
                snapshot = get_tailor_job(session, user.id, job_id, storage)
            payload_json = snapshot.model_dump_json()
            signature = f"{snapshot.status}:{snapshot.stage}:{snapshot.progress}"
            if signature != last_signature:
                last_signature = signature
                yield f"event: progress\ndata: {payload_json}\n\n"
            if snapshot.status in ("done", "failed"):
                break
            await asyncio.sleep(0.4)
        else:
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
