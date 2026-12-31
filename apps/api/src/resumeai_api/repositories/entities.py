"""Concrete user-scoped repositories for core tables."""

import uuid
from datetime import datetime

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from resumeai_api.models.account import Account
from resumeai_api.models.application import Application, Contact, Note
from resumeai_api.models.audit_event import AuditEvent
from resumeai_api.models.file import FileRecord
from resumeai_api.models.job import JobRecord
from resumeai_api.models.job_posting import JobPosting
from resumeai_api.models.notification import Notification, NotificationPreferences
from resumeai_api.models.resume import Resume, ResumeVersion
from resumeai_api.models.session import AuthSession
from resumeai_api.models.share_link import ShareLink
from resumeai_api.repositories.base import UserScopedRepository


class FileRepository(UserScopedRepository[FileRecord]):
    def __init__(self, session: Session) -> None:
        super().__init__(session, FileRecord)


class JobRepository(UserScopedRepository[JobRecord]):
    def __init__(self, session: Session) -> None:
        super().__init__(session, JobRecord)


class AuditEventRepository(UserScopedRepository[AuditEvent]):
    def __init__(self, session: Session) -> None:
        super().__init__(session, AuditEvent)


class AuthSessionRepository(UserScopedRepository[AuthSession]):
    def __init__(self, session: Session) -> None:
        super().__init__(session, AuthSession)


class AccountRepository(UserScopedRepository[Account]):
    def __init__(self, session: Session) -> None:
        super().__init__(session, Account)


class JobPostingRepository(UserScopedRepository[JobPosting]):
    def __init__(self, session: Session) -> None:
        super().__init__(session, JobPosting)


class ApplicationRepository(UserScopedRepository[Application]):
    def __init__(self, session: Session) -> None:
        super().__init__(session, Application)


class ContactRepository(UserScopedRepository[Contact]):
    def __init__(self, session: Session) -> None:
        super().__init__(session, Contact)


class NoteRepository(UserScopedRepository[Note]):
    def __init__(self, session: Session) -> None:
        super().__init__(session, Note)


class NotificationRepository(UserScopedRepository[Notification]):
    def __init__(self, session: Session) -> None:
        super().__init__(session, Notification)


class NotificationPreferencesRepository(UserScopedRepository[NotificationPreferences]):
    def __init__(self, session: Session) -> None:
        super().__init__(session, NotificationPreferences)


class ResumeRepository(UserScopedRepository[Resume]):
    def __init__(self, session: Session) -> None:
        super().__init__(session, Resume)

    def list_live(self, *, user_id: uuid.UUID) -> list[Resume]:
        """Every resume that is not in the trash, oldest first."""
        return list(
            self._session.scalars(
                select(Resume)
                .where(Resume.user_id == user_id, Resume.deleted_at.is_(None))
                .order_by(Resume.created_at, Resume.id)
            )
        )

    def parents(self, *, user_id: uuid.UUID) -> dict[uuid.UUID, uuid.UUID | None]:
        """The parent of every resume, including the ones in the trash."""
        rows = self._session.execute(
            select(Resume.id, Resume.parent_resume_id).where(Resume.user_id == user_id)
        )
        return {resume_id: parent_id for resume_id, parent_id in rows}


class ResumeVersionRepository(UserScopedRepository[ResumeVersion]):
    def __init__(self, session: Session) -> None:
        super().__init__(session, ResumeVersion)

    def get_version(
        self, *, user_id: uuid.UUID, resume_id: uuid.UUID, version: int
    ) -> ResumeVersion | None:
        """A saved version of a resume that is not in the trash."""
        return self._session.scalar(
            select(ResumeVersion)
            .join(Resume, Resume.id == ResumeVersion.resume_id)
            .where(
                ResumeVersion.user_id == user_id,
                ResumeVersion.resume_id == resume_id,
                ResumeVersion.version == version,
                Resume.deleted_at.is_(None),
            )
        )


class ShareLinkRepository(UserScopedRepository[ShareLink]):
    def __init__(self, session: Session) -> None:
        super().__init__(session, ShareLink)

    def list_for_resume(self, *, user_id: uuid.UUID, resume_id: uuid.UUID) -> list[ShareLink]:
        return list(
            self._session.scalars(
                select(ShareLink)
                .where(ShareLink.user_id == user_id, ShareLink.resume_id == resume_id)
                .order_by(ShareLink.created_at.desc(), ShareLink.id)
            )
        )

    def find_public(self, *, slug: str) -> tuple[ShareLink, Resume] | None:
        """The link and its resume for a visitor, who has no account to scope by."""
        row = self._session.execute(
            select(ShareLink, Resume)
            .join(Resume, Resume.id == ShareLink.resume_id)
            .where(ShareLink.slug == slug, Resume.deleted_at.is_(None))
        ).one_or_none()
        return (row[0], row[1]) if row else None

    def count_view(self, *, link_id: uuid.UUID, viewed_at: datetime) -> None:
        """Add one in the database, so that views at the same moment all count."""
        self._session.execute(
            update(ShareLink)
            .where(ShareLink.id == link_id)
            .values(view_count=ShareLink.view_count + 1, last_viewed_at=viewed_at)
        )
