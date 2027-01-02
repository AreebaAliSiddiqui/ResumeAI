"""Admin console: what admins can see, and the audited changes they can make."""

import uuid
from datetime import UTC, datetime, time, timedelta
from typing import Any, cast

from fastapi import HTTPException, status
from sqlalchemy import Select, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from resumeai_api.core.logging import get_request_id
from resumeai_api.models.admin import AbuseFlag, Announcement, Feedback
from resumeai_api.models.ai_usage import AiUsageDay, LlmCall
from resumeai_api.models.audit_event import AuditEvent
from resumeai_api.models.feature_flag import FeatureFlag
from resumeai_api.models.job import JobRecord
from resumeai_api.models.resume import Resume
from resumeai_api.models.user import User
from resumeai_api.schemas.admin import (
    AbuseFlagPage,
    AbuseFlagStatus,
    AdminAbuseFlag,
    AdminAuditEvent,
    AdminFeatureFlag,
    AdminFeedback,
    AdminUser,
    AdminUserPage,
    AnnouncementResponse,
    AuditPage,
    CreateAbuseFlagRequest,
    FeedbackPage,
    FeedbackStatus,
    ProviderHealth,
    ProvidersResponse,
    ProviderStatus,
    PublishAnnouncementRequest,
    QueueCount,
    QueueJob,
    QueueResponse,
    SaveFeatureFlagRequest,
    UsageDay,
    UsageResponse,
    UserRole,
)

# The actions of admins start with this. They outlive the account of the admin.
ADMIN_ACTION_PREFIX = "admin."
PROVIDER_WINDOW = timedelta(hours=24)
RECENT_USAGE_DAYS = 7
WAITING_STATUSES = ("pending", "queued")


def _audit(
    session: Session,
    admin: User,
    action: str,
    resource_type: str,
    resource_id: object,
    **metadata: object,
) -> None:
    """Log a change in the transaction that makes it, so that neither exists without the other."""
    session.add(
        AuditEvent(
            user_id=admin.id,
            action=f"{ADMIN_ACTION_PREFIX}{action}",
            resource_type=resource_type,
            resource_id=str(resource_id),
            event_metadata=metadata or None,
            request_id=get_request_id(),
        )
    )


def _not_found(name: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"{name} not found.")


def _total(session: Session, query: Select[Any]) -> int:
    return session.scalar(select(func.count()).select_from(query.order_by(None).subquery())) or 0


# --- Users -----------------------------------------------------------------------------------


def _user_query() -> Select[Any]:
    since = datetime.now(UTC).date() - timedelta(days=RECENT_USAGE_DAYS - 1)
    resumes = (
        select(func.count(Resume.id))
        .where(Resume.user_id == User.id, Resume.deleted_at.is_(None))
        .scalar_subquery()
    )
    runs = (
        select(func.coalesce(func.sum(AiUsageDay.runs), 0))
        .where(AiUsageDay.user_id == User.id, AiUsageDay.day >= since)
        .scalar_subquery()
    )
    flags = (
        select(func.count(AbuseFlag.id))
        .where(AbuseFlag.user_id == User.id, AbuseFlag.status == "open")
        .scalar_subquery()
    )
    query: Any = select(
        User, resumes.label("resumes"), runs.label("ai_runs"), flags.label("open_flags")
    )
    return cast(Select[Any], query)


def _to_user(row: Any) -> AdminUser:
    user: User = row.User
    return AdminUser(
        id=user.id,
        name=user.name,
        email=user.email,
        email_verified=user.email_verified,
        role="admin" if user.role == "admin" else "user",
        created_at=user.created_at,
        resumes=row.resumes,
        ai_runs=row.ai_runs,
        open_flags=row.open_flags,
    )


def list_users(
    session: Session, *, search: str, by_usage: bool, limit: int, offset: int
) -> AdminUserPage:
    query = _user_query()
    if search:
        query = query.where(
            User.email.icontains(search, autoescape=True)
            | User.name.icontains(search, autoescape=True)
        )
    total = _total(session, query.with_only_columns(User.id))
    if by_usage:
        query = query.order_by(query.selected_columns.ai_runs.desc())
    rows = session.execute(
        query.order_by(User.created_at.desc(), User.id).limit(limit).offset(offset)
    ).all()
    return AdminUserPage(total=total, items=[_to_user(row) for row in rows])


def change_role(session: Session, admin: User, user_id: uuid.UUID, role: UserRole) -> AdminUser:
    if user_id == admin.id:
        # Otherwise the last admin could lock everyone out of the console.
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="You cannot change your own role."
        )
    user = session.scalar(select(User).where(User.id == user_id).with_for_update())
    if user is None:
        raise _not_found("User")
    if user.role != role:
        _audit(session, admin, "user_role_changed", "user", user.id, before=user.role, after=role)
        user.role = role
        session.commit()
    return _to_user(session.execute(_user_query().where(User.id == user_id)).one())


# --- Usage and health ------------------------------------------------------------------------


def get_usage(session: Session, *, days: int, daily_limit: int) -> UsageResponse:
    first = datetime.now(UTC).date() - timedelta(days=days - 1)
    since = datetime.combine(first, time(), UTC)
    by_day = {
        row.day: row
        for row in session.execute(
            select(
                AiUsageDay.day,
                func.sum(AiUsageDay.runs).label("runs"),
                func.count(AiUsageDay.user_id).label("users"),
            )
            .where(AiUsageDay.day >= first, AiUsageDay.runs > 0)
            .group_by(AiUsageDay.day)
        )
    }
    calls = session.execute(
        select(
            func.count(LlmCall.id).label("calls"),
            func.coalesce(func.sum(LlmCall.input_tokens), 0).label("input"),
            func.coalesce(func.sum(LlmCall.output_tokens), 0).label("output"),
        ).where(LlmCall.created_at >= since)
    ).one()
    series = []
    for index in range(days):
        day = first + timedelta(days=index)
        row = by_day.get(day)
        series.append(
            UsageDay(day=day, runs=row.runs if row else 0, active_users=row.users if row else 0)
        )
    return UsageResponse(
        users=session.scalar(select(func.count(User.id))) or 0,
        new_users=session.scalar(select(func.count(User.id)).where(User.created_at >= since)) or 0,
        resumes=session.scalar(select(func.count(Resume.id)).where(Resume.deleted_at.is_(None)))
        or 0,
        ai_runs=sum(item.runs for item in series),
        ai_users=session.scalar(
            select(func.count(func.distinct(AiUsageDay.user_id))).where(
                AiUsageDay.day >= first, AiUsageDay.runs > 0
            )
        )
        or 0,
        llm_calls=calls.calls,
        input_tokens=calls.input,
        output_tokens=calls.output,
        daily_limit=daily_limit,
        days=series,
    )


def _health(*, configured: bool, calls: int, failed: int) -> ProviderHealth:
    if calls == 0:
        return "idle" if configured else "off"
    if failed * 2 > calls:
        return "down"
    return "degraded" if failed * 10 > calls else "healthy"


def get_providers(session: Session, configured: list[str]) -> ProvidersResponse:
    since = datetime.now(UTC) - PROVIDER_WINDOW
    rows = session.execute(
        select(
            LlmCall.provider,
            LlmCall.model,
            LlmCall.status,
            func.count(LlmCall.id).label("calls"),
            func.max(LlmCall.created_at).label("last_at"),
        )
        .where(LlmCall.created_at >= since)
        .group_by(LlmCall.provider, LlmCall.model, LlmCall.status)
    ).all()

    def latency(provider: str, share: float, answered: int) -> int | None:
        if answered == 0:
            return None
        # Failed calls are left out: a refused request is quick and would flatter the provider.
        return session.scalar(
            select(LlmCall.latency_ms)
            .where(
                LlmCall.created_at >= since, LlmCall.provider == provider, LlmCall.status == "ok"
            )
            .order_by(LlmCall.latency_ms)
            .offset(min(int(answered * share), answered - 1))
            .limit(1)
        )

    result = []
    for name in dict.fromkeys([*configured, *sorted({row.provider for row in rows})]):
        own = [row for row in rows if row.provider == name]
        calls = sum(row.calls for row in own)
        answered = sum(row.calls for row in own if row.status == "ok")
        failures: dict[str, int] = {}
        for row in own:
            if row.status != "ok":
                failures[row.status] = failures.get(row.status, 0) + row.calls
        result.append(
            ProviderStatus(
                provider=name,
                health=_health(configured=name in configured, calls=calls, failed=calls - answered),
                models=sorted({row.model for row in own}),
                calls=calls,
                failed_calls=calls - answered,
                failures=failures,
                latency_p50_ms=latency(name, 0.5, answered),
                latency_p95_ms=latency(name, 0.95, answered),
                last_success_at=max(
                    (row.last_at for row in own if row.status == "ok"), default=None
                ),
                last_failure_at=max(
                    (row.last_at for row in own if row.status != "ok"), default=None
                ),
            )
        )
    return ProvidersResponse(
        window_hours=int(PROVIDER_WINDOW.total_seconds() // 3600), providers=result
    )


def get_queue(
    session: Session, *, job_status: str | None, limit: int, offset: int
) -> QueueResponse:
    counts = session.execute(
        select(JobRecord.job_type, JobRecord.status, func.count(JobRecord.id).label("count"))
        .group_by(JobRecord.job_type, JobRecord.status)
        .order_by(JobRecord.job_type, JobRecord.status)
    ).all()
    query = select(JobRecord)
    if job_status:
        query = query.where(JobRecord.status == job_status)
    rows = session.scalars(
        query.order_by(JobRecord.created_at.desc(), JobRecord.id).limit(limit).offset(offset)
    ).all()
    return QueueResponse(
        counts=[
            QueueCount(job_type=row.job_type, status=row.status, count=row[2]) for row in counts
        ],
        oldest_waiting_at=session.scalar(
            select(func.min(JobRecord.created_at)).where(JobRecord.status.in_(WAITING_STATUSES))
        ),
        total=_total(session, query.with_only_columns(JobRecord.id)),
        # Payloads and results can hold resume text, so they are not part of the answer.
        items=[
            QueueJob(
                id=row.id,
                user_id=row.user_id,
                job_type=row.job_type,
                status=row.status,
                error_message=row.error_message,
                created_at=row.created_at,
                updated_at=row.updated_at,
            )
            for row in rows
        ],
    )


# --- Abuse flags -----------------------------------------------------------------------------


def _to_abuse_flag(flag: AbuseFlag, email: str) -> AdminAbuseFlag:
    return AdminAbuseFlag(
        id=flag.id,
        user_id=flag.user_id,
        user_email=email,
        kind=flag.kind,
        detail=flag.detail,
        status=flag.status,
        created_at=flag.created_at,
    )


def list_abuse_flags(
    session: Session, *, flag_status: AbuseFlagStatus | None, limit: int, offset: int
) -> AbuseFlagPage:
    query = select(AbuseFlag, User.email).join(User, User.id == AbuseFlag.user_id)
    if flag_status:
        query = query.where(AbuseFlag.status == flag_status)
    rows = session.execute(
        query.order_by(AbuseFlag.created_at.desc(), AbuseFlag.id).limit(limit).offset(offset)
    ).all()
    return AbuseFlagPage(
        total=_total(session, query.with_only_columns(AbuseFlag.id)),
        items=[_to_abuse_flag(flag, email) for flag, email in rows],
    )


def _commit_open_flag(session: Session) -> None:
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="This account already has an open flag."
        ) from exc


def create_abuse_flag(
    session: Session, admin: User, payload: CreateAbuseFlagRequest
) -> AdminAbuseFlag:
    user = session.get(User, payload.user_id)
    if user is None:
        raise _not_found("User")
    email = user.email
    flag = AbuseFlag(id=uuid.uuid4(), user_id=user.id, kind="manual", detail=payload.detail)
    session.add(flag)
    _audit(session, admin, "abuse_flag_created", "abuse_flag", flag.id, user_id=str(user.id))
    _commit_open_flag(session)
    return _to_abuse_flag(flag, email)


def update_abuse_flag(
    session: Session, admin: User, flag_id: uuid.UUID, new_status: AbuseFlagStatus
) -> AdminAbuseFlag:
    row = session.execute(
        select(AbuseFlag, User.email)
        .join(User, User.id == AbuseFlag.user_id)
        .where(AbuseFlag.id == flag_id)
        .with_for_update(of=AbuseFlag)
    ).one_or_none()
    if row is None:
        raise _not_found("Flag")
    flag, email = row
    if flag.status != new_status:
        _audit(
            session,
            admin,
            "abuse_flag_updated",
            "abuse_flag",
            flag.id,
            before=flag.status,
            after=new_status,
        )
        flag.status = new_status
        _commit_open_flag(session)
    return _to_abuse_flag(flag, email)


# --- Feature flags ---------------------------------------------------------------------------


def _to_feature_flag(flag: FeatureFlag) -> AdminFeatureFlag:
    return AdminFeatureFlag(
        key=flag.key,
        description=flag.description,
        enabled=flag.enabled,
        rollout_percentage=flag.rollout_percentage,
        updated_at=flag.updated_at,
    )


def list_feature_flags(session: Session) -> list[AdminFeatureFlag]:
    flags = session.scalars(select(FeatureFlag).order_by(FeatureFlag.key)).all()
    return [_to_feature_flag(flag) for flag in flags]


def save_feature_flag(
    session: Session, admin: User, key: str, payload: SaveFeatureFlagRequest
) -> AdminFeatureFlag:
    flag = session.scalar(select(FeatureFlag).where(FeatureFlag.key == key).with_for_update())
    after = {"enabled": payload.enabled, "rollout_percentage": payload.rollout_percentage}
    if flag is None:
        flag = FeatureFlag(key=key, description=payload.description, **after)
        session.add(flag)
        _audit(session, admin, "feature_flag_created", "feature_flag", key, after=after)
    else:
        before = {"enabled": flag.enabled, "rollout_percentage": flag.rollout_percentage}
        flag.enabled = payload.enabled
        flag.rollout_percentage = payload.rollout_percentage
        flag.description = payload.description
        _audit(
            session, admin, "feature_flag_updated", "feature_flag", key, before=before, after=after
        )
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Another admin just created this flag. Reload to see it.",
        ) from exc
    return _to_feature_flag(flag)


def delete_feature_flag(session: Session, admin: User, key: str) -> None:
    flag = session.scalar(select(FeatureFlag).where(FeatureFlag.key == key))
    if flag is None:
        raise _not_found("Feature flag")
    session.delete(flag)
    _audit(session, admin, "feature_flag_deleted", "feature_flag", key)
    session.commit()


# --- Announcement ----------------------------------------------------------------------------


def get_announcement(session: Session) -> AnnouncementResponse | None:
    row = session.scalar(
        select(Announcement)
        .where(
            Announcement.is_active.is_(True),
            Announcement.ends_at.is_(None) | (Announcement.ends_at > datetime.now(UTC)),
        )
        .order_by(Announcement.created_at.desc())
        .limit(1)
    )
    if row is None:
        return None
    return AnnouncementResponse.model_validate(row, from_attributes=True)


def _end_announcements(session: Session) -> int:
    ended = session.execute(
        update(Announcement).where(Announcement.is_active.is_(True)).values(is_active=False)
    )
    return ended.rowcount  # type: ignore[attr-defined, no-any-return]


def publish_announcement(
    session: Session, admin: User, payload: PublishAnnouncementRequest
) -> AnnouncementResponse:
    if payload.ends_at is not None and payload.ends_at <= datetime.now(UTC):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="The end must be in the future.",
        )
    _end_announcements(session)
    row = Announcement(
        id=uuid.uuid4(), message=payload.message, tone=payload.tone, ends_at=payload.ends_at
    )
    session.add(row)
    _audit(
        session,
        admin,
        "announcement_published",
        "announcement",
        row.id,
        message=payload.message,
        tone=payload.tone,
    )
    session.commit()
    return AnnouncementResponse.model_validate(row, from_attributes=True)


def remove_announcement(session: Session, admin: User) -> None:
    current = get_announcement(session)
    if current is None:
        raise _not_found("Announcement")
    _end_announcements(session)
    _audit(session, admin, "announcement_removed", "announcement", current.id)
    session.commit()


# --- Feedback --------------------------------------------------------------------------------


def _to_feedback(row: Feedback, email: str) -> AdminFeedback:
    return AdminFeedback(
        id=row.id,
        user_email=email,
        category=row.category,
        message=row.message,
        page=row.page,
        status=row.status,
        created_at=row.created_at,
    )


def list_feedback(
    session: Session, *, feedback_status: FeedbackStatus | None, limit: int, offset: int
) -> FeedbackPage:
    query = select(Feedback, User.email).join(User, User.id == Feedback.user_id)
    if feedback_status:
        query = query.where(Feedback.status == feedback_status)
    rows = session.execute(
        query.order_by(Feedback.created_at.desc(), Feedback.id).limit(limit).offset(offset)
    ).all()
    return FeedbackPage(
        total=_total(session, query.with_only_columns(Feedback.id)),
        items=[_to_feedback(item, email) for item, email in rows],
    )


def update_feedback(
    session: Session, admin: User, feedback_id: uuid.UUID, new_status: FeedbackStatus
) -> AdminFeedback:
    row = session.execute(
        select(Feedback, User.email)
        .join(User, User.id == Feedback.user_id)
        .where(Feedback.id == feedback_id)
        .with_for_update(of=Feedback)
    ).one_or_none()
    if row is None:
        raise _not_found("Feedback")
    item, email = row
    if item.status != new_status:
        _audit(
            session,
            admin,
            "feedback_updated",
            "feedback",
            item.id,
            before=item.status,
            after=new_status,
        )
        item.status = new_status
        session.commit()
    return _to_feedback(item, email)


# --- Audit log -------------------------------------------------------------------------------


def list_audit_events(session: Session, *, admin_only: bool, limit: int, offset: int) -> AuditPage:
    query = select(AuditEvent, User.email).outerjoin(User, User.id == AuditEvent.user_id)
    if admin_only:
        query = query.where(AuditEvent.action.startswith(ADMIN_ACTION_PREFIX, autoescape=True))
    rows = session.execute(
        query.order_by(AuditEvent.created_at.desc(), AuditEvent.id).limit(limit).offset(offset)
    ).all()
    return AuditPage(
        total=_total(session, query.with_only_columns(AuditEvent.id)),
        items=[
            AdminAuditEvent(
                id=event.id,
                actor_email=email,
                action=event.action,
                resource_type=event.resource_type,
                resource_id=event.resource_id,
                metadata=event.event_metadata,
                created_at=event.created_at,
            )
            for event, email in rows
        ],
    )
