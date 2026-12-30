"""Schemas for ATS Lens, which reads an exported PDF the way an applicant tracking system does."""

from typing import Literal

from pydantic import BaseModel, Field

AtsFlagKind = Literal[
    "no_text", "multi_column", "table", "header_footer", "image", "icon", "missing_field"
]
AtsFieldStatus = Literal["found", "unclear", "missing"]


class AtsFlag(BaseModel):
    """One formatting problem that can stop a parser from reading the resume."""

    kind: AtsFlagKind
    title: str
    message: str
    penalty: int = Field(..., ge=0, le=100, description="Points taken off the score.")
    pages: list[int] = Field(default_factory=list)
    examples: list[str] = Field(default_factory=list)


class AtsField(BaseModel):
    """What the resume says, and what was read back from the PDF."""

    key: str
    label: str
    status: AtsFieldStatus
    expected: str
    extracted: str | None = None


class AtsTextLine(BaseModel):
    page: int
    text: str


class AtsReport(BaseModel):
    """ATS Lens result for one exported PDF."""

    score: int = Field(..., ge=0, le=100)
    page_count: int
    lines: list[AtsTextLine] = Field(description="Text lines in the order a parser reads them.")
    truncated: bool = Field(description="The PDF has more pages or lines than were checked.")
    flags: list[AtsFlag]
    fields: list[AtsField]
