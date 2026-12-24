"""Tests for the account data export job."""

import io
import json
import threading
import uuid
import zipfile
from typing import Any
from unittest.mock import MagicMock, patch

from resumeai_worker import export
from resumeai_worker.export import (
    ExportDependencies,
    build_export_zip,
    missing_export_settings,
    process_next_export,
    run_export_loop,
)
from resumeai_worker.settings import WorkerSettings

JOB_ID = uuid.uuid4()
USER_ID = uuid.uuid4()
USER = {"id": USER_ID, "name": "Alice", "email": "alice@example.com"}
FILE = {"id": uuid.uuid4(), "object_key": f"{USER_ID}/cv.pdf", "original_filename": "../cv.pdf"}


class FakeStorage:
    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {FILE["object_key"]: b"%PDF"}  # type: ignore[dict-item]

    def read(self, key: str) -> bytes:
        return self.objects[key]

    def write(self, key: str, body: bytes) -> None:
        self.objects[key] = body

    def delete(self, key: str) -> None:
        del self.objects[key]

    def signed_url(self, key: str) -> str:
        return f"https://storage.example.com/{key}?sig=1"


class FakeConnection:
    """Answers the job's queries and records status updates."""

    def __init__(self, *, has_job: bool = True, job_survives: bool = True) -> None:
        self.has_job = has_job
        self.job_survives = job_survives
        self.updates: list[tuple[str, Any]] = []

    def __enter__(self) -> "FakeConnection":
        return self

    def __exit__(self, *_: object) -> None:
        return None

    def execute(self, sql: str, params: Any = None) -> MagicMock:
        cursor = MagicMock()
        cursor.fetchone.return_value = None
        cursor.fetchall.return_value = []
        if sql == export.CLAIM_SQL:
            cursor.fetchone.return_value = (
                {"id": JOB_ID, "user_id": USER_ID} if self.has_job else None
            )
        elif sql == export.USER_QUERY:
            cursor.fetchone.return_value = USER
        elif sql == export.EXPORT_QUERIES["files"]:
            cursor.fetchall.return_value = [FILE]
        elif sql.startswith("SELECT 1 FROM jobs"):
            cursor.fetchone.return_value = {"?column?": 1} if self.job_survives else None
        elif sql.startswith("UPDATE jobs"):
            self.updates.append((sql, params))
        return cursor


def _process(conn: FakeConnection, deps: ExportDependencies) -> bool:
    with patch("resumeai_worker.export.psycopg.connect", return_value=conn):
        return process_next_export("postgresql+psycopg://db/x", deps)


def test_export_zip_contains_json_and_files_and_lists_unreadable_ones() -> None:
    lost = {"id": uuid.uuid4(), "object_key": "gone", "original_filename": "gone.pdf"}
    raw = build_export_zip({"user": USER, "files": [FILE, lost]}, FakeStorage().read)
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        payload = json.loads(archive.read("account_export.json"))
        assert archive.read(f"files/{FILE['id']}-.._cv.pdf") == b"%PDF"
    assert payload["user"]["email"] == "alice@example.com"
    assert payload["unavailable_files"] == [str(lost["id"])]


def test_job_uploads_archive_emails_link_and_completes() -> None:
    storage, conn, send = FakeStorage(), FakeConnection(), MagicMock(return_value=True)
    assert _process(conn, ExportDependencies(storage, send)) is True

    key = f"{USER_ID}/exports/{JOB_ID}.zip"
    assert key in storage.objects
    to_email, _subject, body = send.call_args.args
    assert to_email == "alice@example.com"
    assert key in body
    assert "'completed'" in conn.updates[0][0]


def test_job_is_marked_failed_when_email_cannot_be_sent() -> None:
    conn = FakeConnection()
    _process(conn, ExportDependencies(FakeStorage(), MagicMock(return_value=False)))
    sql, params = conn.updates[0]
    assert "'failed'" in sql
    assert "SMTP" in params[0]


def test_archive_is_removed_when_account_was_deleted_meanwhile() -> None:
    storage, send = FakeStorage(), MagicMock()
    _process(FakeConnection(job_survives=False), ExportDependencies(storage, send))
    assert list(storage.objects) == [FILE["object_key"]]
    send.assert_not_called()


def test_returns_false_without_queued_jobs() -> None:
    deps = ExportDependencies(FakeStorage(), MagicMock())
    assert _process(FakeConnection(has_job=False), deps) is False


def test_loop_is_disabled_without_settings_and_survives_errors() -> None:
    unset = WorkerSettings(database_url=None, r2_bucket_name=None)
    assert "DATABASE_URL" in missing_export_settings(unset)
    with patch("resumeai_worker.export.process_next_export") as process:
        run_export_loop(unset, threading.Event())
    process.assert_not_called()

    configured = WorkerSettings(
        database_url="postgresql://db/x",
        r2_endpoint_url="https://storage.example.com",
        r2_bucket_name="b",
        r2_access_key_id="k",
        r2_secret_access_key="s",
        smtp_host="smtp.example.com",
        smtp_user="u",
        smtp_password="p",
        export_poll_seconds=0,
    )
    stop = threading.Event()
    calls: list[int] = []

    def fail_then_stop(*_: object) -> bool:
        calls.append(1)
        if len(calls) == 2:
            stop.set()
        raise RuntimeError("database down")

    with patch("resumeai_worker.export.process_next_export", side_effect=fail_then_stop):
        run_export_loop(configured, stop)
    assert len(calls) == 2
