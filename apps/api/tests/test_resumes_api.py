"""Integration tests for resume CRUD, immutable versions, and 409 optimistic concurrency."""

from __future__ import annotations

import uuid
from pathlib import Path

from fastapi.testclient import TestClient

from resumeai_api.core.auth import get_current_user
from resumeai_api.core.config import Settings
from resumeai_api.db.base import Base
from resumeai_api.main import create_app
from resumeai_api.models.template import Template
from resumeai_api.models.user import User


def _build_app(tmp_path: Path) -> tuple[TestClient, User, User]:
    db_file = tmp_path / "resumes_api.db"
    settings = Settings(environment="local", database_url=f"sqlite:///{db_file.as_posix()}")
    app = create_app(settings)
    Base.metadata.create_all(app.state.db_engine)

    user_a = User(id=uuid.uuid4(), email="alice@example.com", name="Alice")
    user_b = User(id=uuid.uuid4(), email="bob@example.com", name="Bob")
    default_tpl = Template(
        id=uuid.uuid4(),
        slug="clean-classic",
        name="Clean Classic",
        category="classic",
        is_default=True,
        layout_config={"columns": 1},
    )
    with app.state.session_factory() as session:
        session.add_all([user_a, user_b, default_tpl])
        session.commit()

    active_user = {"current": user_a}

    def _override_user() -> User:
        return active_user["current"]

    app.dependency_overrides[get_current_user] = _override_user
    client = TestClient(app)
    client._active_user = active_user  # type: ignore[attr-defined]
    return client, user_a, user_b


def test_list_templates(tmp_path: Path) -> None:
    client, _, _ = _build_app(tmp_path)
    resp = client.get("/v1/templates")
    assert resp.status_code == 200
    data = resp.json()
    assert len(data) == 1
    assert data[0]["slug"] == "clean-classic"


def test_resume_crud_versions_and_409_conflict(tmp_path: Path) -> None:
    client, user_a, user_b = _build_app(tmp_path)

    # Create blank resume -> v1
    create_resp = client.post(
        "/v1/resumes",
        json={"title": "Software Engineer", "start_blank": True},
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    resume_id = created["id"]
    assert created["version"] == 1
    assert created["source_type"] == "blank"

    # List resumes
    list_resp = client.get("/v1/resumes")
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 1

    # Save v1 -> v2 with stable bullet ID
    content_v2 = created["content"]
    content_v2["basics"]["name"] = "Alice Example"
    content_v2["work"] = [
        {
            "id": "role-1",
            "name": "Acme Corp",
            "position": "Senior Engineer",
            "highlights": [{"id": "bullet-1", "text": "Cut API latency by 40%."}],
        }
    ]
    save_resp = client.put(
        f"/v1/resumes/{resume_id}",
        json={"version": 1, "content": content_v2, "change_summary": "Added experience"},
    )
    assert save_resp.status_code == 200
    updated = save_resp.json()
    assert updated["version"] == 2
    assert updated["content"]["work"][0]["highlights"][0]["id"] == "bullet-1"

    # Stale save with version=1 MUST return 409 Conflict with current server state
    stale_content = dict(content_v2)
    stale_content["basics"] = {"name": "Stale Edit", "location": {}, "profiles": []}
    conflict_resp = client.put(
        f"/v1/resumes/{resume_id}",
        json={"version": 1, "content": stale_content},
    )
    assert conflict_resp.status_code == 409
    conflict = conflict_resp.json()
    assert conflict["expected_version"] == 1
    assert conflict["current_version"] == 2
    assert conflict["current_resume"]["content"]["basics"]["name"] == "Alice Example"

    # Versions endpoint preserves immutable v1 and v2 snapshots
    vers_resp = client.get(f"/v1/resumes/{resume_id}/versions")
    assert vers_resp.status_code == 200
    assert [v["version"] for v in vers_resp.json()] == [2, 1]

    v1_resp = client.get(f"/v1/resumes/{resume_id}/versions/1")
    assert v1_resp.status_code == 200
    assert v1_resp.json()["content"]["basics"]["name"] == ""

    # User isolation: Bob cannot access Alice's resume
    client._active_user["current"] = user_b  # type: ignore[attr-defined]
    assert client.get(f"/v1/resumes/{resume_id}").status_code == 404
    assert client.delete(f"/v1/resumes/{resume_id}").status_code == 404

    # Alice deletes her own resume (cascades versions)
    client._active_user["current"] = user_a  # type: ignore[attr-defined]
    assert client.delete(f"/v1/resumes/{resume_id}").status_code == 204
    assert client.get(f"/v1/resumes/{resume_id}").status_code == 404
