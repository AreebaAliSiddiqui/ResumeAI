"""Two-factor TOTP secret and backup codes model compatible with Better Auth."""

from sqlalchemy import Text
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UserOwnedMixin, UUIDTimestampMixin


class TwoFactor(UUIDTimestampMixin, UserOwnedMixin, Base):
    """Stores encrypted TOTP secret and recovery backup codes for a user."""

    __tablename__ = "two_factors"

    secret: Mapped[str] = mapped_column(Text, nullable=False)
    backup_codes: Mapped[str] = mapped_column(Text, nullable=False)
