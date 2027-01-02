"""Quick Tailor worker: claims jobs, extracts text, calls LLM, renders PDF & DOCX."""

import logging
import threading
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, Protocol

import boto3  # type: ignore[import-untyped]
import psycopg
from botocore.config import Config  # type: ignore[import-untyped]
from botocore.exceptions import ClientError  # type: ignore[import-untyped]
from psycopg.rows import DictRow, dict_row
from psycopg.types.json import Jsonb
from resumeai_llm.errors import ProvidersUnavailableError
from resumeai_llm.gateway import CallRecord, LlmGateway

from resumeai_worker.extract import (
    ResumeExtractionError,
    extract_resume_text,
    strip_control_chars,
)
from resumeai_worker.llm import TailorLlmError, tailor_resume_text
from resumeai_worker.render import render_docx, render_pdf
from resumeai_worker.settings import WorkerSettings

logger = logging.getLogger("resumeai_worker.tailor")

QUICK_TAILOR_JOB_TYPE = "quick_tailor"
STALE_JOB_MINUTES = 15
# A job waits for a rate-limited provider this long in total before it fails.
MAX_WAIT_HOURS = 6
MAX_RETRY_MINUTES = 30
PROVIDERS_BUSY_ERROR = "All AI providers have been busy for hours. Please retry later."
UNEXPECTED_ERROR = "Something went wrong while tailoring your resume. Please retry."

CLAIM_TAILOR_SQL = """
UPDATE jobs SET status = 'processing', updated_at = now()
WHERE id = (
    SELECT id FROM jobs
    WHERE job_type = %(job_type)s
      AND ((status = 'queued' AND (run_after IS NULL OR run_after <= now()))
           OR (status = 'processing'
               AND updated_at < now() - make_interval(mins => %(stale)s)))
    ORDER BY created_at
    FOR UPDATE SKIP LOCKED
    LIMIT 1
)
RETURNING id, user_id, payload,
    (SELECT name FROM users WHERE users.id = jobs.user_id) AS user_name
"""


class TailorStorage(Protocol):
    """Minimal storage interface needed by the Quick Tailor worker."""

    def download_bytes(self, object_key: str) -> bytes: ...

    def upload_bytes(self, object_key: str, data: bytes, content_type: str) -> None: ...

    def delete_object(self, object_key: str) -> None: ...


class S3TailorStorage:
    """Boto3 S3/R2 storage adapter for Quick Tailor."""

    def __init__(self, settings: WorkerSettings) -> None:
        self._bucket = settings.r2_bucket_name or ""
        self._max_bytes = settings.max_upload_bytes
        self._client = boto3.client(
            "s3",
            endpoint_url=settings.r2_endpoint_url,
            region_name=settings.r2_region,
            aws_access_key_id=settings.r2_access_key_id,
            aws_secret_access_key=settings.r2_secret_access_key,
            config=Config(
                signature_version="s3v4",
                s3={"addressing_style": "path"},
                connect_timeout=5,
                read_timeout=30,
            ),
        )

    def download_bytes(self, object_key: str) -> bytes:
        try:
            resp = self._client.get_object(Bucket=self._bucket, Key=object_key)
        except ClientError as exc:
            if exc.response.get("ResponseMetadata", {}).get("HTTPStatusCode") == 404:
                raise ResumeExtractionError(
                    "Your uploaded resume has expired. Please upload it again."
                ) from exc
            raise
        body = resp["Body"]
        try:
            if resp["ContentLength"] > self._max_bytes:
                raise ResumeExtractionError("The uploaded resume is too large.")
            return bytes(body.read())
        finally:
            body.close()

    def upload_bytes(self, object_key: str, data: bytes, content_type: str) -> None:
        self._client.put_object(
            Bucket=self._bucket,
            Key=object_key,
            Body=data,
            ContentType=content_type,
        )

    def delete_object(self, object_key: str) -> None:
        self._client.delete_object(Bucket=self._bucket, Key=object_key)


def mark_failed(conn: psycopg.Connection[DictRow], job_id: uuid.UUID, message: str) -> None:
    # Clears a transaction left broken by a failed statement; the update would fail otherwise.
    conn.rollback()
    conn.execute(
        "UPDATE jobs SET status = 'failed', error_message = %s, updated_at = now() WHERE id = %s",
        (message, job_id),
    )
    conn.commit()


def _fail_and_refund(conn: psycopg.Connection[DictRow], job_id: uuid.UUID, message: str) -> None:
    """Mark the job as failed. A failed run does not count towards the user's daily limit."""
    conn.rollback()
    conn.execute(
        """
        WITH failed AS (
            UPDATE jobs SET status = 'failed', error_message = %s, updated_at = now()
            WHERE id = %s
            RETURNING user_id, CAST(payload ->> 'quota_day' AS date) AS day
        )
        UPDATE ai_usage_days AS usage SET runs = usage.runs - 1, updated_at = now()
        FROM failed
        WHERE usage.user_id = failed.user_id AND usage.day = failed.day AND usage.runs > 0
        """,
        (message, job_id),
    )
    conn.commit()


def _wait_for_providers(
    conn: psycopg.Connection[DictRow],
    job_id: uuid.UUID,
    payload: dict[str, Any],
    retry_after: float,
) -> None:
    """Put the job back in the queue, or fail it after hours of waiting."""
    now = datetime.now(UTC)
    run_after = now + min(timedelta(seconds=retry_after), timedelta(minutes=MAX_RETRY_MINUTES))
    queued_at = datetime.fromisoformat(str(payload.get("queued_at") or now.isoformat()))
    if run_after > queued_at + timedelta(hours=MAX_WAIT_HOURS):
        _fail_and_refund(conn, job_id, PROVIDERS_BUSY_ERROR)
        return
    logger.warning("Quick Tailor job %s waits for a provider until %s", job_id, run_after)
    conn.execute(
        "UPDATE jobs SET status = 'queued', run_after = %s, result = %s, updated_at = now() "
        "WHERE id = %s",
        (run_after, Jsonb({"stage": "waiting", "progress": 60}), job_id),
    )
    conn.commit()


def _save_llm_call(
    conn: psycopg.Connection[DictRow], user_id: uuid.UUID, job_id: uuid.UUID, call: CallRecord
) -> None:
    # For a deleted account this fails, which stops the job before anything more is sent.
    conn.execute(
        "INSERT INTO llm_calls (id, user_id, job_id, task, prompt_version, provider, model, "
        "status, latency_ms, input_tokens, output_tokens) "
        "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
        (
            uuid.uuid4(),
            user_id,
            job_id,
            call.task,
            call.prompt_version,
            call.provider,
            call.model,
            call.status,
            call.latency_ms,
            call.input_tokens,
            call.output_tokens,
        ),
    )
    conn.commit()


def _update_stage(
    conn: psycopg.Connection[DictRow],
    job_id: uuid.UUID,
    stage: str,
    progress: int,
) -> None:
    conn.execute(
        "UPDATE jobs SET result = %s, updated_at = now() WHERE id = %s",
        (Jsonb({"stage": stage, "progress": progress}), job_id),
    )
    conn.commit()


def process_next_tailor_job(
    settings: WorkerSettings,
    gateway: LlmGateway,
    *,
    conn: psycopg.Connection[DictRow] | None = None,
    storage: TailorStorage | None = None,
) -> bool:
    """Claim and process one queued Quick Tailor job. Returns True if work was found."""
    if conn is None:
        if not settings.database_url:
            return False
        dsn = settings.database_url.replace("postgresql+psycopg://", "postgresql://")
        with psycopg.connect(dsn, row_factory=dict_row) as managed_conn:
            return process_next_tailor_job(settings, gateway, conn=managed_conn, storage=storage)

    row = conn.execute(
        CLAIM_TAILOR_SQL,
        {"job_type": QUICK_TAILOR_JOB_TYPE, "stale": STALE_JOB_MINUTES},
    ).fetchone()
    conn.commit()
    if row is None:
        return False

    job_id: uuid.UUID = row["id"]
    user_id: uuid.UUID = row["user_id"]
    payload: dict[str, Any] = row.get("payload") or {}
    object_key = str(payload.get("object_key", ""))
    original_filename = str(payload.get("original_filename", "resume.pdf"))
    job_description = str(payload.get("job_description", ""))

    resolved_storage = storage
    if resolved_storage is None:
        if not (
            settings.r2_endpoint_url
            and settings.r2_bucket_name
            and settings.r2_access_key_id
            and settings.r2_secret_access_key
        ):
            logger.error("Object storage is not configured; Quick Tailor cannot run")
            _fail_and_refund(conn, job_id, UNEXPECTED_ERROR)
            return True
        resolved_storage = S3TailorStorage(settings)

    uploaded: list[str] = []

    try:
        _update_stage(conn, job_id, "reading", 30)
        raw_bytes = resolved_storage.download_bytes(object_key)
        resume_text = extract_resume_text(raw_bytes, original_filename)

        _update_stage(conn, job_id, "tailoring", 60)
        tailored = tailor_resume_text(
            resume_text,
            job_description,
            settings,
            gateway,
            language=str(payload.get("language") or "auto"),
            known_names=[str(row.get("user_name") or "")],
            on_call=lambda call: _save_llm_call(conn, user_id, job_id, call),
        )
        tailored_text = strip_control_chars(tailored.text)
        if not tailored_text:
            raise TailorLlmError("AI returned an empty response. Please retry.")

        _update_stage(conn, job_id, "rendering", 85)
        # Leaves room for the suffix in the 255-character filename column.
        stem = original_filename.rsplit(".", 1)[0][:200] or "resume"
        pdf_name = f"{stem}-tailored.pdf"
        docx_name = f"{stem}-tailored.docx"
        # Fixed names: some storage providers reject accents and symbols in object keys.
        pdf_key = f"outputs/{user_id}/{job_id}/tailored.pdf"
        docx_key = f"outputs/{user_id}/{job_id}/tailored.docx"

        pdf_bytes = render_pdf(tailored_text, title=f"{stem} — Tailored")
        docx_bytes = render_docx(tailored_text, title=f"{stem} — Tailored")

        pdf_ct = "application/pdf"
        docx_ct = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        for key, data, ct in ((pdf_key, pdf_bytes, pdf_ct), (docx_key, docx_bytes, docx_ct)):
            uploaded.append(key)
            resolved_storage.upload_bytes(key, data, ct)

        for key, fname, ct, size in (
            (pdf_key, pdf_name, pdf_ct, len(pdf_bytes)),
            (docx_key, docx_name, docx_ct, len(docx_bytes)),
        ):
            conn.execute(
                "INSERT INTO files "
                "(id, user_id, object_key, original_filename, content_type, size_bytes, purpose) "
                "VALUES (%s, %s, %s, %s, %s, %s, 'tailor_output') "
                "ON CONFLICT (object_key) DO UPDATE SET size_bytes = EXCLUDED.size_bytes",
                (uuid.uuid4(), user_id, key, fname, ct, size),
            )

        result_payload = {
            "stage": "done",
            "progress": 100,
            "tailored_text": tailored_text,
            "gaps": [strip_control_chars(gap) for gap in tailored.gaps],
            "privacy": tailored.privacy,
            "outputs": [
                {"format": "pdf", "filename": pdf_name, "object_key": pdf_key},
                {"format": "docx", "filename": docx_name, "object_key": docx_key},
            ],
        }
        conn.execute(
            "UPDATE jobs SET status = 'done', result = %s, error_message = NULL, "
            "updated_at = now() WHERE id = %s",
            (Jsonb(result_payload), job_id),
        )
        conn.commit()
    except ProvidersUnavailableError as exc:
        _wait_for_providers(conn, job_id, payload, exc.retry_after)
    except (ResumeExtractionError, TailorLlmError) as exc:
        logger.warning("Quick Tailor job %s failed cleanly: %s", job_id, exc)
        _fail_and_refund(conn, job_id, str(exc))
    except Exception:
        logger.exception("Quick Tailor job %s failed unexpectedly", job_id)
        _fail_and_refund(conn, job_id, UNEXPECTED_ERROR)
        # Also covers an account deleted mid-job, whose outputs must not be left behind.
        for key in uploaded:
            try:
                resolved_storage.delete_object(key)
            except Exception:
                logger.exception("Could not delete unused output %s", key)

    return True


def run_tailor_loop(settings: WorkerSettings, stop_event: threading.Event) -> None:
    """Poll for Quick Tailor jobs until stop_event is set."""
    # Kept between jobs, because it remembers which providers are failing.
    gateway = LlmGateway.from_settings(settings)
    while not stop_event.is_set():
        try:
            did_work = process_next_tailor_job(settings, gateway)
        except Exception:
            logger.exception("Quick Tailor worker iteration failed")
            did_work = False
        if not did_work:
            stop_event.wait(timeout=settings.tailor_poll_seconds)
