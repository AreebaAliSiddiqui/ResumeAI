"""Tests for account lifecycle endpoints: profile, sessions, export ZIP, and deletion."""

import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import select

from resumeai_api.core.auth import get_current_user
from resumeai_api.core.config import Settings
from resumeai_api.main import create_app
from resumeai_api.models import (
    Account,
    AuditEvent,
    AuthSession,
    FileRecord,
    JobRecord,
    User,
    Verification,
)


def _migrated_db_url(tmp_path: Path) -> str:
    db_url = f"sqlite:///{(tmp_path / 'account.db').as_posix()}"
    api_root = Path(__file__).resolve().parent.parent
    cfg = Config(str(api_root / "alembic.ini"))
    cfg.set_main_option("script_location", str(api_root / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(cfg, "head")
    return db_url


def test_account_profile_sessions_export_and_delete(tmp_path: Path) -> None:
    db_url = _migrated_db_url(tmp_path)
    app = create_app(Settings(environment="local", database_url=db_url))

    deleted_prefixes: list[str] = []
    app.state.delete_storage_prefix = lambda prefix: deleted_prefixes.append(prefix)

    with app.state.session_factory() as session:
        alice = User(name="Alice", email="alice@example.com", email_verified=True)
        bob = User(name="Bob", email="bob@example.com", email_verified=True)
        session.add_all([alice, bob])
        session.flush()

        alice_sess = AuthSession(
            user_id=alice.id,
            token="alice_tok_1",
            ip_address="198.51.100.1",
            user_agent="Chrome",
            expires_at=datetime.now(UTC) + timedelta(days=7),
        )
        bob_sess = AuthSession(
            user_id=bob.id,
            token="bob_tok_1",
            expires_at=datetime.now(UTC) + timedelta(days=7),
        )
        session.add_all(
            [
                alice_sess,
                bob_sess,
                Account(user_id=alice.id, account_id="gh_1", provider_id="github"),
                FileRecord(
                    user_id=alice.id,
                    object_key=f"{alice.id}/resume.pdf",
                    original_filename="resume.pdf",
                    content_type="application/pdf",
                    size_bytes=512,
                ),
                AuthSession(
                    user_id=alice.id,
                    token="alice_expired",
                    expires_at=datetime.now(UTC) - timedelta(days=1),
                ),
                Verification(
                    identifier="reset-password:tok",
                    value=str(alice.id),
                    expires_at=datetime.now(UTC) + timedelta(hours=1),
                ),
                Verification(
                    identifier="magic-tok",
                    value='{"email":"alice@example.com"}',
                    expires_at=datetime.now(UTC) + timedelta(hours=1),
                ),
                Verification(
                    identifier="other-tok",
                    value='{"email":"malice@example.com"}',
                    expires_at=datetime.now(UTC) + timedelta(hours=1),
                ),
            ]
        )
        session.commit()
        alice_id = alice.id
        alice_sess_id = alice_sess.id
        bob_sess_id = bob_sess.id

    app.dependency_overrides[get_current_user] = lambda: User(
        id=alice_id,
        name="Alice",
        email="alice@example.com",
        email_verified=True,
        two_factor_enabled=False,
        created_at=datetime.now(UTC),
    )
    client = TestClient(app)

    # Profile GET & PATCH
    me = client.get("/v1/account/me")
    assert me.status_code == 200
    assert me.json()["providers"] == ["github"]

    updated = client.patch("/v1/account/me", json={"name": "Alice Updated"})
    assert updated.status_code == 200
    assert updated.json()["name"] == "Alice Updated"

    assert client.patch("/v1/account/me", json={"name": "   "}).status_code == 422

    # Sessions list & revoke (cannot revoke Bob's session)
    sessions_res = client.get("/v1/account/sessions")
    assert sessions_res.status_code == 200
    assert len(sessions_res.json()) == 1
    assert client.delete(f"/v1/account/sessions/{bob_sess_id}").status_code == 404
    assert client.delete(f"/v1/account/sessions/{alice_sess_id}").status_code == 204

    # Export request
    exp_res = client.post("/v1/account/export")
    assert exp_res.status_code == 202
    assert uuid.UUID(exp_res.json()["job_id"])
    # A second request while one is pending reuses the same job
    assert client.post("/v1/account/export").json() == exp_res.json()

    # Delete account requires exact "DELETE"
    assert client.request("DELETE", "/v1/account", json={"confirmation": "nope"}).status_code == 400
    assert (
        client.request("DELETE", "/v1/account", json={"confirmation": "DELETE"}).status_code == 204
    )
    assert deleted_prefixes == [
        f"{alice_id}/",
        f"uploads/{alice_id}/",
        f"outputs/{alice_id}/",
    ]

    # Verify zero rows remain for Alice, while Bob is untouched
    with app.state.session_factory() as session:
        assert session.execute(select(User).where(User.id == alice_id)).scalar_one_or_none() is None
        assert session.execute(select(FileRecord).where(FileRecord.user_id == alice_id)).all() == []
        assert session.execute(select(JobRecord).where(JobRecord.user_id == alice_id)).all() == []
        assert session.execute(select(AuditEvent).where(AuditEvent.user_id == alice_id)).all() == []
        assert session.execute(select(User).where(User.email == "bob@example.com")).scalar_one()
        assert session.scalars(select(Verification.identifier)).all() == ["other-tok"]
