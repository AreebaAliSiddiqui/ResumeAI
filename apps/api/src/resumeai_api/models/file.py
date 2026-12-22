"""Uploaded and generated file metadata model."""

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UserOwnedMixin, UUIDTimestampMixin


class FileRecord(UUIDTimestampMixin, UserOwnedMixin, Base):
    """Metadata for a user-owned file stored in object storage."""

    __tablename__ = "files"

    object_key: Mapped[str] = mapped_column(String(512), nullable=False, unique=True)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(String(128), nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    purpose: Mapped[str] = mapped_column(
        String(64), nullable=False, default="upload", server_default="upload"
    )
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
