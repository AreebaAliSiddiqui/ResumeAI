"""Tailor run model storing immutable snapshot, proposals, decisions, and saved link."""

import uuid
from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String, Text, Uuid
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UserOwnedMixin, UUIDTimestampMixin

JSON_TYPE = JSON().with_variant(JSONB(), "postgresql")


class TailorRun(UUIDTimestampMixin, UserOwnedMixin, Base):
    """A structured resume tailoring run tied to a resume and target job posting."""

    __tablename__ = "tailor_runs"

    resume_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("resumes.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    job_posting_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("job_postings.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    tone: Mapped[str] = mapped_column(
        String(32), nullable=False, default="balanced", server_default="balanced"
    )
    length: Mapped[str] = mapped_column(
        String(32), nullable=False, default="same", server_default="same"
    )
    language: Mapped[str] = mapped_column(
        String(8), nullable=False, default="auto", server_default="auto"
    )
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="queued", server_default="queued", index=True
    )
    source_resume_version: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1, server_default="1"
    )
    resume_snapshot: Mapped[dict[str, object]] = mapped_column(JSON_TYPE, nullable=False)
    proposals: Mapped[list[dict[str, object]]] = mapped_column(
        JSON_TYPE, nullable=False, default=list
    )
    decision_history: Mapped[list[dict[str, object]]] = mapped_column(
        JSON_TYPE, nullable=False, default=list
    )
    revision: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    saved_resume_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("resumes.id", ondelete="SET NULL"),
        nullable=True,
    )
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    run_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    privacy_report: Mapped[dict[str, object] | None] = mapped_column(JSON_TYPE, nullable=True)
    provider: Mapped[str | None] = mapped_column(String(64), nullable=True)
    model: Mapped[str | None] = mapped_column(String(128), nullable=True)
