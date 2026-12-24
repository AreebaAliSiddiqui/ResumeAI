"""Add the jwks table and the two_factors columns Better Auth requires.

Better Auth refuses to serve any auth endpoint while these are missing. Some
databases were patched by hand with camelCase names, so those are normalised.

Revision ID: 0003_better_auth_schema
Revises: 0002_two_factor_auth
Create Date: 2026-12-24 12:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003_better_auth_schema"
down_revision: str | None = "0002_two_factor_auth"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

HAND_PATCHED_COLUMNS = {
    "failedVerificationCount": "failed_verification_count",
    "lockedUntil": "locked_until",
}


def _two_factor_columns() -> list[sa.Column[object]]:
    return [
        sa.Column("verified", sa.Boolean(), nullable=True, server_default=sa.true()),
        sa.Column(
            "failed_verification_count",
            sa.Integer(),
            nullable=True,
            server_default=sa.text("0"),
        ),
        sa.Column("locked_until", sa.DateTime(timezone=True), nullable=True),
    ]


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    existing = {column["name"] for column in inspector.get_columns("two_factors")}
    for old_name, new_name in HAND_PATCHED_COLUMNS.items():
        if old_name in existing and new_name not in existing:
            op.alter_column("two_factors", old_name, new_column_name=new_name)
            existing.add(new_name)
    for column in _two_factor_columns():
        if column.name not in existing:
            op.add_column("two_factors", column)

    # Signing keys are regenerated on demand, so a hand-made table is safe to replace.
    if inspector.has_table("jwks"):
        op.drop_table("jwks")
    op.create_table(
        "jwks",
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
        sa.Column("public_key", sa.Text(), nullable=False),
        sa.Column("private_key", sa.Text(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("alg", sa.String(length=32), nullable=True),
        sa.Column("crv", sa.String(length=32), nullable=True),
        sa.PrimaryKeyConstraint("id", name="pk_jwks"),
    )


def downgrade() -> None:
    op.drop_table("jwks")
    op.drop_column("two_factors", "locked_until")
    op.drop_column("two_factors", "failed_verification_count")
    op.drop_column("two_factors", "verified")
