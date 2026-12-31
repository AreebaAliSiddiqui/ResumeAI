"""Share links: options, passwords, rate limits, views, downloads and isolation."""

from __future__ import annotations

import json
import time
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from resumeai_api.models import FileRecord, JobRecord, Resume, ShareLink
from resumeai_api.rendering.render import readable_accent
from resumeai_api.services import share_access, share_links
from resumeai_api.services.share_links import ATTEMPTS_PER_VISITOR, MAX_LINKS_PER_RESUME
from test_resumes_api import _build_app

PUBLIC = "/v1/public/shares"
FIXTURE = Path(__file__).resolve().parents[3] / "e2e" / "fixtures" / "shared-resume.json"
PASSWORD = "correct horse"


class _Storage:
    def create_presigned_download_url(
        self, object_key: str, filename: str, expires_in: int = 3600
    ) -> str:
        return f"https://storage.test/{object_key}"

    def read_object(self, object_key: str, max_bytes: int) -> bytes:
        return b"%PDF-test"


class _App:
    def __init__(self, tmp_path: Path) -> None:
        self.client, self.alice, self.bob = _build_app(tmp_path)
        self.client.app.state.storage_service = _Storage()  # type: ignore[attr-defined]
        self.session = self.client.app.state.session_factory  # type: ignore[attr-defined]
        content = json.loads(FIXTURE.read_text(encoding="utf-8"))["content"]
        body = {"title": "Private note: for Fabrikam", "content": content}
        self.resume_id = self.client.post("/v1/resumes", json=body).json()["id"]
        self.url = f"/v1/resumes/{self.resume_id}/share-links"

    def share(self, code: int = 201, **options: Any) -> dict[str, Any]:
        resp = self.client.post(self.url, json=options)
        assert resp.status_code == code, resp.text
        return dict(resp.json())

    def open(self, slug: str, token: str | None = None, *, count: bool = False) -> Any:
        return self.client.get(
            f"{PUBLIC}/{slug}",
            params={"count_view": count},
            headers={"X-Share-Token": token} if token else {},
        )

    def unlock(self, slug: str, password: str) -> Any:
        return self.client.post(f"{PUBLIC}/{slug}/unlock", json={"password": password})

    def finish_pdf(self, status: str = "done") -> None:
        """Record what the worker would save."""
        with self.session() as session:
            job = session.query(JobRecord).one()
            job.status, job.result = status, {"page_count": 1}
            session.add(
                FileRecord(
                    user_id=self.alice.id,
                    object_key=job.payload["object_key"],
                    original_filename="cv.pdf",
                    content_type="application/pdf",
                    size_bytes=1,
                    purpose="resume_export",
                )
            )
            session.commit()


@pytest.fixture
def app(tmp_path: Path) -> _App:
    return _App(tmp_path)


def test_open_link_shows_the_latest_resume_without_private_details(app: _App) -> None:
    link = app.share()
    assert link["allow_indexing"] is False
    assert link["expires_at"] is None
    assert len(link["slug"]) >= 22
    resp = app.open(link["slug"])
    assert resp.status_code == 200
    assert resp.headers["cache-control"] == "private, no-store"
    assert "Fabrikam" not in resp.text
    resume = resp.json()["resume"]
    assert resume["name"] == "Zoë Fernández"
    assert "<script" not in resume["html"]
    assert ".shared-resume{" in resume["css"]

    current = app.client.get(f"/v1/resumes/{app.resume_id}").json()
    current["content"]["basics"]["name"] = "New Name"
    app.client.put(
        f"/v1/resumes/{app.resume_id}", json={"version": 1, "content": current["content"]}
    )
    assert app.open(link["slug"]).json()["resume"]["name"] == "New Name"


def test_e2e_fixture_matches_the_real_page(app: _App) -> None:
    """The browser tests check the accessibility of this exact page."""
    shared = app.open(app.share()["slug"]).json()["resume"]
    assert json.loads(FIXTURE.read_text(encoding="utf-8"))["resume"] == shared


def test_revoked_expired_deleted_and_unknown_links_are_404(app: _App) -> None:
    revoked, expired, open_link = app.share(), app.share(), app.share()
    assert app.client.delete(f"/v1/share-links/{revoked['id']}").status_code == 204
    assert app.client.delete(f"/v1/share-links/{revoked['id']}").status_code == 404
    with app.session() as session:
        row = session.get(ShareLink, uuid.UUID(expired["id"]))
        row.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        session.commit()
    app.finish_pdf()
    details = set()
    for slug in (revoked["slug"], expired["slug"], "unknown", "%F0%9F%9A%80"):
        for resp in (
            app.open(slug),
            app.client.get(f"{PUBLIC}/{slug}/pdf"),
            app.unlock(slug, "x"),
        ):
            assert resp.status_code == 404
            details.add(resp.json()["detail"])
    assert len(details) == 1
    listed = {link["id"]: link["is_expired"] for link in app.client.get(app.url).json()}
    assert listed == {expired["id"]: True, open_link["id"]: False}

    app.client.delete(f"/v1/resumes/{app.resume_id}")
    assert app.open(open_link["slug"]).status_code == 404


def test_password_protects_the_page_and_the_pdf(app: _App) -> None:
    link = app.share(password=PASSWORD)
    slug = link["slug"]
    assert link["has_password"] is True
    app.finish_pdf()
    assert app.open(slug, count=True).json() == {"locked": True, "resume": None}
    assert app.client.get(f"{PUBLIC}/{slug}/pdf").status_code == 403
    assert app.unlock(slug, "wrong").status_code == 403

    token = app.unlock(slug, PASSWORD).json()["token"]
    assert app.open(slug, token).json()["locked"] is False
    pdf = app.client.get(f"{PUBLIC}/{slug}/pdf", headers={"X-Share-Token": token})
    assert pdf.status_code == 200
    # The token of one link does not open another one.
    other = app.share(password=PASSWORD)
    assert app.open(other["slug"], token).json()["locked"] is True
    for forged in ("", "x", "9999999999.abc", f"{token}0", f"9{token}", "²." + "0" * 64):
        header = {b"X-Share-Token": forged.encode()}
        assert app.client.get(f"{PUBLIC}/{slug}", headers=header).json()["locked"] is True
    # A locked page does not count as a view.
    assert {row["view_count"] for row in app.client.get(app.url).json()} == {0}
    assert app.unlock(app.share()["slug"], "x").status_code == 409


def test_access_tokens_expire(monkeypatch: pytest.MonkeyPatch) -> None:
    link_id, password_hash = uuid.uuid4(), share_access.hash_password(PASSWORD)
    token = share_access.create_access_token(link_id, password_hash)
    assert share_access.is_valid_access_token(link_id, password_hash, token)
    now = time.time()
    monkeypatch.setattr(time, "time", lambda: now + share_access.ACCESS_SECONDS + 1)
    assert not share_access.is_valid_access_token(link_id, password_hash, token)


def test_wrong_passwords_are_rate_limited(app: _App) -> None:
    slug = app.share(password=PASSWORD)["slug"]
    for _ in range(ATTEMPTS_PER_VISITOR):
        assert app.unlock(slug, "wrong").status_code == 403
    # Even the right password has to wait now.
    resp = app.unlock(slug, PASSWORD)
    assert resp.status_code == 429
    assert int(resp.headers["retry-after"]) > 0
    # Other links are not affected.
    assert app.unlock(app.share(password=PASSWORD)["slug"], PASSWORD).status_code == 200


def test_correct_passwords_do_not_use_up_attempts(app: _App) -> None:
    """Several people can open the link from one office."""
    slug = app.share(password=PASSWORD)["slug"]
    for _ in range(ATTEMPTS_PER_VISITOR - 1):
        assert app.unlock(slug, "wrong").status_code == 403
    for _ in range(ATTEMPTS_PER_VISITOR + 1):
        assert app.unlock(slug, PASSWORD).status_code == 200
    # They do not give back the wrong ones.
    assert app.unlock(slug, "wrong").status_code == 403
    assert app.unlock(slug, PASSWORD).status_code == 429


def test_link_is_returned_when_its_pdf_cannot_be_prepared(
    app: _App, monkeypatch: pytest.MonkeyPatch
) -> None:
    def fail(*_args: object) -> None:
        raise RuntimeError("queue down")

    monkeypatch.setattr(share_links, "create_export", fail)
    link = app.share()
    assert [row["id"] for row in app.client.get(app.url).json()] == [link["id"]]
    assert app.open(link["slug"]).status_code == 200


def test_views_count_once_per_visit(app: _App) -> None:
    slug = app.share()["slug"]
    app.open(slug)
    assert app.client.get(app.url).json()[0]["view_count"] == 0
    app.open(slug, count=True)
    app.open(slug, count=True)
    link = app.client.get(app.url).json()[0]
    assert link["view_count"] == 1
    assert link["last_viewed_at"] is not None


def test_pdf_is_prepared_once_and_streamed(app: _App) -> None:
    slug = app.share()["slug"]
    url = f"{PUBLIC}/{slug}/pdf"
    pending = app.client.get(url)
    assert pending.status_code == 202
    assert pending.headers["retry-after"] == "1"
    app.finish_pdf()
    pdf = app.client.get(url)
    assert pdf.content == b"%PDF-test"
    assert pdf.headers["content-type"] == "application/pdf"
    assert "Zo%C3%AB%20Fern%C3%A1ndez%20-%20Resume.pdf" in pdf.headers["content-disposition"]
    assert "Fabrikam" not in pdf.headers["content-disposition"]
    assert pdf.headers["x-robots-tag"] == "noindex"


def test_failed_pdf_is_not_queued_by_every_retry(app: _App) -> None:
    url = f"{PUBLIC}/{app.share()['slug']}/pdf"
    app.finish_pdf(status="failed")
    assert app.client.get(url).status_code == 503
    with app.session() as session:
        job = session.query(JobRecord).one()
        job.updated_at = datetime.now(UTC) - timedelta(minutes=2)
        session.commit()
    assert app.client.get(url).status_code == 202


def test_options_are_validated(app: _App) -> None:
    past = (datetime.now(UTC) - timedelta(minutes=1)).isoformat()
    app.share(422, expires_at=past)
    app.share(422, expires_at="2099-01-01T00:00:00")
    app.share(422, password="short")
    app.share(422, password="x" * 129)
    app.share(422, password=PASSWORD, allow_indexing=True)
    assert app.share(allow_indexing=True)["allow_indexing"] is True
    for _ in range(MAX_LINKS_PER_RESUME - 1):
        app.share()
    app.share(422)


def test_links_belong_to_their_owner(app: _App) -> None:
    link = app.share()
    app.client._active_user["current"] = app.bob  # type: ignore[attr-defined]
    assert app.client.get(app.url).status_code == 404
    app.share(404)
    assert app.client.delete(f"/v1/share-links/{link['id']}").status_code == 404
    assert app.open(link["slug"]).status_code == 200


def test_links_are_deleted_with_the_resume(app: _App) -> None:
    app.share()
    with app.session() as session:
        session.delete(session.get(Resume, uuid.UUID(app.resume_id)))
        session.commit()
        assert session.query(ShareLink).count() == 0


@pytest.mark.parametrize("color", ["#ffffff", "#FFEE00", "#164534", "#000000"])
def test_accent_is_readable_on_white(color: str) -> None:
    result = readable_accent(color)
    red, green, blue = (int(result[i : i + 2], 16) / 255 for i in (1, 3, 5))
    luminance = 0.2126 * red**2.2 + 0.7152 * green**2.2 + 0.0722 * blue**2.2
    assert 1.05 / (luminance + 0.05) >= 4.4
    if color in ("#164534", "#000000"):
        assert result == color
