"""Share links of a resume, and what their visitors get."""

import uuid
from datetime import UTC, datetime
from typing import Annotated, Self

from pydantic import AwareDatetime, BaseModel, Field, StringConstraints, model_validator

MIN_SHARE_PASSWORD = 6
MAX_SHARE_PASSWORD = 128


class CreateShareLinkRequest(BaseModel):
    """Options for a new link. By default it never expires, is open, and is not indexed."""

    expires_at: AwareDatetime | None = None
    password: (
        Annotated[
            str, StringConstraints(min_length=MIN_SHARE_PASSWORD, max_length=MAX_SHARE_PASSWORD)
        ]
        | None
    ) = None
    allow_indexing: bool = False

    @model_validator(mode="after")
    def check_options(self) -> Self:
        if self.expires_at is not None and self.expires_at <= datetime.now(UTC):
            raise ValueError("The expiry date must be in the future.")
        if self.password is not None and self.allow_indexing:
            raise ValueError("Search engines cannot read a page with a password.")
        return self


class ShareLinkResponse(BaseModel):
    """A link as its owner sees it."""

    id: uuid.UUID
    resume_id: uuid.UUID
    slug: str
    has_password: bool
    allow_indexing: bool
    expires_at: datetime | None
    is_expired: bool
    view_count: int
    last_viewed_at: datetime | None
    created_at: datetime


class SharedResume(BaseModel):
    """The public page. It leaves out the title, which is a private note of the owner."""

    name: str
    headline: str
    locale: str
    html: str = Field(description="The resume as an HTML fragment, without user-written markup.")
    css: str = Field(description="Styles that only apply inside the 'shared-resume' class.")
    allow_indexing: bool


class SharedResumeResponse(BaseModel):
    """The resume, or only the fact that a password is needed."""

    locked: bool
    resume: SharedResume | None = None


class UnlockShareRequest(BaseModel):
    """The password that a visitor typed."""

    password: str = Field(..., max_length=1000)


class UnlockShareResponse(BaseModel):
    """Proof that the visitor knows the password, for the X-Share-Token header."""

    token: str
    expires_in: int


class SharedPdfPending(BaseModel):
    """The PDF is being made. Ask again after the Retry-After header."""

    detail: str
