"""Notification centre, preferences and unsubscribing."""

import uuid
from datetime import UTC, datetime
from typing import cast

from fastapi import HTTPException, status
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from resumeai_api.models.notification import Notification, NotificationPreferences
from resumeai_api.models.user import User
from resumeai_api.repositories.entities import (
    NotificationPreferencesRepository,
    NotificationRepository,
)
from resumeai_api.schemas.notification import (
    EmailType,
    NotificationList,
    NotificationResponse,
    PreferencesResponse,
    UnsubscribeResponse,
    UpdatePreferencesRequest,
)
from resumeai_api.services.unsubscribe import read_unsubscribe_token

MAX_LISTED = 50
# The preference that switches each kind of email off.
EMAIL_PREFERENCES: dict[str, str] = {"follow_up_reminder": "follow_up_email"}


def _to_response(record: Notification) -> NotificationResponse:
    created_at = record.created_at
    return NotificationResponse.model_validate(
        {
            "id": record.id,
            "type": record.type,
            "application_id": record.application_id,
            "title": record.title,
            "body": record.body,
            "read": record.read_at is not None,
            # SQLite drops the time zone.
            "created_at": created_at if created_at.tzinfo else created_at.replace(tzinfo=UTC),
        }
    )


def list_notifications(session: Session, user_id: uuid.UUID) -> NotificationList:
    unread = session.scalar(
        select(func.count())
        .select_from(Notification)
        .where(Notification.user_id == user_id, Notification.read_at.is_(None))
    )
    items = NotificationRepository(session).list(user_id=user_id, limit=MAX_LISTED)
    return NotificationList(unread_count=unread or 0, items=[_to_response(item) for item in items])


def mark_notification(
    session: Session, user_id: uuid.UUID, notification_id: uuid.UUID, *, read: bool
) -> NotificationResponse:
    record = NotificationRepository(session).update(
        user_id=user_id,
        record_id=notification_id,
        values={"read_at": datetime.now(UTC) if read else None},
    )
    if record is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Notification not found.")
    session.commit()
    return _to_response(record)


def mark_all_read(session: Session, user_id: uuid.UUID) -> NotificationList:
    session.execute(
        update(Notification)
        .where(Notification.user_id == user_id, Notification.read_at.is_(None))
        .values(read_at=datetime.now(UTC))
    )
    session.commit()
    return list_notifications(session, user_id)


def _find_preferences(session: Session, user_id: uuid.UUID) -> NotificationPreferences | None:
    found = NotificationPreferencesRepository(session).list(user_id=user_id, limit=1)
    return found[0] if found else None


def get_preferences(session: Session, user_id: uuid.UUID) -> PreferencesResponse:
    record = _find_preferences(session, user_id)
    if record is None:
        return PreferencesResponse(time_zone=None, follow_up_email=True, follow_up_in_app=True)
    return PreferencesResponse.model_validate(record, from_attributes=True)


def _save_preferences(session: Session, user_id: uuid.UUID, values: dict[str, object]) -> None:
    repository = NotificationPreferencesRepository(session)
    record = _find_preferences(session, user_id)
    if record is None:
        try:
            with session.begin_nested():
                repository.create(
                    user_id=user_id, record=NotificationPreferences(user_id=user_id, **values)
                )
        except IntegrityError:
            # Another request created the row first.
            record = _find_preferences(session, user_id)
    if record is not None:
        repository.update(user_id=user_id, record_id=record.id, values=values)
    session.commit()


def update_preferences(
    session: Session, user_id: uuid.UUID, payload: UpdatePreferencesRequest
) -> PreferencesResponse:
    values = payload.model_dump(exclude_none=True)
    if values:
        _save_preferences(session, user_id, values)
    return get_preferences(session, user_id)


def unsubscribe(session: Session, secret: str | None, token: str) -> UnsubscribeResponse:
    """Switch off the email type that a signed link names."""
    claims = read_unsubscribe_token(secret, token) if secret else None
    if claims is None or claims[1] not in EMAIL_PREFERENCES:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            detail="This unsubscribe link is not valid. Use the notification settings instead.",
        )
    user_id, email_type = claims
    # Nothing is left to switch off once the account is deleted.
    if session.scalar(select(User.id).where(User.id == user_id)) is not None:
        _save_preferences(session, user_id, {EMAIL_PREFERENCES[email_type]: False})
    return UnsubscribeResponse(email_type=cast(EmailType, email_type))
