"""Add feedback, announcements, abuse flags and onboarding state.

Revision ID: 0016_admin_onboarding
Revises: 0015_extension_tokens
Create Date: 2027-01-01 10:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0016_admin_onboarding"
down_revision: str | None = "0015_extension_tokens"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

USER_TABLES = ("feedback", "abuse_flags", "onboarding_states")


def _base_columns() -> list[sa.Column[object]]:
    return [
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    ]


def _user_id() -> sa.Column[object]:
    return sa.Column(
        "user_id",
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )


def upgrade() -> None:
    op.create_table(
        "feedback",
        *_base_columns(),
        _user_id(),
        sa.Column("category", sa.String(16), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("page", sa.String(255), nullable=True),
        sa.Column("status", sa.String(16), nullable=False, server_default="new"),
    )
    op.create_table(
        "announcements",
        *_base_columns(),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("tone", sa.String(16), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_table(
        "abuse_flags",
        *_base_columns(),
        _user_id(),
        sa.Column("kind", sa.String(32), nullable=False),
        sa.Column("detail", sa.Text(), nullable=False, server_default=""),
        sa.Column("status", sa.String(16), nullable=False, server_default="open"),
    )
    op.create_table(
        "onboarding_states",
        *_base_columns(),
        _user_id(),
        sa.Column("tour_status", sa.String(16), nullable=False, server_default="not_started"),
        sa.Column("tour_step", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("dismissed_tips", sa.JSON(), nullable=False, server_default="[]"),
        sa.UniqueConstraint("user_id", name="uq_onboarding_states_user_id"),
    )
    for table in USER_TABLES:
        op.create_index(f"ix_{table}_user_id", table, ["user_id"])
    op.create_index("ix_feedback_status", "feedback", ["status"])
    op.create_index(
        "uq_abuse_flags_open",
        "abuse_flags",
        ["user_id", "kind"],
        unique=True,
        postgresql_where=sa.text("status = 'open'"),
        sqlite_where=sa.text("status = 'open'"),
    )
    # The console looks at the last day of calls across all users.
    op.create_index("ix_llm_calls_created_at", "llm_calls", ["created_at"])
    # The tour is for new accounts. Everyone else can start it from the help centre.
    op.execute(
        "INSERT INTO onboarding_states (id, user_id, tour_status) "
        "SELECT id, id, 'skipped' FROM users"
    )
    # What an admin did stays in the log, without their identity, when their account is deleted.
    with op.batch_alter_table("audit_events") as batch:
        batch.alter_column("user_id", existing_type=sa.Uuid(as_uuid=True), nullable=True)


def downgrade() -> None:
    op.execute("DELETE FROM audit_events WHERE user_id IS NULL")
    with op.batch_alter_table("audit_events") as batch:
        batch.alter_column("user_id", existing_type=sa.Uuid(as_uuid=True), nullable=False)
    op.drop_index("ix_llm_calls_created_at", table_name="llm_calls")
    op.drop_index("uq_abuse_flags_open", table_name="abuse_flags")
    op.drop_index("ix_feedback_status", table_name="feedback")
    for table in reversed(USER_TABLES):
        op.drop_index(f"ix_{table}_user_id", table_name=table)
        op.drop_table(table)
    op.drop_table("announcements")
