"""Structured resume and immutable snapshot version models."""

import uuid
from datetime import datetime

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UserOwnedMixin, UUIDTimestampMixin

JSON_TYPE = JSON().with_variant(JSONB(), "postgresql")


class Resume(UUIDTimestampMixin, UserOwnedMixin, Base):
    """A user-owned structured resume with optimistic concurrency versioning."""

    __tablename__ = "resumes"

    title: Mapped[str] = mapped_column(String(255), nullable=False)
    template_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("templates.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    content: Mapped[dict[str, object]] = mapped_column(JSON_TYPE, nullable=False, default=dict)
    source_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    confidence: Mapped[dict[str, float] | None] = mapped_column(JSON_TYPE, nullable=True)
    is_archived: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, index=True
    )
    # Set on a tailored resume: the resume and version it branched from, and the job title.
    parent_resume_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("resumes.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    parent_version: Mapped[int | None] = mapped_column(Integer, nullable=True)
    tailored_for: Mapped[str | None] = mapped_column(String(255), nullable=True)


class ResumeVersion(UUIDTimestampMixin, UserOwnedMixin, Base):
    """Immutable point-in-time snapshot of a resume created on every save."""

    __tablename__ = "resume_versions"
    __table_args__ = (
        UniqueConstraint("resume_id", "version", name="uq_resume_versions_resume_id_version"),
    )

    resume_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("resumes.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    content: Mapped[dict[str, object]] = mapped_column(JSON_TYPE, nullable=False, default=dict)
    change_summary: Mapped[str | None] = mapped_column(String(255), nullable=True)
