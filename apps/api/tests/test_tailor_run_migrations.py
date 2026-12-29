"""Migration tests for 0009_tailor_runs, including Postgres downgrade/upgrade with data."""

import os
import uuid
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import inspect, select, text

from resumeai_api.db.session import create_db_engine, create_session_factory
from resumeai_api.models import JobPosting, Resume, TailorRun, User


def _alembic_config(db_url: str) -> Config:
    api_root = Path(__file__).resolve().parent.parent
    cfg = Config(str(api_root / "alembic.ini"))
    cfg.set_main_option("script_location", str(api_root / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    return cfg


def test_tailor_run_cascade_on_user_delete_sqlite(tmp_path: Path) -> None:
    db_url = f"sqlite:///{(tmp_path / 'tailor_runs.db').as_posix()}"
    cfg = _alembic_config(db_url)
    command.upgrade(cfg, "head")

    engine = create_db_engine(db_url)
    session_factory = create_session_factory(engine)
    try:
        with session_factory() as session:
            user = User(name="Bob", email="bob@example.com")
            session.add(user)
            session.flush()

            resume = Resume(user_id=user.id, title="Main", content={"basics": {"summary": "Hi"}})
            job = JobPosting(
                user_id=user.id,
                title="Backend Engineer",
                description="Build APIs",
                requirements=[],
            )
            session.add_all([resume, job])
            session.flush()

            run = TailorRun(
                user_id=user.id,
                resume_id=resume.id,
                job_posting_id=job.id,
                resume_snapshot={"basics": {"summary": "Hi"}},
                proposals=[],
                decision_history=[],
            )
            session.add(run)
            session.commit()

        with session_factory() as session:
            bob = session.execute(select(User).where(User.email == "bob@example.com")).scalar_one()
            session.delete(bob)
            session.commit()

        with session_factory() as session:
            assert session.execute(select(TailorRun)).scalars().all() == []
    finally:
        engine.dispose()


@pytest.mark.skipif(
    not os.environ.get("TEST_DATABASE_URL"),
    reason="TEST_DATABASE_URL is not set",
)
def test_tailor_runs_migration_downgrade_upgrade_with_rows_postgres() -> None:
    db_url = os.environ["TEST_DATABASE_URL"]
    cfg = _alembic_config(db_url)
    command.upgrade(cfg, "head")

    engine = create_db_engine(db_url)
    session_factory = create_session_factory(engine)
    user_id = uuid.uuid4()
    resume_id = uuid.uuid4()
    job_id = uuid.uuid4()
    run_id = uuid.uuid4()

    try:
        with session_factory() as session:
            user = User(id=user_id, name="Mig User", email=f"mig-{user_id}@example.com")
            session.add(user)
            session.flush()
            resume = Resume(
                id=resume_id,
                user_id=user_id,
                title="Mig Resume",
                content={"basics": {"summary": "Original"}},
            )
            job = JobPosting(
                id=job_id,
                user_id=user_id,
                title="Mig Job",
                description="Build things",
                requirements=[],
            )
            session.add_all([resume, job])
            session.flush()
            run = TailorRun(
                id=run_id,
                user_id=user_id,
                resume_id=resume_id,
                job_posting_id=job_id,
                resume_snapshot={"basics": {"summary": "Original"}},
                proposals=[],
                decision_history=[],
            )
            session.add(run)
            session.commit()

        command.downgrade(cfg, "0008_jobs_and_match_radar")
        assert "tailor_runs" not in inspect(engine).get_table_names()

        # Existing user/resume/job rows remain intact across downgrade.
        with engine.connect() as conn:
            count = conn.execute(
                text("SELECT count(*) FROM resumes WHERE id = :id"), {"id": resume_id}
            ).scalar_one()
            assert count == 1

        command.upgrade(cfg, "head")
        assert "tailor_runs" in inspect(engine).get_table_names()
    finally:
        with engine.begin() as conn:
            conn.execute(text("DELETE FROM users WHERE id = :id"), {"id": user_id})
        engine.dispose()
