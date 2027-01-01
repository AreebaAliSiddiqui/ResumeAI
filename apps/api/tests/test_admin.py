"""Admin console: access, what it shows, and the audit log of every change."""

import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select

from resumeai_api.core.auth import get_current_user
from resumeai_api.models import (
    AbuseFlag,
    AiUsageDay,
    AuditEvent,
    Feedback,
    JobRecord,
    LlmCall,
    User,
)
from resumeai_api.services.account import delete_user_account
from test_resumes_api import _build_app

ANY_ID = str(uuid.uuid4())


def _session(client: TestClient) -> Any:
    app = client.app
    assert isinstance(app, FastAPI)
    return app.state.session_factory()


@pytest.fixture
def console(tmp_path: Path) -> tuple[TestClient, User, User]:
    """Alice is an admin, Bob is not. Alice is signed in."""
    client, alice, bob = _build_app(tmp_path)
    with _session(client) as session:
        session.get(User, alice.id).role = "admin"
        session.commit()
    alice.role, bob.role = "admin", "user"
    return client, alice, bob


def _routes(client: TestClient) -> list[tuple[str, str]]:
    app = client.app
    assert isinstance(app, FastAPI)
    return [
        (method.upper(), path.format(user_id=ANY_ID, flag_id=ANY_ID, feedback_id=ANY_ID, key="k"))
        for path, methods in app.openapi()["paths"].items()
        if path.startswith("/v1/admin")
        for method in methods
    ]


def _last_event(client: TestClient) -> dict[str, Any]:
    event: dict[str, Any] = client.get("/v1/admin/audit-events").json()["items"][0]
    return event


def _audit_total(client: TestClient) -> int:
    total: int = client.get("/v1/admin/audit-events").json()["total"]
    return total


def test_every_route_needs_the_admin_role(console: tuple[TestClient, User, User]) -> None:
    client, _, bob = console
    routes = _routes(client)
    assert len(routes) == 16
    client._active_user["current"] = bob  # type: ignore[attr-defined]
    for method, path in routes:
        assert client.request(method, path, json={}).status_code == 403, f"{method} {path}"

    app = client.app
    assert isinstance(app, FastAPI)
    app.dependency_overrides.pop(get_current_user)
    app.state.jwks_verifier = object()
    for method, path in routes:
        assert client.request(method, path, json={}).status_code == 401, f"{method} {path}"


def test_users_are_found_and_roles_change(console: tuple[TestClient, User, User]) -> None:
    client, alice, bob = console
    with _session(client) as session:
        today = datetime.now(UTC).date()
        session.add_all(
            [
                AiUsageDay(user_id=bob.id, day=today, runs=4),
                AiUsageDay(user_id=bob.id, day=today - timedelta(days=7), runs=9),
            ]
        )
        session.commit()
    page = client.get("/v1/admin/users?sort=usage").json()
    assert page["total"] == 2
    assert [(row["email"], row["ai_runs"]) for row in page["items"]] == [
        ("bob@example.com", 4),
        ("alice@example.com", 0),
    ]
    assert client.get("/v1/admin/users?limit=1&offset=1").json()["total"] == 2
    found = client.get("/v1/admin/users", params={"search": "BOB@"}).json()
    assert [row["name"] for row in found["items"]] == ["Bob"]
    # A wildcard is an ordinary character.
    assert client.get("/v1/admin/users", params={"search": "%"}).json()["total"] == 0

    url = f"/v1/admin/users/{bob.id}"
    assert client.patch(url, json={"role": "admin"}).json()["role"] == "admin"
    event = _last_event(client)
    assert event["action"] == "admin.user_role_changed"
    assert event["actor_email"] == "alice@example.com"
    assert event["resource_id"] == str(bob.id)
    assert event["metadata"] == {"before": "user", "after": "admin"}
    client.patch(url, json={"role": "admin"})
    assert _audit_total(client) == 1, "nothing changed, so there is nothing to log"

    assert client.patch(url, json={"role": "root"}).status_code == 422
    assert client.patch(f"/v1/admin/users/{ANY_ID}", json={"role": "user"}).status_code == 404
    own = client.patch(f"/v1/admin/users/{alice.id}", json={"role": "user"})
    assert own.status_code == 409


def test_usage_and_provider_health(console: tuple[TestClient, User, User]) -> None:
    client, alice, bob = console
    app = client.app
    assert isinstance(app, FastAPI)
    app.state.settings = app.state.settings.model_copy(
        update={"gemini_api_key": "x", "groq_api_key": "x", "llm_providers": "groq,gemini"}
    )
    now = datetime.now(UTC)

    def call(provider: str, status: str, latency: int, hours: int = 1) -> LlmCall:
        return LlmCall(
            user_id=bob.id,
            task="tailor",
            prompt_version="1",
            provider=provider,
            model="m",
            status=status,
            latency_ms=latency,
            input_tokens=10 if status == "ok" else None,
            output_tokens=5 if status == "ok" else None,
            created_at=now - timedelta(hours=hours),
        )

    with _session(client) as session:
        session.add_all(
            [
                AiUsageDay(user_id=alice.id, day=now.date(), runs=2),
                AiUsageDay(user_id=bob.id, day=now.date(), runs=3),
                AiUsageDay(user_id=bob.id, day=now.date() - timedelta(days=1), runs=1),
                AiUsageDay(user_id=bob.id, day=now.date() - timedelta(days=60), runs=8),
                *[call("gemini", "ok", latency * 100) for latency in range(1, 11)],
                call("gemini", "timeout", 60_000),
                call("gemini", "rate_limited", 5),
                call("openrouter", "timeout", 60_000),
                call("groq", "ok", 1, hours=25),
            ]
        )
        session.commit()

    usage = client.get("/v1/admin/usage?days=7").json()
    assert len(usage["days"]) == 7
    assert usage["days"][-1] == {"day": now.date().isoformat(), "runs": 5, "active_users": 2}
    assert (usage["ai_runs"], usage["ai_users"], usage["users"]) == (6, 2, 2)
    assert (usage["llm_calls"], usage["input_tokens"], usage["output_tokens"]) == (14, 110, 55)

    providers = client.get("/v1/admin/providers").json()["providers"]
    assert [(row["provider"], row["health"]) for row in providers] == [
        ("groq", "idle"),
        ("gemini", "degraded"),
        ("openrouter", "down"),
    ]
    gemini = providers[1]
    assert (gemini["calls"], gemini["failed_calls"]) == (12, 2)
    assert gemini["failures"] == {"timeout": 1, "rate_limited": 1}
    assert (gemini["latency_p50_ms"], gemini["latency_p95_ms"]) == (600, 1000)
    assert providers[2]["latency_p50_ms"] is None


def test_queue_shows_jobs_without_their_content(console: tuple[TestClient, User, User]) -> None:
    client, _, bob = console
    assert client.get("/v1/admin/queue").json()["oldest_waiting_at"] is None
    with _session(client) as session:
        session.add_all(
            [
                JobRecord(
                    user_id=bob.id,
                    job_type="quick_tailor",
                    status="queued",
                    payload={"resume": "SECRET"},
                ),
                JobRecord(
                    user_id=bob.id,
                    job_type="quick_tailor",
                    status="failed",
                    error_message="Timed out",
                    result={"text": "SECRET"},
                ),
            ]
        )
        session.commit()
    response = client.get("/v1/admin/queue?status=failed")
    assert "SECRET" not in response.text
    queue = response.json()
    assert queue["total"] == 1
    assert queue["items"][0]["error_message"] == "Timed out"
    assert queue["oldest_waiting_at"] is not None
    assert queue["counts"] == [
        {"job_type": "quick_tailor", "status": "failed", "count": 1},
        {"job_type": "quick_tailor", "status": "queued", "count": 1},
    ]


def test_abuse_flags(console: tuple[TestClient, User, User]) -> None:
    client, _, bob = console
    payload = {"user_id": str(bob.id), "detail": "Shares one account"}
    flag = client.post("/v1/admin/abuse-flags", json=payload)
    assert flag.status_code == 201
    assert flag.json()["user_email"] == "bob@example.com"
    assert _last_event(client)["action"] == "admin.abuse_flag_created"
    assert client.post("/v1/admin/abuse-flags", json=payload).status_code == 409
    assert _audit_total(client) == 1, "a refused change is not logged as done"
    assert client.get("/v1/admin/users?search=bob").json()["items"][0]["open_flags"] == 1

    url = f"/v1/admin/abuse-flags/{flag.json()['id']}"
    assert client.patch(url, json={"status": "dismissed"}).json()["status"] == "dismissed"
    assert _last_event(client)["metadata"] == {"before": "open", "after": "dismissed"}
    assert client.get("/v1/admin/abuse-flags?status=open").json()["total"] == 0
    assert client.get("/v1/admin/abuse-flags").json()["total"] == 1

    # Reopening is refused while another flag of the same kind is open.
    assert client.post("/v1/admin/abuse-flags", json=payload).status_code == 201
    assert client.patch(url, json={"status": "open"}).status_code == 409

    unknown = {"user_id": ANY_ID, "detail": "x"}
    assert client.post("/v1/admin/abuse-flags", json=unknown).status_code == 404
    missing = client.patch(f"/v1/admin/abuse-flags/{ANY_ID}", json={"status": "open"})
    assert missing.status_code == 404


def test_feature_flags_take_effect(console: tuple[TestClient, User, User]) -> None:
    client, _, _ = console
    url = "/v1/admin/feature-flags/new-editor"
    body = {"description": "The new editor", "enabled": True, "rollout_percentage": 100}
    assert client.put(url, json=body).status_code == 200
    assert _last_event(client)["action"] == "admin.feature_flag_created"
    assert client.get("/v1/feature-flags/new-editor").json()["enabled"] is True

    assert client.put(url, json={**body, "enabled": False}).json()["enabled"] is False
    event = _last_event(client)
    assert event["action"] == "admin.feature_flag_updated"
    assert event["metadata"]["before"]["enabled"] is True
    assert client.get("/v1/feature-flags/new-editor").json()["enabled"] is False
    assert [flag["key"] for flag in client.get("/v1/admin/feature-flags").json()] == ["new-editor"]

    assert client.delete(url).status_code == 204
    assert _last_event(client)["action"] == "admin.feature_flag_deleted"
    assert client.delete(url).status_code == 404
    assert client.put("/v1/admin/feature-flags/Bad Key", json=body).status_code == 422
    assert client.put(url, json={**body, "rollout_percentage": 101}).status_code == 422


def test_announcement_replaces_the_one_before(console: tuple[TestClient, User, User]) -> None:
    client, _, _ = console
    url = "/v1/admin/announcement"
    assert client.get("/v1/announcement").json() is None
    assert client.delete(url).status_code == 404
    client.put(url, json={"message": "First"})
    published = client.put(url, json={"message": " Maintenance at noon ", "tone": "warning"})
    assert published.status_code == 200
    assert client.get("/v1/announcement").json()["message"] == "Maintenance at noon"
    assert _last_event(client)["action"] == "admin.announcement_published"
    assert client.delete(url).status_code == 204
    assert _last_event(client)["action"] == "admin.announcement_removed"
    assert client.get("/v1/announcement").json() is None, "the first one does not come back"

    past = (datetime.now(UTC) - timedelta(minutes=1)).isoformat()
    assert client.put(url, json={"message": "Late", "ends_at": past}).status_code == 422


def test_feedback_reaches_the_console(console: tuple[TestClient, User, User]) -> None:
    client, alice, bob = console
    active = client._active_user  # type: ignore[attr-defined]
    active["current"] = bob
    body = {"category": "idea", "message": " Dark PDF ", "page": "/app/resumes"}
    assert client.post("/v1/feedback", json=body).status_code == 201
    assert client.post("/v1/feedback", json={**body, "message": "  "}).status_code == 422
    assert client.post("/v1/feedback", json={**body, "page": "/a?token=1"}).status_code == 422

    active["current"] = alice
    page = client.get("/v1/admin/feedback?status=new").json()
    assert page["total"] == 1
    item = page["items"][0]
    assert (item["user_email"], item["message"]) == ("bob@example.com", "Dark PDF")
    url = f"/v1/admin/feedback/{item['id']}"
    assert client.patch(url, json={"status": "closed"}).json()["status"] == "closed"
    assert _last_event(client)["action"] == "admin.feedback_updated"
    assert client.get("/v1/admin/feedback?status=new").json()["total"] == 0
    missing = client.patch(f"/v1/admin/feedback/{ANY_ID}", json={"status": "new"})
    assert missing.status_code == 404


def test_feedback_has_a_daily_limit(console: tuple[TestClient, User, User]) -> None:
    client, alice, bob = console
    with _session(client) as session:
        session.add_all(
            [Feedback(user_id=alice.id, category="bug", message="x") for _ in range(20)]
        )
        session.commit()
    body = {"category": "bug", "message": "One more"}
    assert client.post("/v1/feedback", json=body).status_code == 429
    client._active_user["current"] = bob  # type: ignore[attr-defined]
    assert client.post("/v1/feedback", json=body).status_code == 201


def test_audit_log_outlives_the_admin(console: tuple[TestClient, User, User]) -> None:
    client, alice, bob = console
    client.patch("/v1/account/me", json={"name": "Alice A"})
    client.put("/v1/admin/announcement", json={"message": "Hello"})
    assert _audit_total(client) == 1
    assert client.get("/v1/admin/audit-events?admin_only=false").json()["total"] == 2
    with _session(client) as session:
        session.add(AbuseFlag(user_id=alice.id, kind="manual"))
        session.commit()
        delete_user_account(session, alice.id)
        events = session.scalars(select(AuditEvent)).all()
        assert [(event.action, event.user_id) for event in events] == [
            ("admin.announcement_published", None)
        ]
        assert session.scalars(select(AbuseFlag)).all() == []
    bob.role = "admin"
    client._active_user["current"] = bob  # type: ignore[attr-defined]
    assert _last_event(client)["actor_email"] is None


def test_onboarding_is_saved_per_user(tmp_path: Path) -> None:
    client, _, bob = _build_app(tmp_path)
    fresh = {"tour_status": "not_started", "tour_step": 0, "dismissed_tips": []}
    assert client.get("/v1/onboarding").json() == fresh

    client.patch("/v1/onboarding", json={"tour_status": "paused", "tour_step": 3})
    client.patch("/v1/onboarding", json={"dismiss_tip": "resumes"})
    saved = client.patch("/v1/onboarding", json={"dismiss_tip": "resumes"}).json()
    assert saved == {"tour_status": "paused", "tour_step": 3, "dismissed_tips": ["resumes"]}
    assert client.get("/v1/onboarding").json() == saved
    assert client.patch("/v1/onboarding", json={"reset_tips": True}).json()["dismissed_tips"] == []
    for bad in ({"tour_step": -1}, {"tour_status": "done"}, {"dismiss_tip": "Not a tip"}):
        assert client.patch("/v1/onboarding", json=bad).status_code == 422

    client._active_user["current"] = bob  # type: ignore[attr-defined]
    assert client.get("/v1/onboarding").json() == fresh


def test_sample_resume_is_an_ordinary_resume(tmp_path: Path) -> None:
    client, _, bob = _build_app(tmp_path)
    created = client.post("/v1/onboarding/sample-resume")
    assert created.status_code == 201
    resume = created.json()
    assert resume["title"] == "Sample resume"
    assert resume["template_id"] is not None
    assert len(resume["content"]["work"]) == 2
    assert client.get(f"/v1/resumes/{resume['id']}").status_code == 200
    assert client.delete(f"/v1/resumes/{resume['id']}").status_code == 204
    client._active_user["current"] = bob  # type: ignore[attr-defined]
    assert client.get("/v1/resumes").json() == []
