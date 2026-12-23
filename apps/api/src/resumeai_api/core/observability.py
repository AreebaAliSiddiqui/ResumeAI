"""Sentry error tracking with release tags and PII scrubbing."""

import re
from typing import Any

import sentry_sdk

from resumeai_api.core.config import Settings

EMAIL_PATTERN = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PHONE_PATTERN = re.compile(r"(?<!\w)(?:\+?\d[\d\s().-]{7,}\d)(?!\w)")
SENSITIVE_KEYS = frozenset(
    {
        "email",
        "password",
        "secret",
        "token",
        "authorization",
        "cookie",
        "resume_text",
        "resume",
        "cover_letter",
        "raw_text",
        "phone",
        "address",
    }
)
REDACTED = "[REDACTED]"


def scrub_pii(value: Any) -> Any:
    """Recursively scrub emails, phones, resume text, and secret fields from event payloads."""
    if isinstance(value, str):
        scrubbed_str = EMAIL_PATTERN.sub(REDACTED, value)
        return PHONE_PATTERN.sub(REDACTED, scrubbed_str)
    if isinstance(value, tuple):
        return tuple(scrub_pii(item) for item in value)
    if isinstance(value, list):
        return [scrub_pii(item) for item in value]
    if isinstance(value, dict):
        cleaned: dict[str, Any] = {}
        for key, item in value.items():
            if str(key).lower() in SENSITIVE_KEYS:
                cleaned[key] = REDACTED
            else:
                cleaned[key] = scrub_pii(item)
        return cleaned
    return value


def before_send_scrub(event: dict[str, Any], _hint: dict[str, Any]) -> dict[str, Any]:
    """Sentry before_send hook that strips PII before transmission."""
    scrubbed = scrub_pii(event)
    return scrubbed if isinstance(scrubbed, dict) else event


def init_sentry(settings: Settings) -> bool:
    """Initialise Sentry SDK when SENTRY_DSN is configured."""
    if not settings.sentry_dsn or not settings.sentry_dsn.strip():
        return False
    sentry_sdk.init(
        dsn=settings.sentry_dsn.strip(),
        environment=settings.environment,
        release=settings.release_version,
        before_send=before_send_scrub,  # type: ignore[arg-type]
    )
    return True
