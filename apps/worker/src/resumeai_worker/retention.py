"""Removes what is kept for a limited time. docs/runbooks/data-retention.md lists the periods."""

import logging
import uuid
from collections.abc import Iterable
from datetime import UTC, datetime
from typing import Protocol

import psycopg
from psycopg.rows import DictRow

from resumeai_worker.settings import WorkerSettings

logger = logging.getLogger("resumeai_worker.retention")

BATCH_SIZE = 100
FINISHED = ["done", "completed", "failed"]


class RetentionStorage(Protocol):
    """The parts of object storage that are needed here."""

    def delete_object(self, object_key: str) -> None: ...

    def list_objects_before(self, prefix: str, cutoff: datetime) -> Iterable[str]: ...


def account_prefixes(user_id: uuid.UUID) -> tuple[str, ...]:
    """Where the files of an account are. The API deletes the same ones."""
    return (f"{user_id}/", f"uploads/{user_id}/", f"outputs/{user_id}/")


def purge_finished_jobs(
    settings: WorkerSettings, conn: psycopg.Connection[DictRow], storage: RetentionStorage | None
) -> int:
    """Delete old finished jobs with the files they made.

    The jobs hold job descriptions and tailored text, and a data export is a copy of an account.
    """
    rows = conn.execute(
        "SELECT id, user_id, job_type FROM jobs WHERE status = ANY(%s) AND updated_at < now() - "
        "make_interval(days => CASE WHEN job_type = 'account_export' THEN %s::int ELSE %s::int END)"
        " ORDER BY updated_at LIMIT %s",
        (
            FINISHED,
            settings.account_export_retention_days,
            settings.output_retention_days,
            BATCH_SIZE,
        ),
    ).fetchall()
    removed = 0
    for row in rows:
        # Built from the ids rather than read from the job, so that nothing else can be deleted.
        keys = {
            "account_export": [f"{row['user_id']}/exports/{row['id']}.zip"],
            "quick_tailor": [
                f"outputs/{row['user_id']}/{row['id']}/tailored.{ext}" for ext in ("pdf", "docx")
            ],
        }.get(row["job_type"], [])
        if keys and storage is None:
            continue
        try:
            for key in keys:
                assert storage is not None
                storage.delete_object(key)
        except Exception:
            logger.exception("Could not delete the files of job %s; will retry", row["id"])
            continue
        if keys:
            conn.execute("DELETE FROM files WHERE object_key = ANY(%s)", (keys,))
        conn.execute("DELETE FROM jobs WHERE id = %s", (row["id"],))
        conn.commit()
        removed += 1
    return removed


def purge_deleted_account_files(
    settings: WorkerSettings, conn: psycopg.Connection[DictRow], storage: RetentionStorage | None
) -> int:
    """Delete files that were written while their account was being deleted.

    The API already deleted the rest. Upload links stay valid for 15 minutes, so this waits an hour.
    """
    removed = 0
    if storage is not None:
        rows = conn.execute(
            "SELECT id FROM deleted_accounts AS gone WHERE files_removed_at IS NULL "
            "AND created_at < now() - interval '1 hour' "
            "AND NOT EXISTS (SELECT 1 FROM users WHERE users.id = gone.id) LIMIT %s",
            (BATCH_SIZE,),
        ).fetchall()
        for row in rows:
            try:
                for prefix in account_prefixes(row["id"]):
                    for key in storage.list_objects_before(prefix, datetime.now(UTC)):
                        storage.delete_object(key)
                        removed += 1
            except Exception:
                logger.exception("Could not delete files of a deleted account; will retry")
                continue
            conn.execute(
                "UPDATE deleted_accounts SET files_removed_at = now(), updated_at = now() "
                "WHERE id = %s",
                (row["id"],),
            )
            conn.commit()
    # Once no backup holds the account any more, its id is of no use.
    conn.execute(
        "DELETE FROM deleted_accounts WHERE files_removed_at IS NOT NULL "
        "AND created_at < now() - make_interval(days => %s::int)",
        (settings.deleted_account_id_retention_days,),
    )
    conn.commit()
    return removed


def purge_expired_credentials(conn: psycopg.Connection[DictRow]) -> int:
    """Delete sessions, one-time codes and extension tokens that ended more than a day ago."""
    removed = 0
    for table in ("sessions", "verifications", "extension_tokens"):
        removed += conn.execute(
            f"DELETE FROM {table} WHERE expires_at < now() - interval '1 day'"
        ).rowcount
    conn.commit()
    return removed
