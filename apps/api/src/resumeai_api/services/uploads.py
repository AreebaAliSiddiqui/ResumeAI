"""Upload presigning, magic-byte validation, and per-user file confirmation."""

import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

from fastapi import HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from resumeai_api.core.config import Settings
from resumeai_api.models.file import FileRecord
from resumeai_api.services.storage import StorageService

PDF_CONTENT_TYPE = "application/pdf"
DOCX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

ALLOWED_EXTENSIONS: dict[str, str] = {
    ".pdf": PDF_CONTENT_TYPE,
    ".docx": DOCX_CONTENT_TYPE,
}

ZIP_MAGIC_PREFIXES = (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")


class PresignUploadRequest(BaseModel):
    """Request to generate a signed S3/R2 PUT URL for a resume upload."""

    filename: str = Field(..., min_length=1, max_length=255)
    content_type: str = Field(..., min_length=1, max_length=128)
    size_bytes: int = Field(..., ge=0)


class PresignUploadResponse(BaseModel):
    """Signed upload URL and generated per-user object key."""

    upload_id: uuid.UUID
    object_key: str
    upload_url: str
    expires_in: int


class ConfirmUploadRequest(BaseModel):
    """Request to verify and record an uploaded file."""

    object_key: str = Field(..., min_length=1, max_length=512)
    original_filename: str = Field(..., min_length=1, max_length=255)
    content_type: str = Field(..., min_length=1, max_length=128)


class UploadedFileSummary(BaseModel):
    """Confirmed file metadata owned by the authenticated user."""

    id: uuid.UUID
    original_filename: str
    content_type: str
    size_bytes: int
    purpose: str
    created_at: datetime
    expires_at: datetime | None


def _clean_filename(filename: str) -> str:
    """Drop directories and control characters from a client-supplied filename."""
    name = filename.replace("\\", "/").rsplit("/", 1)[-1]
    return "".join(c for c in name if c.isprintable()).strip()


def _to_summary(record: FileRecord) -> UploadedFileSummary:
    return UploadedFileSummary(
        id=record.id,
        original_filename=record.original_filename,
        content_type=record.content_type,
        size_bytes=record.size_bytes,
        purpose=record.purpose,
        created_at=record.created_at,
        expires_at=record.expires_at,
    )


def _find_upload(session: Session, user_id: uuid.UUID, object_key: str) -> FileRecord | None:
    record: FileRecord | None = session.scalar(
        select(FileRecord).where(FileRecord.user_id == user_id, FileRecord.object_key == object_key)
    )
    return record


def _is_issued_key_name(name: str, ext: str) -> bool:
    """Whether a key's last part is exactly ``{uuid}{ext}``, as create_presigned_upload issues."""
    try:
        return name == f"{uuid.UUID(name.removesuffix(ext))}{ext}"
    except ValueError:
        return False


def _resolve_extension(filename: str, content_type: str) -> str:
    ext = Path(filename.strip()).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file type. Only PDF and DOCX files are allowed.",
        )
    expected_ct = ALLOWED_EXTENSIONS[ext]
    normalized_ct = content_type.split(";")[0].strip().lower()
    if normalized_ct and normalized_ct not in (expected_ct, "application/octet-stream"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Content type does not match file extension.",
        )
    return ext


def validate_magic_bytes(header: bytes, ext: str) -> None:
    """Reject empty files, renamed fake PDFs, or non-DOCX archives."""
    if not header:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if ext == ".pdf":
        if not header.startswith(b"%PDF-"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid PDF file: file signature does not match PDF.",
            )
    elif ext == ".docx" and not header.startswith(ZIP_MAGIC_PREFIXES):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid DOCX file: file signature does not match DOCX.",
        )


def create_presigned_upload(
    user_id: uuid.UUID,
    payload: PresignUploadRequest,
    settings: Settings,
    storage: StorageService,
) -> PresignUploadResponse:
    """Validate size/type and issue a signed R2/S3 upload URL under the user's prefix."""
    if payload.size_bytes <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file cannot be empty.",
        )
    if payload.size_bytes > settings.max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="File exceeds the 10 MB upload limit.",
        )

    ext = _resolve_extension(payload.filename, payload.content_type)
    upload_id = uuid.uuid4()
    object_key = f"uploads/{user_id}/{upload_id}{ext}"
    canonical_ct = ALLOWED_EXTENSIONS[ext]
    upload_url = storage.create_presigned_upload_url(
        object_key, canonical_ct, payload.size_bytes, expires_in=900
    )
    return PresignUploadResponse(
        upload_id=upload_id,
        object_key=object_key,
        upload_url=upload_url,
        expires_in=900,
    )


def confirm_upload(
    session: Session,
    user_id: uuid.UUID,
    payload: ConfirmUploadRequest,
    settings: Settings,
    storage: StorageService,
) -> UploadedFileSummary:
    """Verify object ownership, size, and magic bytes, then persist FileRecord."""
    expected_prefix = f"uploads/{user_id}/"
    if not payload.object_key.startswith(expected_prefix):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Upload key does not belong to the authenticated user.",
        )

    ext = _resolve_extension(payload.original_filename, payload.content_type)
    if not _is_issued_key_name(payload.object_key.removeprefix(expected_prefix), ext):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Upload key is not valid for this file.",
        )

    # A repeated confirmation, such as a retried request, returns the existing record.
    existing = _find_upload(session, user_id, payload.object_key)
    if existing is not None:
        return _to_summary(existing)

    size_bytes = storage.get_object_size(payload.object_key)
    if size_bytes is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Uploaded object was not found in storage.",
        )
    if size_bytes <= 0:
        storage.delete_object(payload.object_key)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if size_bytes > settings.max_upload_bytes:
        storage.delete_object(payload.object_key)
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="File exceeds the 10 MB upload limit.",
        )

    header = storage.read_object_header(payload.object_key, byte_count=64)
    try:
        validate_magic_bytes(header, ext)
    except HTTPException:
        storage.delete_object(payload.object_key)
        raise

    record = FileRecord(
        user_id=user_id,
        object_key=payload.object_key,
        original_filename=_clean_filename(payload.original_filename),
        content_type=ALLOWED_EXTENSIONS[ext],
        size_bytes=size_bytes,
        purpose="upload",
        expires_at=datetime.now(UTC) + timedelta(hours=settings.upload_ttl_hours),
    )
    session.add(record)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        existing = _find_upload(session, user_id, payload.object_key)
        if existing is None:
            raise
        return _to_summary(existing)
    session.refresh(record)
    return _to_summary(record)


def list_user_uploads(session: Session, user_id: uuid.UUID) -> list[UploadedFileSummary]:
    """Return confirmed uploads scoped strictly to the authenticated user."""
    stmt = (
        select(FileRecord)
        .where(
            FileRecord.user_id == user_id,
            FileRecord.purpose == "upload",
            or_(FileRecord.expires_at.is_(None), FileRecord.expires_at > datetime.now(UTC)),
        )
        .order_by(FileRecord.created_at.desc())
    )
    rows = list(session.scalars(stmt).all())
    return [_to_summary(row) for row in rows]
