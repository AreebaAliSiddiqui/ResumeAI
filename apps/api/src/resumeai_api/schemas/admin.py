"""Schemas of the admin console."""

import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, Field, StringConstraints

UserRole = Literal["user", "admin"]
FeedbackCategory = Literal["bug", "idea", "question", "other"]
FeedbackStatus = Literal["new", "reviewed", "closed"]
AbuseFlagStatus = Literal["open", "resolved", "dismissed"]
AnnouncementTone = Literal["info", "warning"]
ProviderHealth = Literal["healthy", "degraded", "down", "idle", "off"]


class AdminUser(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    email_verified: bool
    role: UserRole
    created_at: datetime
    resumes: int
    ai_runs: int = Field(..., description="AI runs in the last 7 days, including today.")
    open_flags: int


class AdminUserPage(BaseModel):
    total: int
    items: list[AdminUser]


class ChangeRoleRequest(BaseModel):
    role: UserRole


class UsageDay(BaseModel):
    day: date
    runs: int
    active_users: int


class UsageResponse(BaseModel):
    users: int
    new_users: int
    resumes: int
    ai_runs: int
    ai_users: int
    llm_calls: int
    input_tokens: int
    output_tokens: int
    daily_limit: int
    days: list[UsageDay] = Field(..., description="Oldest first, with a row for each UTC day.")


class ProviderStatus(BaseModel):
    provider: str
    health: ProviderHealth
    models: list[str]
    calls: int
    failed_calls: int
    failures: dict[str, int] = Field(..., description="Failed calls by reason.")
    latency_p50_ms: int | None
    latency_p95_ms: int | None
    last_success_at: datetime | None
    last_failure_at: datetime | None


class ProvidersResponse(BaseModel):
    window_hours: int
    providers: list[ProviderStatus] = Field(..., description="In the order they are tried.")


class QueueJob(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    job_type: str
    status: str
    error_message: str | None
    created_at: datetime
    updated_at: datetime


class QueueCount(BaseModel):
    job_type: str
    status: str
    count: int


class QueueResponse(BaseModel):
    counts: list[QueueCount]
    oldest_waiting_at: datetime | None
    total: int
    items: list[QueueJob]


class AdminAbuseFlag(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    user_email: str
    kind: str
    detail: str
    status: AbuseFlagStatus
    created_at: datetime


class AbuseFlagPage(BaseModel):
    total: int
    items: list[AdminAbuseFlag]


class CreateAbuseFlagRequest(BaseModel):
    user_id: uuid.UUID
    detail: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class UpdateAbuseFlagRequest(BaseModel):
    status: AbuseFlagStatus


class AdminFeatureFlag(BaseModel):
    key: str
    description: str | None
    enabled: bool
    rollout_percentage: int
    updated_at: datetime


class SaveFeatureFlagRequest(BaseModel):
    description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] | None = (
        None
    )
    enabled: bool
    rollout_percentage: int = Field(..., ge=0, le=100)


class AnnouncementResponse(BaseModel):
    id: uuid.UUID
    message: str
    tone: AnnouncementTone
    ends_at: datetime | None
    created_at: datetime


class PublishAnnouncementRequest(BaseModel):
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
    tone: AnnouncementTone = "info"
    ends_at: AwareDatetime | None = None


class AdminFeedback(BaseModel):
    id: uuid.UUID
    user_email: str
    category: FeedbackCategory
    message: str
    page: str | None
    status: FeedbackStatus
    created_at: datetime


class FeedbackPage(BaseModel):
    total: int
    items: list[AdminFeedback]


class UpdateFeedbackRequest(BaseModel):
    status: FeedbackStatus


class AdminAuditEvent(BaseModel):
    id: uuid.UUID
    actor_email: str | None = Field(..., description="Empty once the account is deleted.")
    action: str
    resource_type: str
    resource_id: str | None
    metadata: dict[str, object] | None
    created_at: datetime


class AuditPage(BaseModel):
    total: int
    items: list[AdminAuditEvent]
