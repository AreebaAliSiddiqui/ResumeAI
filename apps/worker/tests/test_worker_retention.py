"""Retention tests. They need Postgres, as the point is which rows stay."""

import os
import uuid
from collections.abc import Iterator
from datetime import datetime

import psycopg
import pytest
from psycopg.rows import DictRow, dict_row

from resumeai_worker.retention import (
    account_prefixes,
    purge_deleted_account_files,
    purge_expired_credentials,
    purge_finished_jobs,
)
from resumeai_worker.settings import WorkerSettings

pytestmark = pytest.mark.skipif(
    not os.environ.get("TEST_DATABASE_URL"), reason="needs a migrated Postgres database"
)
Conn = psycopg.Connection[DictRow]


class Storage:
    def __init__(self, *keys: str) -> None:
        self.keys = set(keys)
        self.broken = False

    def delete_object(self, object_key: str) -> None:
        if self.broken:
            raise RuntimeError("storage down")
        self.keys.discard(object_key)

    def list_objects_before(self, prefix: str, cutoff: datetime) -> list[str]:
        return [key for key in sorted(self.keys) if key.startswith(prefix)]


@pytest.fixture
def settings() -> WorkerSettings:
    return WorkerSettings(environment="local")


@pytest.fixture
def conn() -> Iterator[Conn]:
    dsn = os.environ["TEST_DATABASE_URL"].replace("postgresql+psycopg://", "postgresql://", 1)
    with psycopg.connect(dsn, row_factory=dict_row, connect_timeout=5) as connection:
        yield connection


@pytest.fixture
def user_id(conn: Conn) -> Iterator[uuid.UUID]:
    new_id = uuid.uuid4()
    conn.execute(
        "INSERT INTO users (id, name, email, email_verified) VALUES (%s, 'Jane', %s, true)",
        (new_id, f"{new_id}@example.com"),
    )
    conn.commit()
    yield new_id
    conn.rollback()
    conn.execute("DELETE FROM users WHERE id = %s", (new_id,))
    conn.execute("DELETE FROM deleted_accounts WHERE id = %s", (new_id,))
    conn.commit()


def add_job(conn: Conn, user_id: uuid.UUID, kind: str, status: str, days: int) -> uuid.UUID:
    job_id = uuid.uuid4()
    conn.execute(
        "INSERT INTO jobs (id, user_id, job_type, status, updated_at) "
        "VALUES (%s, %s, %s, %s, now() - make_interval(days => %s))",
        (job_id, user_id, kind, status, days),
    )
    return job_id


def add_file(conn: Conn, user_id: uuid.UUID, key: str) -> None:
    conn.execute(
        "INSERT INTO files (id, user_id, object_key, original_filename, content_type, size_bytes, "
        "purpose) VALUES (%s, %s, %s, 'a.pdf', 'application/pdf', 1, 'tailor_output')",
        (uuid.uuid4(), user_id, key),
    )


def test_only_old_finished_jobs_and_their_files_are_deleted(
    conn: Conn, user_id: uuid.UUID, settings: WorkerSettings
) -> None:
    old = add_job(conn, user_id, "quick_tailor", "done", 91)
    recent = add_job(conn, user_id, "quick_tailor", "done", 89)
    waiting = add_job(conn, user_id, "quick_tailor", "queued", 400)
    old_export = add_job(conn, user_id, "account_export", "completed", 3)
    recent_export = add_job(conn, user_id, "account_export", "completed", 1)
    gone = {
        f"outputs/{user_id}/{old}/tailored.pdf",
        f"outputs/{user_id}/{old}/tailored.docx",
        f"{user_id}/exports/{old_export}.zip",
    }
    kept = {
        f"outputs/{user_id}/{recent}/tailored.pdf",
        f"{user_id}/exports/{recent_export}.zip",
        f"{user_id}/photo.png",
    }
    for key in gone | kept:
        add_file(conn, user_id, key)
    conn.commit()
    storage = Storage(*gone, *kept)

    storage.broken = True
    purge_finished_jobs(settings, conn, storage)
    purge_finished_jobs(settings, conn, None)
    count = conn.execute("SELECT count(*) AS n FROM jobs WHERE user_id = %s", (user_id,)).fetchone()
    assert count is not None and count["n"] == 5

    storage.broken = False
    assert purge_finished_jobs(settings, conn, storage) >= 2
    jobs = conn.execute("SELECT id FROM jobs WHERE user_id = %s", (user_id,)).fetchall()
    files = conn.execute("SELECT object_key FROM files WHERE user_id = %s", (user_id,)).fetchall()
    assert {row["id"] for row in jobs} == {recent, waiting, recent_export}
    assert {row["object_key"] for row in files} == kept
    assert storage.keys == kept


def test_leftover_files_of_deleted_accounts_are_removed(
    conn: Conn, user_id: uuid.UUID, settings: WorkerSettings
) -> None:
    deleted, just_deleted, forgotten = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    rows = [
        (deleted, "2 hours", False),
        (just_deleted, "5 minutes", False),
        (forgotten, "211 days", True),
        # An account that exists again, as after a restore, is not touched.
        (user_id, "2 hours", False),
    ]
    for account, age, done in rows:
        conn.execute(
            "INSERT INTO deleted_accounts (id, created_at, files_removed_at) "
            "VALUES (%s, now() - %s::interval, CASE WHEN %s THEN now() END)",
            (account, age, done),
        )
    conn.commit()
    gone = {f"{prefix}file" for prefix in account_prefixes(deleted)}
    kept = {f"{prefix}file" for prefix in (*account_prefixes(user_id), f"{just_deleted}/")}
    storage = Storage(*gone, *kept)
    try:
        purge_deleted_account_files(settings, conn, storage)
        assert storage.keys == kept
        ids = [deleted, just_deleted, forgotten]
        left = conn.execute(
            "SELECT id, files_removed_at IS NOT NULL AS done FROM deleted_accounts "
            "WHERE id = ANY(%s)",
            (ids,),
        ).fetchall()
        assert {row["id"]: row["done"] for row in left} == {deleted: True, just_deleted: False}
    finally:
        conn.execute(
            "DELETE FROM deleted_accounts WHERE id = ANY(%s)", ([deleted, just_deleted, forgotten],)
        )
        conn.commit()


def test_only_credentials_that_ended_over_a_day_ago_are_deleted(
    conn: Conn, user_id: uuid.UUID
) -> None:
    for token, hours in (("old", -25), ("ended", -1), ("active", 24)):
        name = f"{token}-{user_id}"
        conn.execute(
            "INSERT INTO sessions (id, user_id, token, expires_at) "
            "VALUES (%s, %s, %s, now() + make_interval(hours => %s))",
            (uuid.uuid4(), user_id, name, hours),
        )
    conn.commit()
    assert purge_expired_credentials(conn) >= 1
    left = conn.execute("SELECT token FROM sessions WHERE user_id = %s", (user_id,)).fetchall()
    assert {row["token"].split("-")[0] for row in left} == {"ended", "active"}
