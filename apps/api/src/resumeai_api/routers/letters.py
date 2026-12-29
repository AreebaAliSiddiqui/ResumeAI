"""Cover letters and recruiter messages for saved jobs."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Request, status

from resumeai_api.core.auth import get_current_user
from resumeai_api.core.llm import get_llm_gateway
from resumeai_api.models.user import User
from resumeai_api.schemas.letter import (
    JobLettersResponse,
    LetterExportRequest,
    LetterResponse,
    UpdateLetterRequest,
    WriteLetterRequest,
    WriteLetterResponse,
)
from resumeai_api.services import letters
from resumeai_api.services.resume_exports import PreviewResponse, ResumeExportResponse
from resumeai_api.services.storage import (
    StorageService,
    get_optional_storage_service,
    get_storage_service,
)

router = APIRouter(prefix="/v1", tags=["letters"])

CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get(
    "/jobs/{job_id}/letters",
    response_model=JobLettersResponse,
    summary="Letters of a saved job, and the resumes they can be based on",
)
def get_letters(job_id: uuid.UUID, request: Request, user: CurrentUser) -> JobLettersResponse:
    with request.app.state.session_factory() as session:
        return letters.list_letters(session, user.id, job_id)


@router.post(
    "/jobs/{job_id}/letters",
    response_model=WriteLetterResponse,
    summary="Write a cover letter or recruiter message, checked by Truth Guard",
)
def post_letter(
    job_id: uuid.UUID, payload: WriteLetterRequest, request: Request, user: CurrentUser
) -> WriteLetterResponse:
    with request.app.state.session_factory() as session:
        return letters.write_job_letter(
            session,
            user,
            job_id,
            payload,
            get_llm_gateway(request.app),
            request.app.state.settings.ai_daily_run_limit,
        )


@router.put("/letters/{letter_id}", response_model=LetterResponse, summary="Save an edited letter")
def put_letter(
    letter_id: uuid.UUID, payload: UpdateLetterRequest, request: Request, user: CurrentUser
) -> LetterResponse:
    with request.app.state.session_factory() as session:
        return letters.update_letter(session, user.id, letter_id, payload)


@router.delete(
    "/letters/{letter_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete a letter"
)
def remove_letter(letter_id: uuid.UUID, request: Request, user: CurrentUser) -> None:
    with request.app.state.session_factory() as session:
        letters.delete_letter(session, user.id, letter_id)


@router.post(
    "/letters/{letter_id}/check",
    response_model=LetterResponse,
    summary="Check a letter with Truth Guard after an edit",
)
def post_check(letter_id: uuid.UUID, request: Request, user: CurrentUser) -> LetterResponse:
    with request.app.state.session_factory() as session:
        return letters.check_saved_letter(
            session,
            user,
            letter_id,
            get_llm_gateway(request.app),
            request.app.state.settings.ai_daily_run_limit,
        )


@router.get(
    "/letters/{letter_id}/preview",
    response_model=PreviewResponse,
    summary="Render a cover letter in the design of its resume",
)
def get_preview(letter_id: uuid.UUID, request: Request, user: CurrentUser) -> PreviewResponse:
    with request.app.state.session_factory() as session:
        return letters.preview_letter(session, user.id, letter_id)


@router.post(
    "/letters/{letter_id}/exports",
    response_model=ResumeExportResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Export a cover letter that passed Truth Guard as PDF or DOCX",
)
def post_export(
    letter_id: uuid.UUID,
    payload: LetterExportRequest,
    request: Request,
    user: CurrentUser,
    storage: Annotated[StorageService, Depends(get_storage_service)],
) -> ResumeExportResponse:
    with request.app.state.session_factory() as session:
        return letters.export_letter(session, user.id, letter_id, payload, storage)


@router.get(
    "/letters/{letter_id}/exports/{export_id}",
    response_model=ResumeExportResponse,
    summary="Get the status and download link of a cover letter export",
)
def get_export(
    letter_id: uuid.UUID,
    export_id: uuid.UUID,
    request: Request,
    user: CurrentUser,
    storage: Annotated[StorageService | None, Depends(get_optional_storage_service)],
) -> ResumeExportResponse:
    with request.app.state.session_factory() as session:
        return letters.get_letter_export(session, user.id, letter_id, export_id, storage)
