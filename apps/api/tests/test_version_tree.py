"""Version tree: branches, comparisons, and promoting a bullet to the master resume."""

from __future__ import annotations

import copy
import time
import uuid
from pathlib import Path
from typing import Any

import pytest

from resumeai_api.models import JobPosting, Resume, TailorRun
from resumeai_api.schemas.resume import ResumeDocument
from resumeai_api.services.version_diff import diff_documents, diff_words
from test_resumes_api import _build_app

URL = "/v1/version-tree"
CONTENT: dict[str, Any] = {
    "basics": {"name": "Zoë 🚀", "summary": "Builds APIs."},
    "work": [
        {
            "id": "w1",
            "position": "Engineer",
            "name": "Acme",
            "highlights": [
                {"id": "b1", "text": "Cut latency by 35%.", "confidence": 0.4},
                {"id": "b2", "text": "Built <strong>REST</strong> APIs."},
            ],
        }
    ],
}


class _App:
    def __init__(self, tmp_path: Path) -> None:
        self.client, self.alice, self.bob = _build_app(tmp_path)
        self.session = self.client.app.state.session_factory  # type: ignore[attr-defined]
        self.master = self.create("Master", CONTENT)

    def create(self, title: str, content: dict[str, Any]) -> str:
        body = {"title": title, "content": content, "confidence": {"work.0.highlights.0.text": 0.4}}
        resp = self.client.post("/v1/resumes", json=body)
        assert resp.status_code == 201, resp.text
        return str(resp.json()["id"])

    def branch(self, title: str, bullet: str, parent: str | None = None) -> str:
        """Tailor a resume through the same endpoint that the review page uses."""
        with self.session() as session:
            source = session.get(Resume, uuid.UUID(parent or self.master))
            job = JobPosting(user_id=self.alice.id, title=f"Job {title}", description="x")
            session.add(job)
            session.flush()
            snapshot = copy.deepcopy(source.content)
            snapshot["work"][0]["highlights"][0]["text"] = bullet
            run = TailorRun(
                user_id=self.alice.id,
                resume_id=source.id,
                job_posting_id=job.id,
                status="completed",
                source_resume_version=source.version,
                resume_snapshot=snapshot,
                proposals=[],
                decision_history=[],
                revision=1,
            )
            session.add(run)
            session.commit()
            run_id = run.id
        resp = self.client.post(
            f"/v1/tailor/runs/{run_id}/save", json={"revision": 1, "title": title}
        )
        assert resp.status_code in (200, 201), resp.text
        return str(resp.json()["saved_resume_id"])

    def save(self, resume_id: str, content: dict[str, Any]) -> int:
        current = self.resume(resume_id)
        body = {"version": current["version"], "content": content}
        resp = self.client.put(f"/v1/resumes/{resume_id}", json=body)
        assert resp.status_code == 200, resp.text
        return int(resp.json()["version"])

    def resume(self, resume_id: str) -> dict[str, Any]:
        return dict(self.client.get(f"/v1/resumes/{resume_id}").json())

    def compare(self, base: tuple[str, int], target: tuple[str, int], code: int = 200) -> Any:
        params: dict[str, str | int] = {
            "base_id": base[0],
            "base_version": base[1],
            "target_id": target[0],
            "target_version": target[1],
        }
        resp = self.client.get(f"{URL}/compare", params=params)
        assert resp.status_code == code, resp.text
        return resp.json()

    def promote(
        self, source: str, bullet: str = "b1", master_version: int = 1, version: int = 1
    ) -> Any:
        return self.client.post(
            f"{URL}/promotions",
            json={
                "resume_id": source,
                "version": version,
                "bullet_id": bullet,
                "master_version": master_version,
            },
        )


@pytest.fixture
def app(tmp_path: Path) -> _App:
    return _App(tmp_path)


def _bullets(result: Any) -> dict[str, Any]:
    return {
        line["bullet_id"]: line
        for section in result["sections"]
        for entry in section["entries"]
        for line in entry["lines"]
        if line["bullet_id"]
    }


def test_tree_links_branches_and_skips_deleted_parents(app: _App) -> None:
    app.save(app.master, CONTENT)
    first = app.branch("First", "Cut latency by half.")
    second = app.branch("Second", "Cut it more.", parent=first)
    nodes = {node["id"]: node for node in app.client.get(URL).json()}
    assert nodes[app.master]["parent_id"] is None
    assert nodes[first]["parent_id"] == app.master
    assert (nodes[first]["parent_version"], nodes[first]["tailored_for"]) == (2, "Job First")
    assert nodes[second]["parent_id"] == first

    # The branch survives when its job is deleted, and moves up when its parent is.
    with app.session() as session:
        for job in session.query(JobPosting):
            session.delete(job)
        session.commit()
    app.client.delete(f"/v1/resumes/{first}")
    nodes = {node["id"]: node for node in app.client.get(URL).json()}
    assert set(nodes) == {app.master, second}
    assert nodes[second]["parent_id"] == app.master
    assert nodes[second]["parent_version"] is None

    app.client.delete(f"/v1/resumes/{app.master}")
    assert app.client.get(URL).json()[0]["parent_id"] is None


def test_compare_any_two_versions(app: _App) -> None:
    changed = copy.deepcopy(CONTENT)
    changed["work"][0]["highlights"] = [
        {"id": "b2", "text": "Built REST APIs."},
        {"id": "b3", "text": "Led five people."},
    ]
    version = app.save(app.master, changed)
    result = app.compare((app.master, 1), (app.master, version))
    bullets = _bullets(result)
    assert bullets["b1"]["status"] == "removed"
    assert bullets["b3"]["status"] == "added"
    # Only the bold text is gone, so the words are the same.
    assert bullets["b2"]["status"] == "changed"
    assert bullets["b2"]["before"] == bullets["b2"]["after"]
    assert result["change_count"] == 3
    assert result["master"] is None
    assert bullets["b3"]["promotion"] is None

    assert app.compare((app.master, 1), (app.master, 1))["change_count"] == 0
    app.compare((app.master, 1), (app.master, 99), code=404)
    app.compare((app.master, 0), (app.master, 1), code=422)


def test_promotion_changes_only_the_master(app: _App) -> None:
    source = app.branch("Source", "Cut p95 latency by 35% with Redis.")
    sibling = app.branch("Sibling", "Untouched.")
    before = app.resume(source), app.resume(sibling)
    line = _bullets(app.compare((app.master, 1), (source, 1)))["b1"]
    assert line["promotion"] == {"state": "replace", "master_text": "Cut latency by 35%."}

    resp = app.promote(source)
    assert resp.status_code == 200, resp.text
    assert resp.json()["master"]["version"] == 2
    master = app.resume(app.master)
    highlights = master["content"]["work"][0]["highlights"]
    assert [b["text"] for b in highlights] == [
        "Cut p95 latency by 35% with Redis.",
        "Built <strong>REST</strong> APIs.",
    ]
    assert highlights[0]["id"] == "b1"
    assert highlights[0]["confidence"] is None
    assert master["confidence"] == {}
    assert (app.resume(source), app.resume(sibling)) == before
    history = app.client.get(f"/v1/resumes/{app.master}/versions").json()
    assert history[0]["change_summary"] == "Promoted a bullet from 'Source'"

    line = _bullets(app.compare((app.master, 1), (source, 1)))["b1"]
    assert line["promotion"]["state"] == "same"


def test_promotion_adds_a_new_bullet_or_explains_why_not(app: _App) -> None:
    source = app.branch("Source", "Same")
    content = app.resume(source)["content"]
    content["work"][0]["id"] = "copied-elsewhere"
    content["work"][0]["highlights"].append({"id": "new", "text": "Won an award."})
    content["work"].append(
        {"id": "w9", "position": "CTO", "highlights": [{"id": "far", "text": "Led."}]}
    )
    version = app.save(source, content)
    bullets = _bullets(app.compare((app.master, 1), (source, version)))
    assert bullets["new"]["promotion"]["state"] == "add"
    assert bullets["far"]["promotion"]["state"] == "no_entry"

    assert app.promote(source, "new", version=version).status_code == 200
    texts = [b["text"] for b in app.resume(app.master)["content"]["work"][0]["highlights"]]
    assert texts[-1] == "Won an award."
    assert app.promote(source, "far", 2, version).status_code == 422
    assert app.promote(source, "missing", 2, version).status_code == 404
    assert app.promote(app.master, "b1", 2).status_code == 422


def test_promotion_does_not_overwrite_a_newer_master(app: _App) -> None:
    source = app.branch("Source", "New text")
    app.save(app.master, {**CONTENT, "basics": {"name": "Edited meanwhile"}})
    resp = app.promote(source, master_version=1)
    assert resp.status_code == 409
    assert resp.json()["current_version"] == 2
    assert app.resume(app.master)["content"]["basics"]["name"] == "Edited meanwhile"


def test_other_users_see_nothing(app: _App) -> None:
    source = app.branch("Source", "Secret")
    app.client._active_user["current"] = app.bob  # type: ignore[attr-defined]
    assert app.client.get(URL).json() == []
    app.compare((app.master, 1), (source, 1), code=404)
    assert app.promote(source).status_code == 404


def test_diff_matches_copies_by_content_and_reports_moves() -> None:
    base = ResumeDocument.model_validate(
        {
            "work": [{"position": "A", "name": "X"}, {"position": "B", "name": "Y"}],
            "projects": [{"name": "P", "highlights": [{"text": "one"}, {"text": "two"}]}],
        }
    )
    target = ResumeDocument.model_validate(
        {
            "work": [{"position": "B", "name": "Y"}, {"position": "A", "name": "X"}],
            "projects": [{"name": "P", "highlights": [{"text": "two"}, {"text": "one"}]}],
            "meta": {"style": {"density": "compact"}},
        }
    )
    sections = {section.key: section for section in diff_documents(base, target)}
    assert sections["work"].reordered
    assert sections["work"].change_count == 1
    assert sections["projects"].entries[0].reordered
    assert {line.status for line in sections["projects"].entries[0].lines} == {"unchanged"}
    assert sections["design"].change_count == 1
    assert "education" not in sections


@pytest.mark.parametrize(
    ("before", "after"),
    [
        ("", ""),
        ("", "new"),
        ("Led a team of 4", "Led a team of 12 people"),
        ("مرحبا بالعالم 🚀", "مرحبا بكم 🚀"),
        ("Led a team", "Led a team of 12"),
        ("  Led\n a team ", "Led a  team"),
        ("a " * 3000, "b " * 3000),
        ("a b " * 1500, "b a " * 1500),
    ],
)
def test_word_diff_rebuilds_both_texts(before: str, after: str) -> None:
    segments = diff_words(before, after)
    assert "".join(s.text for s in segments if s.op != "insert") == before
    assert "".join(s.text for s in segments if s.op != "delete") == after


def test_word_diff_marks_only_what_changed() -> None:
    segments = diff_words("Led a team of 4 people", "Led a big team of 9 people daily")
    assert [(s.op, s.text) for s in segments] == [
        ("equal", "Led a "),
        ("insert", "big "),
        ("equal", "team of "),
        ("delete", "4 "),
        ("insert", "9 "),
        ("equal", "people"),
        ("insert", " daily"),
    ]


@pytest.mark.parametrize("shared", ["", "the "])
def test_word_diff_of_unrelated_texts_is_fast(shared: str) -> None:
    """Without a limit, this takes minutes."""
    before = " ".join(f"{shared}old{i}" for i in range(990))
    after = " ".join(f"{shared}new{i}" for i in range(990))
    started = time.perf_counter()
    segments = diff_words(before, after)
    assert time.perf_counter() - started < 5
    assert "".join(s.text for s in segments if s.op != "insert") == before


def test_word_diff_of_a_long_text_shows_each_edit() -> None:
    words = [("the", "and", "of")[i // 10 % 3] if i % 10 == 0 else f"w{i}" for i in range(1000)]
    edited = [f"new{i}" if i % 100 == 55 else word for i, word in enumerate(words)]
    segments = diff_words(" ".join(words), " ".join(edited))
    assert [s.text for s in segments if s.op == "insert"] == [
        f"new{i} " for i in range(55, 1000, 100)
    ]


def test_word_diff_of_a_long_text_still_finds_a_small_edit() -> None:
    before = "the a of " * 2000 + "old" + " the a of" * 2000
    segments = diff_words(before, before.replace("old", "new"))
    assert [(s.op, s.text) for s in segments if s.op != "equal"] == [
        ("delete", "old "),
        ("insert", "new "),
    ]
