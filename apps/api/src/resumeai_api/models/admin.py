"""Feedback, announcements, abuse flags and onboarding state."""

from datetime import datetime

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UserOwnedMixin, UUIDTimestampMixin


class Feedback(UUIDTimestampMixin, UserOwnedMixin, Base):
    """What a user sent with the feedback widget."""

    __tablename__ = "feedback"

    category: Mapped[str] = mapped_column(String(16), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    # The path the user was on, without its query.
    page: Mapped[str | None] = mapped_column(String(255), nullable=True)
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="new", server_default="new", index=True
    )


class Announcement(UUIDTimestampMixin, Base):
    """A banner for everyone. Publishing one ends the one before it."""

    __tablename__ = "announcements"

    message: Mapped[str] = mapped_column(Text, nullable=False)
    tone: Mapped[str] = mapped_column(String(16), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=true()
    )
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class AbuseFlag(UUIDTimestampMixin, UserOwnedMixin, Base):
    """An account to look at. The worker raises flags, and admins can add their own."""

    __tablename__ = "abuse_flags"
    __table_args__ = (
        Index(
            "uq_abuse_flags_open",
            "user_id",
            "kind",
            unique=True,
            postgresql_where=text("status = 'open'"),
            sqlite_where=text("status = 'open'"),
        ),
    )

    kind: Mapped[str] = mapped_column(String(32), nullable=False)
    detail: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="open", server_default="open"
    )


class OnboardingState(UUIDTimestampMixin, UserOwnedMixin, Base):
    """How far a user is in the guided tour, and which tips they closed."""

    __tablename__ = "onboarding_states"
    __table_args__ = (UniqueConstraint("user_id", name="uq_onboarding_states_user_id"),)

    tour_status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="not_started", server_default="not_started"
    )
    tour_step: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    dismissed_tips: Mapped[list[str]] = mapped_column(
        JSON, nullable=False, default=list, server_default="[]"
    )
