"""Signed unsubscribe links. The API verifies them in ``services/unsubscribe.py``."""

import base64
import hashlib
import hmac
import uuid

_KEY_CONTEXT = b"resumeai:unsubscribe:v1"


def _encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def create_unsubscribe_token(secret: str, user_id: uuid.UUID, email_type: str) -> str:
    """Must stay identical to the function of the same name in the API."""
    payload = f"{_encode(user_id.bytes)}.{email_type}"
    key = hmac.digest(secret.encode(), _KEY_CONTEXT, hashlib.sha256)
    return f"{payload}.{_encode(hmac.digest(key, payload.encode(), hashlib.sha256))}"
