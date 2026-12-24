"""Tests for Better Auth JWKS JWT verification dependency."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.pool import StaticPool

from resumeai_api.core.auth import JwksVerifier, get_current_user, get_jwks_verifier
from resumeai_api.core.config import Settings
from resumeai_api.db.base import Base
from resumeai_api.db.session import create_session_factory
from resumeai_api.models.user import User


class _LocalRsaVerifier(JwksVerifier):
    def __init__(self, public_key: object) -> None:
        self._public_key = public_key

    def decode_token(self, token: str) -> dict[str, object]:
        return dict(
            jwt.decode(
                token,
                self._public_key,  # type: ignore[arg-type]
                algorithms=["RS256"],
                options={"verify_aud": False},
            )
        )


def _setup_auth_app() -> tuple[TestClient, rsa.RSAPrivateKey, User]:
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_key = private_key.public_key()

    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    session_factory = create_session_factory(engine)

    user = User(name="Faizan", email="faizan@example.com", email_verified=True)
    with session_factory() as session:
        session.add(user)
        session.commit()
        session.refresh(user)

    app = FastAPI()
    app.state.settings = Settings(environment="local", database_url="sqlite:///:memory:")
    app.state.session_factory = session_factory
    app.dependency_overrides[get_jwks_verifier] = lambda: _LocalRsaVerifier(public_key)

    @app.get("/protected")
    def protected(
        current_user: Annotated[User, Depends(get_current_user)],
    ) -> dict[str, str]:
        return {"id": str(current_user.id), "email": current_user.email}

    return TestClient(app), private_key, user


def test_jwks_auth_accepts_valid_jwt_and_rejects_invalid_or_expired() -> None:
    client, private_key, user = _setup_auth_app()

    # Missing token -> 401
    assert client.get("/protected").status_code == 401

    # Valid RS256 token -> 200
    valid_token = jwt.encode(
        {"sub": str(user.id), "exp": datetime.now(UTC) + timedelta(minutes=10)},
        private_key,
        algorithm="RS256",
    )
    ok_res = client.get("/protected", headers={"Authorization": f"Bearer {valid_token}"})
    assert ok_res.status_code == 200
    assert ok_res.json() == {"id": str(user.id), "email": "faizan@example.com"}

    # Expired token -> 401
    expired_token = jwt.encode(
        {"sub": str(user.id), "exp": datetime.now(UTC) - timedelta(minutes=1)},
        private_key,
        algorithm="RS256",
    )
    assert (
        client.get("/protected", headers={"Authorization": f"Bearer {expired_token}"}).status_code
        == 401
    )

    # Unknown user -> 401
    unknown_token = jwt.encode(
        {"sub": str(uuid.uuid4()), "exp": datetime.now(UTC) + timedelta(minutes=5)},
        private_key,
        algorithm="RS256",
    )
    assert (
        client.get("/protected", headers={"Authorization": f"Bearer {unknown_token}"}).status_code
        == 401
    )
