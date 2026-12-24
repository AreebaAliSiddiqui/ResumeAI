"""JWT signing key model compatible with the Better Auth JWT plugin."""

from datetime import datetime

from sqlalchemy import DateTime, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UUIDTimestampMixin


class Jwks(UUIDTimestampMixin, Base):
    """Signing key pair; Better Auth stores the private key encrypted."""

    __tablename__ = "jwks"

    public_key: Mapped[str] = mapped_column(Text, nullable=False)
    private_key: Mapped[str] = mapped_column(Text, nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    alg: Mapped[str | None] = mapped_column(String(32), nullable=True)
    crv: Mapped[str | None] = mapped_column(String(32), nullable=True)
