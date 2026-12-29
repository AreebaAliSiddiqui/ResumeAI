"""Add the fact bank and interview questions.

Revision ID: 0010_facts_and_interview
Revises: 0009_tailor_runs
Create Date: 2026-12-29 23:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0010_facts_and_interview"
down_revision: str | None = "0009_tailor_runs"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

JSON_TYPE = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")


def _owned_columns() -> list[sa.Column[object]]:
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
    op.create_table(
        "facts",
        *_owned_columns(),
        sa.Column(
            "job_posting_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("job_postings.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("requirement", sa.Text(), nullable=True),
        sa.Column("question", sa.Text(), nullable=True),
        sa.Column("text", sa.Text(), nullable=False),
    )
    op.create_index("ix_facts_user_id", "facts", ["user_id"])
    op.create_index("ix_facts_job_posting_id", "facts", ["job_posting_id"])

    op.create_table(
        "interview_questions",
        *_owned_columns(),
        sa.Column(
            "job_posting_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("job_postings.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("requirement", sa.Text(), nullable=False),
        sa.Column("question", sa.Text(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("answer", JSON_TYPE, nullable=True),
        sa.Column("answer_sources", JSON_TYPE, nullable=False),
        sa.Column("rating", sa.String(16), nullable=True),
        sa.Column("practice_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("practiced_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_interview_questions_user_id", "interview_questions", ["user_id"])
    op.create_index(
        "ix_interview_questions_job_posting_id", "interview_questions", ["job_posting_id"]
    )


def downgrade() -> None:
    op.drop_index("ix_interview_questions_job_posting_id", table_name="interview_questions")
    op.drop_index("ix_interview_questions_user_id", table_name="interview_questions")
    op.drop_table("interview_questions")
    op.drop_index("ix_facts_job_posting_id", table_name="facts")
    op.drop_index("ix_facts_user_id", table_name="facts")
    op.drop_table("facts")
