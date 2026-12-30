"""Signed unsubscribe links. The worker creates them in ``resumeai_worker.unsubscribe``."""

import base64
import binascii
import hashlib
import hmac
import uuid

# Separates these signatures from anything else that is signed with AUTH_SECRET.
_KEY_CONTEXT = b"resumeai:unsubscribe:v1"


def _encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def create_unsubscribe_token(secret: str, user_id: uuid.UUID, email_type: str) -> str:
    """Name the user and the email type. It never expires, as old emails must keep working."""
    payload = f"{_encode(user_id.bytes)}.{email_type}"
    key = hmac.digest(secret.encode(), _KEY_CONTEXT, hashlib.sha256)
    return f"{payload}.{_encode(hmac.digest(key, payload.encode(), hashlib.sha256))}"


def read_unsubscribe_token(secret: str, token: str) -> tuple[uuid.UUID, str] | None:
    """Return the user and the email type, or None when the token was not signed by us."""
    parts = token.split(".")
    if len(parts) != 3 or not token.isascii():
        return None
    try:
        user_id = uuid.UUID(bytes=base64.urlsafe_b64decode(parts[0] + "=="))
    except (binascii.Error, ValueError):
        return None
    if not hmac.compare_digest(create_unsubscribe_token(secret, user_id, parts[1]), token):
        return None
    return user_id, parts[1]
