"""Tests for reversible Alembic migration 0004_resumes_and_templates."""

from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text

API_DIR = Path(__file__).resolve().parent.parent


def _alembic_config(db_url: str) -> Config:
    cfg = Config(str(API_DIR / "alembic.ini"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    return cfg


def test_resumes_and_templates_migration_upgrade_downgrade_upgrade(tmp_path: Path) -> None:
    db_file = tmp_path / "migration_check.db"
    db_url = f"sqlite:///{db_file.as_posix()}"
    cfg = _alembic_config(db_url)

    command.upgrade(cfg, "head")
    engine = create_engine(db_url)
    try:
        inspector = inspect(engine)
        tables = set(inspector.get_table_names())
        assert {"templates", "resumes", "resume_versions"}.issubset(tables)
        with engine.connect() as conn:
            count = conn.execute(text("SELECT COUNT(*) FROM templates")).scalar_one()
            assert count == 3

        command.downgrade(cfg, "0003_better_auth_schema")
        inspector = inspect(engine)
        tables_after_down = set(inspector.get_table_names())
        assert "resumes" not in tables_after_down
        assert "resume_versions" not in tables_after_down
        assert "templates" not in tables_after_down

        command.upgrade(cfg, "head")
        inspector = inspect(engine)
        assert {"templates", "resumes", "resume_versions"}.issubset(
            set(inspector.get_table_names())
        )
    finally:
        engine.dispose()
