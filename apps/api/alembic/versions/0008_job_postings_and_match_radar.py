"""Add saved job postings, pgvector requirement/resume embeddings, and Match Radar analyses.

Revision ID: 0008_job_postings_and_match_radar
Revises: 0007_add_ai_usage
Create Date: 2026-12-29 12:45:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from pgvector.sqlalchemy import Vector
from sqlalchemy.dialects import postgresql

revision: str = "0008_job_postings_and_match_radar"
down_revision: str | None = "0007_add_ai_usage"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

EMBEDDING_DIM = 384
JSON_TYPE = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")
VECTOR_TYPE = sa.JSON().with_variant(Vector(EMBEDDING_DIM), "postgresql")


def _user_owned_columns() -> list[sa.Column[object]]:
    return [
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    ]


def upgrade() -> None:
    bind = op.get_bind()
    is_postgres = bind.dialect.name == "postgresql"
    if is_postgres:
        op.execute("CREATE EXTENSION IF NOT EXISTS vector")

    op.create_table(
        "job_postings",
        *_user_owned_columns(),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("company", sa.String(255), nullable=True),
        sa.Column("location", sa.String(255), nullable=True),
        sa.Column("source_url", sa.Text(), nullable=True),
        sa.Column("source_type", sa.String(32), nullable=False, server_default="text"),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("requirements", JSON_TYPE, nullable=False),
    )
    op.create_index("ix_job_postings_user_id", "job_postings", ["user_id"])

    op.create_table(
        "job_requirement_embeddings",
        *_user_owned_columns(),
        sa.Column(
            "job_posting_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("job_postings.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("requirement_id", sa.String(64), nullable=False),
        sa.Column("priority", sa.String(32), nullable=False),
        sa.Column("requirement_text", sa.Text(), nullable=False),
        sa.Column("embedding", VECTOR_TYPE, nullable=False),
    )
    op.create_index(
        "ix_job_requirement_embeddings_user_id", "job_requirement_embeddings", ["user_id"]
    )
    op.create_index(
        "ix_job_requirement_embeddings_job_posting_id",
        "job_requirement_embeddings",
        ["job_posting_id"],
    )

    op.create_table(
        "resume_chunk_embeddings",
        *_user_owned_columns(),
        sa.Column(
            "resume_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("resumes.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("resume_version", sa.Integer(), nullable=False),
        sa.Column("content_hash", sa.String(64), nullable=False),
        sa.Column("chunk_id", sa.String(64), nullable=False),
        sa.Column("field_path", sa.String(255), nullable=False),
        sa.Column("section", sa.String(64), nullable=False),
        sa.Column("label", sa.String(255), nullable=False),
        sa.Column("snippet", sa.Text(), nullable=False),
        sa.Column("embedding", VECTOR_TYPE, nullable=False),
    )
    op.create_index("ix_resume_chunk_embeddings_user_id", "resume_chunk_embeddings", ["user_id"])
    op.create_index(
        "ix_resume_chunk_embeddings_resume_id", "resume_chunk_embeddings", ["resume_id"]
    )
    op.create_index(
        "ix_resume_chunk_embeddings_content_hash", "resume_chunk_embeddings", ["content_hash"]
    )

    if is_postgres:
        op.execute(
            "CREATE INDEX ix_job_requirement_embeddings_embedding_hnsw "
            "ON job_requirement_embeddings USING hnsw (embedding vector_cosine_ops)"
        )
        op.execute(
            "CREATE INDEX ix_resume_chunk_embeddings_embedding_hnsw "
            "ON resume_chunk_embeddings USING hnsw (embedding vector_cosine_ops)"
        )

    op.create_table(
        "match_analyses",
        *_user_owned_columns(),
        sa.Column(
            "resume_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("resumes.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "job_posting_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("job_postings.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("resume_version", sa.Integer(), nullable=False),
        sa.Column("score", sa.Integer(), nullable=False),
        sa.Column("explanation", sa.Text(), nullable=False),
        sa.Column("must_have_met", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("must_have_partial", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("must_have_missing", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("nice_to_have_met", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("nice_to_have_partial", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("nice_to_have_missing", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("results", JSON_TYPE, nullable=False),
        sa.Column("used_llm", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.UniqueConstraint(
            "resume_id",
            "job_posting_id",
            name="uq_match_analyses_resume_id_job_posting_id",
        ),
    )
    op.create_index("ix_match_analyses_user_id", "match_analyses", ["user_id"])
    op.create_index("ix_match_analyses_resume_id", "match_analyses", ["resume_id"])
    op.create_index("ix_match_analyses_job_posting_id", "match_analyses", ["job_posting_id"])


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP INDEX IF EXISTS ix_resume_chunk_embeddings_embedding_hnsw")
        op.execute("DROP INDEX IF EXISTS ix_job_requirement_embeddings_embedding_hnsw")

    op.drop_table("match_analyses")
    op.drop_table("resume_chunk_embeddings")
    op.drop_table("job_requirement_embeddings")
    op.drop_table("job_postings")
