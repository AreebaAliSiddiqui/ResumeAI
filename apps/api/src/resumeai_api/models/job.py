"""Background processing job model."""

from datetime import datetime

from sqlalchemy import JSON, DateTime, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UserOwnedMixin, UUIDTimestampMixin

JSON_TYPE = JSON().with_variant(JSONB(), "postgresql")


class JobRecord(UUIDTimestampMixin, UserOwnedMixin, Base):
    """Tracks asynchronous worker jobs owned by a user."""

    __tablename__ = "jobs"

    job_type: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    status: Mapped[str] = mapped_column(
        String(50), nullable=False, default="pending", server_default="pending", index=True
    )
    payload: Mapped[dict[str, object] | None] = mapped_column(JSON_TYPE, nullable=True)
    result: Mapped[dict[str, object] | None] = mapped_column(JSON_TYPE, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    # A queued job is not started before this time.
    run_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
