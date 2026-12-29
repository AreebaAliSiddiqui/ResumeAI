"""JSON Resume-compatible Pydantic schemas with stable bullet IDs."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from resumeai_api.schemas.ai import PrivacyReport


def _new_id() -> str:
    return str(uuid.uuid4())


ResumeSourceType = Literal[
    "pdf_text",
    "pdf_scanned",
    "docx",
    "text",
    "linkedin_zip",
    "blank",
]


class BulletItem(BaseModel):
    """Single achievement or responsibility bullet with a stable identifier."""

    model_config = ConfigDict(extra="ignore")

    id: str = Field(default_factory=_new_id, min_length=1, max_length=128)
    text: str = Field(default="")
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    # The facts in the fact bank that this bullet was written from.
    factIds: list[str] = Field(default_factory=list, max_length=20)


class LocationInfo(BaseModel):
    """JSON Resume-compatible postal/location object."""

    model_config = ConfigDict(extra="ignore")

    address: str | None = None
    postalCode: str | None = None
    city: str | None = None
    countryCode: str | None = None
    region: str | None = None


class SocialProfile(BaseModel):
    """JSON Resume-compatible social/portfolio profile link."""

    model_config = ConfigDict(extra="ignore")

    network: str = ""
    username: str | None = None
    url: str | None = None


class BasicsSection(BaseModel):
    """JSON Resume-compatible candidate header & summary section."""

    model_config = ConfigDict(extra="ignore")

    name: str = ""
    label: str | None = None
    email: str | None = None
    phone: str | None = None
    url: str | None = None
    summary: str | None = None
    location: LocationInfo = Field(default_factory=LocationInfo)
    profiles: list[SocialProfile] = Field(default_factory=list)


class WorkItem(BaseModel):
    """JSON Resume-compatible work experience entry with stable bullet IDs."""

    model_config = ConfigDict(extra="ignore")

    id: str = Field(default_factory=_new_id, min_length=1, max_length=128)
    name: str = ""
    position: str = ""
    url: str | None = None
    startDate: str | None = None
    endDate: str | None = None
    summary: str | None = None
    highlights: list[BulletItem] = Field(default_factory=list)


class EducationItem(BaseModel):
    """JSON Resume-compatible education entry."""

    model_config = ConfigDict(extra="ignore")

    id: str = Field(default_factory=_new_id, min_length=1, max_length=128)
    institution: str = ""
    url: str | None = None
    area: str | None = None
    studyType: str | None = None
    startDate: str | None = None
    endDate: str | None = None
    score: str | None = None
    courses: list[str] = Field(default_factory=list)


class SkillItem(BaseModel):
    """JSON Resume-compatible skill group entry."""

    model_config = ConfigDict(extra="ignore")

    id: str = Field(default_factory=_new_id, min_length=1, max_length=128)
    name: str = ""
    level: str | None = None
    keywords: list[str] = Field(default_factory=list)


class ProjectItem(BaseModel):
    """JSON Resume-compatible project entry with stable bullet IDs."""

    model_config = ConfigDict(extra="ignore")

    id: str = Field(default_factory=_new_id, min_length=1, max_length=128)
    name: str = ""
    description: str | None = None
    highlights: list[BulletItem] = Field(default_factory=list)
    keywords: list[str] = Field(default_factory=list)
    startDate: str | None = None
    endDate: str | None = None
    url: str | None = None


class CertificateItem(BaseModel):
    """JSON Resume-compatible certification entry."""

    model_config = ConfigDict(extra="ignore")

    id: str = Field(default_factory=_new_id, min_length=1, max_length=128)
    name: str = ""
    date: str | None = None
    issuer: str | None = None
    url: str | None = None


class LanguageItem(BaseModel):
    """JSON Resume-compatible spoken language entry."""

    model_config = ConfigDict(extra="ignore")

    id: str = Field(default_factory=_new_id, min_length=1, max_length=128)
    language: str = ""
    fluency: str | None = None


class VolunteerItem(BaseModel):
    """JSON Resume-compatible volunteer experience entry."""

    model_config = ConfigDict(extra="ignore")

    id: str = Field(default_factory=_new_id, min_length=1, max_length=128)
    organization: str = ""
    position: str = ""
    url: str | None = None
    startDate: str | None = None
    endDate: str | None = None
    summary: str | None = None
    highlights: list[BulletItem] = Field(default_factory=list)


PageSize = Literal["A4", "Letter"]
Density = Literal["compact", "comfortable", "spacious"]
FontPair = Literal["inter", "source-sans", "source-serif", "lora-source-sans"]


class ResumeStyle(BaseModel):
    """Design choices. Accent colour and fonts fall back to the template's own when unset."""

    model_config = ConfigDict(extra="ignore")

    accentColor: str | None = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    fontPair: FontPair | None = None
    density: Density = "comfortable"
    pageSize: PageSize = "A4"


class ResumeMeta(BaseModel):
    """Schema & rendering metadata stored alongside resume content."""

    model_config = ConfigDict(extra="ignore")

    schemaVersion: str = "1.0.0"
    locale: str = "en"
    style: ResumeStyle = Field(default_factory=ResumeStyle)
    hiddenSections: list[str] = Field(default_factory=list)
    sectionOrder: list[str] = Field(
        default_factory=lambda: [
            "basics",
            "work",
            "education",
            "skills",
            "projects",
            "certificates",
            "languages",
            "volunteer",
        ]
    )


class ResumeDocument(BaseModel):
    """Top-level JSON Resume-compatible structured resume document."""

    model_config = ConfigDict(extra="ignore")

    basics: BasicsSection = Field(default_factory=BasicsSection)
    work: list[WorkItem] = Field(default_factory=list)
    education: list[EducationItem] = Field(default_factory=list)
    skills: list[SkillItem] = Field(default_factory=list)
    projects: list[ProjectItem] = Field(default_factory=list)
    certificates: list[CertificateItem] = Field(default_factory=list)
    languages: list[LanguageItem] = Field(default_factory=list)
    volunteer: list[VolunteerItem] = Field(default_factory=list)
    meta: ResumeMeta = Field(default_factory=ResumeMeta)


class TemplateResponse(BaseModel):
    """Serialized resume template metadata."""

    id: uuid.UUID
    slug: str
    name: str
    description: str | None
    category: str
    is_default: bool
    layout_config: dict[str, object]
    preview_image_url: str | None


class CreateResumeRequest(BaseModel):
    """Payload to create a new structured resume (or start blank)."""

    title: str = Field(..., min_length=1, max_length=255)
    template_id: uuid.UUID | None = None
    start_blank: bool = False
    content: ResumeDocument | None = None
    source_text: str | None = None
    source_type: ResumeSourceType | None = None
    confidence: dict[str, float] | None = None
    change_summary: str | None = Field(default=None, max_length=255)


class UpdateResumeRequest(BaseModel):
    """Payload to update a resume with optimistic concurrency version check."""

    version: int = Field(..., ge=1, description="Expected current version for optimistic locking.")
    title: str | None = Field(default=None, min_length=1, max_length=255)
    template_id: uuid.UUID | None = None
    content: ResumeDocument
    confidence: dict[str, float] | None = None
    is_archived: bool | None = None
    change_summary: str | None = Field(default=None, max_length=255)


class RenameResumeRequest(BaseModel):
    """Payload to rename a resume from the library."""

    title: str = Field(..., min_length=1, max_length=255)


class ResumeSummaryResponse(BaseModel):
    """Compact resume row returned by list endpoint."""

    id: uuid.UUID
    title: str
    template_id: uuid.UUID | None
    version: int
    source_type: str | None
    is_archived: bool
    created_at: datetime
    updated_at: datetime
    preview_html: str | None = None


class ResumeResponse(BaseModel):
    """Full resume document including source text and confidence map."""

    id: uuid.UUID
    title: str
    template_id: uuid.UUID | None
    version: int
    content: ResumeDocument
    source_text: str | None
    source_type: str | None
    confidence: dict[str, float] | None
    is_archived: bool
    created_at: datetime
    updated_at: datetime


class ResumeVersionSummaryResponse(BaseModel):
    """Metadata for an immutable resume snapshot."""

    id: uuid.UUID
    resume_id: uuid.UUID
    version: int
    title: str
    change_summary: str | None
    created_at: datetime


class ResumeVersionResponse(ResumeVersionSummaryResponse):
    """Full immutable snapshot of a saved resume version."""

    content: ResumeDocument


class ResumeConflictResponse(BaseModel):
    """Payload returned with HTTP 409 when saving a stale resume version."""

    detail: str
    current_version: int
    expected_version: int
    current_resume: ResumeResponse


class ResumeImportResponse(BaseModel):
    """Structured parse output returned by the multi-format import pipeline."""

    suggested_title: str
    source_type: ResumeSourceType
    source_text: str
    content: ResumeDocument
    confidence: dict[str, float]
    low_confidence_fields: list[str]
    warnings: list[str] = Field(default_factory=list)
    used_llm: bool = False
    privacy: PrivacyReport | None = None
    resume: ResumeResponse | None = None


class ImportTextRequest(BaseModel):
    """JSON request body for importing pasted resume text."""

    text: str = Field(..., min_length=1, max_length=200_000)
    title: str | None = Field(default=None, max_length=255)
    create_draft: bool = True
    use_llm: bool = True
