"""Notification centre, preferences and one-click unsubscribe."""

from __future__ import annotations

import uuid
from pathlib import Path
from typing import Any

import pytest

from resumeai_api.core.auth import get_jwks_verifier
from resumeai_api.core.csrf import CSRF_COOKIE_NAME, CSRF_HEADER_NAME, SESSION_COOKIE_NAMES
from resumeai_api.models import Notification, NotificationPreferences
from resumeai_api.services.account import delete_user_account
from resumeai_api.services.unsubscribe import create_unsubscribe_token, read_unsubscribe_token
from test_resumes_api import _build_app

URL = "/v1/notifications"
SECRET = "x" * 40
TYPE = "follow_up_reminder"
FORM = {"List-Unsubscribe": "One-Click"}


class _App:
    def __init__(self, tmp_path: Path) -> None:
        self.client, self.alice, self.bob = _build_app(tmp_path)
        state = self.client.app.state  # type: ignore[attr-defined]
        state.settings.auth_secret = SECRET
        self.session = state.session_factory

    def notify(self, title: str) -> None:
        with self.session() as session:
            session.add(Notification(user_id=self.alice.id, type=TYPE, title=title))
            session.commit()

    def preferences(self) -> dict[str, Any]:
        return dict(self.client.get(f"{URL}/preferences").json())

    def token(self) -> str:
        return create_unsubscribe_token(SECRET, self.alice.id, TYPE)


@pytest.fixture
def app(tmp_path: Path) -> _App:
    return _App(tmp_path)


def test_read_and_unread(app: _App) -> None:
    assert app.client.get(URL).json() == {"unread_count": 0, "items": []}
    app.notify("First")
    app.notify("Second")
    listed = app.client.get(URL).json()
    assert (listed["unread_count"], [i["title"] for i in listed["items"]]) == (
        2,
        ["Second", "First"],
    )
    url = f"{URL}/{listed['items'][0]['id']}"
    assert app.client.patch(url, json={"read": True}).json()["read"] is True
    assert app.client.get(URL).json()["unread_count"] == 1
    assert app.client.patch(url, json={"read": False}).json()["read"] is False
    assert app.client.post(f"{URL}/read-all").json()["unread_count"] == 0


def test_other_users_cannot_reach_notifications_or_preferences(app: _App) -> None:
    app.notify("Private")
    item = app.client.get(URL).json()["items"][0]
    app.client.patch(f"{URL}/preferences", json={"follow_up_email": False})
    app.client._active_user["current"] = app.bob  # type: ignore[attr-defined]
    assert app.client.get(URL).json()["items"] == []
    assert app.client.patch(f"{URL}/{item['id']}", json={"read": True}).status_code == 404
    app.client.post(f"{URL}/read-all")
    assert app.preferences()["follow_up_email"] is True
    app.client._active_user["current"] = app.alice  # type: ignore[attr-defined]
    assert app.client.get(URL).json()["unread_count"] == 1


def test_signed_out_requests_are_refused(app: _App) -> None:
    app.client.app.dependency_overrides.clear()  # type: ignore[attr-defined]
    # No token is sent, so the verifier is never used, but it has to be configured.
    app.client.app.dependency_overrides[get_jwks_verifier] = lambda: None  # type: ignore[attr-defined]
    for path in (URL, f"{URL}/preferences"):
        assert app.client.get(path).status_code == 401


def test_preferences_change_only_what_is_sent(app: _App) -> None:
    assert app.preferences() == {
        "time_zone": None,
        "follow_up_email": True,
        "follow_up_in_app": True,
    }
    app.client.patch(f"{URL}/preferences", json={"time_zone": "Asia/Karachi"})
    app.client.patch(f"{URL}/preferences", json={"follow_up_in_app": False})
    # An older name that some browsers still report.
    app.client.patch(f"{URL}/preferences", json={"time_zone": "Asia/Calcutta"})
    assert app.preferences() == {
        "time_zone": "Asia/Calcutta",
        "follow_up_email": True,
        "follow_up_in_app": False,
    }
    for bad in ("Nowhere/City", "", "../UTC"):
        body = {"time_zone": bad}
        assert app.client.patch(f"{URL}/preferences", json=body).status_code == 422


def test_unsubscribe_without_signing_in(app: _App) -> None:
    app.client.patch(f"{URL}/preferences", json={"time_zone": "Asia/Karachi"})
    overrides = app.client.app.dependency_overrides  # type: ignore[attr-defined]
    saved = dict(overrides)
    overrides.clear()
    # Exactly what a mail client sends for RFC 8058.
    resp = app.client.post(f"{URL}/unsubscribe", params={"token": app.token()}, data=FORM)
    assert (resp.status_code, resp.json()) == (200, {"email_type": TYPE})
    again = app.client.post(f"{URL}/unsubscribe", params={"token": app.token()})
    assert again.status_code == 200
    overrides.update(saved)
    assert app.preferences() == {
        "time_zone": "Asia/Karachi",
        "follow_up_email": False,
        "follow_up_in_app": True,
    }


def test_opening_the_link_changes_nothing(app: _App) -> None:
    token = app.token()
    resp = app.client.get(f"{URL}/unsubscribe", params={"token": token}, follow_redirects=False)
    assert resp.status_code == 303
    assert resp.headers["location"] == f"/unsubscribe?token={token}"
    app.client.head(f"{URL}/unsubscribe", params={"token": token}, follow_redirects=False)
    assert app.preferences()["follow_up_email"] is True


def test_forged_tokens_are_refused(app: _App) -> None:
    user, kind, signature = app.token().split(".")
    other = create_unsubscribe_token(SECRET, app.bob.id, TYPE).split(".")[0]
    unknown_type = create_unsubscribe_token(SECRET, app.alice.id, "password_reset")
    forged = [
        "",
        "a.b.c",
        "\u0645.b.c",
        f"{user}.{kind}",
        f"{other}.{kind}.{signature}",
        f"{user}.{kind}.{signature[:-2]}xx",
        create_unsubscribe_token("another secret", app.alice.id, TYPE),
        unknown_type,
    ]
    for token in forged:
        resp = app.client.post(f"{URL}/unsubscribe", params={"token": token}, data=FORM)
        assert resp.status_code == 400, token
    assert app.client.post(f"{URL}/unsubscribe", data={"token": app.token()}).status_code == 422
    app.client.app.state.settings.auth_secret = None  # type: ignore[attr-defined]
    resp = app.client.post(f"{URL}/unsubscribe", params={"token": app.token()})
    assert resp.status_code == 400
    assert app.preferences()["follow_up_email"] is True


def test_csrf_protection_still_covers_requests_with_a_session(app: _App) -> None:
    app.client.cookies.set(SESSION_COOKIE_NAMES[0], "session")
    params = {"token": app.token()}
    assert app.client.post(f"{URL}/unsubscribe", params=params).status_code == 403
    app.client.cookies.set(CSRF_COOKIE_NAME, "csrf")
    headers = {CSRF_HEADER_NAME: "csrf"}
    resp = app.client.post(f"{URL}/unsubscribe", params=params, headers=headers)
    assert resp.status_code == 200


def test_unsubscribe_after_the_account_is_deleted(app: _App) -> None:
    app.notify("x")
    app.client.patch(f"{URL}/preferences", json={"time_zone": "UTC"})
    with app.session() as session:
        delete_user_account(session, app.alice.id)
        assert session.query(Notification).count() == 0
        assert session.query(NotificationPreferences).count() == 0
    resp = app.client.post(f"{URL}/unsubscribe", params={"token": app.token()})
    assert resp.status_code == 200


def test_token_format_matches_the_worker() -> None:
    # The same values are in apps/worker/tests/test_worker_reminders.py.
    user_id = uuid.UUID("12345678-1234-5678-1234-567812345678")
    expected = ".".join(
        ("EjRWeBI0VngSNFZ4EjRWeA", TYPE, "NT2_DsLqvJfJnaKymsqQYF3tecUP2FEC6TyZEPz6HPI")
    )
    assert create_unsubscribe_token(SECRET, user_id, TYPE) == expected
    assert read_unsubscribe_token(SECRET, expected) == (user_id, TYPE)
