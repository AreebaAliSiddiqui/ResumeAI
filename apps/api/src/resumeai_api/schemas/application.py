"""Schemas for the application tracker."""

import re
import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, BeforeValidator, Field, StringConstraints

ApplicationStatus = Literal["saved", "applied", "interview", "offer", "rejected"]
SalaryPeriod = Literal["year", "month", "day", "hour"]

MAX_SALARY = 1_000_000_000
# PostgreSQL cannot store NUL, and the others are never meant to be typed.
_CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")


def _clean(value: object) -> object:
    return _CONTROL_CHARS.sub("", value).strip() if isinstance(value, str) else value


def _clean_optional(value: object) -> object:
    return _clean(value) or None if isinstance(value, str) else value


def _web_address(value: str) -> str:
    # Contacts are shown as links, so "javascript:" and the like must not get through.
    if not re.match(r"https?://[^\s/]", value, re.IGNORECASE):
        raise ValueError("Enter a link that starts with http:// or https://.")
    return value


ShortText = Annotated[str, StringConstraints(max_length=255)]
Email = Annotated[str, StringConstraints(max_length=320, pattern=r"^[^\s@]+@[^\s@]+$")]
Phone = Annotated[str, StringConstraints(max_length=64)]
WebAddress = Annotated[str, StringConstraints(max_length=2048), AfterValidator(_web_address)]
Currency = Annotated[str, StringConstraints(pattern=r"^[A-Z]{3}$")]
Salary = Annotated[int, Field(ge=0, le=MAX_SALARY)]
Blank = BeforeValidator(_clean_optional)


class CreateApplicationRequest(BaseModel):
    job_posting_id: uuid.UUID
    status: ApplicationStatus = "saved"


class UpdateApplicationRequest(BaseModel):
    """Only the fields that are sent change. Null clears a field."""

    revision: int = Field(..., description="The revision this change is based on.")
    status: ApplicationStatus | None = None
    resume_version_id: uuid.UUID | None = None
    applied_at: datetime | None = Field(
        default=None,
        description="Clearing it also clears the response date and the saved cover letter.",
    )
    responded_at: datetime | None = None
    follow_up_on: date | None = Field(default=None, description="A day in the user's time zone.")
    salary_min: Salary | None = None
    salary_max: Salary | None = None
    salary_currency: Annotated[Currency | None, Blank] = None
    salary_period: SalaryPeriod | None = None


class ContactRequest(BaseModel):
    name: Annotated[str, BeforeValidator(_clean), StringConstraints(min_length=1, max_length=255)]
    role: Annotated[ShortText | None, Blank] = None
    email: Annotated[Email | None, Blank] = None
    phone: Annotated[Phone | None, Blank] = None
    url: Annotated[WebAddress | None, Blank] = None


class ContactResponse(BaseModel):
    id: uuid.UUID
    name: str
    role: str | None
    email: str | None
    phone: str | None
    url: str | None


class NoteRequest(BaseModel):
    body: Annotated[
        str, BeforeValidator(_clean), StringConstraints(min_length=1, max_length=10_000)
    ]


class NoteResponse(BaseModel):
    id: uuid.UUID
    body: str
    created_at: datetime
    updated_at: datetime


class ApplicationSummary(BaseModel):
    """What a card or a row in the list shows."""

    id: uuid.UUID
    status: ApplicationStatus
    job_posting_id: uuid.UUID | None = Field(..., description="Empty once the job is deleted.")
    job_title: str
    job_company: str | None
    applied_at: datetime | None
    responded_at: datetime | None
    follow_up_on: date | None
    salary_min: int | None
    salary_max: int | None
    salary_currency: str | None
    salary_period: SalaryPeriod | None
    revision: int
    created_at: datetime
    updated_at: datetime


class ApplicationResume(BaseModel):
    """The resume version that was sent. The IDs are empty once the resume is deleted."""

    resume_id: uuid.UUID | None
    version_id: uuid.UUID | None
    title: str
    version: int


class ApplicationLetter(BaseModel):
    text: str
    source: Literal["snapshot", "current"] = Field(
        ..., description="``snapshot`` is the text at the time of applying."
    )


class ApplicationDetail(ApplicationSummary):
    job_location: str | None
    job_url: str | None
    resume: ApplicationResume | None
    letter: ApplicationLetter | None
    contacts: list[ContactResponse]
    notes: list[NoteResponse]


class WeekStats(BaseModel):
    week_start: date
    applied: int
    responded: int = Field(..., description="Of those sent this week, how many got a response.")


class ApplicationStats(BaseModel):
    applied: int = Field(..., description="Every application that was ever sent.")
    responded: int = Field(..., description="Sent applications that got any response.")
    response_rate: float | None = Field(..., description="From 0 to 1. Empty before the first.")
    weeks: list[WeekStats] = Field(..., description="The last 12 weeks, oldest first.")
