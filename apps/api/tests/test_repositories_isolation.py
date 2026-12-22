"""Cross-user isolation tests for every user-scoped repository."""

from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy.orm import Session

from resumeai_api.db.session import create_db_engine, create_session_factory
from resumeai_api.models import Account, AuditEvent, AuthSession, FileRecord, JobRecord, User
from resumeai_api.repositories.entities import (
    AccountRepository,
    AuditEventRepository,
    AuthSessionRepository,
    FileRepository,
    JobRepository,
)


def _setup_session(tmp_path: Path) -> tuple[Session, User, User]:
    db_url = f"sqlite:///{(tmp_path / 'isolation.db').as_posix()}"
    api_root = Path(__file__).resolve().parent.parent
    cfg = Config(str(api_root / "alembic.ini"))
    cfg.set_main_option("script_location", str(api_root / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(cfg, "head")

    engine = create_db_engine(db_url)
    session = create_session_factory(engine)()
    alice = User(name="Alice", email="alice@example.com")
    bob = User(name="Bob", email="bob@example.com")
    session.add_all([alice, bob])
    session.commit()
    return session, alice, bob


def test_file_repository_prevents_cross_user_access(tmp_path: Path) -> None:
    session, alice, bob = _setup_session(tmp_path)
    repo = FileRepository(session)

    try:
        alice_file = repo.create(
            user_id=alice.id,
            record=FileRecord(
                user_id=alice.id,
                object_key=f"{alice.id}/cv.pdf",
                original_filename="cv.pdf",
                content_type="application/pdf",
                size_bytes=512,
            ),
        )
        bob_file = repo.create(
            user_id=bob.id,
            record=FileRecord(
                user_id=bob.id,
                object_key=f"{bob.id}/cv.pdf",
                original_filename="cv.pdf",
                content_type="application/pdf",
                size_bytes=1024,
            ),
        )
        session.commit()

        # Read isolation
        assert repo.get(user_id=alice.id, record_id=alice_file.id) is not None
        assert repo.get(user_id=alice.id, record_id=bob_file.id) is None
        assert [f.id for f in repo.list(user_id=alice.id)] == [alice_file.id]

        # Update isolation
        assert (
            repo.update(
                user_id=alice.id,
                record_id=bob_file.id,
                values={"original_filename": "hacked.pdf"},
            )
            is None
        )
        # Ownership tampering and immutable/non-column attributes rejected
        with pytest.raises(ValueError, match="immutable"):
            repo.update(
                user_id=alice.id,
                record_id=alice_file.id,
                values={"user_id": bob.id},
            )
        with pytest.raises(ValueError, match="immutable"):
            repo.update(
                user_id=alice.id,
                record_id=alice_file.id,
                values={"created_at": datetime.now(UTC)},
            )
        with pytest.raises(ValueError, match="non-writable"):
            repo.update(
                user_id=alice.id,
                record_id=alice_file.id,
                values={"_sa_instance_state": "invalid"},
            )

        # Valid update works for the owning user
        updated = repo.update(
            user_id=alice.id,
            record_id=alice_file.id,
            values={"original_filename": "updated.pdf"},
        )
        assert updated is not None
        assert updated.original_filename == "updated.pdf"

        # Pagination bounds validated
        with pytest.raises(ValueError, match="limit"):
            repo.list(user_id=alice.id, limit=0)
        with pytest.raises(ValueError, match="limit"):
            repo.list(user_id=alice.id, limit=1001)
        with pytest.raises(ValueError, match="offset"):
            repo.list(user_id=alice.id, offset=-1)

        # Delete isolation
        assert repo.delete(user_id=alice.id, record_id=bob_file.id) is False
        assert repo.get(user_id=bob.id, record_id=bob_file.id) is not None
        assert repo.delete(user_id=alice.id, record_id=alice_file.id) is True
        assert repo.get(user_id=alice.id, record_id=alice_file.id) is None

        # Cross-user create rejected
        with pytest.raises(ValueError, match="another user"):
            repo.create(
                user_id=alice.id,
                record=FileRecord(
                    user_id=bob.id,
                    object_key=f"{bob.id}/spoof.pdf",
                    original_filename="spoof.pdf",
                    content_type="application/pdf",
                    size_bytes=10,
                ),
            )
    finally:
        session.close()


def test_other_repositories_prevent_cross_user_access(tmp_path: Path) -> None:
    session, alice, bob = _setup_session(tmp_path)
    try:
        jobs = JobRepository(session)
        audits = AuditEventRepository(session)
        sessions = AuthSessionRepository(session)
        accounts = AccountRepository(session)

        bob_job = jobs.create(
            user_id=bob.id,
            record=JobRecord(user_id=bob.id, job_type="tailor", status="pending"),
        )
        bob_audit = audits.create(
            user_id=bob.id,
            record=AuditEvent(user_id=bob.id, action="job.created", resource_type="job"),
        )
        bob_sess = sessions.create(
            user_id=bob.id,
            record=AuthSession(
                user_id=bob.id,
                token="bob_secret_token",
                expires_at=datetime.now(UTC) + timedelta(hours=1),
            ),
        )
        bob_acct = accounts.create(
            user_id=bob.id,
            record=Account(user_id=bob.id, account_id="bob_gh", provider_id="github"),
        )
        session.commit()

        assert jobs.get(user_id=alice.id, record_id=bob_job.id) is None
        assert (
            jobs.update(user_id=alice.id, record_id=bob_job.id, values={"status": "failed"}) is None
        )
        assert jobs.delete(user_id=alice.id, record_id=bob_job.id) is False
        assert jobs.list(user_id=alice.id) == []

        assert audits.get(user_id=alice.id, record_id=bob_audit.id) is None
        assert audits.delete(user_id=alice.id, record_id=bob_audit.id) is False
        assert audits.list(user_id=alice.id) == []

        assert sessions.get(user_id=alice.id, record_id=bob_sess.id) is None
        assert sessions.delete(user_id=alice.id, record_id=bob_sess.id) is False
        assert sessions.list(user_id=alice.id) == []

        assert accounts.get(user_id=alice.id, record_id=bob_acct.id) is None
        assert accounts.delete(user_id=alice.id, record_id=bob_acct.id) is False
        assert accounts.list(user_id=alice.id) == []
    finally:
        session.close()
