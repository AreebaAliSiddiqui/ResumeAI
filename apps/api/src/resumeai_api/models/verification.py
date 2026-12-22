"""Verification token model compatible with Better Auth."""

from datetime import datetime

from sqlalchemy import DateTime, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UUIDTimestampMixin


class Verification(UUIDTimestampMixin, Base):
    """Short-lived email verification, magic link, or password reset token."""

    __tablename__ = "verifications"

    identifier: Mapped[str] = mapped_column(String(320), nullable=False, index=True)
    value: Mapped[str] = mapped_column(Text, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
