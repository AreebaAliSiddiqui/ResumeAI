"""Better Auth JWKS JWT verification dependency for FastAPI."""

import uuid
from typing import Annotated, Protocol

import jwt
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select

from resumeai_api.core.config import Settings
from resumeai_api.models.user import User
from resumeai_api.services.extension_tokens import find_token_user


class JwksVerifier(Protocol):
    """Protocol for verifying Better Auth JWTs and returning decoded claims."""

    def decode_token(self, token: str) -> dict[str, object]:
        """Decode and validate a JWT string, raising jwt.PyJWTError on failure."""
        ...


class RemoteJwksVerifier:
    """Verifies Better Auth JWTs using a remote JWKS endpoint with key caching."""

    def __init__(self, jwks_url: str) -> None:
        self._jwk_client = jwt.PyJWKClient(jwks_url, cache_keys=True)

    def decode_token(self, token: str) -> dict[str, object]:
        signing_key = self._jwk_client.get_signing_key_from_jwt(token)
        decoded = jwt.decode(
            token,
            signing_key.key,
            algorithms=["EdDSA", "ES256", "RS256"],
            options={"verify_aud": False},
        )
        return dict(decoded)


def extract_bearer_token(request: Request) -> str:
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing bearer token.",
        )
    token = auth_header[7:].strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Empty bearer token.",
        )
    return token


def get_jwks_verifier(request: Request) -> JwksVerifier:
    """Resolve or lazily initialize the JWKS verifier on app.state."""
    verifier: JwksVerifier | None = getattr(request.app.state, "jwks_verifier", None)
    if verifier is not None:
        return verifier
    settings: Settings = request.app.state.settings
    if not settings.better_auth_jwks_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="JWKS verification URL is not configured.",
        )
    verifier = RemoteJwksVerifier(settings.better_auth_jwks_url)
    request.app.state.jwks_verifier = verifier
    return verifier


def get_current_user(
    request: Request,
    verifier: Annotated[JwksVerifier, Depends(get_jwks_verifier)],
) -> User:
    """Verify Better Auth JWT via JWKS and load the authenticated User row."""
    token = extract_bearer_token(request)
    try:
        claims = verifier.decode_token(token)
    except jwt.PyJWKClientConnectionError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to reach the authentication key service.",
        ) from exc
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
        ) from exc

    sub = claims.get("sub")
    if not isinstance(sub, str) or not sub:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token missing subject claim.",
        )
    try:
        user_uuid = uuid.UUID(sub)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid subject identifier.",
        ) from exc

    session_factory = request.app.state.session_factory
    with session_factory() as session:
        user: User | None = session.scalar(select(User).where(User.id == user_uuid))
        if user is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authenticated user not found.",
            )
        request.state.user_id = str(user.id)
        return user


def get_admin_user(user: Annotated[User, Depends(get_current_user)]) -> User:
    """Only let admins through. The role is read from the database on every request."""
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="This needs the admin role."
        )
    return user


def get_extension_user(request: Request) -> User:
    """Load the owner of an extension token. Only the endpoint that saves jobs accepts one."""
    with request.app.state.session_factory() as session:
        user = find_token_user(session, extract_bearer_token(request))
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="The extension is no longer connected. Please sign in again.",
        )
    request.state.user_id = str(user.id)
    return user
