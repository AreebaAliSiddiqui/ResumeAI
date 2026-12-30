"""Notification centre, preferences and one-click unsubscribe."""

import uuid
from typing import Annotated
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, Query, Request, status
from fastapi.responses import RedirectResponse

from resumeai_api.core.auth import get_current_user
from resumeai_api.models.user import User
from resumeai_api.schemas.notification import (
    MarkNotificationRequest,
    NotificationList,
    NotificationResponse,
    PreferencesResponse,
    UnsubscribeResponse,
    UpdatePreferencesRequest,
)
from resumeai_api.services import notifications

router = APIRouter(prefix="/v1/notifications", tags=["notifications"])

CurrentUser = Annotated[User, Depends(get_current_user)]
UnsubscribeToken = Annotated[str, Query(max_length=200)]


@router.get("", response_model=NotificationList, summary="Newest notifications and unread count")
def get_notifications(request: Request, user: CurrentUser) -> NotificationList:
    with request.app.state.session_factory() as session:
        return notifications.list_notifications(session, user.id)


@router.post("/read-all", response_model=NotificationList, summary="Mark everything as read")
def post_read_all(request: Request, user: CurrentUser) -> NotificationList:
    with request.app.state.session_factory() as session:
        return notifications.mark_all_read(session, user.id)


@router.get("/preferences", response_model=PreferencesResponse, summary="Notification preferences")
def get_preferences(request: Request, user: CurrentUser) -> PreferencesResponse:
    with request.app.state.session_factory() as session:
        return notifications.get_preferences(session, user.id)


@router.patch(
    "/preferences", response_model=PreferencesResponse, summary="Change notification preferences"
)
def patch_preferences(
    payload: UpdatePreferencesRequest, request: Request, user: CurrentUser
) -> PreferencesResponse:
    with request.app.state.session_factory() as session:
        return notifications.update_preferences(session, user.id, payload)


@router.get(
    "/unsubscribe",
    response_class=RedirectResponse,
    status_code=status.HTTP_303_SEE_OTHER,
    summary="Open the unsubscribe page, without changing anything",
)
def open_unsubscribe_page(token: UnsubscribeToken) -> RedirectResponse:
    # Link scanners open every link in an email, so this must not unsubscribe. The page is
    # on the same domain as the API.
    return RedirectResponse(
        f"/unsubscribe?{urlencode({'token': token})}", status_code=status.HTTP_303_SEE_OTHER
    )


@router.post(
    "/unsubscribe",
    response_model=UnsubscribeResponse,
    summary="Stop one type of email, with the signed token from that email (RFC 8058)",
)
def post_unsubscribe(token: UnsubscribeToken, request: Request) -> UnsubscribeResponse:
    # Mail clients also send the form field "List-Unsubscribe=One-Click", which adds nothing.
    with request.app.state.session_factory() as session:
        return notifications.unsubscribe(session, request.app.state.settings.auth_secret, token)


@router.patch(
    "/{notification_id}",
    response_model=NotificationResponse,
    summary="Mark a notification as read or unread",
)
def patch_notification(
    notification_id: uuid.UUID,
    payload: MarkNotificationRequest,
    request: Request,
    user: CurrentUser,
) -> NotificationResponse:
    with request.app.state.session_factory() as session:
        return notifications.mark_notification(session, user.id, notification_id, read=payload.read)
