"""Passwords of share links, and the tokens that visitors get for them."""

import base64
import hashlib
import hmac
import secrets
import time
import uuid

ACCESS_SECONDS = 12 * 60 * 60

_SCRYPT_N, _SCRYPT_R, _SCRYPT_P = 2**14, 8, 5
_SALT_BYTES = 16


def _scrypt(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(
        password.encode("utf-8", "surrogatepass"), salt=salt, n=_SCRYPT_N, r=_SCRYPT_R, p=_SCRYPT_P
    )


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(_SALT_BYTES)
    return base64.b64encode(salt + _scrypt(password, salt)).decode()


def verify_password(password: str, password_hash: str) -> bool:
    raw = base64.b64decode(password_hash)
    salt, expected = raw[:_SALT_BYTES], raw[_SALT_BYTES:]
    return hmac.compare_digest(_scrypt(password, salt), expected)


def _sign(link_id: uuid.UUID, password_hash: str, expires: int) -> str:
    # The hash is random and never leaves the server, so it can serve as the key.
    return hmac.new(
        password_hash.encode(), f"share:{link_id}:{expires}".encode(), hashlib.sha256
    ).hexdigest()


def create_access_token(link_id: uuid.UUID, password_hash: str) -> str:
    expires = int(time.time()) + ACCESS_SECONDS
    return f"{expires}.{_sign(link_id, password_hash, expires)}"


def is_valid_access_token(link_id: uuid.UUID, password_hash: str, token: str) -> bool:
    expires_text, _, signature = token.partition(".")
    if not (expires_text.isascii() and expires_text.isdigit() and signature.isascii()):
        return False
    if len(expires_text) > 12 or int(expires_text) < time.time():
        return False
    return hmac.compare_digest(_sign(link_id, password_hash, int(expires_text)), signature)
