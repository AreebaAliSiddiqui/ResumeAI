"""Tests verifying Alembic migrations upgrade, downgrade, and cascade properly."""

from datetime import UTC, datetime, timedelta
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect, select, text

from resumeai_api.db.session import create_db_engine, create_session_factory
from resumeai_api.models import (
    Account,
    AuditEvent,
    AuthSession,
    FileRecord,
    JobRecord,
    User,
)

EXPECTED_TABLES = {
    "users",
    "sessions",
    "accounts",
    "verifications",
    "files",
    "jobs",
    "job_postings",
    "job_requirement_embeddings",
    "resume_chunk_embeddings",
    "match_analyses",
    "tailor_runs",
    "facts",
    "interview_questions",
    "letters",
    "applications",
    "contacts",
    "notes",
    "notifications",
    "notification_preferences",
    "reminder_deliveries",
    "share_links",
    "extension_tokens",
    "feedback",
    "abuse_flags",
    "onboarding_states",
    "announcements",
    "audit_events",
    "feature_flags",
    "two_factors",
    "jwks",
}

USER_OWNED_TABLES = {
    "feedback",
    "abuse_flags",
    "onboarding_states",
    "accounts",
    "ai_usage_days",
    "audit_events",
    "files",
    "jobs",
    "job_postings",
    "job_requirement_embeddings",
    "resume_chunk_embeddings",
    "match_analyses",
    "tailor_runs",
    "facts",
    "interview_questions",
    "letters",
    "applications",
    "contacts",
    "notes",
    "notifications",
    "notification_preferences",
    "reminder_deliveries",
    "share_links",
    "extension_tokens",
    "llm_calls",
    "sessions",
    "two_factors",
}


def _alembic_config(db_url: str) -> Config:
    api_root = Path(__file__).resolve().parent.parent
    cfg = Config(str(api_root / "alembic.ini"))
    cfg.set_main_option("script_location", str(api_root / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    return cfg


def test_migrations_upgrade_downgrade_and_reupgrade(tmp_path: Path) -> None:
    db_file = tmp_path / "migrations.db"
    db_url = f"sqlite:///{db_file.as_posix()}"
    cfg = _alembic_config(db_url)

    command.upgrade(cfg, "head")

    engine = create_db_engine(db_url)
    try:
        inspector = inspect(engine)
        tables = set(inspector.get_table_names())
        assert EXPECTED_TABLES.issubset(tables)

        for table in EXPECTED_TABLES:
            columns = {col["name"] for col in inspector.get_columns(table)}
            assert {"id", "created_at", "updated_at"}.issubset(columns), table

        for table in USER_OWNED_TABLES:
            columns = {col["name"] for col in inspector.get_columns(table)}
            assert "user_id" in columns, table

            indexes = inspector.get_indexes(table)
            indexed_cols = {col for idx in indexes for col in idx["column_names"] if col}
            assert "user_id" in indexed_cols, f"Missing index on {table}.user_id"

            fks = inspector.get_foreign_keys(table)
            user_fks = [fk for fk in fks if fk["constrained_columns"] == ["user_id"]]
            assert user_fks, f"Missing FK on {table}.user_id"
            assert user_fks[0]["referred_table"] == "users"
            assert user_fks[0]["options"].get("ondelete") == "CASCADE"
    finally:
        engine.dispose()

    command.downgrade(cfg, "base")

    engine = create_db_engine(db_url)
    try:
        remaining = set(inspect(engine).get_table_names()) - {"alembic_version"}
        assert remaining == set()
    finally:
        engine.dispose()

    command.upgrade(cfg, "head")


def test_deleting_user_cascades_to_user_owned_tables(tmp_path: Path) -> None:
    db_file = tmp_path / "cascade.db"
    db_url = f"sqlite:///{db_file.as_posix()}"
    cfg = _alembic_config(db_url)
    command.upgrade(cfg, "head")

    engine = create_db_engine(db_url)
    session_factory = create_session_factory(engine)

    try:
        with session_factory() as session:
            user = User(name="Alice", email="alice@example.com")
            session.add(user)
            session.flush()

            session.add_all(
                [
                    AuthSession(
                        user_id=user.id,
                        token="tok_alice_1",
                        expires_at=datetime.now(UTC) + timedelta(days=1),
                    ),
                    Account(
                        user_id=user.id,
                        account_id="acct_alice_1",
                        provider_id="credential",
                    ),
                    FileRecord(
                        user_id=user.id,
                        object_key=f"{user.id}/resume.pdf",
                        original_filename="resume.pdf",
                        content_type="application/pdf",
                        size_bytes=1234,
                    ),
                    JobRecord(user_id=user.id, job_type="tailor", status="pending"),
                    AuditEvent(
                        user_id=user.id,
                        action="user.created",
                        resource_type="user",
                        resource_id=str(user.id),
                    ),
                ]
            )
            session.commit()

        with session_factory() as session:
            alice = session.execute(
                select(User).where(User.email == "alice@example.com")
            ).scalar_one()
            session.delete(alice)
            session.commit()

        with session_factory() as session:
            assert session.execute(select(User)).scalars().all() == []
            assert session.execute(select(AuthSession)).scalars().all() == []
            assert session.execute(select(Account)).scalars().all() == []
            assert session.execute(select(FileRecord)).scalars().all() == []
            assert session.execute(select(JobRecord)).scalars().all() == []
            assert session.execute(select(AuditEvent)).scalars().all() == []
    finally:
        engine.dispose()


def test_better_auth_schema_normalises_hand_patched_database(tmp_path: Path) -> None:
    db_url = f"sqlite:///{(tmp_path / 'patched.db').as_posix()}"
    cfg = _alembic_config(db_url)
    command.upgrade(cfg, "0002_two_factor_auth")

    engine = create_db_engine(db_url)
    try:
        with engine.begin() as conn:
            conn.execute(text('ALTER TABLE two_factors ADD COLUMN "failedVerificationCount" INT'))
            conn.execute(text('ALTER TABLE two_factors ADD COLUMN "lockedUntil" TIMESTAMP'))
            conn.execute(text("ALTER TABLE two_factors ADD COLUMN verified BOOLEAN"))
            conn.execute(text('CREATE TABLE jwks (id TEXT PRIMARY KEY, "publicKey" TEXT)'))
        command.upgrade(cfg, "head")

        inspector = inspect(engine)
        two_factor = {col["name"] for col in inspector.get_columns("two_factors")}
        assert {"verified", "failed_verification_count", "locked_until"} <= two_factor
        assert not {"failedVerificationCount", "lockedUntil"} & two_factor
        assert "public_key" in {col["name"] for col in inspector.get_columns("jwks")}
    finally:
        engine.dispose()
