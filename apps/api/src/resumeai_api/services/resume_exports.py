"""Preview rendering and cached PDF, DOCX and thumbnail exports of saved resumes."""

import hashlib
import json
import logging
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
from resumeai_api.rendering.design import TEMPLATES, ResolvedStyle, resolve_style
from resumeai_api.rendering.render import RENDER_VERSION, render_html, render_json, render_text
from resumeai_api.rendering.view import ResumeView, build_view
from resumeai_api.schemas.ats import AtsReport
from resumeai_api.schemas.resume import ResumeDocument
from resumeai_api.services.ats_lens import analyze_pdf
from resumeai_api.services.storage import StorageService

logger = logging.getLogger("resumeai_api.resume_exports")

RESUME_EXPORT_JOB_TYPE = "resume_export"

ExportFormat = Literal["pdf", "docx", "thumbnail"]
TextFormat = Literal["text", "json"]
EXTENSIONS: dict[ExportFormat, str] = {"pdf": "pdf", "docx": "docx", "thumbnail": "png"}
# Exports embed only the fonts they use, so even a long resume is far smaller.
MAX_ATS_PDF_BYTES = 20 * 1024 * 1024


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


def get_owned_resume(session: Session, user_id: uuid.UUID, resume_id: uuid.UUID) -> Resume:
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


def to_export_response(
    job: JobRecord, title: str, storage: StorageService | None
) -> ResumeExportResponse:
    payload = job.payload or {}
    result = job.result or {}
    export_format = str(payload.get("format", ""))
    filename = _filename(title, str(payload.get("object_key", "")).rsplit(".", 1)[-1])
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


def load_design(
    session: Session, resume: Resume
) -> tuple[ResumeDocument, ResumeView, ResolvedStyle]:
    """The saved resume as it will be drawn."""
    slug = session.scalar(select(Template.slug).where(Template.id == resume.template_id))
    doc = ResumeDocument.model_validate(resume.content or {})
    return doc, build_view(doc), resolve_style(slug, doc.meta.style)


def export_key(
    prefix: str, export_format: ExportFormat, view: ResumeView, style: ResolvedStyle
) -> str:
    """A file key that changes when the content or the design does."""
    fingerprint = json.dumps(
        [RENDER_VERSION, export_format, view, style.to_dict()], sort_keys=True, ensure_ascii=False
    )
    cache_key = hashlib.sha256(fingerprint.encode("utf-8")).hexdigest()
    return f"{prefix}{cache_key}.{EXTENSIONS[export_format]}"


def create_export(
    session: Session,
    user_id: uuid.UUID,
    resume_id: uuid.UUID,
    export_format: ExportFormat,
    storage: StorageService,
) -> ResumeExportResponse:
    """Queue an export, or reuse one with identical content and design."""
    resume = get_owned_resume(session, user_id, resume_id)
    _, view, style = load_design(session, resume)
    return queue_export(
        session,
        user_id,
        {"resume_id": str(resume_id)},
        view,
        style,
        export_format,
        prefix=export_prefix(user_id, resume_id),
        title=resume.title,
        storage=storage,
    )


def queue_export(
    session: Session,
    user_id: uuid.UUID,
    owner: dict[str, object],
    view: ResumeView,
    style: ResolvedStyle,
    export_format: ExportFormat,
    *,
    prefix: str,
    title: str,
    storage: StorageService,
) -> ResumeExportResponse:
    """Queue a file for the worker. ``owner`` is stored to find the job of an export again."""
    object_key = export_key(prefix, export_format, view, style)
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
        return to_export_response(existing, title, storage)

    payload: dict[str, object] = {
        **owner,
        "format": export_format,
        "object_key": object_key,
        "filename": _filename(title, EXTENSIONS[export_format]),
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
    return to_export_response(job, title, storage)


def get_export_job(
    session: Session, user_id: uuid.UUID, owner: dict[str, object], job_id: uuid.UUID
) -> JobRecord:
    job = session.scalar(
        select(JobRecord).where(
            JobRecord.id == job_id,
            JobRecord.user_id == user_id,
            JobRecord.job_type == RESUME_EXPORT_JOB_TYPE,
        )
    )
    if job is None or not owner.items() <= (job.payload or {}).items():
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Export not found.")
    return job


def get_export(
    session: Session,
    user_id: uuid.UUID,
    resume_id: uuid.UUID,
    job_id: uuid.UUID,
    storage: StorageService | None,
) -> ResumeExportResponse:
    resume = get_owned_resume(session, user_id, resume_id)
    job = get_export_job(session, user_id, {"resume_id": str(resume_id)}, job_id)
    return to_export_response(job, resume.title, storage)


def get_ats_report(
    session: Session,
    user_id: uuid.UUID,
    resume_id: uuid.UUID,
    job_id: uuid.UUID,
    storage: StorageService,
) -> AtsReport:
    """Re-parse a finished PDF export and compare it with the saved resume."""
    resume = get_owned_resume(session, user_id, resume_id)
    job = get_export_job(session, user_id, {"resume_id": str(resume_id)}, job_id)
    payload = job.payload or {}
    if payload.get("format") != "pdf":
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="ATS Lens can only read PDF exports."
        )
    if job.status != "done":
        raise HTTPException(status.HTTP_409_CONFLICT, detail="The PDF is not ready yet.")
    doc, view, style = load_design(session, resume)
    object_key = export_key(export_prefix(user_id, resume_id), "pdf", view, style)
    if payload.get("object_key") != object_key:
        # Comparing an old file with the new content would report fields as lost.
        raise HTTPException(
            status.HTTP_409_CONFLICT, detail="The resume has changed since this PDF was exported."
        )
    # The download and the parsing are slow, so do not hold a database connection meanwhile.
    session.commit()
    raw_bytes = storage.read_object(object_key, MAX_ATS_PDF_BYTES)
    try:
        return analyze_pdf(raw_bytes, doc)
    except Exception as exc:
        # Only the type, since other details could contain resume text.
        logger.warning("ATS Lens could not read export %s: %s", job_id, type(exc).__name__)
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="This PDF could not be read. Export it again, then retry.",
        ) from exc


def render_text_export(
    session: Session, user_id: uuid.UUID, resume_id: uuid.UUID, text_format: TextFormat
) -> tuple[str, str]:
    """Return the filename and body of a plain text or JSON Resume export."""
    resume = get_owned_resume(session, user_id, resume_id)
    doc = ResumeDocument.model_validate(resume.content or {})
    if text_format == "json":
        return _filename(resume.title, "json"), render_json(doc)
    return _filename(resume.title, "txt"), render_text(build_view(doc))


def discard_exports(session: Session, user_id: uuid.UUID, prefix: str) -> None:
    """Drop the export jobs under a prefix and let the cleanup worker delete their files."""
    session.execute(
        update(FileRecord)
        .where(
            FileRecord.user_id == user_id,
            FileRecord.object_key.startswith(prefix, autoescape=True),
        )
        .values(expires_at=datetime.now(UTC))
    )
    session.execute(
        delete(JobRecord).where(
            JobRecord.user_id == user_id,
            JobRecord.job_type == RESUME_EXPORT_JOB_TYPE,
            JobRecord.payload["object_key"].as_string().startswith(prefix, autoescape=True),
        )
    )
