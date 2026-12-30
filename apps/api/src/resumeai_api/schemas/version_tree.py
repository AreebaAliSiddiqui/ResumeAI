"""The version tree, comparisons of two versions, and promotion to the master resume."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

LineStatus = Literal["added", "removed", "changed", "unchanged"]


class TreeNode(BaseModel):
    """A resume in the tree. A master resume has no parent."""

    id: uuid.UUID
    title: str
    version: int
    updated_at: datetime
    parent_id: uuid.UUID | None = Field(
        description="The closest resume it was tailored from that is not in the trash."
    )
    parent_version: int | None = Field(
        description="The version of the parent it was tailored from, when the parent is known."
    )
    tailored_for: str | None = Field(description="The title of the job it was tailored for.")


class VersionRef(BaseModel):
    """One side of a comparison."""

    resume_id: uuid.UUID
    title: str
    version: int
    created_at: datetime


class DiffSegment(BaseModel):
    """A piece of text that both sides share, or that only one of them has."""

    op: Literal["equal", "insert", "delete"]
    text: str


class Promotion(BaseModel):
    """What promoting a bullet to the master resume would do."""

    state: Literal["replace", "add", "same", "no_entry"]
    master_text: str | None = Field(
        default=None, description="The text in the master resume that would be replaced."
    )


class DiffLine(BaseModel):
    """One field or bullet, without formatting."""

    label: str = ""
    bullet_id: str | None = None
    status: LineStatus
    before: str | None
    after: str | None
    segments: list[DiffSegment]
    promotion: Promotion | None = None


class DiffEntry(BaseModel):
    """One entry of a section, such as a job."""

    title: str
    status: LineStatus
    reordered: bool = Field(description="Whether bullets that both sides have changed places.")
    lines: list[DiffLine]


class DiffSection(BaseModel):
    """A section of the resume with every entry of either side."""

    key: str
    title: str
    change_count: int
    reordered: bool = Field(description="Whether entries that both sides have changed places.")
    entries: list[DiffEntry]


class CompareResponse(BaseModel):
    """The differences between two saved versions, from base to target."""

    base: VersionRef
    target: VersionRef
    master: VersionRef | None = Field(
        description="The master of the target, or null when the target is a master itself."
    )
    change_count: int
    sections: list[DiffSection]


class PromoteBulletRequest(BaseModel):
    """Copies one bullet of a tailored resume to its master."""

    resume_id: uuid.UUID
    version: int = Field(..., ge=1)
    bullet_id: str = Field(..., min_length=1, max_length=128)
    master_version: int = Field(
        ..., ge=1, description="The master version the user saw. A newer one is not overwritten."
    )


class PromoteBulletResponse(BaseModel):
    """The new version of the master resume."""

    master: VersionRef
