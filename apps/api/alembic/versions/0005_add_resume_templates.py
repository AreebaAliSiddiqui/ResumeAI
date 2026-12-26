"""Add the Compact Professional and Bold Accent resume templates.

Revision ID: 0005_add_resume_templates
Revises: 0004_resumes_and_templates
Create Date: 2026-12-25 16:00:00
"""

import uuid
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0005_add_resume_templates"
down_revision: str | None = "0004_resumes_and_templates"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

templates = sa.table(
    "templates",
    sa.column("id", sa.Uuid(as_uuid=True)),
    sa.column("slug", sa.String),
    sa.column("name", sa.String),
    sa.column("description", sa.Text),
    sa.column("category", sa.String),
    sa.column("is_default", sa.Boolean),
    sa.column(
        "layout_config",
        sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
    ),
)

NEW_TEMPLATES = [
    {
        "id": uuid.UUID("11111111-1111-4111-8111-111111111104"),
        "slug": "compact-professional",
        "name": "Compact Professional",
        "description": "Tight spacing that fits long careers on fewer pages.",
        "category": "professional",
        "is_default": False,
        "layout_config": {"columns": 1, "font": "Source Sans 3", "accent": "#1D4E89"},
    },
    {
        "id": uuid.UUID("11111111-1111-4111-8111-111111111105"),
        "slug": "bold-accent",
        "name": "Bold Accent",
        "description": "Strong colour bars and serif headings that stand out.",
        "category": "creative",
        "is_default": False,
        "layout_config": {"columns": 1, "font": "Lora", "accent": "#9A3412"},
    },
]


def upgrade() -> None:
    op.bulk_insert(templates, NEW_TEMPLATES)


def downgrade() -> None:
    op.execute(templates.delete().where(templates.c.slug.in_([t["slug"] for t in NEW_TEMPLATES])))
