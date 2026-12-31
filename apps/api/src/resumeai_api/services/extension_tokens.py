"""Sign-in of the Firefox extension: one-time codes (PKCE) and tokens that can only save jobs."""

import base64
import hashlib
import hmac
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from resumeai_api.models.extension_token import ExtensionToken
from resumeai_api.models.user import User
from resumeai_api.schemas.extension import (
    ExtensionCodeResponse,
    ExtensionConnection,
    ExtensionTokenResponse,
)

TOKEN_PREFIX = "rext_"
CODE_LIFETIME = timedelta(seconds=60)
TOKEN_LIFETIME = timedelta(days=7)


def _hash(secret: str) -> str:
    # The secrets have 256 random bits, so a plain hash is enough.
    return hashlib.sha256(secret.encode()).hexdigest()


def _challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode()).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


def create_code(session: Session, user_id: uuid.UUID, code_challenge: str) -> ExtensionCodeResponse:
    now = datetime.now(UTC)
    session.execute(
        delete(ExtensionToken).where(
            ExtensionToken.user_id == user_id, ExtensionToken.expires_at <= now
        )
    )
    code = secrets.token_urlsafe(32)
    session.add(
        ExtensionToken(
            user_id=user_id,
            secret_hash=_hash(code),
            code_challenge=code_challenge,
            expires_at=now + CODE_LIFETIME,
        )
    )
    session.commit()
    return ExtensionCodeResponse(code=code)


def exchange_code(session: Session, code: str, code_verifier: str) -> ExtensionTokenResponse:
    now = datetime.now(UTC)
    row = session.scalar(
        select(ExtensionToken).where(
            ExtensionToken.secret_hash == _hash(code),
            ExtensionToken.code_challenge.is_not(None),
            ExtensionToken.expires_at > now,
        )
    )
    invalid = HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST, detail="This sign-in code is invalid or expired."
    )
    if row is None:
        raise invalid
    if not hmac.compare_digest(row.code_challenge or "", _challenge(code_verifier)):
        # A wrong verifier means that someone else has the code.
        session.delete(row)
        session.commit()
        raise invalid

    token = TOKEN_PREFIX + secrets.token_urlsafe(32)
    expires_at = now + TOKEN_LIFETIME
    # The condition on the code lets only one of two simultaneous requests win.
    exchanged = session.scalar(
        update(ExtensionToken)
        .where(ExtensionToken.id == row.id, ExtensionToken.secret_hash == _hash(code))
        .values(
            secret_hash=_hash(token), code_challenge=None, created_at=now, expires_at=expires_at
        )
        .returning(ExtensionToken.id)
        .execution_options(synchronize_session=False)
    )
    session.commit()
    if exchanged is None:
        raise invalid
    return ExtensionTokenResponse(token=token, expires_at=expires_at)


def find_token_user(session: Session, token: str) -> User | None:
    return session.scalar(
        select(User)
        .join(ExtensionToken, ExtensionToken.user_id == User.id)
        .where(
            ExtensionToken.secret_hash == _hash(token),
            ExtensionToken.code_challenge.is_(None),
            ExtensionToken.expires_at > datetime.now(UTC),
        )
    )


def list_connections(session: Session, user_id: uuid.UUID) -> list[ExtensionConnection]:
    rows = session.scalars(
        select(ExtensionToken)
        .where(
            ExtensionToken.user_id == user_id,
            ExtensionToken.code_challenge.is_(None),
            ExtensionToken.expires_at > datetime.now(UTC),
        )
        .order_by(ExtensionToken.created_at.desc())
    )
    return [
        ExtensionConnection(id=row.id, created_at=row.created_at, expires_at=row.expires_at)
        for row in rows
    ]


def revoke_connection(session: Session, user_id: uuid.UUID, connection_id: uuid.UUID) -> None:
    deleted = session.scalar(
        delete(ExtensionToken)
        .where(ExtensionToken.id == connection_id, ExtensionToken.user_id == user_id)
        .returning(ExtensionToken.id)
    )
    session.commit()
    if deleted is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Connection not found.")


def revoke_token(session: Session, token: str) -> None:
    session.execute(delete(ExtensionToken).where(ExtensionToken.secret_hash == _hash(token)))
    session.commit()
