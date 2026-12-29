"""Add tailor_runs table for structured tailoring, diff review, and Truth Guard.

Revision ID: 0009_tailor_runs
Revises: 0008_jobs_and_match_radar
Create Date: 2026-12-29 17:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0009_tailor_runs"
down_revision: str | None = "0008_jobs_and_match_radar"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

JSON_TYPE = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")


def upgrade() -> None:
    op.create_table(
        "tailor_runs",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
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
        sa.Column("tone", sa.String(32), nullable=False, server_default="balanced"),
        sa.Column("length", sa.String(32), nullable=False, server_default="same"),
        sa.Column("status", sa.String(32), nullable=False, server_default="queued"),
        sa.Column("source_resume_version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("resume_snapshot", JSON_TYPE, nullable=False),
        sa.Column("proposals", JSON_TYPE, nullable=False),
        sa.Column("decision_history", JSON_TYPE, nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False, server_default="1"),
        sa.Column(
            "saved_resume_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("resumes.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("run_after", sa.DateTime(timezone=True), nullable=True),
        sa.Column("privacy_report", JSON_TYPE, nullable=True),
        sa.Column("provider", sa.String(64), nullable=True),
        sa.Column("model", sa.String(128), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_index("ix_tailor_runs_user_id", "tailor_runs", ["user_id"])
    op.create_index("ix_tailor_runs_resume_id", "tailor_runs", ["resume_id"])
    op.create_index("ix_tailor_runs_job_posting_id", "tailor_runs", ["job_posting_id"])
    op.create_index("ix_tailor_runs_status", "tailor_runs", ["status"])


def downgrade() -> None:
    op.drop_index("ix_tailor_runs_status", table_name="tailor_runs")
    op.drop_index("ix_tailor_runs_job_posting_id", table_name="tailor_runs")
    op.drop_index("ix_tailor_runs_resume_id", table_name="tailor_runs")
    op.drop_index("ix_tailor_runs_user_id", table_name="tailor_runs")
    op.drop_table("tailor_runs")
