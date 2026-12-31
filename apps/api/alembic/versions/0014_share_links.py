"""Record which resume a tailored resume branched from, and add share links.

Revision ID: 0014_share_links
Revises: 0013_notifications
Create Date: 2026-12-30 18:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0014_share_links"
down_revision: str | None = "0013_notifications"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Until now only the tailor run knew the parent, and it is deleted together with its job.
BACKFILL = """
UPDATE resumes SET
    parent_resume_id = (
        SELECT run.resume_id FROM tailor_runs AS run WHERE run.saved_resume_id = resumes.id
        ORDER BY run.created_at LIMIT 1
    ),
    parent_version = (
        SELECT run.source_resume_version FROM tailor_runs AS run
        WHERE run.saved_resume_id = resumes.id ORDER BY run.created_at LIMIT 1
    ),
    tailored_for = (
        SELECT job.title FROM tailor_runs AS run
        JOIN job_postings AS job ON job.id = run.job_posting_id
        WHERE run.saved_resume_id = resumes.id ORDER BY run.created_at LIMIT 1
    )
WHERE id IN (SELECT saved_resume_id FROM tailor_runs WHERE saved_resume_id IS NOT NULL)
"""


def upgrade() -> None:
    with op.batch_alter_table("resumes") as batch:
        batch.add_column(sa.Column("parent_resume_id", sa.Uuid(as_uuid=True), nullable=True))
        batch.add_column(sa.Column("parent_version", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("tailored_for", sa.String(255), nullable=True))
        batch.create_foreign_key(
            "fk_resumes_parent_resume_id",
            "resumes",
            ["parent_resume_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch.create_index("ix_resumes_parent_resume_id", ["parent_resume_id"])
    op.execute(BACKFILL)

    op.create_table(
        "share_links",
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
        sa.Column("slug", sa.String(32), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("allow_indexing", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("view_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_viewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("slug", name="uq_share_links_slug"),
    )
    op.create_index("ix_share_links_user_id", "share_links", ["user_id"])
    op.create_index("ix_share_links_resume_id", "share_links", ["resume_id"])


def downgrade() -> None:
    op.drop_index("ix_share_links_resume_id", table_name="share_links")
    op.drop_index("ix_share_links_user_id", table_name="share_links")
    op.drop_table("share_links")
    with op.batch_alter_table("resumes") as batch:
        batch.drop_index("ix_resumes_parent_resume_id")
        batch.drop_constraint("fk_resumes_parent_resume_id", type_="foreignkey")
        batch.drop_column("tailored_for")
        batch.drop_column("parent_version")
        batch.drop_column("parent_resume_id")
