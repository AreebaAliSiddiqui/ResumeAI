"""Follow-up reminders: one in-app notification and one email per application and date.

A reminder is first recorded under a unique key, then claimed and committed, and only then
sent. An email that may have gone out is never tried again.
"""

import logging
import threading
import uuid
from collections.abc import Callable
from contextlib import AbstractContextManager
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import psycopg
from psycopg.rows import DictRow, dict_row

from resumeai_worker.email import (
    DeliveryOutcome,
    OutgoingEmail,
    render_follow_up_email,
    send_tracked_email,
)
from resumeai_worker.settings import WorkerSettings
from resumeai_worker.unsubscribe import create_unsubscribe_token

logger = logging.getLogger("resumeai_worker.reminders")

REMINDER_TYPE = "follow_up_reminder"
SEND_AT = time(9, 0)
# After an outage, an email that is later than this is only shown in the app.
MAX_DELAY = timedelta(hours=24)
RETRY_DELAYS = (
    timedelta(minutes=5),
    timedelta(minutes=30),
    timedelta(hours=1),
    timedelta(hours=4),
)
MAX_ATTEMPTS = len(RETRY_DELAYS) + 1
# Far longer than an attempt can take, so the worker that claimed it must have stopped.
STALE_CLAIM = timedelta(minutes=15)

# A date can begin up to 14 hours before it does in UTC.
CANDIDATES_SQL = """
SELECT a.id, a.follow_up_on, p.time_zone
FROM applications a
LEFT JOIN notification_preferences p ON p.user_id = a.user_id
WHERE a.follow_up_on <= %(latest)s
  AND a.status <> 'rejected'
  AND NOT EXISTS (
      SELECT 1 FROM reminder_deliveries d
      WHERE d.application_id = a.id AND d.follow_up_on = a.follow_up_on AND d.type = %(type)s
  )
"""

# Reads the application again, as it may have changed since it was listed.
SCHEDULE_SQL = """
INSERT INTO reminder_deliveries
    (id, user_id, application_id, follow_up_on, type, status, attempts, next_attempt_at)
SELECT %(id)s, a.user_id, a.id, a.follow_up_on, %(type)s,
       CASE WHEN %(on_time)s AND COALESCE(p.follow_up_email, true)
            THEN 'pending' ELSE 'skipped' END,
       0, %(now)s
FROM applications a
LEFT JOIN notification_preferences p ON p.user_id = a.user_id
WHERE a.id = %(application_id)s
  AND a.follow_up_on = %(follow_up_on)s
  AND a.status <> 'rejected'
ON CONFLICT (application_id, follow_up_on, type) DO NOTHING
RETURNING id
"""

NOTIFY_SQL = """
INSERT INTO notifications (id, user_id, type, application_id, title, body)
SELECT %(id)s, a.user_id, %(type)s, a.id,
       'Follow up: ' || COALESCE(j.title, a.job_title),
       COALESCE(CASE WHEN j.id IS NULL THEN a.job_company ELSE j.company END, '')
FROM applications a
LEFT JOIN job_postings j ON j.id = a.job_posting_id
LEFT JOIN notification_preferences p ON p.user_id = a.user_id
WHERE a.id = %(application_id)s AND COALESCE(p.follow_up_in_app, true)
"""

CLAIM_SQL = """
UPDATE reminder_deliveries
SET status = 'sending', attempts = attempts + 1, updated_at = %(now)s
WHERE id = (
    SELECT id FROM reminder_deliveries
    WHERE status = 'pending' AND next_attempt_at <= %(now)s
    ORDER BY next_attempt_at
    FOR UPDATE SKIP LOCKED
    LIMIT 1
)
RETURNING id, application_id, follow_up_on, type, attempts
"""

# Finds nothing once the reminder is no longer wanted.
RECIPIENT_SQL = """
SELECT u.id AS user_id, u.email, a.id AS application_id,
       COALESCE(j.title, a.job_title) AS job_title,
       CASE WHEN j.id IS NULL THEN a.job_company ELSE j.company END AS job_company,
       p.time_zone
FROM applications a
JOIN users u ON u.id = a.user_id
LEFT JOIN job_postings j ON j.id = a.job_posting_id
LEFT JOIN notification_preferences p ON p.user_id = a.user_id
WHERE a.id = %(application_id)s
  AND a.follow_up_on = %(follow_up_on)s
  AND a.status <> 'rejected'
  AND u.email_verified
  AND COALESCE(p.follow_up_email, true)
"""

SendEmail = Callable[[OutgoingEmail], DeliveryOutcome]


@dataclass(frozen=True)
class _Claim:
    delivery_id: uuid.UUID
    attempts: int
    email: OutgoingEmail


def due_at(follow_up_on: date, time_zone: str | None) -> datetime:
    """09:00 on that day where the user lives, as UTC. Daylight saving time is included."""
    try:
        zone = ZoneInfo(time_zone or "UTC")
    except (OSError, ValueError, LookupError):
        zone = ZoneInfo("UTC")
    return datetime.combine(follow_up_on, SEND_AT, tzinfo=zone).astimezone(UTC)


def schedule_due_reminders(conn: psycopg.Connection[DictRow], *, now: datetime) -> int:
    """Record every follow-up that is due, together with its in-app notification."""
    latest = (now + timedelta(days=1)).date()
    candidates = conn.execute(CANDIDATES_SQL, {"latest": latest, "type": REMINDER_TYPE}).fetchall()
    conn.commit()
    scheduled = 0
    for row in candidates:
        due = due_at(row["follow_up_on"], row["time_zone"])
        if due > now:
            continue
        values = {
            "type": REMINDER_TYPE,
            "application_id": row["id"],
            "follow_up_on": row["follow_up_on"],
            "on_time": now - due <= MAX_DELAY,
            "now": now,
        }
        with conn.transaction():
            created = conn.execute(SCHEDULE_SQL, {**values, "id": uuid.uuid4()}).fetchone()
            if created is not None:
                conn.execute(NOTIFY_SQL, {**values, "id": uuid.uuid4()})
                scheduled += 1
    return scheduled


def close_stale_claims(conn: psycopg.Connection[DictRow], *, now: datetime) -> int:
    """Give up on reminders whose worker stopped while sending. They may have gone out."""
    closed = conn.execute(
        "UPDATE reminder_deliveries SET status = 'unknown', updated_at = %s "
        "WHERE status = 'sending' AND updated_at < %s",
        (now, now - STALE_CLAIM),
    ).rowcount
    conn.commit()
    return closed


def _set_status(
    conn: psycopg.Connection[DictRow], delivery_id: uuid.UUID, status: str, now: datetime
) -> None:
    conn.execute(
        "UPDATE reminder_deliveries SET status = %s, updated_at = %s WHERE id = %s",
        (status, now, delivery_id),
    )


def _build_email(settings: WorkerSettings, recipient: DictRow) -> OutgoingEmail:
    base = settings.app_url.rstrip("/")
    token = create_unsubscribe_token(
        settings.auth_secret or "", recipient["user_id"], REMINDER_TYPE
    )
    return render_follow_up_email(
        to_email=recipient["email"],
        job_title=recipient["job_title"],
        job_company=recipient["job_company"],
        application_url=f"{base}/app/applications?open={recipient['application_id']}",
        unsubscribe_page_url=f"{base}/unsubscribe?token={token}",
        one_click_url=f"{base}/v1/notifications/unsubscribe?token={token}",
    )


def _claim_next(
    conn: psycopg.Connection[DictRow], settings: WorkerSettings, *, now: datetime
) -> _Claim | None:
    """Claim the next reminder that is still wanted, and drop those that are not."""
    while True:
        with conn.transaction():
            row = conn.execute(CLAIM_SQL, {"now": now}).fetchone()
            if row is None:
                return None
            recipient = conn.execute(RECIPIENT_SQL, row).fetchone()
            # It may have waited for a retry while the worker was down.
            if (
                recipient is None
                or now - due_at(row["follow_up_on"], recipient["time_zone"]) > MAX_DELAY
            ):
                _set_status(conn, row["id"], "skipped", now)
                continue
            return _Claim(row["id"], row["attempts"], _build_email(settings, recipient))


def _record_outcome(
    conn: psycopg.Connection[DictRow], claim: _Claim, outcome: DeliveryOutcome, now: datetime
) -> None:
    if outcome is DeliveryOutcome.NOT_SENT and claim.attempts < MAX_ATTEMPTS:
        conn.execute(
            "UPDATE reminder_deliveries SET status = 'pending', next_attempt_at = %s, "
            "updated_at = %s WHERE id = %s",
            (now + RETRY_DELAYS[claim.attempts - 1], now, claim.delivery_id),
        )
    else:
        status = {
            DeliveryOutcome.SENT: "sent",
            DeliveryOutcome.UNCERTAIN: "unknown",
            DeliveryOutcome.NOT_SENT: "failed",
            DeliveryOutcome.REFUSED: "failed",
        }[outcome]
        _set_status(conn, claim.delivery_id, status, now)
        if outcome is not DeliveryOutcome.SENT:
            logger.warning("Reminder %s ended as %s", claim.delivery_id, status)
    conn.commit()


def send_next_reminder(
    conn: psycopg.Connection[DictRow],
    settings: WorkerSettings,
    send: SendEmail,
    *,
    now: datetime,
) -> bool:
    """Send one reminder. Returns False when there was nothing to send."""
    claim = _claim_next(conn, settings, now=now)
    if claim is None:
        return False
    # The claim is committed, so a crash from here on cannot lead to a second email.
    try:
        outcome = send(claim.email)
    except Exception:
        logger.exception("Reminder %s failed in an unexpected way", claim.delivery_id)
        outcome = DeliveryOutcome.UNCERTAIN
    _record_outcome(conn, claim, outcome, now)
    return True


def _connect(database_url: str) -> AbstractContextManager[psycopg.Connection[DictRow]]:
    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)
    return psycopg.connect(dsn, row_factory=dict_row, connect_timeout=5)


def run_reminders_once(
    settings: WorkerSettings, database_url: str, send: SendEmail, stop_event: threading.Event
) -> None:
    with _connect(database_url) as conn:
        close_stale_claims(conn, now=datetime.now(UTC))
        schedule_due_reminders(conn, now=datetime.now(UTC))
        while not stop_event.is_set() and send_next_reminder(
            conn, settings, send, now=datetime.now(UTC)
        ):
            pass


def run_reminder_loop(settings: WorkerSettings, stop_event: threading.Event) -> None:
    """Send reminders that are due until stopped."""
    if not settings.database_url:
        logger.warning("Follow-up reminders are disabled; missing setting: DATABASE_URL")
        return

    def send(email: OutgoingEmail) -> DeliveryOutcome:
        return send_tracked_email(settings, email)

    while not stop_event.is_set():
        try:
            run_reminders_once(settings, settings.database_url, send, stop_event)
        except Exception:
            logger.exception("Follow-up reminders failed")
        stop_event.wait(timeout=settings.reminder_poll_seconds)
