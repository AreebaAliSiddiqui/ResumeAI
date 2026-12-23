"""Sentry error tracking with release tags and PII scrubbing for Worker."""

import re
from typing import Any

import sentry_sdk

from resumeai_worker.settings import WorkerSettings

EMAIL_PATTERN = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
SENSITIVE_KEYS = frozenset(
    {"email", "password", "secret", "token", "authorization", "resume_text", "raw_text", "phone"}
)
REDACTED = "[REDACTED]"


def scrub_pii(value: Any) -> Any:
    """Recursively strip emails, resume text, and sensitive keys."""
    if isinstance(value, str):
        return EMAIL_PATTERN.sub(REDACTED, value)
    if isinstance(value, list):
        return [scrub_pii(item) for item in value]
    if isinstance(value, dict):
        return {
            k: (REDACTED if str(k).lower() in SENSITIVE_KEYS else scrub_pii(v))
            for k, v in value.items()
        }
    return value


def before_send_scrub(event: dict[str, Any], _hint: dict[str, Any]) -> dict[str, Any]:
    scrubbed = scrub_pii(event)
    return scrubbed if isinstance(scrubbed, dict) else event


def init_worker_sentry(settings: WorkerSettings) -> bool:
    """Initialise Sentry SDK when SENTRY_DSN is set."""
    if not settings.sentry_dsn or not settings.sentry_dsn.strip():
        return False
    sentry_sdk.init(
        dsn=settings.sentry_dsn.strip(),
        environment=settings.environment,
        release=settings.release_version,
        before_send=before_send_scrub,  # type: ignore[arg-type]
    )
    return True
