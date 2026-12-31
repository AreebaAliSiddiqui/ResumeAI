"""In-app notifications, notification preferences and the delivery log of reminders."""

import uuid
from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UserOwnedMixin, UUIDTimestampMixin


class Notification(UUIDTimestampMixin, UserOwnedMixin, Base):
    """A message in the notification centre. The worker creates them."""

    __tablename__ = "notifications"

    type: Mapped[str] = mapped_column(String(32), nullable=False)
    application_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("applications.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    title: Mapped[str] = mapped_column(Text, nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class NotificationPreferences(UUIDTimestampMixin, UserOwnedMixin, Base):
    """What a user wants to receive. Without a row, everything is on and the zone is UTC."""

    __tablename__ = "notification_preferences"
    __table_args__ = (UniqueConstraint("user_id", name="uq_notification_preferences_user_id"),)

    # IANA name, taken from the browser until the user chooses another.
    time_zone: Mapped[str | None] = mapped_column(String(64), nullable=True)
    follow_up_email: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=true()
    )
    follow_up_in_app: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=true()
    )


class ReminderDelivery(UUIDTimestampMixin, UserOwnedMixin, Base):
    """One reminder. The unique key is what prevents a second email for the same date."""

    __tablename__ = "reminder_deliveries"
    __table_args__ = (
        UniqueConstraint("application_id", "follow_up_on", "type", name="uq_reminder_deliveries"),
        Index("ix_reminder_deliveries_status_next_attempt_at", "status", "next_attempt_at"),
    )

    application_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("applications.id", ondelete="CASCADE"), nullable=False
    )
    follow_up_on: Mapped[date] = mapped_column(Date, nullable=False)
    type: Mapped[str] = mapped_column(String(32), nullable=False)
    # pending, sending, sent, skipped, failed, or unknown when it may have been sent.
    status: Mapped[str] = mapped_column(String(16), nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    next_attempt_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
