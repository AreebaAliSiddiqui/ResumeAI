"""Values that pass validation but that PostgreSQL cannot save."""

import os
import uuid
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import DataError

from resumeai_api.core.auth import get_current_user
from resumeai_api.core.config import Settings
from resumeai_api.main import create_app
from resumeai_api.models.user import User
from test_resumes_api import _build_app


def test_a_refused_value_is_a_client_error(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    client, _, _ = _build_app(tmp_path)

    def refuse(*_: object, **__: object) -> None:
        raise DataError("INSERT", {"message": "private text"}, ValueError("private text"))

    monkeypatch.setattr("resumeai_api.services.onboarding.send_feedback", refuse)
    # Alembic turns existing loggers off in the migration tests, so the call is checked instead.
    logger = MagicMock()
    monkeypatch.setattr("resumeai_api.core.errors.logger", logger)
    response = client.post("/v1/feedback", json={"category": "bug", "message": "Hello"})
    log = str(logger.warning.call_args)
    assert response.status_code == 422
    assert "cannot be saved" in response.json()["detail"]
    assert "private text" not in response.text + log
    assert "ValueError" in log


@pytest.mark.skipif(not os.environ.get("TEST_DATABASE_URL"), reason="TEST_DATABASE_URL is not set")
def test_null_characters_on_postgres() -> None:
    settings = Settings(environment="local", database_url=os.environ["TEST_DATABASE_URL"])
    app = create_app(settings)
    user = User(id=uuid.uuid4(), email=f"{uuid.uuid4()}@example.com", name="Alice")
    with app.state.session_factory() as session:
        session.add(user)
        session.commit()
        session.refresh(user)
        session.expunge(user)
    app.dependency_overrides[get_current_user] = lambda: user
    client = TestClient(app)
    try:
        for path, body in (
            ("/v1/feedback", {"category": "bug", "message": "a\x00b"}),
            ("/v1/resumes", {"title": "a\x00b", "start_blank": True}),
        ):
            assert client.post(path, json=body).status_code == 422, path
        # The connection goes back to the pool in a usable state.
        assert client.post("/v1/resumes", json={"title": "b", "start_blank": True}).is_success
    finally:
        with app.state.session_factory() as session:
            session.delete(session.get(User, user.id))
            session.commit()
