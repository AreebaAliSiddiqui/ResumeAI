"""CRUD, version snapshot, template, and multi-format import endpoints for resumes."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from fastapi.responses import JSONResponse

from resumeai_api.core.auth import get_current_user
from resumeai_api.core.llm import get_llm_gateway
from resumeai_api.models.user import User
from resumeai_api.schemas.resume import (
    CreateResumeRequest,
    ImportTextRequest,
    RenameResumeRequest,
    ResumeConflictResponse,
    ResumeImportResponse,
    ResumeResponse,
    ResumeSummaryResponse,
    ResumeVersionResponse,
    ResumeVersionSummaryResponse,
    TemplateResponse,
    UpdateResumeRequest,
)
from resumeai_api.services.import_pipeline.errors import ResumeImportError
from resumeai_api.services.import_pipeline.service import import_resume_file, import_resume_text
from resumeai_api.services.resumes import (
    create_resume,
    delete_resume,
    duplicate_resume,
    get_resume,
    get_resume_version,
    list_resume_versions,
    list_resumes,
    list_templates,
    rename_resume,
    restore_resume,
    update_resume,
)

router = APIRouter(prefix="/v1/resumes", tags=["resumes"])
templates_router = APIRouter(prefix="/v1/templates", tags=["templates"])


@templates_router.get(
    "",
    response_model=list[TemplateResponse],
    summary="List available resume templates",
)
def get_templates(request: Request) -> list[TemplateResponse]:
    with request.app.state.session_factory() as session:
        return list_templates(session)


@router.get(
    "",
    response_model=list[ResumeSummaryResponse],
    summary="List authenticated user's resumes",
)
def get_resumes(
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> list[ResumeSummaryResponse]:
    with request.app.state.session_factory() as session:
        return list_resumes(session, user.id)


@router.post(
    "",
    response_model=ResumeResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new structured resume or start blank",
)
def create_new_resume(
    payload: CreateResumeRequest,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> ResumeResponse:
    with request.app.state.session_factory() as session:
        return create_resume(session, user.id, payload)


@router.post(
    "/import",
    response_model=ResumeImportResponse,
    summary="Import a resume from PDF, scanned PDF, DOCX, LinkedIn export ZIP, or TXT",
)
def import_resume_upload(
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
    file: Annotated[UploadFile, File(...)],
    title: Annotated[str | None, Form()] = None,
    create_draft: Annotated[bool, Form()] = True,
    use_llm: Annotated[bool, Form()] = True,
) -> ResumeImportResponse:
    # A plain function runs in a worker thread, so slow OCR and LLM calls do not block the API.
    # One byte over the limit is enough to reject the file without loading all of it.
    raw_bytes = file.file.read(request.app.state.settings.max_upload_bytes + 1)
    try:
        with request.app.state.session_factory() as session:
            return import_resume_file(
                raw_bytes=raw_bytes,
                filename=file.filename or "upload",
                content_type=file.content_type,
                settings=request.app.state.settings,
                session=session,
                user=user,
                gateway=get_llm_gateway(request.app) if use_llm else None,
                title=title,
                create_draft=create_draft,
                use_llm=use_llm,
            )
    except ResumeImportError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post(
    "/import/text",
    response_model=ResumeImportResponse,
    summary="Import a resume from pasted plain text",
)
def import_pasted_resume(
    payload: ImportTextRequest,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> ResumeImportResponse:
    try:
        with request.app.state.session_factory() as session:
            return import_resume_text(
                text=payload.text,
                settings=request.app.state.settings,
                session=session,
                user=user,
                gateway=get_llm_gateway(request.app) if payload.use_llm else None,
                title=payload.title,
                create_draft=payload.create_draft,
                use_llm=payload.use_llm,
            )
    except ResumeImportError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get(
    "/{resume_id}",
    response_model=ResumeResponse,
    summary="Fetch a resume with structured content, source text, and confidence scores",
)
def read_resume(
    resume_id: uuid.UUID,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> ResumeResponse:
    with request.app.state.session_factory() as session:
        return get_resume(session, user.id, resume_id)


@router.put(
    "/{resume_id}",
    response_model=ResumeResponse,
    responses={409: {"model": ResumeConflictResponse, "description": "Stale version conflict"}},
    summary="Save a resume with optimistic concurrency version checking",
)
def save_resume(
    resume_id: uuid.UUID,
    payload: UpdateResumeRequest,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> ResumeResponse | JSONResponse:
    with request.app.state.session_factory() as session:
        return update_resume(session, user.id, resume_id, payload)


@router.delete(
    "/{resume_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Soft-delete a resume (can be restored via /restore)",
)
def remove_resume(
    resume_id: uuid.UUID,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> None:
    with request.app.state.session_factory() as session:
        delete_resume(session, user.id, resume_id)


@router.patch(
    "/{resume_id}",
    response_model=ResumeResponse,
    summary="Rename a resume",
)
def rename_resume_endpoint(
    resume_id: uuid.UUID,
    payload: RenameResumeRequest,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> ResumeResponse:
    with request.app.state.session_factory() as session:
        return rename_resume(session, user.id, resume_id, payload.title)


@router.post(
    "/{resume_id}/duplicate",
    response_model=ResumeResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Duplicate a resume into a new draft",
)
def duplicate_resume_endpoint(
    resume_id: uuid.UUID,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> ResumeResponse:
    with request.app.state.session_factory() as session:
        return duplicate_resume(session, user.id, resume_id)


@router.post(
    "/{resume_id}/restore",
    response_model=ResumeResponse,
    summary="Restore a soft-deleted resume and its version history",
)
def restore_resume_endpoint(
    resume_id: uuid.UUID,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> ResumeResponse:
    with request.app.state.session_factory() as session:
        return restore_resume(session, user.id, resume_id)


@router.get(
    "/{resume_id}/versions",
    response_model=list[ResumeVersionSummaryResponse],
    summary="List immutable version snapshots for a resume",
)
def get_versions(
    resume_id: uuid.UUID,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> list[ResumeVersionSummaryResponse]:
    with request.app.state.session_factory() as session:
        return list_resume_versions(session, user.id, resume_id)


@router.get(
    "/{resume_id}/versions/{version}",
    response_model=ResumeVersionResponse,
    summary="Fetch a specific immutable resume version snapshot",
)
def read_version(
    resume_id: uuid.UUID,
    version: int,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> ResumeVersionResponse:
    with request.app.state.session_factory() as session:
        return get_resume_version(session, user.id, resume_id, version)
