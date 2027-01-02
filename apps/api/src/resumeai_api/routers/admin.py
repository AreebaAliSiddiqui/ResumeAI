"""Admin console. Every route needs the admin role, and every change is audited."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Path, Query, Request, status

from resumeai_api.core.auth import get_admin_user
from resumeai_api.models.user import User
from resumeai_api.schemas.admin import (
    AbuseFlagPage,
    AbuseFlagStatus,
    AdminAbuseFlag,
    AdminFeatureFlag,
    AdminFeedback,
    AdminUser,
    AdminUserPage,
    AnnouncementResponse,
    AuditPage,
    ChangeRoleRequest,
    CreateAbuseFlagRequest,
    FeedbackPage,
    FeedbackStatus,
    ProvidersResponse,
    PublishAnnouncementRequest,
    QueueResponse,
    SaveFeatureFlagRequest,
    UpdateAbuseFlagRequest,
    UpdateFeedbackRequest,
    UsageResponse,
)
from resumeai_api.services import admin as service

# The dependency is on the router, so that a new route cannot be added without it.
router = APIRouter(prefix="/v1/admin", tags=["admin"], dependencies=[Depends(get_admin_user)])

Admin = Annotated[User, Depends(get_admin_user)]
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0, le=1_000_000)]
FlagKey = Annotated[str, Path(pattern=r"^[a-z0-9][a-z0-9_.-]{0,127}$")]


@router.get("/usage", response_model=UsageResponse, summary="Totals and AI runs per day")
def get_usage(request: Request, days: Annotated[int, Query(ge=1, le=90)] = 30) -> UsageResponse:
    limit = request.app.state.settings.ai_daily_run_limit
    with request.app.state.session_factory() as session:
        return service.get_usage(session, days=days, daily_limit=limit)


@router.get("/providers", response_model=ProvidersResponse, summary="LLM health and latency")
def get_providers(request: Request) -> ProvidersResponse:
    configured = request.app.state.settings.llm_provider_order
    with request.app.state.session_factory() as session:
        return service.get_providers(session, configured)


@router.get("/queue", response_model=QueueResponse, summary="Background jobs, newest first")
def get_queue(
    request: Request,
    job_status: Annotated[str | None, Query(alias="status", max_length=50)] = None,
    limit: Limit = 25,
    offset: Offset = 0,
) -> QueueResponse:
    with request.app.state.session_factory() as session:
        return service.get_queue(session, job_status=job_status, limit=limit, offset=offset)


@router.get("/users", response_model=AdminUserPage, summary="Find users")
def get_users(
    request: Request,
    search: Annotated[str, Query(max_length=255)] = "",
    sort: Literal["newest", "usage"] = "newest",
    limit: Limit = 25,
    offset: Offset = 0,
) -> AdminUserPage:
    with request.app.state.session_factory() as session:
        return service.list_users(
            session, search=search.strip(), by_usage=sort == "usage", limit=limit, offset=offset
        )


@router.patch("/users/{user_id}", response_model=AdminUser, summary="Give or take the admin role")
def patch_user(
    user_id: uuid.UUID, payload: ChangeRoleRequest, request: Request, admin: Admin
) -> AdminUser:
    with request.app.state.session_factory() as session:
        return service.change_role(session, admin, user_id, payload.role)


@router.get("/abuse-flags", response_model=AbuseFlagPage, summary="Accounts to look at")
def get_abuse_flags(
    request: Request,
    flag_status: Annotated[AbuseFlagStatus | None, Query(alias="status")] = None,
    limit: Limit = 25,
    offset: Offset = 0,
) -> AbuseFlagPage:
    with request.app.state.session_factory() as session:
        return service.list_abuse_flags(
            session, flag_status=flag_status, limit=limit, offset=offset
        )


@router.post(
    "/abuse-flags",
    response_model=AdminAbuseFlag,
    status_code=status.HTTP_201_CREATED,
    summary="Flag an account",
)
def post_abuse_flag(
    payload: CreateAbuseFlagRequest, request: Request, admin: Admin
) -> AdminAbuseFlag:
    with request.app.state.session_factory() as session:
        return service.create_abuse_flag(session, admin, payload)


@router.patch("/abuse-flags/{flag_id}", response_model=AdminAbuseFlag, summary="Close or reopen")
def patch_abuse_flag(
    flag_id: uuid.UUID, payload: UpdateAbuseFlagRequest, request: Request, admin: Admin
) -> AdminAbuseFlag:
    with request.app.state.session_factory() as session:
        return service.update_abuse_flag(session, admin, flag_id, payload.status)


@router.get("/feature-flags", response_model=list[AdminFeatureFlag], summary="All feature flags")
def get_feature_flags(request: Request) -> list[AdminFeatureFlag]:
    with request.app.state.session_factory() as session:
        return service.list_feature_flags(session)


@router.put(
    "/feature-flags/{key}", response_model=AdminFeatureFlag, summary="Create or change a flag"
)
def put_feature_flag(
    key: FlagKey, payload: SaveFeatureFlagRequest, request: Request, admin: Admin
) -> AdminFeatureFlag:
    with request.app.state.session_factory() as session:
        return service.save_feature_flag(session, admin, key, payload)


@router.delete(
    "/feature-flags/{key}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete a flag"
)
def delete_feature_flag(key: FlagKey, request: Request, admin: Admin) -> None:
    with request.app.state.session_factory() as session:
        service.delete_feature_flag(session, admin, key)


@router.put("/announcement", response_model=AnnouncementResponse, summary="Publish a banner")
def put_announcement(
    payload: PublishAnnouncementRequest, request: Request, admin: Admin
) -> AnnouncementResponse:
    with request.app.state.session_factory() as session:
        return service.publish_announcement(session, admin, payload)


@router.delete("/announcement", status_code=status.HTTP_204_NO_CONTENT, summary="Remove the banner")
def delete_announcement(request: Request, admin: Admin) -> None:
    with request.app.state.session_factory() as session:
        service.remove_announcement(session, admin)


@router.get("/feedback", response_model=FeedbackPage, summary="What users sent")
def get_feedback(
    request: Request,
    feedback_status: Annotated[FeedbackStatus | None, Query(alias="status")] = None,
    limit: Limit = 25,
    offset: Offset = 0,
) -> FeedbackPage:
    with request.app.state.session_factory() as session:
        return service.list_feedback(
            session, feedback_status=feedback_status, limit=limit, offset=offset
        )


@router.patch("/feedback/{feedback_id}", response_model=AdminFeedback, summary="Change the status")
def patch_feedback(
    feedback_id: uuid.UUID, payload: UpdateFeedbackRequest, request: Request, admin: Admin
) -> AdminFeedback:
    with request.app.state.session_factory() as session:
        return service.update_feedback(session, admin, feedback_id, payload.status)


@router.get("/audit-events", response_model=AuditPage, summary="Audit log, newest first")
def get_audit_events(
    request: Request, admin_only: bool = True, limit: Limit = 25, offset: Offset = 0
) -> AuditPage:
    with request.app.state.session_factory() as session:
        return service.list_audit_events(session, admin_only=admin_only, limit=limit, offset=offset)
