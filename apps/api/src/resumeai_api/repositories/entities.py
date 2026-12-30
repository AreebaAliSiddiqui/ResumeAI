"""Concrete user-scoped repositories for core tables."""

from sqlalchemy.orm import Session

from resumeai_api.models.account import Account
from resumeai_api.models.application import Application, Contact, Note
from resumeai_api.models.audit_event import AuditEvent
from resumeai_api.models.file import FileRecord
from resumeai_api.models.job import JobRecord
from resumeai_api.models.job_posting import JobPosting
from resumeai_api.models.notification import Notification, NotificationPreferences
from resumeai_api.models.session import AuthSession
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
