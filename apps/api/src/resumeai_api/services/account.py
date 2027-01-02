"""Account lifecycle services: profile, sessions, data export, and account deletion."""

import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Annotated

from pydantic import BaseModel, StringConstraints
from sqlalchemy import delete, null, or_, select, update
from sqlalchemy.orm import Session

from resumeai_api.models.audit_event import AuditEvent
from resumeai_api.models.deleted_account import DeletedAccount
from resumeai_api.models.job import JobRecord
from resumeai_api.models.session import AuthSession
from resumeai_api.models.user import User
from resumeai_api.models.verification import Verification
from resumeai_api.repositories.entities import (
    AccountRepository,
    AuditEventRepository,
    AuthSessionRepository,
    JobRepository,
)
from resumeai_api.services.admin import ADMIN_ACTION_PREFIX

EXPORT_JOB_TYPE = "account_export"


class AccountProfile(BaseModel):
    """Authenticated user profile and linked providers."""

    id: uuid.UUID
    name: str
    email: str
    email_verified: bool
    two_factor_enabled: bool
    providers: list[str]
    created_at: datetime


class UpdateProfileRequest(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]


class SessionSummary(BaseModel):
    id: uuid.UUID
    ip_address: str | None
    user_agent: str | None
    created_at: datetime
    expires_at: datetime


class ExportJobResponse(BaseModel):
    job_id: uuid.UUID
    status: str


class DeleteAccountRequest(BaseModel):
    confirmation: str


def get_account_profile(session: Session, user: User) -> AccountProfile:
    accounts = AccountRepository(session).list(user_id=user.id)
    providers = sorted({acct.provider_id for acct in accounts})
    return AccountProfile(
        id=user.id,
        name=user.name,
        email=user.email,
        email_verified=user.email_verified,
        two_factor_enabled=user.two_factor_enabled,
        providers=providers,
        created_at=user.created_at,
    )


def update_account_profile(session: Session, user: User, name: str) -> AccountProfile:
    db_user = session.execute(select(User).where(User.id == user.id)).scalar_one()
    db_user.name = name
    AuditEventRepository(session).create(
        user_id=user.id,
        record=AuditEvent(
            user_id=user.id,
            action="account.profile_updated",
            resource_type="user",
            resource_id=str(user.id),
        ),
    )
    session.commit()
    session.refresh(db_user)
    return get_account_profile(session, db_user)


def list_user_sessions(session: Session, user_id: uuid.UUID) -> list[SessionSummary]:
    rows = session.scalars(
        select(AuthSession)
        .where(AuthSession.user_id == user_id, AuthSession.expires_at > datetime.now(UTC))
        .order_by(AuthSession.created_at.desc())
    )
    return [
        SessionSummary(
            id=row.id,
            ip_address=row.ip_address,
            user_agent=row.user_agent,
            created_at=row.created_at,
            expires_at=row.expires_at,
        )
        for row in rows
    ]


def revoke_user_session(session: Session, user_id: uuid.UUID, session_id: uuid.UUID) -> bool:
    deleted = AuthSessionRepository(session).delete(user_id=user_id, record_id=session_id)
    if deleted:
        AuditEventRepository(session).create(
            user_id=user_id,
            record=AuditEvent(
                user_id=user_id,
                action="account.session_revoked",
                resource_type="session",
                resource_id=str(session_id),
            ),
        )
        session.commit()
    return deleted


def enqueue_data_export(session: Session, user_id: uuid.UUID) -> ExportJobResponse:
    active = session.scalar(
        select(JobRecord)
        .where(
            JobRecord.user_id == user_id,
            JobRecord.job_type == EXPORT_JOB_TYPE,
            JobRecord.status.in_(("queued", "processing")),
        )
        .limit(1)
    )
    if active is not None:
        return ExportJobResponse(job_id=active.id, status=active.status)

    job = JobRepository(session).create(
        user_id=user_id,
        record=JobRecord(
            user_id=user_id,
            job_type=EXPORT_JOB_TYPE,
            status="queued",
            payload={"user_id": str(user_id)},
        ),
    )
    AuditEventRepository(session).create(
        user_id=user_id,
        record=AuditEvent(
            user_id=user_id,
            action="account.export_requested",
            resource_type="job",
            resource_id=str(job.id),
        ),
    )
    session.commit()
    return ExportJobResponse(job_id=job.id, status=job.status)


def delete_user_account(
    session: Session,
    user_id: uuid.UUID,
    *,
    delete_storage_prefix: Callable[[str], None] | None = None,
) -> None:
    """Remove all R2/S3 objects for the user and cascade-delete the user row."""
    if delete_storage_prefix is not None:
        for prefix in (f"{user_id}/", f"uploads/{user_id}/", f"outputs/{user_id}/"):
            delete_storage_prefix(prefix)
    db_user = session.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
    if db_user is not None:
        # Verification rows have no foreign key, so remove this user's tokens explicitly.
        session.execute(
            delete(Verification).where(
                or_(
                    Verification.value == str(user_id),
                    Verification.identifier == db_user.email,
                    Verification.value.contains(f'"{db_user.email}"', autoescape=True),
                    Verification.value.contains(f'"{user_id}"', autoescape=True),
                )
            )
        )
        # What an admin changed stays in the audit log, but without saying who it was.
        session.execute(
            update(AuditEvent)
            .where(
                AuditEvent.user_id == user_id,
                AuditEvent.action.startswith(ADMIN_ACTION_PREFIX, autoescape=True),
            )
            .values(user_id=null())
        )
        # The worker removes files that are still being written.
        session.merge(DeletedAccount(id=user_id))
        session.delete(db_user)
        session.commit()
