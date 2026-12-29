"""The fact bank, and the interview questions that are answered from it."""

import uuid
from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String, Text, Uuid
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UserOwnedMixin, UUIDTimestampMixin

JSON_TYPE = JSON(none_as_null=True).with_variant(JSONB(none_as_null=True), "postgresql")


class Fact(UUIDTimestampMixin, UserOwnedMixin, Base):
    """Something the user did, in their own words. Truth Guard accepts it as a source."""

    __tablename__ = "facts"

    # Facts outlive the job they were collected for.
    job_posting_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("job_postings.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    requirement: Mapped[str | None] = mapped_column(Text, nullable=True)
    question: Mapped[str | None] = mapped_column(Text, nullable=True)
    text: Mapped[str] = mapped_column(Text, nullable=False)


class InterviewQuestion(UUIDTimestampMixin, UserOwnedMixin, Base):
    """A likely question about one requirement, with a STAR answer and practice progress."""

    __tablename__ = "interview_questions"

    job_posting_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("job_postings.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    # The text, because the IDs of requirements change when the job is edited.
    requirement: Mapped[str] = mapped_column(Text, nullable=False)
    question: Mapped[str] = mapped_column(Text, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    # Only answers that passed Truth Guard are stored.
    answer: Mapped[dict[str, str] | None] = mapped_column(JSON_TYPE, nullable=True)
    # The ID and the hash of every cited fact, to notice when one changes.
    answer_sources: Mapped[list[dict[str, str]]] = mapped_column(
        JSON_TYPE, nullable=False, default=list
    )
    rating: Mapped[str | None] = mapped_column(String(16), nullable=True)
    practice_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    practiced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
