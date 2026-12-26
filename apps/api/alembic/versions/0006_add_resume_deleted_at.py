"""Add deleted_at to resumes for soft-delete and undo restore.

Revision ID: 0006_add_resume_deleted_at
Revises: 0005_add_resume_templates
Create Date: 2026-12-26 14:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006_add_resume_deleted_at"
down_revision: str | None = "0005_add_resume_templates"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "resumes",
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_resumes_deleted_at", "resumes", ["deleted_at"])


def downgrade() -> None:
    op.drop_index("ix_resumes_deleted_at", table_name="resumes")
    op.drop_column("resumes", "deleted_at")
