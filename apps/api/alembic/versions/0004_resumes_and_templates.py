"""Add templates, resumes, and immutable resume_versions tables.

Revision ID: 0004_resumes_and_templates
Revises: 0003_better_auth_schema
Create Date: 2026-12-25 00:10:00
"""

import uuid
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0004_resumes_and_templates"
down_revision: str | None = "0003_better_auth_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

JSON_TYPE = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")

DEFAULT_TEMPLATES = [
    {
        "id": uuid.UUID("11111111-1111-4111-8111-111111111101"),
        "slug": "clean-classic",
        "name": "Clean Classic",
        "description": "Single-column ATS-friendly layout with crisp hierarchy.",
        "category": "classic",
        "is_default": True,
        "layout_config": {"columns": 1, "font": "Inter", "accent": "#164534"},
        "preview_image_url": None,
    },
    {
        "id": uuid.UUID("11111111-1111-4111-8111-111111111102"),
        "slug": "modern-minimal",
        "name": "Modern Minimal",
        "description": "Airy typography with subtle dividers for tech and product roles.",
        "category": "modern",
        "is_default": False,
        "layout_config": {"columns": 1, "font": "Inter", "accent": "#202820"},
        "preview_image_url": None,
    },
    {
        "id": uuid.UUID("11111111-1111-4111-8111-111111111103"),
        "slug": "executive-serif",
        "name": "Executive Serif",
        "description": "Refined layout suited for leadership, finance, and consulting.",
        "category": "executive",
        "is_default": False,
        "layout_config": {"columns": 1, "font": "Georgia", "accent": "#101A16"},
        "preview_image_url": None,
    },
]


def upgrade() -> None:
    templates_table = op.create_table(
        "templates",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("slug", sa.String(length=100), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("category", sa.String(length=64), nullable=False, server_default="classic"),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("layout_config", JSON_TYPE, nullable=False),
        sa.Column("preview_image_url", sa.String(length=512), nullable=True),
        sa.PrimaryKeyConstraint("id", name="pk_templates"),
        sa.UniqueConstraint("slug", name="uq_templates_slug"),
    )
    op.create_index("ix_templates_slug", "templates", ["slug"], unique=True)

    op.bulk_insert(templates_table, DEFAULT_TEMPLATES)

    op.create_table(
        "resumes",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("user_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("template_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("content", JSON_TYPE, nullable=False),
        sa.Column("source_text", sa.Text(), nullable=True),
        sa.Column("source_type", sa.String(length=64), nullable=True),
        sa.Column("confidence", JSON_TYPE, nullable=True),
        sa.Column("is_archived", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.ForeignKeyConstraint(
            ["template_id"],
            ["templates.id"],
            name="fk_resumes_template_id_templates",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name="fk_resumes_user_id_users",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_resumes"),
    )
    op.create_index("ix_resumes_user_id", "resumes", ["user_id"], unique=False)
    op.create_index("ix_resumes_template_id", "resumes", ["template_id"], unique=False)

    op.create_table(
        "resume_versions",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("user_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("resume_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("content", JSON_TYPE, nullable=False),
        sa.Column("change_summary", sa.String(length=255), nullable=True),
        sa.ForeignKeyConstraint(
            ["resume_id"],
            ["resumes.id"],
            name="fk_resume_versions_resume_id_resumes",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name="fk_resume_versions_user_id_users",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_resume_versions"),
        sa.UniqueConstraint("resume_id", "version", name="uq_resume_versions_resume_id_version"),
    )
    op.create_index("ix_resume_versions_user_id", "resume_versions", ["user_id"], unique=False)
    op.create_index("ix_resume_versions_resume_id", "resume_versions", ["resume_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_resume_versions_resume_id", table_name="resume_versions")
    op.drop_index("ix_resume_versions_user_id", table_name="resume_versions")
    op.drop_table("resume_versions")
    op.drop_index("ix_resumes_template_id", table_name="resumes")
    op.drop_index("ix_resumes_user_id", table_name="resumes")
    op.drop_table("resumes")
    op.drop_index("ix_templates_slug", table_name="templates")
    op.drop_table("templates")
