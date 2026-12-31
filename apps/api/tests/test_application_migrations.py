"""Migration tests for 0012_applications and 0013_notifications, including Postgres with rows."""

import os
import uuid

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import inspect

from resumeai_api.db.base import Base
from resumeai_api.db.session import create_db_engine, create_session_factory
from resumeai_api.models import Application, Contact, JobPosting, Note, User
from test_tailor_run_migrations import _alembic_config

TABLES = {
    "applications",
    "contacts",
    "notes",
    "notifications",
    "notification_preferences",
    "reminder_deliveries",
}


@pytest.mark.skipif(not os.environ.get("TEST_DATABASE_URL"), reason="TEST_DATABASE_URL is not set")
def test_upgrade_downgrade_upgrade_postgres() -> None:
    db_url = os.environ["TEST_DATABASE_URL"]
    cfg = _alembic_config(db_url)
    command.upgrade(cfg, "head")
    engine = create_db_engine(db_url)
    try:
        with create_session_factory(engine)() as session:
            user = User(name="Tracker", email=f"{uuid.uuid4()}@example.com")
            session.add(user)
            session.flush()
            job = JobPosting(user_id=user.id, title="SRE", description="x", requirements=[])
            session.add(job)
            session.flush()
            item = Application(user_id=user.id, job_posting_id=job.id, job_title="SRE")
            session.add(item)
            session.flush()
            session.add_all(
                [
                    Contact(user_id=user.id, application_id=item.id, name="Jo"),
                    Note(user_id=user.id, application_id=item.id, body="Hi"),
                ]
            )
            session.commit()
            session.delete(job)
            session.commit()
            session.refresh(item)
            assert item.job_posting_id is None
            # An open transaction would block the migration.
            session.commit()

            command.downgrade(cfg, "0011_letters")
            assert not TABLES & set(inspect(engine).get_table_names())
            command.upgrade(cfg, "head")
            session.expunge_all()
            session.delete(session.get_one(User, user.id))
            session.commit()
        with engine.connect() as conn:
            diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
        assert not [item for item in map(str, diff) if any(f"'{t}'" in item for t in TABLES)]
    finally:
        engine.dispose()
