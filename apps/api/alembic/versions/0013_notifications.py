"""Add notifications, notification preferences and reminder deliveries.

Revision ID: 0013_notifications
Revises: 0012_applications
Create Date: 2026-12-30 15:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0013_notifications"
down_revision: str | None = "0012_applications"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLES = ("notifications", "notification_preferences", "reminder_deliveries")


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


def _application_id(*, nullable: bool) -> sa.Column[object]:
    return sa.Column(
        "application_id",
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("applications.id", ondelete="CASCADE"),
        nullable=nullable,
    )


def upgrade() -> None:
    op.create_table(
        "notifications",
        *_base_columns(),
        sa.Column("type", sa.String(32), nullable=False),
        _application_id(nullable=True),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("body", sa.Text(), nullable=False, server_default=""),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_table(
        "notification_preferences",
        *_base_columns(),
        sa.Column("time_zone", sa.String(64), nullable=True),
        sa.Column("follow_up_email", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("follow_up_in_app", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.UniqueConstraint("user_id", name="uq_notification_preferences_user_id"),
    )
    op.create_table(
        "reminder_deliveries",
        *_base_columns(),
        _application_id(nullable=False),
        sa.Column("follow_up_on", sa.Date(), nullable=False),
        sa.Column("type", sa.String(32), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("next_attempt_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "application_id", "follow_up_on", "type", name="uq_reminder_deliveries"
        ),
    )
    for table in TABLES:
        op.create_index(f"ix_{table}_user_id", table, ["user_id"])
    op.create_index("ix_notifications_application_id", "notifications", ["application_id"])
    op.create_index(
        "ix_reminder_deliveries_status_next_attempt_at",
        "reminder_deliveries",
        ["status", "next_attempt_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_reminder_deliveries_status_next_attempt_at", table_name="reminder_deliveries")
    op.drop_index("ix_notifications_application_id", table_name="notifications")
    for table in reversed(TABLES):
        op.drop_index(f"ix_{table}_user_id", table_name=table)
        op.drop_table(table)
