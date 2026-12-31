"""Application tracker: moves, history, isolation, conflicts and statistics."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy.orm.exc import StaleDataError

from resumeai_api.core.auth import get_jwks_verifier
from resumeai_api.models import Application, Contact, JobPosting, Letter, Note, TailorRun, User
from resumeai_api.services import applications
from resumeai_api.services.account import delete_user_account
from test_resumes_api import _build_app

URL = "/v1/applications"


class _App:
    def __init__(self, tmp_path: Path) -> None:
        self.client, self.alice, self.bob = _build_app(tmp_path)
        self.session = self.client.app.state.session_factory  # type: ignore[attr-defined]
        self.job_id = self.add_job()

    def add_job(self, title: str = "SRE") -> str:
        with self.session() as session:
            job = JobPosting(
                user_id=self.alice.id, title=title, company="Fabrikam", description="x"
            )
            session.add(job)
            session.commit()
            return str(job.id)

    def act_as(self, user: User) -> None:
        self.client._active_user["current"] = user  # type: ignore[attr-defined]

    def write_letter(self, body: str) -> None:
        with self.session() as session:
            letter = session.query(Letter).one_or_none() or Letter(
                user_id=self.alice.id,
                job_posting_id=uuid.UUID(self.job_id),
                kind="cover_letter",
                tone="friendly",
                length="short",
                check_status="passed",
                check_flags=[],
                check_hash="x",
            )
            letter.body = body
            session.add(letter)
            session.commit()

    def add_resume(self, title: str = "CV") -> tuple[str, str]:
        resume = self.client.post("/v1/resumes", json={"title": title, "start_blank": True}).json()
        versions = self.client.get(f"/v1/resumes/{resume['id']}/versions").json()
        return resume["id"], versions[0]["id"]

    def create(self, status: str = "saved", job_id: str | None = None) -> dict[str, Any]:
        body = {"job_posting_id": job_id or self.job_id, "status": status}
        resp = self.client.post(URL, json=body)
        assert resp.status_code == 201, resp.text
        return dict(resp.json())

    def patch(self, item: dict[str, Any], code: int = 200, **change: Any) -> dict[str, Any]:
        body = {"revision": item["revision"], **change}
        resp = self.client.patch(f"{URL}/{item['id']}", json=body)
        assert resp.status_code == code, resp.text
        return dict(resp.json())

    def get(self, item: dict[str, Any]) -> dict[str, Any]:
        return dict(self.client.get(f"{URL}/{item['id']}").json())


@pytest.fixture
def app(tmp_path: Path) -> _App:
    return _App(tmp_path)


def test_create_list_edit_and_delete(app: _App) -> None:
    item = app.create()
    assert (item["status"], item["job_title"], item["revision"]) == ("saved", "SRE", 1)
    assert item["applied_at"] is None

    tomorrow = (datetime.now(UTC) + timedelta(days=1)).date().isoformat()
    edited = app.patch(
        item,
        follow_up_on=tomorrow,
        salary_min=50_000,
        salary_max=60_000,
        salary_currency="EUR",
        salary_period="year",
    )
    assert (edited["follow_up_on"], edited["salary_max"]) == (tomorrow, 60_000)
    assert edited["revision"] == 2
    listed = app.client.get(URL).json()
    assert [(row["id"], row["salary_currency"]) for row in listed] == [(item["id"], "EUR")]

    assert app.client.delete(f"{URL}/{item['id']}").status_code == 204
    assert app.client.get(f"{URL}/{item['id']}").status_code == 404
    assert app.client.get(URL).json() == []


def test_one_application_per_job(app: _App) -> None:
    app.create()
    resp = app.client.post(URL, json={"job_posting_id": app.job_id})
    assert resp.status_code == 409
    assert len(app.client.get(URL).json()) == 1


@pytest.mark.parametrize(
    ("moves", "applied", "responded"),
    [
        (["applied"], True, False),
        (["applied", "interview"], True, True),
        (["applied", "rejected"], True, True),
        (["interview"], True, True),
        (["offer"], True, True),
        (["rejected"], False, False),
        (["rejected", "applied"], True, False),
        (["applied", "saved"], True, False),
        (["interview", "applied", "saved"], True, True),
    ],
)
def test_moves_record_history(app: _App, moves: list[str], applied: bool, responded: bool) -> None:
    item = app.create()
    for status in moves:
        item = app.patch(item, status=status)
    assert item["status"] == moves[-1]
    assert (item["applied_at"] is not None, item["responded_at"] is not None) == (
        applied,
        responded,
    )


def test_later_moves_keep_the_first_dates(app: _App) -> None:
    item = app.create("applied")
    first = app.patch(item, status="interview")
    last = first
    for status in ("applied", "saved", "applied", "offer"):
        last = app.patch(last, status=status)
    assert last["applied_at"] == item["applied_at"]
    assert last["responded_at"] == first["responded_at"]


def test_letter_is_kept_as_it_was_when_applying(app: _App) -> None:
    app.write_letter("Dear <strong>team</strong>,\nHello & bye")
    item = app.create()
    assert item["letter"]["source"] == "current"
    item = app.patch(item, status="applied")
    app.write_letter("Rewritten")
    item = app.patch(app.get(item), status="interview")
    assert item["letter"]["source"] == "snapshot"
    assert item["letter"]["text"].splitlines()[0] == "Dear team,"
    assert "Rewritten" not in item["letter"]["text"]


def test_clearing_the_applied_date_undoes_a_mistaken_move(app: _App) -> None:
    app.write_letter("First")
    item = app.patch(app.create(), status="interview")
    refused = app.patch(item, code=422, applied_at=None)
    assert "Saved" in refused["detail"]
    assert app.get(item)["applied_at"] == item["applied_at"]

    item = app.patch(item, status="saved", applied_at=None)
    assert (item["applied_at"], item["responded_at"]) == (None, None)
    app.write_letter("Second")
    assert app.get(item)["letter"] == {"text": "Second", "source": "current"}
    assert app.client.get(f"{URL}/stats").json()["applied"] == 0

    item = app.patch(item, status="applied")
    assert item["letter"] == {"text": "Second", "source": "snapshot"}


def test_dates_are_validated(app: _App) -> None:
    item = app.create("applied")
    now = datetime.now(UTC)
    app.patch(item, code=422, applied_at=(now + timedelta(days=3)).isoformat())
    app.patch(item, code=422, applied_at="2026-01-01T10:00:00")
    app.patch(item, code=422, responded_at=(now - timedelta(days=9)).isoformat())
    app.patch(item, code=422, follow_up_on=(now - timedelta(days=5)).date().isoformat())
    moved = app.patch(item, applied_at="2026-01-05T23:30:00-05:00")
    assert datetime.fromisoformat(moved["applied_at"]) == datetime(2026, 1, 6, 4, 30, tzinfo=UTC)
    app.patch(moved, code=422, status="interview", responded_at="2025-01-01T00:00:00Z")
    saved = app.patch(moved, status="saved", applied_at=None)
    app.patch(saved, code=422, responded_at=now.isoformat())


@pytest.mark.parametrize("status", ["interview", "offer", "rejected"])
def test_applied_date_later_today_does_not_block_a_move(app: _App, status: str) -> None:
    later = datetime.now(UTC) + timedelta(hours=3)
    item = app.patch(app.create("applied"), applied_at=later.isoformat())
    item = app.patch(item, status=status)
    assert item["responded_at"] == item["applied_at"]


def test_applied_date_can_be_added_after_a_rejection(app: _App) -> None:
    item = app.patch(app.create(), status="rejected")
    assert (item["applied_at"], item["responded_at"]) == (None, None)
    applied = datetime.now(UTC) - timedelta(days=9)
    both: dict[str, Any] = {"applied_at": applied.isoformat()}
    app.patch(item, code=422, **both, responded_at=None)
    item = app.patch(item, **both)
    assert datetime.fromisoformat(item["applied_at"]) == applied
    assert datetime.now(UTC) - datetime.fromisoformat(item["responded_at"]) < timedelta(minutes=1)

    # A date that the user chose is kept.
    other = app.patch(app.create(job_id=app.add_job("Dev")), status="rejected")
    answered = applied + timedelta(days=2)
    other = app.patch(other, **both, responded_at=answered.isoformat())
    assert datetime.fromisoformat(other["responded_at"]) == answered


@pytest.mark.parametrize(
    "change",
    [
        {"status": "hired"},
        {"salary_min": -1},
        {"salary_min": 5, "salary_max": 4},
        {"salary_max": 2_000_000_000},
        {"salary_currency": "euro"},
        {"salary_period": "week"},
    ],
)
def test_bad_values_are_refused(app: _App, change: dict[str, Any]) -> None:
    app.patch(app.create(), code=422, **change)


def test_stale_change_is_a_conflict(app: _App) -> None:
    item = app.create()
    app.patch(item, status="applied")
    app.patch(item, code=409, status="offer")
    assert app.get(item)["status"] == "applied"


def test_simultaneous_change_is_a_conflict(app: _App) -> None:
    item = app.create()
    with app.session() as first, app.session() as second:
        record = first.get(Application, uuid.UUID(item["id"]))
        record.status = "applied"
        other = second.get(Application, uuid.UUID(item["id"]))
        other.status = "offer"
        first.commit()
        with pytest.raises(StaleDataError):
            second.commit()


def test_deleting_the_job_keeps_the_application(app: _App) -> None:
    item = app.create("applied")
    with app.session() as session:
        session.get(JobPosting, uuid.UUID(app.job_id)).title = "Renamed"
        session.commit()
    assert app.get(item)["job_title"] == "Renamed"
    assert app.client.delete(f"/v1/jobs/{app.job_id}").status_code == 204
    kept = app.get(item)
    assert (kept["job_posting_id"], kept["job_title"]) == (None, "Renamed")
    assert kept["job_company"] == "Fabrikam"
    assert app.client.get(f"{URL}/stats").json()["applied"] == 1
    assert app.patch(kept, status="offer")["status"] == "offer"


def test_resume_version_stays_named_after_the_resume_is_deleted(app: _App) -> None:
    resume_id, version_id = app.add_resume("CV for Fabrikam")
    item = app.patch(app.create(), resume_version_id=version_id)
    expected = {"resume_id": resume_id, "version_id": version_id}
    assert item["resume"] == {**expected, "title": "CV for Fabrikam", "version": 1}
    app.client.delete(f"/v1/resumes/{resume_id}")
    gone = app.get(item)
    assert gone["resume"]["title"] == "CV for Fabrikam"
    assert (gone["resume"]["resume_id"], gone["resume"]["version_id"]) == (None, None)
    app.patch(app.create(job_id=app.add_job()), code=404, resume_version_id=version_id)
    assert app.patch(gone, resume_version_id=None)["resume"] is None


def test_tailored_resume_is_linked_from_the_start(app: _App) -> None:
    resume_id, version_id = app.add_resume()
    with app.session() as session:
        session.add(
            TailorRun(
                user_id=app.alice.id,
                resume_id=uuid.UUID(resume_id),
                job_posting_id=uuid.UUID(app.job_id),
                resume_snapshot={},
                saved_resume_id=uuid.UUID(resume_id),
            )
        )
        session.commit()
    assert app.create()["resume"]["version_id"] == version_id


def test_contacts_and_notes(app: _App) -> None:
    url = f"{URL}/{app.create()['id']}"
    contact = app.client.post(
        f"{url}/contacts", json={"name": " \u0645\u0631\u064a\u0645 \U0001f600\x00 ", "email": " "}
    ).json()
    assert (contact["name"], contact["email"]) == ("\u0645\u0631\u064a\u0645 \U0001f600", None)
    body = {"name": "Jo", "email": "jo@example.com", "url": "https://example.com/jo"}
    edited = app.client.put(f"{URL}/contacts/{contact['id']}", json=body).json()
    assert (edited["name"], edited["url"]) == ("Jo", "https://example.com/jo")
    for bad in ({"name": " "}, {"name": "A", "url": "javascript:alert(1)"}, {"name": "x" * 256}):
        assert app.client.post(f"{url}/contacts", json=bad).status_code == 422
    assert app.client.post(f"{url}/contacts", json={"name": "A", "email": "a"}).status_code == 422

    note = app.client.post(f"{url}/notes", json={"body": "Call\nback"}).json()
    app.client.put(f"{URL}/notes/{note['id']}", json={"body": "Done"})
    assert app.client.post(f"{url}/notes", json={"body": "x" * 10_001}).status_code == 422
    detail = app.client.get(url).json()
    assert [c["name"] for c in detail["contacts"]] == ["Jo"]
    assert [n["body"] for n in detail["notes"]] == ["Done"]

    assert app.client.delete(f"{URL}/contacts/{contact['id']}").status_code == 204
    assert app.client.delete(f"{URL}/notes/{note['id']}").status_code == 204
    assert app.client.delete(f"{URL}/notes/{note['id']}").status_code == 404


def test_limits(app: _App, monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("MAX_APPLICATIONS", "MAX_CONTACTS", "MAX_NOTES"):
        monkeypatch.setattr(applications, name, 1)
    url = f"{URL}/{app.create()['id']}"
    other = app.client.post(URL, json={"job_posting_id": app.add_job()})
    assert other.status_code == 409
    for path, body in (("contacts", {"name": "A"}), ("notes", {"body": "A"})):
        assert app.client.post(f"{url}/{path}", json=body).status_code == 201
        assert app.client.post(f"{url}/{path}", json=body).status_code == 409


def test_other_users_cannot_reach_anything(app: _App) -> None:
    item = app.create("applied")
    url = f"{URL}/{item['id']}"
    contact = app.client.post(f"{url}/contacts", json={"name": "A"}).json()
    note = app.client.post(f"{url}/notes", json={"body": "A"}).json()
    _, version_id = app.add_resume()
    app.act_as(app.bob)
    calls: list[tuple[str, str, dict[str, Any] | None]] = [
        ("GET", url, None),
        ("PATCH", url, {"revision": 1, "status": "offer"}),
        ("DELETE", url, None),
        ("POST", f"{url}/contacts", {"name": "B"}),
        ("POST", f"{url}/notes", {"body": "B"}),
        ("PUT", f"{URL}/contacts/{contact['id']}", {"name": "B"}),
        ("DELETE", f"{URL}/contacts/{contact['id']}", None),
        ("PUT", f"{URL}/notes/{note['id']}", {"body": "B"}),
        ("DELETE", f"{URL}/notes/{note['id']}", None),
        ("POST", URL, {"job_posting_id": app.job_id}),
    ]
    for method, path, body in calls:
        assert app.client.request(method, path, json=body).status_code == 404, (method, path)
    assert app.client.get(URL).json() == []
    assert app.client.get(f"{URL}/stats").json()["applied"] == 0

    with app.session() as session:
        job = JobPosting(user_id=app.bob.id, title="Bob's", description="x")
        session.add(job)
        session.commit()
        bobs = app.create(job_id=str(job.id))
    app.patch(bobs, code=404, resume_version_id=version_id)

    app.act_as(app.alice)
    detail = app.get(item)
    assert (detail["status"], detail["contacts"][0]["name"]) == ("applied", "A")
    assert detail["notes"][0]["body"] == "A"


def test_signed_out_requests_are_refused(app: _App) -> None:
    app.client.app.dependency_overrides.clear()  # type: ignore[attr-defined]
    # No token is sent, so the verifier is never used, but it has to be configured.
    app.client.app.dependency_overrides[get_jwks_verifier] = lambda: None  # type: ignore[attr-defined]
    assert app.client.get(URL).status_code == 401
    assert app.client.get(f"{URL}/stats").status_code == 401


def test_account_deletion_removes_the_tracker(app: _App) -> None:
    url = f"{URL}/{app.create()['id']}"
    app.client.post(f"{url}/contacts", json={"name": "A"})
    app.client.post(f"{url}/notes", json={"body": "A"})
    with app.session() as session:
        delete_user_account(session, app.alice.id)
        for model in (Application, Contact, Note):
            assert session.query(model).count() == 0


def test_response_rate_counts_every_application_ever_sent(app: _App) -> None:
    empty = app.client.get(f"{URL}/stats").json()
    assert (empty["applied"], empty["response_rate"], len(empty["weeks"])) == (0, None, 12)
    for path in (["applied"], ["applied", "rejected"], ["interview", "saved"], ["rejected"], []):
        item = app.create(job_id=app.add_job())
        for status in path:
            item = app.patch(item, status=status)
    stats = app.client.get(f"{URL}/stats", params={"time_zone": "Asia/Karachi"}).json()
    assert (stats["applied"], stats["responded"]) == (3, 2)
    assert stats["response_rate"] == pytest.approx(2 / 3)
    assert (stats["weeks"][-1]["applied"], stats["weeks"][-1]["responded"]) == (3, 2)


@pytest.mark.parametrize("name", ["Mars/Base", "../etc/passwd", "", "x" * 65])
def test_unknown_time_zone_is_refused(app: _App, name: str) -> None:
    assert app.client.get(f"{URL}/stats", params={"time_zone": name}).status_code == 422


def test_weeks_follow_the_users_time_zone(app: _App) -> None:
    item = app.create("applied")
    # Monday 02:00 in UTC is still Sunday, and so the week before, in New York.
    app.patch(item, applied_at="2026-06-15T02:00:00Z")
    now = datetime(2026, 6, 17, tzinfo=UTC)
    counts = {}
    for name in ("UTC", "America/New_York"):
        with app.session() as session:
            stats = applications.get_stats(session, app.alice.id, ZoneInfo(name), now=now)
        counts[name] = [week.applied for week in stats.weeks[-2:]]
        assert stats.weeks[-1].week_start.isoformat() == "2026-06-15"
    assert counts == {"UTC": [0, 1], "America/New_York": [1, 0]}
