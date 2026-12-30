"""Resume preview, font and export endpoints."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import FileResponse

from resumeai_api.core.auth import get_current_user
from resumeai_api.models.user import User
from resumeai_api.rendering.render import FONT_FILES, FONTS_DIR
from resumeai_api.schemas.ats import AtsReport
from resumeai_api.services.resume_exports import (
    CreateExportRequest,
    PreviewRequest,
    PreviewResponse,
    ResumeExportResponse,
    TextFormat,
    create_export,
    get_ats_report,
    get_export,
    render_preview,
    render_text_export,
)
from resumeai_api.services.storage import (
    StorageService,
    attachment_header,
    get_optional_storage_service,
    get_storage_service,
)

router = APIRouter(tags=["resume-exports"])

CurrentUser = Annotated[User, Depends(get_current_user)]


@router.post(
    "/v1/render/preview",
    response_model=PreviewResponse,
    summary="Render unsaved resume content as HTML pages",
)
def preview_resume(payload: PreviewRequest, _user: CurrentUser) -> PreviewResponse:
    return render_preview(payload)


@router.get(
    "/v1/render/fonts/{filename}",
    response_class=FileResponse,
    summary="Fetch a font used by the resume templates",
)
def read_font(filename: str) -> FileResponse:
    if filename not in FONT_FILES:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Font not found.")
    return FileResponse(
        FONTS_DIR / filename,
        media_type="font/woff2",
        headers={"Cache-Control": "public, max-age=31536000, immutable"},
    )


@router.post(
    "/v1/resumes/{resume_id}/exports",
    response_model=ResumeExportResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Export the saved resume as PDF, DOCX or a thumbnail",
)
def start_export(
    resume_id: uuid.UUID,
    payload: CreateExportRequest,
    request: Request,
    user: CurrentUser,
    storage: Annotated[StorageService, Depends(get_storage_service)],
) -> ResumeExportResponse:
    with request.app.state.session_factory() as session:
        return create_export(session, user.id, resume_id, payload.format, storage)


@router.get(
    "/v1/resumes/{resume_id}/exports/{job_id}",
    response_model=ResumeExportResponse,
    summary="Get the status and download link of an export",
)
def read_export(
    resume_id: uuid.UUID,
    job_id: uuid.UUID,
    request: Request,
    user: CurrentUser,
    storage: Annotated[StorageService | None, Depends(get_optional_storage_service)],
) -> ResumeExportResponse:
    with request.app.state.session_factory() as session:
        return get_export(session, user.id, resume_id, job_id, storage)


@router.get(
    "/v1/resumes/{resume_id}/exports/{job_id}/ats",
    response_model=AtsReport,
    summary="Re-parse an exported PDF like an applicant tracking system",
)
def read_ats_report(
    resume_id: uuid.UUID,
    job_id: uuid.UUID,
    request: Request,
    user: CurrentUser,
    storage: Annotated[StorageService, Depends(get_storage_service)],
) -> AtsReport:
    with request.app.state.session_factory() as session:
        return get_ats_report(session, user.id, resume_id, job_id, storage)


@router.get(
    "/v1/resumes/{resume_id}/download/{text_format}",
    response_class=Response,
    summary="Download the saved resume as plain text or JSON Resume",
)
def download_text(
    resume_id: uuid.UUID, text_format: TextFormat, request: Request, user: CurrentUser
) -> Response:
    with request.app.state.session_factory() as session:
        filename, body = render_text_export(session, user.id, resume_id, text_format)
    media_type = "application/json" if text_format == "json" else "text/plain; charset=utf-8"
    return Response(
        body, media_type=media_type, headers={"Content-Disposition": attachment_header(filename)}
    )
