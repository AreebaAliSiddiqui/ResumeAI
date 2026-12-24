"""Two-factor TOTP secret and backup codes model compatible with Better Auth."""

from datetime import datetime

from sqlalchemy import Boolean, DateTime, Integer, Text, text, true
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UserOwnedMixin, UUIDTimestampMixin


class TwoFactor(UUIDTimestampMixin, UserOwnedMixin, Base):
    """Stores encrypted TOTP secret and recovery backup codes for a user."""

    __tablename__ = "two_factors"

    secret: Mapped[str] = mapped_column(Text, nullable=False)
    backup_codes: Mapped[str] = mapped_column(Text, nullable=False)
    verified: Mapped[bool | None] = mapped_column(
        Boolean, nullable=True, default=True, server_default=true()
    )
    failed_verification_count: Mapped[int | None] = mapped_column(
        Integer, nullable=True, default=0, server_default=text("0")
    )
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
