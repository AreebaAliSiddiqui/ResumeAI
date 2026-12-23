"""Tests for feature flag helper and endpoint."""

import uuid
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient

from resumeai_api.core.config import Settings
from resumeai_api.db.session import create_db_engine, create_session_factory
from resumeai_api.main import create_app
from resumeai_api.models.feature_flag import FeatureFlag
from resumeai_api.services.feature_flags import is_enabled


def _migrated_db_url(tmp_path: Path) -> str:
    db_url = f"sqlite:///{(tmp_path / 'flags.db').as_posix()}"
    api_root = Path(__file__).resolve().parent.parent
    cfg = Config(str(api_root / "alembic.ini"))
    cfg.set_main_option("script_location", str(api_root / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(cfg, "head")
    return db_url


def test_is_enabled_respects_enabled_and_rollout_percentage(tmp_path: Path) -> None:
    db_url = _migrated_db_url(tmp_path)
    engine = create_db_engine(db_url)
    factory = create_session_factory(engine)
    user_id = uuid.uuid4()

    try:
        with factory() as session:
            session.add_all(
                [
                    FeatureFlag(key="disabled_flag", enabled=False, rollout_percentage=100),
                    FeatureFlag(key="full_flag", enabled=True, rollout_percentage=100),
                    FeatureFlag(key="zero_flag", enabled=True, rollout_percentage=0),
                    FeatureFlag(key="half_flag", enabled=True, rollout_percentage=50),
                ]
            )
            session.commit()

            assert is_enabled(session, "missing_flag", user_id) is False
            assert is_enabled(session, "disabled_flag", user_id) is False
            assert is_enabled(session, "full_flag", user_id) is True
            assert is_enabled(session, "zero_flag", user_id) is False
            assert is_enabled(session, "half_flag", None) is False
            # Deterministic for the same user
            first = is_enabled(session, "half_flag", user_id)
            assert is_enabled(session, "half_flag", user_id) is first

        client = TestClient(create_app(Settings(environment="local", database_url=db_url)))
        res = client.get("/v1/feature-flags/full_flag")
        assert res.status_code == 200
        assert res.json() == {"key": "full_flag", "enabled": True}
    finally:
        engine.dispose()
