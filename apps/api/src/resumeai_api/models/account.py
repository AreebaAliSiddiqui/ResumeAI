"""Linked authentication provider account model compatible with Better Auth."""

from datetime import datetime

from sqlalchemy import DateTime, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UserOwnedMixin, UUIDTimestampMixin


class Account(UUIDTimestampMixin, UserOwnedMixin, Base):
    """Credential or OAuth provider account linked to a user."""

    __tablename__ = "accounts"
    __table_args__ = (
        UniqueConstraint(
            "provider_id",
            "account_id",
            name="uq_accounts_provider_id_account_id",
        ),
    )

    account_id: Mapped[str] = mapped_column(String(255), nullable=False)
    provider_id: Mapped[str] = mapped_column(String(100), nullable=False)
    access_token: Mapped[str | None] = mapped_column(Text, nullable=True)
    refresh_token: Mapped[str | None] = mapped_column(Text, nullable=True)
    id_token: Mapped[str | None] = mapped_column(Text, nullable=True)
    access_token_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    refresh_token_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    scope: Mapped[str | None] = mapped_column(String(512), nullable=True)
    password: Mapped[str | None] = mapped_column(Text, nullable=True)
