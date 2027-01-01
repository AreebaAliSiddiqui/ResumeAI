"""Firefox extension: one-time codes, tokens that can only save jobs, and revocation."""

from __future__ import annotations

import base64
import hashlib
import os
import re
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, cast

import jwt
import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import inspect, update

from resumeai_api.core.auth import JwksVerifier, get_current_user, get_jwks_verifier
from resumeai_api.core.rate_limit import InMemoryRateLimitStore
from resumeai_api.db.base import Base
from resumeai_api.db.session import create_db_engine
from resumeai_api.models import ExtensionToken, JobPosting
from test_jobs_and_match_radar import HashEmbedder
from test_resumes_api import _build_app
from test_tailor_run_migrations import _alembic_config

JOB = {
    "title": "Ingénieure logiciel",
    "description": "Vous développez des services en Python 🚀 et PostgreSQL avec notre équipe.",
    "url": "https://jobs.example.com/42?lang=fr",
}


def _pair() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(32)
    digest = hashlib.sha256(verifier.encode()).digest()
    return verifier, base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


class _App:
    def __init__(self, tmp_path: Path) -> None:
        self.client, self.alice, self.bob = _build_app(tmp_path)
        self.app = cast(Any, self.client.app)
        self.app.state.llm_gateway = None
        self.app.state.embedder = HashEmbedder()
        self.session = self.app.state.session_factory

    def sign_in(self, user: Any) -> None:
        self.client._active_user["current"] = user  # type: ignore[attr-defined]

    def code(self, challenge: str) -> str:
        resp = self.client.post("/v1/extension/codes", json={"code_challenge": challenge})
        assert resp.status_code == 201, resp.text
        assert resp.headers["Cache-Control"] == "no-store"
        return str(resp.json()["code"])

    def exchange(self, code: str, verifier: str) -> Any:
        body = {"code": code, "code_verifier": verifier}
        return self.client.post("/v1/extension/token", json=body)

    def connect(self) -> dict[str, str]:
        verifier, challenge = _pair()
        resp = self.exchange(self.code(challenge), verifier)
        assert resp.status_code == 201, resp.text
        return {"Authorization": f"Bearer {resp.json()['token']}"}

    def save(self, headers: dict[str, str]) -> Any:
        return self.client.post("/v1/extension/jobs", json=JOB, headers=headers)

    def expire_all(self) -> None:
        with self.session() as session:
            past = datetime.now(UTC) - timedelta(seconds=1)
            session.execute(update(ExtensionToken).values(expires_at=past))
            session.commit()


@pytest.fixture
def ext(tmp_path: Path) -> _App:
    return _App(tmp_path)


def test_connect_and_save_job(ext: _App) -> None:
    verifier, challenge = _pair()
    resp = ext.exchange(ext.code(challenge), verifier)
    lifetime = datetime.fromisoformat(resp.json()["expires_at"]) - datetime.now(UTC)
    assert timedelta(days=6, hours=23) < lifetime <= timedelta(days=7)
    token = resp.json()["token"]

    saved = ext.save({"Authorization": f"Bearer {token}"})
    assert saved.status_code == 201, saved.text
    assert saved.json()["source_url"] == JOB["url"]
    assert saved.json()["privacy"] is None  # No AI provider is configured in this test.
    with ext.session() as session:
        job = session.query(JobPosting).one()
        assert (job.user_id, job.title) == (ext.alice.id, JOB["title"])
        assert token not in session.query(ExtensionToken).one().secret_hash


def test_code_works_once(ext: _App) -> None:
    verifier, challenge = _pair()
    code = ext.code(challenge)
    assert ext.exchange(code, verifier).status_code == 201
    assert ext.exchange(code, verifier).status_code == 400
    assert len(ext.client.get("/v1/extension/connections").json()) == 1


def test_wrong_verifier_burns_the_code(ext: _App) -> None:
    verifier, challenge = _pair()
    code = ext.code(challenge)
    assert ext.exchange(code, _pair()[0]).status_code == 400
    assert ext.exchange(code, verifier).status_code == 400


def test_expired_code_and_token(ext: _App) -> None:
    verifier, challenge = _pair()
    code = ext.code(challenge)
    ext.expire_all()
    assert ext.exchange(code, verifier).status_code == 400

    headers = ext.connect()
    ext.expire_all()
    assert ext.save(headers).status_code == 401
    assert ext.client.get("/v1/extension/connections").json() == []
    ext.code(challenge)
    with ext.session() as session:
        assert session.query(ExtensionToken).count() == 1  # Expired rows are cleaned up.


@pytest.mark.parametrize("bad", ["", "short", "a" * 44, "é" * 43, "a" * 42 + "\n"])
def test_malformed_values_are_rejected(ext: _App, bad: str) -> None:
    resp = ext.client.post("/v1/extension/codes", json={"code_challenge": bad})
    assert resp.status_code == 422
    assert ext.exchange(bad, "a" * 43).status_code == 422


def test_code_is_not_a_token(ext: _App) -> None:
    code = ext.code(_pair()[1])
    assert ext.save({"Authorization": f"Bearer {code}"}).status_code == 401
    assert ext.client.get("/v1/extension/connections").json() == []


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer rext_unknown"}])
def test_save_needs_a_valid_token(ext: _App, headers: dict[str, str]) -> None:
    assert ext.save(headers).status_code == 401


# These need no sign-in at all, so the token must not change what they answer.
OPEN_ROUTES = {
    "GET /healthz",
    "GET /readyz",
    "GET /v1/feature-flags/{flag_key}",
    "GET /v1/notifications/unsubscribe",
    "POST /v1/notifications/unsubscribe",
    "GET /v1/public/shares/{slug}",
    "GET /v1/public/shares/{slug}/pdf",
    "POST /v1/public/shares/{slug}/unlock",
    "GET /v1/render/fonts/{filename}",
    "GET /v1/templates",
    "GET /v1/announcement",
    "POST /v1/extension/token",
}
TOKEN_ROUTES = {"POST /v1/extension/jobs", "DELETE /v1/extension/token"}


def test_token_is_rejected_on_every_other_route(
    ext: _App, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers = ext.connect()
    del ext.app.dependency_overrides[get_current_user]

    class _Verifier(JwksVerifier):
        def decode_token(self, token: str) -> dict[str, object]:
            return dict(jwt.decode(token, "k" * 32, algorithms=["HS256"]))

    ext.app.dependency_overrides[get_jwks_verifier] = lambda: _Verifier()
    # There are more routes than one address may call in a minute.
    monkeypatch.setattr(InMemoryRateLimitStore, "increment", lambda *_: (1, 60))
    accepted = set()
    for path, methods in ext.app.openapi()["paths"].items():
        for method in map(str.upper, methods):
            route = f"{method} {path}"
            if route in TOKEN_ROUTES:
                continue
            url = re.sub(r"{\w+}", str(uuid.uuid4()), path)
            options: dict[str, Any] = {"json": {}, "follow_redirects": False}
            status = ext.client.request(method, url, headers=headers, **options).status_code
            if status != 401:
                accepted.add(route)
                assert status == ext.client.request(method, url, **options).status_code, route
    assert accepted == OPEN_ROUTES


def test_revoke_from_settings_is_scoped_to_the_owner(ext: _App) -> None:
    headers = ext.connect()
    connection = ext.client.get("/v1/extension/connections").json()[0]
    assert set(connection) == {"id", "created_at", "expires_at"}
    url = f"/v1/extension/connections/{connection['id']}"

    ext.sign_in(ext.bob)
    assert ext.client.get("/v1/extension/connections").json() == []
    assert ext.client.delete(url).status_code == 404
    ext.sign_in(ext.alice)
    assert ext.client.delete(url).status_code == 204
    assert ext.client.delete(url).status_code == 404
    assert ext.save(headers).status_code == 401


def test_extension_disconnects_itself(ext: _App) -> None:
    headers, other = ext.connect(), ext.connect()
    assert ext.client.delete("/v1/extension/token").status_code == 401
    assert ext.client.delete("/v1/extension/token", headers=headers).status_code == 204
    assert ext.save(headers).status_code == 401
    assert ext.save(other).status_code == 201


def _check_migration(db_url: str) -> None:
    cfg = _alembic_config(db_url)
    command.upgrade(cfg, "head")
    engine = create_db_engine(db_url)
    try:
        command.downgrade(cfg, "0014_share_links")
        assert "extension_tokens" not in inspect(engine).get_table_names()
        command.upgrade(cfg, "head")
        with engine.connect() as conn:
            diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
        assert not [item for item in map(str, diff) if "extension_tokens" in item]
    finally:
        engine.dispose()


def test_migration_sqlite(tmp_path: Path) -> None:
    _check_migration(f"sqlite:///{(tmp_path / 'ext.db').as_posix()}")


@pytest.mark.skipif(not os.environ.get("TEST_DATABASE_URL"), reason="TEST_DATABASE_URL is not set")
def test_migration_postgres() -> None:
    _check_migration(os.environ["TEST_DATABASE_URL"])
