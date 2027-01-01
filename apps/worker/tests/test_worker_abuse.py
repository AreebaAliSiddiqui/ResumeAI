"""The scan for unusual accounts."""

from unittest.mock import MagicMock

from resumeai_worker.abuse import FLAG_SQL, flag_unusual_accounts
from resumeai_worker.settings import WorkerSettings


def test_scan_uses_the_daily_limit_and_saves_its_flags() -> None:
    conn = MagicMock()
    conn.execute.return_value.rowcount = 2
    settings = WorkerSettings(_env_file=None, ai_daily_run_limit=3)
    assert flag_unusual_accounts(settings, conn=conn) == 2
    sql, params = conn.execute.call_args.args
    assert sql == FLAG_SQL
    assert params["limit"] == 3
    conn.commit.assert_called_once()


def test_scan_needs_a_database() -> None:
    assert flag_unusual_accounts(WorkerSettings(_env_file=None, database_url=None)) == 0
