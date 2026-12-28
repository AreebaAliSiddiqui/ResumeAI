"""Add daily AI usage, LLM call metadata, and delayed jobs.

Revision ID: 0007_add_ai_usage
Revises: 0006_add_resume_deleted_at
Create Date: 2026-12-27 10:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007_add_ai_usage"
down_revision: str | None = "0006_add_resume_deleted_at"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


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
    op.add_column("jobs", sa.Column("run_after", sa.DateTime(timezone=True), nullable=True))
    op.create_table(
        "ai_usage_days",
        *_user_owned_columns(),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("runs", sa.Integer(), nullable=False, server_default="0"),
        sa.UniqueConstraint("user_id", "day", name="uq_ai_usage_days_user_id_day"),
    )
    op.create_index("ix_ai_usage_days_user_id", "ai_usage_days", ["user_id"])
    op.create_table(
        "llm_calls",
        *_user_owned_columns(),
        sa.Column("job_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("task", sa.String(100), nullable=False),
        sa.Column("prompt_version", sa.String(50), nullable=False),
        sa.Column("provider", sa.String(50), nullable=False),
        sa.Column("model", sa.String(200), nullable=False),
        sa.Column("status", sa.String(50), nullable=False),
        sa.Column("latency_ms", sa.Integer(), nullable=False),
        sa.Column("input_tokens", sa.Integer(), nullable=True),
        sa.Column("output_tokens", sa.Integer(), nullable=True),
    )
    op.create_index("ix_llm_calls_user_id", "llm_calls", ["user_id"])


def downgrade() -> None:
    op.drop_table("llm_calls")
    op.drop_table("ai_usage_days")
    op.drop_column("jobs", "run_after")
