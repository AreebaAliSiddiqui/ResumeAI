"""Migration tests for 0014_share_links, including the links to the master of old branches."""

import os
import uuid
from pathlib import Path

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import inspect

from resumeai_api.db.base import Base
from resumeai_api.db.session import create_db_engine, create_session_factory
from resumeai_api.models import JobPosting, Resume, ShareLink, TailorRun, User
from test_tailor_run_migrations import _alembic_config


def _check(db_url: str) -> None:
    cfg = _alembic_config(db_url)
    command.upgrade(cfg, "head")
    engine = create_db_engine(db_url)
    try:
        with create_session_factory(engine)() as session:
            user = User(name="Sharer", email=f"{uuid.uuid4()}@example.com")
            session.add(user)
            session.flush()
            master = Resume(user_id=user.id, title="Master", content={})
            branch = Resume(user_id=user.id, title="Branch", content={})
            job = JobPosting(user_id=user.id, title="SRE", description="x", requirements=[])
            session.add_all([master, branch, job])
            session.flush()
            session.add_all(
                [
                    TailorRun(
                        user_id=user.id,
                        resume_id=master.id,
                        job_posting_id=job.id,
                        source_resume_version=3,
                        resume_snapshot={},
                        saved_resume_id=branch.id,
                    ),
                    ShareLink(user_id=user.id, resume_id=master.id, slug=uuid.uuid4().hex),
                ]
            )
            user_id, master_id, branch_id = user.id, master.id, branch.id
            session.commit()

            command.downgrade(cfg, "0013_notifications")
            assert "share_links" not in inspect(engine).get_table_names()
            command.upgrade(cfg, "head")
            session.expunge_all()
            branch = session.get_one(Resume, branch_id)
            assert branch.parent_resume_id == master_id
            assert (branch.parent_version, branch.tailored_for) == (3, "SRE")
            assert session.get_one(Resume, master_id).parent_resume_id is None

            session.delete(session.get_one(Resume, master_id))
            session.commit()
            session.refresh(branch)
            assert branch.parent_resume_id is None
            session.delete(session.get_one(User, user_id))
            session.commit()
    finally:
        engine.dispose()


def test_upgrade_downgrade_upgrade_sqlite(tmp_path: Path) -> None:
    _check(f"sqlite:///{(tmp_path / 'share.db').as_posix()}")


@pytest.mark.skipif(not os.environ.get("TEST_DATABASE_URL"), reason="TEST_DATABASE_URL is not set")
def test_upgrade_downgrade_upgrade_postgres() -> None:
    db_url = os.environ["TEST_DATABASE_URL"]
    _check(db_url)
    engine = create_db_engine(db_url)
    try:
        with engine.connect() as conn:
            diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
        names = ("'share_links'", "parent_resume_id", "parent_version", "tailored_for")
        assert not [item for item in map(str, diff) if any(name in item for name in names)]
    finally:
        engine.dispose()
