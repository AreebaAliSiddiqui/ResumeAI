"""Add applications with contacts and notes.

Revision ID: 0012_applications
Revises: 0011_letters
Create Date: 2026-12-30 12:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0012_applications"
down_revision: str | None = "0011_letters"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

INDEXES = {
    "applications": ("user_id", "job_posting_id", "resume_version_id", "follow_up_on"),
    "contacts": ("user_id", "application_id"),
    "notes": ("user_id", "application_id"),
}


def _base_columns() -> list[sa.Column[object]]:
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


def _application_id() -> sa.Column[object]:
    return sa.Column(
        "application_id",
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("applications.id", ondelete="CASCADE"),
        nullable=False,
    )


def upgrade() -> None:
    op.create_table(
        "applications",
        *_base_columns(),
        sa.Column(
            "job_posting_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("job_postings.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("job_title", sa.String(255), nullable=False),
        sa.Column("job_company", sa.String(255), nullable=True),
        sa.Column(
            "resume_version_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("resume_versions.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("resume_title", sa.String(255), nullable=True),
        sa.Column("resume_version", sa.Integer(), nullable=True),
        sa.Column("status", sa.String(16), nullable=False, server_default="saved"),
        sa.Column("applied_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("responded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("follow_up_on", sa.Date(), nullable=True),
        sa.Column("letter_snapshot", sa.Text(), nullable=True),
        sa.Column("salary_min", sa.Integer(), nullable=True),
        sa.Column("salary_max", sa.Integer(), nullable=True),
        sa.Column("salary_currency", sa.String(3), nullable=True),
        sa.Column("salary_period", sa.String(8), nullable=True),
        sa.Column("revision", sa.Integer(), nullable=False, server_default="1"),
        sa.UniqueConstraint("user_id", "job_posting_id", name="uq_applications_job"),
    )
    op.create_table(
        "contacts",
        *_base_columns(),
        _application_id(),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("role", sa.String(255), nullable=True),
        sa.Column("email", sa.String(320), nullable=True),
        sa.Column("phone", sa.String(64), nullable=True),
        sa.Column("url", sa.String(2048), nullable=True),
    )
    op.create_table(
        "notes", *_base_columns(), _application_id(), sa.Column("body", sa.Text(), nullable=False)
    )
    for table, columns in INDEXES.items():
        for column in columns:
            op.create_index(f"ix_{table}_{column}", table, [column])


def downgrade() -> None:
    for table in ("notes", "contacts", "applications"):
        for column in INDEXES[table]:
            op.drop_index(f"ix_{table}_{column}", table_name=table)
        op.drop_table(table)
