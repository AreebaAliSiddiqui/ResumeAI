"""Flags accounts with unusual activity, for an admin to look at. Nothing is blocked."""

import psycopg
from psycopg.rows import DictRow, dict_row

from resumeai_worker.settings import WorkerSettings

LIMIT_DAYS = 5
MAX_DAILY_JOBS = 200

# A closed flag is not raised again for a week, or closing it would only last until the next run.
FLAG_SQL = """
WITH found AS (
    SELECT user_id, 'ai_limit' AS kind,
           'Reached the daily AI limit on ' || count(*) || ' of the last 7 days.' AS detail
    FROM ai_usage_days
    WHERE day > (now() AT TIME ZONE 'UTC')::date - 7 AND runs >= %(limit)s
    GROUP BY user_id HAVING count(*) >= %(limit_days)s
    UNION ALL
    SELECT user_id, 'job_burst', 'Started ' || count(*) || ' background jobs within 24 hours.'
    FROM jobs
    WHERE created_at > now() - interval '24 hours'
    GROUP BY user_id HAVING count(*) >= %(max_jobs)s
)
INSERT INTO abuse_flags (id, user_id, kind, detail)
SELECT gen_random_uuid(), found.user_id, found.kind, found.detail
FROM found
WHERE NOT EXISTS (
    SELECT 1 FROM abuse_flags AS flag
    WHERE flag.user_id = found.user_id AND flag.kind = found.kind
      AND (flag.status = 'open' OR flag.updated_at > now() - interval '7 days')
)
ON CONFLICT DO NOTHING
"""


def flag_unusual_accounts(
    settings: WorkerSettings, *, conn: psycopg.Connection[DictRow] | None = None
) -> int:
    """Raise a flag for each account that stands out, and return how many were new."""
    if conn is None:
        if not settings.database_url:
            return 0
        dsn = settings.database_url.replace("postgresql+psycopg://", "postgresql://")
        with psycopg.connect(dsn, row_factory=dict_row) as managed_conn:
            return flag_unusual_accounts(settings, conn=managed_conn)
    flagged = conn.execute(
        FLAG_SQL,
        {
            "limit": settings.ai_daily_run_limit,
            "limit_days": LIMIT_DAYS,
            "max_jobs": MAX_DAILY_JOBS,
        },
    ).rowcount
    conn.commit()
    return flagged
