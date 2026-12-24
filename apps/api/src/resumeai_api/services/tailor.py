"""Quick Tailor job creation, status inspection, retry, and signed outputs."""

import uuid
from datetime import datetime

from fastapi import HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from resumeai_api.models.job import JobRecord
from resumeai_api.repositories.entities import FileRepository, JobRepository
from resumeai_api.services.storage import StorageService

QUICK_TAILOR_JOB_TYPE = "quick_tailor"


class CreateTailorJobRequest(BaseModel):
    """Request to queue a Quick Tailor job for an uploaded resume."""

    file_id: uuid.UUID
    job_description: str = Field(..., min_length=20, max_length=15000)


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
    created_at: datetime
    updated_at: datetime


def _extract_stage_and_progress(job: JobRecord) -> tuple[str, int]:
    payload = job.payload or {}
    result = job.result or {}
    if job.status == "done":
        return ("done", 100)
    if job.status == "failed":
        stage = str(payload.get("stage", "failed"))
        return (stage, int(str(payload.get("progress", 0))))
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


def to_tailor_job_response(job: JobRecord, storage: StorageService | None) -> TailorJobResponse:
    """Serialize a JobRecord into TailorJobResponse with signed output URLs."""
    stage, progress = _extract_stage_and_progress(job)
    preview = None
    if job.result and isinstance(job.result.get("tailored_text"), str):
        preview = str(job.result["tailored_text"])
    return TailorJobResponse(
        id=job.id,
        status=job.status,
        stage=stage,
        progress=progress,
        error_message=job.error_message,
        tailored_preview=preview,
        outputs=_build_outputs(job, storage),
        created_at=job.created_at,
        updated_at=job.updated_at,
    )


def create_tailor_job(
    session: Session,
    user_id: uuid.UUID,
    payload: CreateTailorJobRequest,
) -> TailorJobResponse:
    """Verify user owns the uploaded file and queue a Quick Tailor job."""
    file_repo = FileRepository(session)
    file_record = file_repo.get(user_id=user_id, record_id=payload.file_id)
    if file_record is None or file_record.purpose != "upload":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Uploaded resume file not found.",
        )

    job = JobRecord(
        user_id=user_id,
        job_type=QUICK_TAILOR_JOB_TYPE,
        status="queued",
        payload={
            "file_id": str(file_record.id),
            "object_key": file_record.object_key,
            "original_filename": file_record.original_filename,
            "job_description": payload.job_description.strip(),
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
) -> TailorJobResponse:
    """Reset a failed Quick Tailor job back to queued for retry."""
    repo = JobRepository(session)
    job = repo.get(user_id=user_id, record_id=job_id)
    if job is None or job.job_type != QUICK_TAILOR_JOB_TYPE:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Quick Tailor job not found.",
        )
    if job.status not in ("failed", "queued"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only failed jobs can be retried.",
        )
    payload = dict(job.payload or {})
    payload["stage"] = "reading"
    payload["progress"] = 25
    job.status = "queued"
    job.error_message = None
    job.payload = payload
    session.commit()
    session.refresh(job)
    return to_tailor_job_response(job, None)
