"""Saved target job postings, requirement/resume embeddings, and Match Radar analyses."""

import uuid

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    JSON,
    Boolean,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    false,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from resumeai_api.db.base import Base, UserOwnedMixin, UUIDTimestampMixin

EMBEDDING_DIM = 384
JSON_TYPE = JSON().with_variant(JSONB(), "postgresql")
VECTOR_TYPE = JSON().with_variant(Vector(EMBEDDING_DIM), "postgresql")


class JobPosting(UUIDTimestampMixin, UserOwnedMixin, Base):
    """Target job description imported by a user via pasted text or server-side URL fetch."""

    __tablename__ = "job_postings"

    title: Mapped[str] = mapped_column(String(255), nullable=False)
    company: Mapped[str | None] = mapped_column(String(255), nullable=True)
    location: Mapped[str | None] = mapped_column(String(255), nullable=True)
    source_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_type: Mapped[str] = mapped_column(
        String(32), nullable=False, default="text", server_default="text"
    )
    description: Mapped[str] = mapped_column(Text, nullable=False)
    requirements: Mapped[list[dict[str, object]]] = mapped_column(
        JSON_TYPE, nullable=False, default=list
    )


class JobRequirementEmbedding(UUIDTimestampMixin, UserOwnedMixin, Base):
    """fastembed vector stored in pgvector for an extracted job requirement."""

    __tablename__ = "job_requirement_embeddings"

    job_posting_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("job_postings.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    requirement_id: Mapped[str] = mapped_column(String(64), nullable=False)
    priority: Mapped[str] = mapped_column(String(32), nullable=False)
    requirement_text: Mapped[str] = mapped_column(Text, nullable=False)
    embedding: Mapped[list[float]] = mapped_column(VECTOR_TYPE, nullable=False)


class ResumeChunkEmbedding(UUIDTimestampMixin, UserOwnedMixin, Base):
    """fastembed vector stored in pgvector for an addressable resume line/bullet."""

    __tablename__ = "resume_chunk_embeddings"

    resume_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("resumes.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    resume_version: Mapped[int] = mapped_column(Integer, nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    chunk_id: Mapped[str] = mapped_column(String(64), nullable=False)
    field_path: Mapped[str] = mapped_column(String(255), nullable=False)
    section: Mapped[str] = mapped_column(String(64), nullable=False)
    label: Mapped[str] = mapped_column(String(255), nullable=False)
    snippet: Mapped[str] = mapped_column(Text, nullable=False)
    embedding: Mapped[list[float]] = mapped_column(VECTOR_TYPE, nullable=False)


class MatchAnalysis(UUIDTimestampMixin, UserOwnedMixin, Base):
    """Persisted Match Radar score, explanation, and per-requirement evidence statuses."""

    __tablename__ = "match_analyses"
    __table_args__ = (
        UniqueConstraint(
            "resume_id",
            "job_posting_id",
            name="uq_match_analyses_resume_id_job_posting_id",
        ),
    )

    resume_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("resumes.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    job_posting_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("job_postings.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    resume_version: Mapped[int] = mapped_column(Integer, nullable=False)
    score: Mapped[int] = mapped_column(Integer, nullable=False)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    must_have_met: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    must_have_partial: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    must_have_missing: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    nice_to_have_met: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    nice_to_have_partial: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    nice_to_have_missing: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    results: Mapped[list[dict[str, object]]] = mapped_column(
        JSON_TYPE, nullable=False, default=list
    )
    used_llm: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )
