"""Sign-in tokens of the Firefox extension."""

from datetime import datetime

from sqlalchemy import DateTime, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UserOwnedMixin, UUIDTimestampMixin


class ExtensionToken(UUIDTimestampMixin, UserOwnedMixin, Base):
    """A token that can only save jobs. Revoking deletes the row.

    It starts as a one-time code: ``code_challenge`` is set until the extension exchanges the code.
    """

    __tablename__ = "extension_tokens"
    __table_args__ = (UniqueConstraint("secret_hash", name="uq_extension_tokens_secret_hash"),)

    secret_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    code_challenge: Mapped[str | None] = mapped_column(String(64), nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
