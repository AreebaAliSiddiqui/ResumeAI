"""Resume export worker: renders saved resumes to PDF, DOCX and thumbnail files."""

import io
import logging
import threading
import uuid
from typing import Any

import httpx
import psycopg
from psycopg.rows import DictRow, dict_row
from psycopg.types.json import Jsonb
from pypdf import PdfReader

from resumeai_worker.gotenberg import RenderError, html_to_pdf, html_to_thumbnail
from resumeai_worker.resume_docx import render_resume_docx
from resumeai_worker.settings import WorkerSettings
from resumeai_worker.tailor import (
    CLAIM_TAILOR_SQL,
    STALE_JOB_MINUTES,
    S3TailorStorage,
    TailorStorage,
    mark_failed,
)

logger = logging.getLogger("resumeai_worker.resume_export")

RESUME_EXPORT_JOB_TYPE = "resume_export"
UNEXPECTED_ERROR = "Something went wrong while creating the file. Please try again."
CONTENT_TYPES = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "thumbnail": "image/png",
}


def render_export(
    settings: WorkerSettings, payload: dict[str, Any], client: httpx.Client
) -> tuple[bytes, int | None]:
    """Render one export. Returns the file and, for PDFs, its number of pages."""
    export_format, style = payload["format"], payload["style"]
    if export_format == "docx":
        title = str(payload["filename"]).rsplit(".", 1)[0]
        return render_resume_docx(payload["view"], style, title), None
    if export_format == "thumbnail":
        return html_to_thumbnail(settings, payload["html"], style, client), None
    pdf = html_to_pdf(settings, payload["html"], style, client)
    return pdf, len(PdfReader(io.BytesIO(pdf)).pages)


def process_next_resume_export(
    settings: WorkerSettings,
    *,
    conn: psycopg.Connection[DictRow] | None = None,
    storage: TailorStorage | None = None,
    client: httpx.Client | None = None,
) -> bool:
    """Claim and process one queued export. Returns True if work was found."""
    if conn is None:
        if not settings.database_url:
            return False
        dsn = settings.database_url.replace("postgresql+psycopg://", "postgresql://")
        with psycopg.connect(dsn, row_factory=dict_row) as managed_conn:
            return process_next_resume_export(
                settings, conn=managed_conn, storage=storage, client=client
            )
    if client is None:
        with httpx.Client(timeout=settings.render_timeout_seconds) as managed_client:
            return process_next_resume_export(
                settings, conn=conn, storage=storage, client=managed_client
            )

    row = conn.execute(
        CLAIM_TAILOR_SQL, {"job_type": RESUME_EXPORT_JOB_TYPE, "stale": STALE_JOB_MINUTES}
    ).fetchone()
    conn.commit()
    if row is None:
        return False

    job_id: uuid.UUID = row["id"]
    payload: dict[str, Any] = row["payload"] or {}
    object_key = str(payload.get("object_key", ""))
    uploaded: TailorStorage | None = None
    try:
        resolved = storage if storage is not None else S3TailorStorage(settings)
        data, page_count = render_export(settings, payload, client)
        content_type = CONTENT_TYPES[payload["format"]]
        resolved.upload_bytes(object_key, data, content_type)
        uploaded = resolved

        # Drops the copy of the resume, which is no longer needed once the file exists.
        updated = conn.execute(
            "UPDATE jobs SET status = 'done', result = %s, error_message = NULL, "
            "payload = payload - 'html' - 'view', updated_at = now() WHERE id = %s",
            (Jsonb({"page_count": page_count}), job_id),
        )
        if updated.rowcount == 0:
            # The resume or the account was deleted while its file was being made.
            conn.rollback()
            resolved.delete_object(object_key)
            return True
        conn.execute(
            "INSERT INTO files (id, user_id, object_key, original_filename, content_type, "
            "size_bytes, purpose, expires_at) VALUES (%s, %s, %s, %s, %s, %s, 'resume_export', "
            "now() + make_interval(days => %s)) ON CONFLICT (object_key) DO UPDATE SET "
            "size_bytes = EXCLUDED.size_bytes, expires_at = EXCLUDED.expires_at",
            (
                uuid.uuid4(),
                row["user_id"],
                object_key,
                payload["filename"],
                content_type,
                len(data),
                settings.export_retention_days,
            ),
        )
        conn.commit()
    except RenderError as exc:
        logger.warning("Resume export %s failed: %s", job_id, exc.__cause__ or exc)
        mark_failed(conn, job_id, str(exc))
    except Exception:
        logger.exception("Resume export %s failed unexpectedly", job_id)
        mark_failed(conn, job_id, UNEXPECTED_ERROR)
        if uploaded is not None:
            try:
                uploaded.delete_object(object_key)
            except Exception:
                logger.exception("Could not delete unused export %s", object_key)
    return True


def run_resume_export_loop(settings: WorkerSettings, stop_event: threading.Event) -> None:
    """Poll for resume exports until stop_event is set."""
    while not stop_event.is_set():
        try:
            did_work = process_next_resume_export(settings)
        except Exception:
            logger.exception("Resume export iteration failed")
            did_work = False
        if not did_work:
            stop_event.wait(timeout=settings.resume_export_poll_seconds)
