"""Schemas for connecting the Firefox extension."""

import uuid
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, StringConstraints

# 32 random bytes, or a SHA-256 digest, as unpadded base64url.
Base64Url32 = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{43}$")]


class CreateExtensionCodeRequest(BaseModel):
    code_challenge: Base64Url32


class ExtensionCodeResponse(BaseModel):
    code: str


class ExchangeExtensionCodeRequest(BaseModel):
    code: Base64Url32
    code_verifier: Base64Url32


class ExtensionTokenResponse(BaseModel):
    token: str
    expires_at: datetime


class ExtensionConnection(BaseModel):
    """A connected browser, as shown to its owner."""

    id: uuid.UUID
    created_at: datetime
    expires_at: datetime
