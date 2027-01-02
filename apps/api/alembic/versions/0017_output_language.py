"""Add the language that letters and tailor runs are written in.

Revision ID: 0017_output_language
Revises: 0016_admin_onboarding
Create Date: 2027-01-01 16:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0017_output_language"
down_revision: str | None = "0016_admin_onboarding"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "letters", sa.Column("language", sa.String(8), nullable=False, server_default="en")
    )
    op.add_column(
        "tailor_runs", sa.Column("language", sa.String(8), nullable=False, server_default="auto")
    )


def downgrade() -> None:
    op.drop_column("tailor_runs", "language")
    op.drop_column("letters", "language")
