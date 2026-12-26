"""Preview rendering and cached PDF, DOCX and thumbnail exports of saved resumes."""

import hashlib
import json
import re
import uuid
from datetime import UTC, datetime
from typing import Literal

from fastapi import HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from resumeai_api.models.file import FileRecord
from resumeai_api.models.job import JobRecord
from resumeai_api.models.resume import Resume
from resumeai_api.models.template import Template
from resumeai_api.rendering.design import TEMPLATES, resolve_style
from resumeai_api.rendering.render import RENDER_VERSION, render_html, render_json, render_text
from resumeai_api.rendering.view import build_view
from resumeai_api.schemas.resume import ResumeDocument
from resumeai_api.services.storage import StorageService

RESUME_EXPORT_JOB_TYPE = "resume_export"

ExportFormat = Literal["pdf", "docx", "thumbnail"]
TextFormat = Literal["text", "json"]
EXTENSIONS: dict[ExportFormat, str] = {"pdf": "pdf", "docx": "docx", "thumbnail": "png"}


class PreviewRequest(BaseModel):
    """Unsaved resume content to render in one or more templates."""

    content: ResumeDocument
    template_slugs: list[str] = Field(..., min_length=1, max_length=len(TEMPLATES))


class PreviewResponse(BaseModel):
    """Rendered pages by template slug, with the page geometry needed to spot overflow."""

    pages: dict[str, str]
    page_width_mm: float
    page_height_mm: float
    margin_mm: float


class CreateExportRequest(BaseModel):
    """Request to export the saved version of a resume."""

    format: ExportFormat


class ResumeExportResponse(BaseModel):
    """Status of an export and, once finished, its download link."""

    id: uuid.UUID
    format: str
    status: str
    error_message: str | None
    page_count: int | None
    filename: str
    download_url: str | None
    created_at: datetime


def render_preview(payload: PreviewRequest) -> PreviewResponse:
    unknown = [slug for slug in payload.template_slugs if slug not in TEMPLATES]
    if unknown:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unknown template.")
    view = build_view(payload.content)
    styles = {
        slug: resolve_style(slug, payload.content.meta.style) for slug in payload.template_slugs
    }
    geometry = next(iter(styles.values()))
    return PreviewResponse(
        pages={slug: render_html(view, style, embed_fonts=False) for slug, style in styles.items()},
        page_width_mm=geometry.page_width_mm,
        page_height_mm=geometry.page_height_mm,
        margin_mm=geometry.margin_mm,
    )


def _get_resume(session: Session, user_id: uuid.UUID, resume_id: uuid.UUID) -> Resume:
    resume = session.scalar(
        select(Resume).where(
            Resume.id == resume_id, Resume.user_id == user_id, Resume.deleted_at.is_(None)
        )
    )
    if resume is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Resume not found.")
    return resume


def _filename(title: str, extension: str) -> str:
    stem = re.sub(r'[\x00-\x1f\s<>:"/\\|?*]+', " ", title).strip(" .")[:200] or "resume"
    return f"{stem}.{extension}"


def export_prefix(user_id: uuid.UUID, resume_id: uuid.UUID) -> str:
    # Account deletion removes everything under "outputs/<user id>/".
    return f"outputs/{user_id}/resumes/{resume_id}/"


def _file_is_available(session: Session, user_id: uuid.UUID, object_key: str) -> bool:
    record = session.scalar(
        select(FileRecord).where(FileRecord.user_id == user_id, FileRecord.object_key == object_key)
    )
    if record is None:
        return False
    if record.expires_at is None:
        return True
    # SQLite returns naive datetimes.
    expires_at = record.expires_at.replace(tzinfo=record.expires_at.tzinfo or UTC)
    return expires_at > datetime.now(UTC)


def _to_response(
    job: JobRecord, resume: Resume, storage: StorageService | None
) -> ResumeExportResponse:
    payload = job.payload or {}
    result = job.result or {}
    export_format = str(payload.get("format", ""))
    filename = _filename(resume.title, str(payload.get("object_key", "")).rsplit(".", 1)[-1])
    page_count = result.get("page_count")
    url = None
    if job.status == "done" and storage is not None:
        url = storage.create_presigned_download_url(str(payload["object_key"]), filename)
    return ResumeExportResponse(
        id=job.id,
        format=export_format,
        status=job.status,
        error_message=job.error_message,
        page_count=page_count if isinstance(page_count, int) else None,
        filename=filename,
        download_url=url,
        created_at=job.created_at,
    )


def create_export(
    session: Session,
    user_id: uuid.UUID,
    resume_id: uuid.UUID,
    export_format: ExportFormat,
    storage: StorageService,
) -> ResumeExportResponse:
    """Queue an export, or reuse one with identical content and design."""
    resume = _get_resume(session, user_id, resume_id)
    slug = session.scalar(select(Template.slug).where(Template.id == resume.template_id))
    doc = ResumeDocument.model_validate(resume.content or {})
    view = build_view(doc)
    style = resolve_style(slug, doc.meta.style)
    fingerprint = json.dumps(
        [RENDER_VERSION, export_format, view, style.to_dict()], sort_keys=True, ensure_ascii=False
    )
    cache_key = hashlib.sha256(fingerprint.encode("utf-8")).hexdigest()
    object_key = f"{export_prefix(user_id, resume_id)}{cache_key}.{EXTENSIONS[export_format]}"

    existing = session.scalar(
        select(JobRecord)
        .where(
            JobRecord.user_id == user_id,
            JobRecord.job_type == RESUME_EXPORT_JOB_TYPE,
            JobRecord.status.in_(("queued", "processing", "done")),
            JobRecord.payload["object_key"].as_string() == object_key,
        )
        .order_by(JobRecord.created_at.desc())
        .limit(1)
    )
    if existing is not None and (
        existing.status != "done" or _file_is_available(session, user_id, object_key)
    ):
        return _to_response(existing, resume, storage)

    payload: dict[str, object] = {
        "resume_id": str(resume_id),
        "format": export_format,
        "object_key": object_key,
        "filename": _filename(resume.title, EXTENSIONS[export_format]),
        "style": style.to_dict(),
    }
    if export_format == "docx":
        payload["view"] = view
    else:
        payload["html"] = render_html(view, style, embed_fonts=True)
    job = JobRecord(
        user_id=user_id, job_type=RESUME_EXPORT_JOB_TYPE, status="queued", payload=payload
    )
    session.add(job)
    session.commit()
    session.refresh(job)
    return _to_response(job, resume, storage)


def get_export(
    session: Session,
    user_id: uuid.UUID,
    resume_id: uuid.UUID,
    job_id: uuid.UUID,
    storage: StorageService | None,
) -> ResumeExportResponse:
    resume = _get_resume(session, user_id, resume_id)
    job = session.scalar(
        select(JobRecord).where(
            JobRecord.id == job_id,
            JobRecord.user_id == user_id,
            JobRecord.job_type == RESUME_EXPORT_JOB_TYPE,
        )
    )
    if job is None or (job.payload or {}).get("resume_id") != str(resume_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Export not found.")
    return _to_response(job, resume, storage)


def render_text_export(
    session: Session, user_id: uuid.UUID, resume_id: uuid.UUID, text_format: TextFormat
) -> tuple[str, str]:
    """Return the filename and body of a plain text or JSON Resume export."""
    resume = _get_resume(session, user_id, resume_id)
    doc = ResumeDocument.model_validate(resume.content or {})
    if text_format == "json":
        return _filename(resume.title, "json"), render_json(doc)
    return _filename(resume.title, "txt"), render_text(build_view(doc))


def discard_exports(session: Session, user_id: uuid.UUID, resume_id: uuid.UUID) -> None:
    """Drop a deleted resume's export jobs and let the cleanup worker delete its files."""
    session.execute(
        update(FileRecord)
        .where(
            FileRecord.user_id == user_id,
            FileRecord.object_key.startswith(export_prefix(user_id, resume_id), autoescape=True),
        )
        .values(expires_at=datetime.now(UTC))
    )
    session.execute(
        delete(JobRecord).where(
            JobRecord.user_id == user_id,
            JobRecord.job_type == RESUME_EXPORT_JOB_TYPE,
            JobRecord.payload["resume_id"].as_string() == str(resume_id),
        )
    )
