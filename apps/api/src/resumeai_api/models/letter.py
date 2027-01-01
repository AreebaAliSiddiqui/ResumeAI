"""Cover letters and recruiter messages."""

import uuid

from sqlalchemy import JSON, ForeignKey, String, Text, UniqueConstraint, Uuid
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UserOwnedMixin, UUIDTimestampMixin

JSON_TYPE = JSON().with_variant(JSONB(), "postgresql")


class Letter(UUIDTimestampMixin, UserOwnedMixin, Base):
    """The current letter of one kind for a saved job, linked to the resume it is based on."""

    __tablename__ = "letters"
    __table_args__ = (UniqueConstraint("job_posting_id", "kind", name="uq_letters_job_kind"),)

    job_posting_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("job_postings.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    resume_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("resumes.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    tone: Mapped[str] = mapped_column(String(16), nullable=False)
    length: Mapped[str] = mapped_column(String(16), nullable=False)
    language: Mapped[str] = mapped_column(
        String(8), nullable=False, default="en", server_default="en"
    )
    subject: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    # A cover letter has one paragraph per line, with inline HTML. Messages are plain text.
    body: Mapped[str] = mapped_column(Text, nullable=False)
    # The verdict of Truth Guard only counts while the hash of what it checked still matches.
    check_status: Mapped[str] = mapped_column(String(16), nullable=False)
    check_flags: Mapped[list[dict[str, object]]] = mapped_column(
        JSON_TYPE, nullable=False, default=list
    )
    check_hash: Mapped[str] = mapped_column(String(64), nullable=False)
