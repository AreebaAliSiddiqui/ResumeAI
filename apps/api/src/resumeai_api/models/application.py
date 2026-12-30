"""Tracked job applications with their contacts and notes."""

import uuid
from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UserOwnedMixin, UUIDTimestampMixin


class Application(UUIDTimestampMixin, UserOwnedMixin, Base):
    """An application for one saved job. It outlives the job and the resume it links to."""

    __tablename__ = "applications"
    __table_args__ = (UniqueConstraint("user_id", "job_posting_id", name="uq_applications_job"),)

    job_posting_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("job_postings.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    # Copies that are shown once the job or the resume version is gone.
    job_title: Mapped[str] = mapped_column(String(255), nullable=False)
    job_company: Mapped[str | None] = mapped_column(String(255), nullable=True)
    resume_version_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("resume_versions.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    resume_title: Mapped[str | None] = mapped_column(String(255), nullable=True)
    resume_version: Mapped[int | None] = mapped_column(Integer, nullable=True)

    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="saved", server_default="saved"
    )
    # Kept when the card moves on, so that the statistics do not lose history.
    applied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    responded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # A day in the user's time zone.
    follow_up_on: Mapped[date | None] = mapped_column(Date, nullable=True, index=True)
    # Plain text of the cover letter at the time of applying. The letter itself can be rewritten.
    letter_snapshot: Mapped[str | None] = mapped_column(Text, nullable=True)

    salary_min: Mapped[int | None] = mapped_column(Integer, nullable=True)
    salary_max: Mapped[int | None] = mapped_column(Integer, nullable=True)
    salary_currency: Mapped[str | None] = mapped_column(String(3), nullable=True)
    salary_period: Mapped[str | None] = mapped_column(String(8), nullable=True)

    revision: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")

    # Makes an update fail when another request changed the row in the meantime.
    __mapper_args__ = {"version_id_col": revision}  # noqa: RUF012


class Contact(UUIDTimestampMixin, UserOwnedMixin, Base):
    """A person connected to an application, such as a recruiter."""

    __tablename__ = "contacts"

    application_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("applications.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str | None] = mapped_column(String(255), nullable=True)
    email: Mapped[str | None] = mapped_column(String(320), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(64), nullable=True)
    url: Mapped[str | None] = mapped_column(String(2048), nullable=True)


class Note(UUIDTimestampMixin, UserOwnedMixin, Base):
    """A free-text note on an application."""

    __tablename__ = "notes"

    application_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("applications.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    body: Mapped[str] = mapped_column(Text, nullable=False)
