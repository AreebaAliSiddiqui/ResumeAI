"""Follow-up reminders: timing, single delivery, retries and unsubscribe links."""

from __future__ import annotations

import os
import smtplib
import threading
import uuid
from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta
from typing import Any
from unittest.mock import MagicMock, patch

import psycopg
import pytest
from psycopg.rows import DictRow, dict_row

from resumeai_worker import reminders
from resumeai_worker.email import (
    DeliveryOutcome,
    OutgoingEmail,
    render_follow_up_email,
    send_tracked_email,
)
from resumeai_worker.reminders import (
    MAX_ATTEMPTS,
    close_stale_claims,
    due_at,
    run_reminder_loop,
    schedule_due_reminders,
    send_next_reminder,
)
from resumeai_worker.settings import WorkerSettings
from resumeai_worker.unsubscribe import create_unsubscribe_token

SIGNING = "x" * 40
SETTINGS = WorkerSettings(
    environment="local",
    auth_secret=SIGNING,
    app_url="https://app.example.com/",
    smtp_host="smtp.example.com",
    smtp_user="user",
    smtp_password="password",
)
DAY = date(2026, 6, 15)
NINE = datetime(2026, 6, 15, 9, tzinfo=UTC)

needs_postgres = pytest.mark.skipif(
    "TEST_DATABASE_URL" not in os.environ, reason="needs a migrated Postgres database"
)


@pytest.mark.parametrize(
    ("day", "zone", "expected"),
    [
        # New York changes to summer time on 8 March 2026 and back on 1 November 2026.
        (date(2026, 3, 7), "America/New_York", datetime(2026, 3, 7, 14)),
        (date(2026, 3, 8), "America/New_York", datetime(2026, 3, 8, 13)),
        (date(2026, 10, 31), "America/New_York", datetime(2026, 10, 31, 13)),
        (date(2026, 11, 1), "America/New_York", datetime(2026, 11, 1, 14)),
        (DAY, "Asia/Karachi", datetime(2026, 6, 15, 4)),
        (DAY, "Asia/Kathmandu", datetime(2026, 6, 15, 3, 15)),
        # The furthest zones from UTC, on either side.
        (DAY, "Pacific/Kiritimati", datetime(2026, 6, 14, 19)),
        (DAY, "Pacific/Pago_Pago", datetime(2026, 6, 15, 20)),
        (DAY, None, datetime(2026, 6, 15, 9)),
        (DAY, "Not/AZone", datetime(2026, 6, 15, 9)),
    ],
)
def test_reminders_are_due_at_nine_where_the_user_lives(
    day: date, zone: str | None, expected: datetime
) -> None:
    assert due_at(day, zone) == expected.replace(tzinfo=UTC)


def test_token_format_matches_the_api() -> None:
    # The same values are in apps/api/tests/test_notifications.py.
    user_id = uuid.UUID("12345678-1234-5678-1234-567812345678")
    expected = ".".join(
        (
            "EjRWeBI0VngSNFZ4EjRWeA",
            "follow_up_reminder",
            "NT2_DsLqvJfJnaKymsqQYF3tecUP2FEC6TyZEPz6HPI",
        )
    )
    assert create_unsubscribe_token(SIGNING, user_id, "follow_up_reminder") == expected


def _email() -> OutgoingEmail:
    return render_follow_up_email(
        to_email="jane@example.com",
        job_title="Dev\r\nBcc: x@example.com <b>",
        job_company="\u0634\u0631\u0643\u0629",
        application_url="https://app.example.com/app/applications?open=1",
        unsubscribe_page_url="https://app.example.com/unsubscribe?token=" + "t" * 120,
        one_click_url="https://app.example.com/v1/notifications/unsubscribe?token=" + "t" * 120,
    )


def _send(**effects: Any) -> tuple[DeliveryOutcome, MagicMock]:
    server = MagicMock()
    for name, effect in effects.items():
        getattr(server, name).side_effect = effect
    with patch("resumeai_worker.email.smtplib.SMTP", return_value=server):
        return send_tracked_email(SETTINGS, _email()), server


def test_email_has_one_click_headers_and_no_injected_ones() -> None:
    outcome, server = _send()
    assert outcome is DeliveryOutcome.SENT
    raw = server.send_message.call_args.args[0].as_bytes().decode()
    url = "https://app.example.com/v1/notifications/unsubscribe?token=" + "t" * 120
    # On one line and not encoded, or mail clients would ignore it.
    assert f"\r\nList-Unsubscribe: <{url}>\r\n" in raw
    assert "\r\nList-Unsubscribe-Post: List-Unsubscribe=One-Click\r\n" in raw
    assert "\r\nBcc:" not in raw
    assert "<b>" not in _email().html_body
    assert "https://app.example.com/unsubscribe?token=" in _email().text_body


@pytest.mark.parametrize(
    ("effects", "expected"),
    [
        ({"starttls": smtplib.SMTPServerDisconnected()}, DeliveryOutcome.NOT_SENT),
        ({"login": smtplib.SMTPAuthenticationError(535, b"")}, DeliveryOutcome.NOT_SENT),
        ({"send_message": smtplib.SMTPDataError(451, b"")}, DeliveryOutcome.NOT_SENT),
        (
            {"send_message": smtplib.SMTPRecipientsRefused({"a": (450, b"")})},
            DeliveryOutcome.NOT_SENT,
        ),
        (
            {"send_message": smtplib.SMTPRecipientsRefused({"a": (550, b"")})},
            DeliveryOutcome.REFUSED,
        ),
        ({"send_message": TimeoutError()}, DeliveryOutcome.UNCERTAIN),
        ({"send_message": smtplib.SMTPServerDisconnected()}, DeliveryOutcome.UNCERTAIN),
        # The message was accepted before the goodbye failed.
        ({"quit": smtplib.SMTPServerDisconnected()}, DeliveryOutcome.SENT),
    ],
)
def test_outcome_tells_whether_a_retry_is_safe(
    effects: dict[str, Exception], expected: DeliveryOutcome
) -> None:
    assert _send(**effects)[0] is expected


def test_unreachable_or_missing_mail_server_is_not_sent() -> None:
    with patch("resumeai_worker.email.smtplib.SMTP", side_effect=ConnectionRefusedError):
        assert send_tracked_email(SETTINGS, _email()) is DeliveryOutcome.NOT_SENT
    for missing in ({"smtp_user": ""}, {"auth_secret": None}):
        settings = SETTINGS.model_copy(update=missing)
        assert send_tracked_email(settings, _email()) is DeliveryOutcome.NOT_SENT


def test_loop_survives_errors_and_stops() -> None:
    run_reminder_loop(WorkerSettings(database_url=None), threading.Event())
    stop = threading.Event()
    settings = WorkerSettings(database_url="postgresql://x", reminder_poll_seconds=0.01)
    calls = 0

    def fail(*_args: object) -> None:
        nonlocal calls
        calls += 1
        if calls == 2:
            stop.set()
        raise psycopg.OperationalError("down")

    with patch.object(reminders, "run_reminders_once", fail):
        run_reminder_loop(settings, stop)
    assert calls == 2


class _Database:
    """One user with one application, in a migrated database."""

    def __init__(self, conn: psycopg.Connection[DictRow]) -> None:
        self.conn = conn
        self.user_id, self.app_id = uuid.uuid4(), uuid.uuid4()
        self.sent: list[OutgoingEmail] = []
        self.run(
            "INSERT INTO users (id, name, email, email_verified) VALUES (%s, 'Jane', %s, true)",
            self.user_id,
            f"{self.user_id}@example.com",
        )
        self.run(
            "INSERT INTO applications (id, user_id, job_title, job_company, status, follow_up_on)"
            " VALUES (%s, %s, 'SRE', 'Fabrikam', 'applied', %s)",
            self.app_id,
            self.user_id,
            DAY,
        )

    def run(self, sql: str, *params: object) -> None:
        self.conn.execute(sql.encode(), params)
        self.conn.commit()

    def prefer(self, column: str, value: object) -> None:
        self.run(
            f"INSERT INTO notification_preferences (id, user_id, {column}) VALUES (%s, %s, %s) "
            f"ON CONFLICT (user_id) DO UPDATE SET {column} = EXCLUDED.{column}",
            uuid.uuid4(),
            self.user_id,
            value,
        )

    def tick(self, now: datetime, outcome: DeliveryOutcome = DeliveryOutcome.SENT) -> int:
        """One round of the worker. Returns how many emails it tried to send."""

        def send(email: OutgoingEmail) -> DeliveryOutcome:
            self.sent.append(email)
            return outcome

        before = len(self.sent)
        schedule_due_reminders(self.conn, now=now)
        while send_next_reminder(self.conn, SETTINGS, send, now=now):
            pass
        return len(self.sent) - before

    def statuses(self) -> list[str]:
        rows = self.conn.execute(
            "SELECT status FROM reminder_deliveries WHERE user_id = %s ORDER BY follow_up_on",
            (self.user_id,),
        ).fetchall()
        self.conn.commit()
        return [row["status"] for row in rows]

    def notifications(self) -> list[str]:
        rows = self.conn.execute(
            "SELECT title FROM notifications WHERE user_id = %s", (self.user_id,)
        ).fetchall()
        self.conn.commit()
        return [row["title"] for row in rows]


def _connect() -> psycopg.Connection[DictRow]:
    dsn = os.environ["TEST_DATABASE_URL"].replace("postgresql+psycopg://", "postgresql://", 1)
    return psycopg.connect(dsn, row_factory=dict_row, connect_timeout=5)


@pytest.fixture
def db() -> Iterator[_Database]:
    with _connect() as conn:
        database = _Database(conn)
        yield database
        conn.rollback()
        database.run("DELETE FROM users WHERE id = %s", database.user_id)


@needs_postgres
def test_reminder_is_sent_once_at_nine(db: _Database) -> None:
    assert db.tick(NINE - timedelta(seconds=1)) == 0
    assert db.statuses() == []
    assert db.tick(NINE) == 1
    assert db.tick(NINE) == 0
    assert db.tick(NINE + timedelta(days=30)) == 0
    assert (db.statuses(), db.notifications()) == (["sent"], ["Follow up: SRE"])
    email = db.sent[0]
    assert email.to_email == f"{db.user_id}@example.com"
    assert f"/app/applications?open={db.app_id}" in email.html_body
    token = create_unsubscribe_token(SIGNING, db.user_id, "follow_up_reminder")
    expected = f"<https://app.example.com/v1/notifications/unsubscribe?token={token}>"
    assert email.headers["List-Unsubscribe"] == expected


@needs_postgres
@pytest.mark.parametrize(
    ("zone", "due"),
    [
        ("Pacific/Kiritimati", datetime(2026, 6, 14, 19, tzinfo=UTC)),
        ("America/New_York", datetime(2026, 6, 15, 13, tzinfo=UTC)),
    ],
)
def test_reminder_follows_the_stored_time_zone(db: _Database, zone: str, due: datetime) -> None:
    db.prefer("time_zone", zone)
    assert db.tick(due - timedelta(minutes=1)) == 0
    assert db.tick(due) == 1


@needs_postgres
def test_moving_the_date_away_and_back_does_not_send_again(db: _Database) -> None:
    change = "UPDATE applications SET follow_up_on = %s WHERE id = %s"
    db.tick(NINE)
    db.run(change, DAY + timedelta(days=1), db.app_id)
    assert db.tick(NINE) == 0
    assert db.tick(NINE + timedelta(days=1)) == 1
    db.run(change, DAY, db.app_id)
    assert db.tick(NINE + timedelta(days=1)) == 0
    # A new time zone does not make the same day due again.
    db.prefer("time_zone", "Pacific/Pago_Pago")
    assert db.tick(NINE + timedelta(days=1)) == 0


@needs_postgres
def test_two_workers_send_one_email(db: _Database) -> None:
    barrier = threading.Barrier(4)
    sent: list[str] = []
    errors: list[Exception] = []

    def send(email: OutgoingEmail) -> DeliveryOutcome:
        sent.append(email.to_email)
        return DeliveryOutcome.SENT

    def work() -> None:
        try:
            with _connect() as conn:
                barrier.wait(timeout=10)
                schedule_due_reminders(conn, now=NINE)
                while send_next_reminder(conn, SETTINGS, send, now=NINE):
                    pass
        except Exception as exc:
            errors.append(exc)

    threads = [threading.Thread(target=work) for _ in range(4)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=30)
    assert errors == []
    assert sent == [f"{db.user_id}@example.com"]
    assert len(db.notifications()) == 1


@needs_postgres
def test_crash_while_sending_is_never_retried(db: _Database) -> None:
    schedule_due_reminders(db.conn, now=NINE)

    def crash(_email: OutgoingEmail) -> DeliveryOutcome:
        raise KeyboardInterrupt

    with pytest.raises(KeyboardInterrupt):
        send_next_reminder(db.conn, SETTINGS, crash, now=NINE)
    db.conn.rollback()
    assert db.statuses() == ["sending"]
    assert close_stale_claims(db.conn, now=NINE + timedelta(minutes=5)) == 0
    assert close_stale_claims(db.conn, now=NINE + timedelta(minutes=16)) == 1
    assert db.tick(NINE + timedelta(minutes=16)) == 0
    assert db.statuses() == ["unknown"]
    assert len(db.notifications()) == 1


@needs_postgres
def test_only_certain_failures_are_retried_and_not_forever(db: _Database) -> None:
    now, attempts = NINE, 0
    for _ in range(200):
        attempts += db.tick(now, DeliveryOutcome.NOT_SENT)
        now += timedelta(minutes=5)
    assert (attempts, db.statuses()) == (MAX_ATTEMPTS, ["failed"])
    assert len(db.notifications()) == 1


@needs_postgres
def test_a_retry_that_works_ends_the_reminder(db: _Database) -> None:
    assert db.tick(NINE, DeliveryOutcome.NOT_SENT) == 1
    assert db.tick(NINE + timedelta(minutes=4)) == 0
    assert db.tick(NINE + timedelta(minutes=5)) == 1
    assert db.statuses() == ["sent"]


@needs_postgres
@pytest.mark.parametrize(
    ("delay", "sent", "status"),
    [(timedelta(hours=24), 1, "sent"), (timedelta(hours=24, seconds=1), 0, "skipped")],
)
def test_a_retry_is_not_sent_days_late(
    db: _Database, delay: timedelta, sent: int, status: str
) -> None:
    # 09:00 in New York is 13:00 in UTC.
    db.prefer("time_zone", "America/New_York")
    due = NINE + timedelta(hours=4)
    assert db.tick(due, DeliveryOutcome.NOT_SENT) == 1
    assert db.tick(due + delay) == sent
    assert db.statuses() == [status]
    assert len(db.notifications()) == 1


@needs_postgres
@pytest.mark.parametrize(
    ("outcome", "status"),
    [(DeliveryOutcome.UNCERTAIN, "unknown"), (DeliveryOutcome.REFUSED, "failed")],
)
def test_other_failures_are_final(db: _Database, outcome: DeliveryOutcome, status: str) -> None:
    assert db.tick(NINE, outcome) == 1
    assert db.tick(NINE + timedelta(days=1)) == 0
    assert db.statuses() == [status]


@needs_postgres
@pytest.mark.parametrize(
    "change",
    [
        "UPDATE users SET email_verified = false WHERE id = %(user)s",
        "UPDATE applications SET status = 'rejected' WHERE id = %(app)s",
        "UPDATE applications SET follow_up_on = NULL WHERE id = %(app)s",
        "UPDATE notification_preferences SET follow_up_email = false WHERE user_id = %(user)s",
    ],
)
def test_everything_is_checked_again_before_sending(db: _Database, change: str) -> None:
    db.prefer("follow_up_email", True)
    # Also between two attempts, when the reminder is already waiting.
    assert db.tick(NINE, DeliveryOutcome.NOT_SENT) == 1
    db.conn.execute(change.encode(), {"user": db.user_id, "app": db.app_id})
    db.conn.commit()
    assert db.tick(NINE + timedelta(hours=1)) == 0
    assert db.statuses() == ["skipped"]


@needs_postgres
def test_preferences_switch_each_channel(db: _Database) -> None:
    db.prefer("follow_up_email", False)
    assert db.tick(NINE) == 0
    assert (db.statuses(), len(db.notifications())) == (["skipped"], 1)
    db.prefer("follow_up_email", True)
    db.prefer("follow_up_in_app", False)
    db.run(
        "UPDATE applications SET follow_up_on = %s WHERE id = %s",
        DAY + timedelta(days=1),
        db.app_id,
    )
    assert db.tick(NINE + timedelta(days=1)) == 1
    assert len(db.notifications()) == 1


@needs_postgres
def test_after_a_long_outage_only_the_app_shows_it(db: _Database) -> None:
    assert db.tick(NINE + timedelta(hours=25)) == 0
    assert (db.statuses(), len(db.notifications())) == (["skipped"], 1)


@needs_postgres
def test_rejected_and_deleted_applications_get_no_reminder(db: _Database) -> None:
    db.run("UPDATE applications SET status = 'rejected' WHERE id = %s", db.app_id)
    assert db.tick(NINE) == 0
    assert (db.statuses(), db.notifications()) == ([], [])
    db.run("DELETE FROM applications WHERE id = %s", db.app_id)
    assert db.tick(NINE) == 0
