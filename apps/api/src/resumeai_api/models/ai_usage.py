"""Daily AI run counters and metadata of LLM calls."""

import uuid
from datetime import date

from sqlalchemy import Date, Index, Integer, String, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UserOwnedMixin, UUIDTimestampMixin


class AiUsageDay(UUIDTimestampMixin, UserOwnedMixin, Base):
    """How many AI runs a user started on one UTC day."""

    __tablename__ = "ai_usage_days"
    __table_args__ = (UniqueConstraint("user_id", "day", name="uq_ai_usage_days_user_id_day"),)

    day: Mapped[date] = mapped_column(Date, nullable=False)
    runs: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")


class LlmCall(UUIDTimestampMixin, UserOwnedMixin, Base):
    """One request to an LLM provider. Prompts and replies are never stored here."""

    __tablename__ = "llm_calls"
    __table_args__ = (Index("ix_llm_calls_created_at", "created_at"),)

    job_id: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
    task: Mapped[str] = mapped_column(String(100), nullable=False)
    prompt_version: Mapped[str] = mapped_column(String(50), nullable=False)
    provider: Mapped[str] = mapped_column(String(50), nullable=False)
    model: Mapped[str] = mapped_column(String(200), nullable=False)
    status: Mapped[str] = mapped_column(String(50), nullable=False)
    latency_ms: Mapped[int] = mapped_column(Integer, nullable=False)
    input_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    output_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
