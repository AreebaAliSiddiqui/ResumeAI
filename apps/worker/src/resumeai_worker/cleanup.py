"""Cleanup worker for expired uploads and exports, and for deleted resumes."""

import logging
import threading
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Protocol

import boto3  # type: ignore[import-untyped]
import psycopg
from botocore.config import Config  # type: ignore[import-untyped]
from psycopg.rows import DictRow, dict_row

from resumeai_worker.abuse import flag_unusual_accounts
from resumeai_worker.retention import (
    purge_deleted_account_files,
    purge_expired_credentials,
    purge_finished_jobs,
)
from resumeai_worker.settings import WorkerSettings

logger = logging.getLogger("resumeai_worker.cleanup")


UPLOAD_PREFIX = "uploads/"
BATCH_SIZE = 100


class ObjectDeleter(Protocol):
    """Deletes an expired object key from object storage."""

    def delete_object(self, object_key: str) -> None: ...


class S3ObjectDeleter:
    """Boto3 S3/R2 deleter for expired uploads."""

    def __init__(self, settings: WorkerSettings) -> None:
        self._bucket = settings.r2_bucket_name or ""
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
                read_timeout=20,
            ),
        )

    def delete_object(self, object_key: str) -> None:
        self._client.delete_object(Bucket=self._bucket, Key=object_key)

    def list_objects_before(self, prefix: str, cutoff: datetime) -> Iterator[str]:
        """Yield the keys under a prefix that were last modified before the cutoff."""
        paginator = self._client.get_paginator("list_objects_v2")
        for page in paginator.paginate(Bucket=self._bucket, Prefix=prefix):
            for item in page.get("Contents", []):
                if item["LastModified"] < cutoff:
                    yield str(item["Key"])


def _build_deleter(settings: WorkerSettings) -> S3ObjectDeleter | None:
    if not (
        settings.r2_endpoint_url
        and settings.r2_bucket_name
        and settings.r2_access_key_id
        and settings.r2_secret_access_key
    ):
        return None
    return S3ObjectDeleter(settings)


def cleanup_expired_uploads(
    settings: WorkerSettings,
    *,
    conn: psycopg.Connection[DictRow] | None = None,
    deleter: ObjectDeleter | None = None,
) -> int:
    """Delete raw uploads and resume exports whose expires_at timestamp has passed."""
    if conn is None:
        if not settings.database_url:
            return 0
        dsn = settings.database_url.replace("postgresql+psycopg://", "postgresql://")
        with psycopg.connect(dsn, row_factory=dict_row) as managed_conn:
            return cleanup_expired_uploads(settings, conn=managed_conn, deleter=deleter)

    rows = conn.execute(
        "SELECT id, object_key FROM files "
        "WHERE purpose IN ('upload', 'resume_export') "
        "AND expires_at IS NOT NULL AND expires_at < now() "
        "LIMIT %s",
        (BATCH_SIZE,),
    ).fetchall()
    if not rows:
        return 0

    resolved_deleter = deleter if deleter is not None else _build_deleter(settings)
    if resolved_deleter is None:
        # Dropping the records alone would leave the files in storage with no trace of them.
        logger.warning("Expired uploads were not deleted: object storage is not configured")
        return 0

    deleted_count = 0
    for row in rows:
        file_id: uuid.UUID = row["id"]
        object_key = str(row["object_key"])
        try:
            resolved_deleter.delete_object(object_key)
        except Exception:
            logger.exception("Could not delete expired upload %s; will retry", file_id)
            continue
        conn.execute("DELETE FROM files WHERE id = %s", (file_id,))
        deleted_count += 1

    conn.commit()
    return deleted_count


def cleanup_unconfirmed_uploads(
    settings: WorkerSettings,
    *,
    conn: psycopg.Connection[DictRow] | None = None,
    storage: S3ObjectDeleter | None = None,
) -> int:
    """Delete old uploads that were never confirmed and so have no record in the database."""
    if conn is None:
        if not settings.database_url:
            return 0
        dsn = settings.database_url.replace("postgresql+psycopg://", "postgresql://")
        with psycopg.connect(dsn, row_factory=dict_row, autocommit=True) as managed_conn:
            return cleanup_unconfirmed_uploads(settings, conn=managed_conn, storage=storage)

    resolved = storage if storage is not None else _build_deleter(settings)
    if resolved is None:
        return 0
    # The extra hour covers records, which expire a day after confirmation rather than upload.
    cutoff = datetime.now(UTC) - timedelta(hours=settings.upload_retention_hours + 1)
    deleted = 0
    for key in resolved.list_objects_before(UPLOAD_PREFIX, cutoff):
        if conn.execute("SELECT 1 FROM files WHERE object_key = %s", (key,)).fetchone() is None:
            resolved.delete_object(key)
            deleted += 1
    return deleted


# Resumes tailored from a purged one move to the closest resume above it that stays. Otherwise the
# foreign key would clear their parent, and they would become masters.
ADOPT_CHILDREN_SQL = """
WITH RECURSIVE purged AS (
    SELECT id, parent_resume_id FROM resumes
    WHERE deleted_at IS NOT NULL AND deleted_at < now() - make_interval(days => %s)
), ancestors AS (
    SELECT child.id, purged.parent_resume_id AS ancestor_id
    FROM resumes AS child JOIN purged ON purged.id = child.parent_resume_id
    UNION
    SELECT ancestors.id, purged.parent_resume_id
    FROM ancestors JOIN purged ON purged.id = ancestors.ancestor_id
)
UPDATE resumes SET parent_resume_id = ancestors.ancestor_id, parent_version = NULL
FROM ancestors
WHERE resumes.id = ancestors.id
  AND NOT EXISTS (SELECT 1 FROM purged WHERE purged.id = ancestors.ancestor_id)
"""


def purge_deleted_resumes(
    settings: WorkerSettings,
    *,
    conn: psycopg.Connection[DictRow] | None = None,
) -> int:
    """Permanently delete resumes, with their versions, that were deleted long enough ago."""
    if conn is None:
        if not settings.database_url:
            return 0
        dsn = settings.database_url.replace("postgresql+psycopg://", "postgresql://")
        with psycopg.connect(dsn, row_factory=dict_row) as managed_conn:
            return purge_deleted_resumes(settings, conn=managed_conn)

    conn.execute(ADOPT_CHILDREN_SQL, (settings.deleted_resume_retention_days,))
    # Versions are removed by the foreign key's ON DELETE CASCADE.
    purged = conn.execute(
        "DELETE FROM resumes WHERE deleted_at IS NOT NULL "
        "AND deleted_at < now() - make_interval(days => %s)",
        (settings.deleted_resume_retention_days,),
    ).rowcount
    conn.commit()
    return purged


def apply_retention(settings: WorkerSettings) -> None:
    """Delete finished jobs, leftovers of deleted accounts and expired credentials."""
    if not settings.database_url:
        return
    dsn = settings.database_url.replace("postgresql+psycopg://", "postgresql://")
    storage = _build_deleter(settings)
    with psycopg.connect(dsn, row_factory=dict_row, connect_timeout=5) as conn:
        jobs = purge_finished_jobs(settings, conn, storage)
        files = purge_deleted_account_files(settings, conn, storage)
        credentials = purge_expired_credentials(conn)
    if jobs or files or credentials:
        logger.info(
            "Retention: deleted %d finished job(s), %d file(s) of deleted accounts, "
            "%d expired credential(s)",
            jobs,
            files,
            credentials,
        )


def run_cleanup_loop(settings: WorkerSettings, stop_event: threading.Event) -> None:
    """Clean up, and look for unusual accounts, every 15 minutes."""
    while not stop_event.is_set():
        try:
            removed = batch = cleanup_expired_uploads(settings)
            while batch == BATCH_SIZE and not stop_event.is_set():
                batch = cleanup_expired_uploads(settings)
                removed += batch
            removed += cleanup_unconfirmed_uploads(settings)
            if removed:
                logger.info("Cleaned up %d expired raw upload(s)", removed)
        except Exception:
            logger.exception("Expired upload cleanup failed")
        try:
            purged = purge_deleted_resumes(settings)
            if purged:
                logger.info("Permanently deleted %d resume(s)", purged)
        except Exception:
            logger.exception("Deleted resume cleanup failed")
        try:
            apply_retention(settings)
        except Exception:
            logger.exception("Applying the retention periods failed")
        try:
            flagged = flag_unusual_accounts(settings)
            if flagged:
                logger.info("Flagged %d account(s) for review", flagged)
        except Exception:
            logger.exception("Looking for unusual accounts failed")
        stop_event.wait(timeout=900.0)
