"""Account data export: claims queued jobs, builds a ZIP, and emails a signed link."""

import io
import json
import logging
import threading
import uuid
import zipfile
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Protocol

import boto3  # type: ignore[import-untyped]
import psycopg
from botocore.config import Config  # type: ignore[import-untyped]
from psycopg.rows import DictRow, dict_row
from psycopg.types.json import Jsonb

from resumeai_worker.email import render_data_export_email, send_email_smtp
from resumeai_worker.settings import WorkerSettings

logger = logging.getLogger("resumeai_worker.export")

EXPORT_JOB_TYPE = "account_export"
DOWNLOAD_LINK_TTL_SECONDS = 24 * 60 * 60
STALE_JOB_MINUTES = 15

CLAIM_SQL = """
UPDATE jobs SET status = 'processing', updated_at = now()
WHERE id = (
    SELECT id FROM jobs
    WHERE job_type = %(job_type)s
      AND (status = 'queued'
           OR (status = 'processing'
               AND updated_at < now() - make_interval(mins => %(stale)s)))
    ORDER BY created_at
    FOR UPDATE SKIP LOCKED
    LIMIT 1
)
RETURNING id, user_id
"""

# Only non-secret columns: never export tokens, password hashes, or TOTP secrets.
EXPORT_QUERIES = {
    "linked_sign_ins": "SELECT provider_id, created_at FROM accounts WHERE user_id = %s",
    "sessions": (
        "SELECT ip_address, user_agent, created_at, expires_at FROM sessions WHERE user_id = %s"
    ),
    "files": (
        "SELECT id, object_key, original_filename, content_type, size_bytes, purpose, created_at "
        "FROM files WHERE user_id = %s ORDER BY created_at"
    ),
    "resumes": (
        "SELECT id, title, version, content, source_text, source_type, is_archived, deleted_at, "
        "parent_resume_id, parent_version, tailored_for, created_at, updated_at "
        "FROM resumes WHERE user_id = %s ORDER BY created_at"
    ),
    "resume_versions": (
        "SELECT resume_id, version, title, content, change_summary, created_at "
        "FROM resume_versions WHERE user_id = %s ORDER BY resume_id, version"
    ),
    "jobs": "SELECT id, job_type, status, created_at FROM jobs WHERE user_id = %s",
    "job_postings": (
        "SELECT id, title, company, location, source_url, source_type, description, "
        "requirements, created_at, updated_at FROM job_postings WHERE user_id = %s "
        "ORDER BY created_at"
    ),
    "match_analyses": (
        "SELECT id, resume_id, job_posting_id, resume_version, score, explanation, "
        "results, used_llm, created_at, updated_at FROM match_analyses WHERE user_id = %s "
        "ORDER BY created_at"
    ),
    "tailor_runs": (
        "SELECT id, resume_id, job_posting_id, tone, length, language, status, "
        "source_resume_version, resume_snapshot, proposals, decision_history, revision, "
        "saved_resume_id, error_message, privacy_report, provider, model, created_at, updated_at "
        "FROM tailor_runs WHERE user_id = %s ORDER BY created_at"
    ),
    "facts": (
        "SELECT id, job_posting_id, requirement, question, text, created_at, updated_at "
        "FROM facts WHERE user_id = %s ORDER BY created_at"
    ),
    "interview_questions": (
        "SELECT id, job_posting_id, requirement, question, answer, answer_sources, rating, "
        "practice_count, practiced_at, created_at, updated_at "
        "FROM interview_questions WHERE user_id = %s ORDER BY created_at"
    ),
    "letters": (
        "SELECT id, job_posting_id, resume_id, kind, tone, length, language, "
        "subject, body, check_status, check_flags, created_at, updated_at "
        "FROM letters WHERE user_id = %s ORDER BY created_at"
    ),
    "applications": (
        "SELECT id, job_posting_id, job_title, job_company, resume_version_id, resume_title, "
        "resume_version, status, applied_at, responded_at, follow_up_on, letter_snapshot, "
        "salary_min, salary_max, salary_currency, salary_period, created_at, updated_at "
        "FROM applications WHERE user_id = %s ORDER BY created_at"
    ),
    "contacts": (
        "SELECT id, application_id, name, role, email, phone, url, created_at, updated_at "
        "FROM contacts WHERE user_id = %s ORDER BY created_at"
    ),
    "notes": (
        "SELECT id, application_id, body, created_at, updated_at "
        "FROM notes WHERE user_id = %s ORDER BY created_at"
    ),
    "notifications": (
        "SELECT id, type, application_id, title, body, read_at, created_at "
        "FROM notifications WHERE user_id = %s ORDER BY created_at"
    ),
    "notification_preferences": (
        "SELECT time_zone, follow_up_email, follow_up_in_app, created_at, updated_at "
        "FROM notification_preferences WHERE user_id = %s"
    ),
    "reminder_deliveries": (
        "SELECT application_id, follow_up_on, type, status, attempts, created_at, updated_at "
        "FROM reminder_deliveries WHERE user_id = %s ORDER BY created_at"
    ),
    "share_links": (
        "SELECT resume_id, slug, password_hash IS NOT NULL AS has_password, expires_at, "
        "allow_indexing, view_count, last_viewed_at, created_at "
        "FROM share_links WHERE user_id = %s ORDER BY created_at"
    ),
    "extension_connections": (
        "SELECT id, created_at, expires_at FROM extension_tokens "
        "WHERE user_id = %s AND code_challenge IS NULL ORDER BY created_at"
    ),
    "feedback": (
        "SELECT category, message, page, created_at FROM feedback "
        "WHERE user_id = %s ORDER BY created_at"
    ),
    "account_reviews": (
        "SELECT kind, status, created_at FROM abuse_flags WHERE user_id = %s ORDER BY created_at"
    ),
    "onboarding": (
        "SELECT tour_status, tour_step, dismissed_tips FROM onboarding_states WHERE user_id = %s"
    ),
    "ai_usage": "SELECT day, runs FROM ai_usage_days WHERE user_id = %s ORDER BY day",
    "ai_calls": (
        "SELECT job_id, task, provider, model, status, latency_ms, input_tokens, output_tokens, "
        "created_at FROM llm_calls WHERE user_id = %s ORDER BY created_at"
    ),
    "audit_events": (
        "SELECT action, resource_type, resource_id, created_at FROM audit_events "
        "WHERE user_id = %s ORDER BY created_at"
    ),
}
USER_QUERY = (
    "SELECT id, name, email, email_verified, two_factor_enabled, created_at "
    "FROM users WHERE id = %s"
)


class ExportStorage(Protocol):
    """Object storage operations needed to build and publish an export."""

    def read(self, key: str) -> bytes: ...

    def write(self, key: str, body: bytes) -> None: ...

    def delete(self, key: str) -> None: ...

    def signed_url(self, key: str) -> str: ...


class S3ExportStorage:
    """S3-compatible storage (Cloudflare R2 / Supabase Storage)."""

    def __init__(self, settings: WorkerSettings) -> None:
        self._bucket = settings.r2_bucket_name
        self._client = boto3.client(
            "s3",
            endpoint_url=settings.r2_endpoint_url,
            region_name=settings.r2_region,
            aws_access_key_id=settings.r2_access_key_id,
            aws_secret_access_key=settings.r2_secret_access_key,
            config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
        )

    def read(self, key: str) -> bytes:
        body: bytes = self._client.get_object(Bucket=self._bucket, Key=key)["Body"].read()
        return body

    def write(self, key: str, body: bytes) -> None:
        self._client.put_object(
            Bucket=self._bucket, Key=key, Body=body, ContentType="application/zip"
        )

    def delete(self, key: str) -> None:
        self._client.delete_object(Bucket=self._bucket, Key=key)

    def signed_url(self, key: str) -> str:
        url: str = self._client.generate_presigned_url(
            "get_object",
            Params={
                "Bucket": self._bucket,
                "Key": key,
                "ResponseContentDisposition": 'attachment; filename="tailor-data-export.zip"',
            },
            ExpiresIn=DOWNLOAD_LINK_TTL_SECONDS,
        )
        return url


@dataclass(frozen=True)
class ExportDependencies:
    """Injected side effects, so the job can be tested without a network."""

    storage: ExportStorage
    send_email: Callable[[str, str, str], bool]


def build_export_zip(data: dict[str, Any], read_file: Callable[[str], bytes]) -> bytes:
    """Build the archive: account_export.json plus every uploaded file."""
    missing: list[str] = []
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for record in data["files"]:
            # The id prefix keeps duplicates apart; replacing separators blocks zip-slip.
            name = str(record["original_filename"]).replace("/", "_").replace("\\", "_")
            try:
                archive.writestr(f"files/{record['id']}-{name}", read_file(record["object_key"]))
            except Exception:
                logger.exception("Could not read stored file %s for export", record["id"])
                missing.append(str(record["id"]))
        payload = {**data, "unavailable_files": missing}
        archive.writestr("account_export.json", json.dumps(payload, indent=2, default=str))
    return buffer.getvalue()


def _collect_user_data(
    conn: psycopg.Connection[DictRow], user_id: uuid.UUID
) -> dict[str, Any] | None:
    user = conn.execute(USER_QUERY, (user_id,)).fetchone()
    if user is None:
        return None
    data: dict[str, Any] = {"user": user}
    for name, query in EXPORT_QUERIES.items():
        data[name] = conn.execute(query, (user_id,)).fetchall()
    return data


def _run_export(
    conn: psycopg.Connection[DictRow],
    job_id: uuid.UUID,
    user_id: uuid.UUID,
    deps: ExportDependencies,
) -> None:
    data = _collect_user_data(conn, user_id)
    if data is None:
        return
    key = f"{user_id}/exports/{job_id}.zip"
    deps.storage.write(key, build_export_zip(data, deps.storage.read))

    # The account may have been deleted while the archive was being uploaded.
    if conn.execute("SELECT 1 FROM jobs WHERE id = %s", (job_id,)).fetchone() is None:
        deps.storage.delete(key)
        return

    subject, body = render_data_export_email(download_url=deps.storage.signed_url(key))
    if not deps.send_email(data["user"]["email"], subject, body):
        raise RuntimeError("SMTP is not configured; export email was not sent.")
    conn.execute(
        "UPDATE jobs SET status = 'completed', result = %s, error_message = NULL, "
        "updated_at = now() WHERE id = %s",
        (Jsonb({"object_key": key}), job_id),
    )


def process_next_export(database_url: str, deps: ExportDependencies) -> bool:
    """Process one queued export. Returns False when there was nothing to do."""
    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)
    with psycopg.connect(dsn, autocommit=True, row_factory=dict_row, connect_timeout=5) as conn:
        job = conn.execute(
            CLAIM_SQL, {"job_type": EXPORT_JOB_TYPE, "stale": STALE_JOB_MINUTES}
        ).fetchone()
        if job is None:
            return False
        try:
            _run_export(conn, job["id"], job["user_id"], deps)
        except Exception as exc:
            logger.exception("Export job %s failed", job["id"])
            conn.execute(
                "UPDATE jobs SET status = 'failed', error_message = %s, updated_at = now() "
                "WHERE id = %s",
                (f"{type(exc).__name__}: {exc}"[:500], job["id"]),
            )
        return True


def missing_export_settings(settings: WorkerSettings) -> list[str]:
    """Names of the settings that must be set before exports can run."""
    required = {
        "DATABASE_URL": settings.database_url,
        "R2_ENDPOINT_URL": settings.r2_endpoint_url,
        "R2_BUCKET_NAME": settings.r2_bucket_name,
        "R2_ACCESS_KEY_ID": settings.r2_access_key_id,
        "R2_SECRET_ACCESS_KEY": settings.r2_secret_access_key,
        "SMTP_HOST": settings.smtp_host,
        "SMTP_USER": settings.smtp_user,
        "SMTP_PASSWORD": settings.smtp_password,
    }
    return [name for name, value in required.items() if not value]


def run_export_loop(settings: WorkerSettings, stop_event: threading.Event) -> None:
    """Poll for export jobs until stopped."""
    missing = missing_export_settings(settings)
    if missing or settings.database_url is None:
        logger.warning("Data exports are disabled; missing settings: %s", ", ".join(missing))
        return

    def send(to_email: str, subject: str, html_body: str) -> bool:
        return send_email_smtp(settings, to_email=to_email, subject=subject, html_body=html_body)

    deps = ExportDependencies(storage=S3ExportStorage(settings), send_email=send)
    while not stop_event.is_set():
        try:
            processed = process_next_export(settings.database_url, deps)
        except Exception:
            logger.exception("Export polling failed; retrying")
            processed = False
        if not processed:
            stop_event.wait(settings.export_poll_seconds)
