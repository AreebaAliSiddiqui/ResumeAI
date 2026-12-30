"""Schemas for the notification centre and notification preferences."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from resumeai_api.core.time_zone import load_time_zone

NotificationType = Literal["follow_up_reminder"]
EmailType = Literal["follow_up_reminder"]


class NotificationResponse(BaseModel):
    id: uuid.UUID
    type: NotificationType
    application_id: uuid.UUID | None
    title: str
    body: str
    read: bool
    created_at: datetime


class NotificationList(BaseModel):
    unread_count: int
    items: list[NotificationResponse] = Field(..., description="The newest, up to 50.")


class MarkNotificationRequest(BaseModel):
    read: bool


class PreferencesResponse(BaseModel):
    time_zone: str | None = Field(..., description="IANA name. UTC is used while it is empty.")
    follow_up_email: bool
    follow_up_in_app: bool


class UpdatePreferencesRequest(BaseModel):
    """Only the fields that are sent change."""

    time_zone: str | None = Field(default=None, max_length=64)
    follow_up_email: bool | None = None
    follow_up_in_app: bool | None = None

    @field_validator("time_zone")
    @classmethod
    def _known_zone(cls, value: str | None) -> str | None:
        if value is not None:
            load_time_zone(value)
        return value


class UnsubscribeResponse(BaseModel):
    email_type: EmailType
