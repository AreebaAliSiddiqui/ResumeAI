"""Quick Tailor job creation, status inspection, retry, and signed outputs."""

import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import HTTPException, status
from pydantic import BaseModel, Field, StringConstraints
from resumeai_llm.languages import TailorLanguage
from sqlalchemy import select
from sqlalchemy.orm import Session

from resumeai_api.models.file import FileRecord
from resumeai_api.models.job import JobRecord
from resumeai_api.repositories.entities import FileRepository, JobRepository
from resumeai_api.schemas.ai import PrivacyReport
from resumeai_api.services.ai_usage import require_ai_run
from resumeai_api.services.storage import StorageService

QUICK_TAILOR_JOB_TYPE = "quick_tailor"


class CreateTailorJobRequest(BaseModel):
    """Request to queue a Quick Tailor job for an uploaded resume."""

    file_id: uuid.UUID
    job_description: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=20, max_length=15000)
    ]
    language: TailorLanguage = Field(
        default="auto", description="Keeps the language of the resume by default."
    )


class TailorOutputFile(BaseModel):
    """Signed download link for a generated PDF or DOCX artifact."""

    format: str
    filename: str
    download_url: str


class TailorJobResponse(BaseModel):
    """Status and outputs for a Quick Tailor job."""

    id: uuid.UUID
    status: str
    stage: str
    progress: int
    error_message: str | None
    tailored_preview: str | None
    outputs: list[TailorOutputFile]
    # Job requirements that the resume does not show.
    gaps: list[str]
    # How many values of each kind were hidden from the AI provider. None if no AI was used.
    redactions: dict[str, int] | None
    # Set while the job waits for a provider to become available.
    run_after: datetime | None
    created_at: datetime
    updated_at: datetime


def _is_expired(record: FileRecord) -> bool:
    if record.expires_at is None:
        return False
    # SQLite returns naive datetimes.
    expires_at = record.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    return expires_at <= datetime.now(UTC)


def _extract_stage_and_progress(job: JobRecord) -> tuple[str, int]:
    payload = job.payload or {}
    result = job.result or {}
    if job.status == "done":
        return ("done", 100)
    raw_stage = result.get("stage") or payload.get("stage") or job.status
    raw_progress = result.get("progress") or payload.get("progress") or 10
    return (str(raw_stage), int(str(raw_progress)))


def _build_outputs(job: JobRecord, storage: StorageService | None) -> list[TailorOutputFile]:
    if job.status != "done" or not job.result:
        return []
    raw_outputs = job.result.get("outputs")
    if not isinstance(raw_outputs, list) or storage is None:
        return []
    outputs: list[TailorOutputFile] = []
    for item in raw_outputs:
        if not isinstance(item, dict):
            continue
        fmt = str(item.get("format", ""))
        key = str(item.get("object_key", ""))
        filename = str(item.get("filename", f"tailored-resume.{fmt}"))
        if fmt and key:
            url = storage.create_presigned_download_url(key, filename, expires_in=3600)
            outputs.append(TailorOutputFile(format=fmt, filename=filename, download_url=url))
    return outputs


def _privacy_report(job: JobRecord) -> PrivacyReport | None:
    raw = (job.result or {}).get("privacy")
    return PrivacyReport.model_validate(raw) if isinstance(raw, dict) else None


def to_tailor_job_response(job: JobRecord, storage: StorageService | None) -> TailorJobResponse:
    """Serialize a JobRecord into TailorJobResponse with signed output URLs."""
    stage, progress = _extract_stage_and_progress(job)
    result = job.result or {}
    preview = result.get("tailored_text")
    gaps = result.get("gaps")
    report = _privacy_report(job)
    return TailorJobResponse(
        id=job.id,
        status=job.status,
        stage=stage,
        progress=progress,
        error_message=job.error_message,
        tailored_preview=preview if isinstance(preview, str) else None,
        outputs=_build_outputs(job, storage),
        gaps=[str(gap) for gap in gaps] if isinstance(gaps, list) else [],
        redactions=report.redactions if report else None,
        run_after=job.run_after if job.status == "queued" else None,
        created_at=job.created_at,
        updated_at=job.updated_at,
    )


def create_tailor_job(
    session: Session,
    user_id: uuid.UUID,
    payload: CreateTailorJobRequest,
    daily_limit: int,
) -> TailorJobResponse:
    """Verify user owns the uploaded file and queue a Quick Tailor job."""
    file_repo = FileRepository(session)
    file_record = file_repo.get(user_id=user_id, record_id=payload.file_id)
    if file_record is None or file_record.purpose != "upload" or _is_expired(file_record):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Your uploaded resume was not found or has expired. Please upload it again.",
        )

    quota_day = require_ai_run(session, user_id, daily_limit)
    job = JobRecord(
        user_id=user_id,
        job_type=QUICK_TAILOR_JOB_TYPE,
        status="queued",
        payload={
            "file_id": str(file_record.id),
            "object_key": file_record.object_key,
            "original_filename": file_record.original_filename,
            "job_description": payload.job_description,
            "language": payload.language,
            # The worker gives the run back if the job fails.
            "quota_day": quota_day.isoformat(),
            "queued_at": datetime.now(UTC).isoformat(),
            "stage": "reading",
            "progress": 25,
        },
    )
    session.add(job)
    session.commit()
    session.refresh(job)
    return to_tailor_job_response(job, None)


def get_tailor_job(
    session: Session,
    user_id: uuid.UUID,
    job_id: uuid.UUID,
    storage: StorageService | None,
) -> TailorJobResponse:
    """Fetch a single Quick Tailor job owned by the authenticated user."""
    repo = JobRepository(session)
    job = repo.get(user_id=user_id, record_id=job_id)
    if job is None or job.job_type != QUICK_TAILOR_JOB_TYPE:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Quick Tailor job not found.",
        )
    return to_tailor_job_response(job, storage)


def get_tailor_privacy(session: Session, user_id: uuid.UUID, job_id: uuid.UUID) -> PrivacyReport:
    """What a finished job sent to the AI provider."""
    job = JobRepository(session).get(user_id=user_id, record_id=job_id)
    report = (
        _privacy_report(job) if job is not None and job.job_type == QUICK_TAILOR_JOB_TYPE else None
    )
    if report is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Nothing was sent to an AI provider for this job.",
        )
    return report


def list_tailor_jobs(
    session: Session,
    user_id: uuid.UUID,
    storage: StorageService | None,
) -> list[TailorJobResponse]:
    """List recent Quick Tailor jobs owned by the authenticated user."""
    stmt = (
        select(JobRecord)
        .where(JobRecord.user_id == user_id, JobRecord.job_type == QUICK_TAILOR_JOB_TYPE)
        .order_by(JobRecord.created_at.desc())
        .limit(20)
    )
    jobs = list(session.scalars(stmt).all())
    return [to_tailor_job_response(job, storage) for job in jobs]


def retry_tailor_job(
    session: Session,
    user_id: uuid.UUID,
    job_id: uuid.UUID,
    daily_limit: int,
) -> TailorJobResponse:
    """Reset a failed Quick Tailor job back to queued for retry."""
    repo = JobRepository(session)
    job = repo.get(user_id=user_id, record_id=job_id)
    if job is None or job.job_type != QUICK_TAILOR_JOB_TYPE:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Quick Tailor job not found.",
        )
    if job.status == "queued":
        return to_tailor_job_response(job, None)
    if job.status != "failed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only failed jobs can be retried.",
        )
    payload = dict(job.payload or {})
    file_record = FileRepository(session).get(
        user_id=user_id, record_id=uuid.UUID(str(payload["file_id"]))
    )
    if file_record is None or _is_expired(file_record):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Your uploaded resume has expired. Please upload it again.",
        )
    payload["quota_day"] = require_ai_run(session, user_id, daily_limit).isoformat()
    payload["queued_at"] = datetime.now(UTC).isoformat()
    payload["stage"] = "reading"
    payload["progress"] = 25
    job.status = "queued"
    job.error_message = None
    # Otherwise the stage reached by the failed attempt would still be shown.
    job.result = None
    job.run_after = None
    job.payload = payload
    session.commit()
    session.refresh(job)
    return to_tailor_job_response(job, None)
