"""SQLAlchemy ORM models for ResumeAI."""

from resumeai_api.models.account import Account
from resumeai_api.models.admin import AbuseFlag, Announcement, Feedback, OnboardingState
from resumeai_api.models.ai_usage import AiUsageDay, LlmCall
from resumeai_api.models.application import Application, Contact, Note
from resumeai_api.models.audit_event import AuditEvent
from resumeai_api.models.deleted_account import DeletedAccount
from resumeai_api.models.extension_token import ExtensionToken
from resumeai_api.models.fact import Fact, InterviewQuestion
from resumeai_api.models.feature_flag import FeatureFlag
from resumeai_api.models.file import FileRecord
from resumeai_api.models.job import JobRecord
from resumeai_api.models.job_posting import (
    JobPosting,
    JobRequirementEmbedding,
    MatchAnalysis,
    ResumeChunkEmbedding,
)
from resumeai_api.models.jwks import Jwks
from resumeai_api.models.letter import Letter
from resumeai_api.models.notification import (
    Notification,
    NotificationPreferences,
    ReminderDelivery,
)
from resumeai_api.models.resume import Resume, ResumeVersion
from resumeai_api.models.session import AuthSession
from resumeai_api.models.share_link import ShareLink
from resumeai_api.models.tailor_run import TailorRun
from resumeai_api.models.template import Template
from resumeai_api.models.two_factor import TwoFactor
from resumeai_api.models.user import User
from resumeai_api.models.verification import Verification

__all__ = [
    "AbuseFlag",
    "Account",
    "AiUsageDay",
    "Announcement",
    "Application",
    "AuditEvent",
    "AuthSession",
    "Contact",
    "DeletedAccount",
    "ExtensionToken",
    "Fact",
    "FeatureFlag",
    "Feedback",
    "FileRecord",
    "InterviewQuestion",
    "JobPosting",
    "JobRecord",
    "JobRequirementEmbedding",
    "Jwks",
    "Letter",
    "LlmCall",
    "MatchAnalysis",
    "Note",
    "Notification",
    "NotificationPreferences",
    "OnboardingState",
    "ReminderDelivery",
    "Resume",
    "ResumeChunkEmbedding",
    "ResumeVersion",
    "ShareLink",
    "TailorRun",
    "Template",
    "TwoFactor",
    "User",
    "Verification",
]
