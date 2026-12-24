"""24-hour raw upload expiration cleanup worker."""

import logging
import threading
import uuid
from typing import Protocol

import boto3  # type: ignore[import-untyped]
import psycopg
from botocore.config import Config  # type: ignore[import-untyped]
from psycopg.rows import DictRow, dict_row

from resumeai_worker.settings import WorkerSettings

logger = logging.getLogger("resumeai_worker.cleanup")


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


def cleanup_expired_uploads(
    settings: WorkerSettings,
    *,
    conn: psycopg.Connection[DictRow] | None = None,
    deleter: ObjectDeleter | None = None,
) -> int:
    """Delete raw uploads whose 24-hour expires_at timestamp has passed."""
    if conn is None:
        if not settings.database_url:
            return 0
        dsn = settings.database_url.replace("postgresql+psycopg://", "postgresql://")
        with psycopg.connect(dsn, row_factory=dict_row) as managed_conn:
            return cleanup_expired_uploads(settings, conn=managed_conn, deleter=deleter)

    rows = conn.execute(
        "SELECT id, object_key FROM files "
        "WHERE purpose = 'upload' AND expires_at IS NOT NULL AND expires_at < now() "
        "LIMIT 100"
    ).fetchall()
    if not rows:
        return 0

    resolved_deleter = deleter
    if (
        resolved_deleter is None
        and settings.r2_endpoint_url
        and settings.r2_bucket_name
        and settings.r2_access_key_id
        and settings.r2_secret_access_key
    ):
        resolved_deleter = S3ObjectDeleter(settings)

    deleted_count = 0
    for row in rows:
        file_id: uuid.UUID = row["id"]
        object_key = str(row["object_key"])
        if resolved_deleter is not None:
            resolved_deleter.delete_object(object_key)
        conn.execute("DELETE FROM files WHERE id = %s", (file_id,))
        deleted_count += 1

    conn.commit()
    return deleted_count


def run_cleanup_loop(settings: WorkerSettings, stop_event: threading.Event) -> None:
    """Periodically clean up expired raw uploads every 15 minutes."""
    while not stop_event.is_set():
        try:
            removed = cleanup_expired_uploads(settings)
            if removed:
                logger.info("Cleaned up %d expired raw upload(s)", removed)
        except Exception:
            logger.exception("Expired upload cleanup failed")
        stop_event.wait(timeout=900.0)
