"""Account lifecycle services: profile, sessions, data export, and account deletion."""

import io
import json
import uuid
import zipfile
from collections.abc import Callable
from datetime import datetime

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from resumeai_api.models.account import Account
from resumeai_api.models.audit_event import AuditEvent
from resumeai_api.models.job import JobRecord
from resumeai_api.models.session import AuthSession
from resumeai_api.models.user import User
from resumeai_api.repositories.entities import (
    AccountRepository,
    AuditEventRepository,
    AuthSessionRepository,
    FileRepository,
    JobRepository,
)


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
    name: str = Field(..., min_length=1, max_length=255)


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
    db_user.name = name.strip()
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
    rows: list[AuthSession] = AuthSessionRepository(session).list(user_id=user_id)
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


def build_user_export_zip(session: Session, user_id: uuid.UUID) -> bytes:
    """Build an in-memory ZIP archive of all user-scoped records."""
    user = session.execute(select(User).where(User.id == user_id)).scalar_one()
    files = FileRepository(session).list(user_id=user_id, limit=1000)
    jobs = JobRepository(session).list(user_id=user_id, limit=1000)
    audits = AuditEventRepository(session).list(user_id=user_id, limit=1000)
    accounts: list[Account] = AccountRepository(session).list(user_id=user_id, limit=100)

    payload = {
        "user": {
            "id": str(user.id),
            "name": user.name,
            "email": user.email,
            "email_verified": user.email_verified,
            "two_factor_enabled": user.two_factor_enabled,
            "created_at": user.created_at.isoformat(),
        },
        "linked_providers": [a.provider_id for a in accounts],
        "files": [
            {
                "id": str(f.id),
                "original_filename": f.original_filename,
                "content_type": f.content_type,
                "size_bytes": f.size_bytes,
                "object_key": f.object_key,
            }
            for f in files
        ],
        "jobs": [
            {
                "id": str(j.id),
                "job_type": j.job_type,
                "status": j.status,
                "created_at": j.created_at.isoformat(),
            }
            for j in jobs
        ],
        "audit_events": [
            {
                "id": str(a.id),
                "action": a.action,
                "resource_type": a.resource_type,
                "created_at": a.created_at.isoformat(),
            }
            for a in audits
        ],
    }

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("account_export.json", json.dumps(payload, indent=2))
    return buf.getvalue()


def enqueue_data_export(session: Session, user_id: uuid.UUID) -> ExportJobResponse:
    job = JobRepository(session).create(
        user_id=user_id,
        record=JobRecord(
            user_id=user_id,
            job_type="account_export",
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
        delete_storage_prefix(f"{user_id}/")
    db_user = session.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
    if db_user is not None:
        session.delete(db_user)
        session.commit()
