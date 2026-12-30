"""Bullet Strength scores, and rewrites that have to pass Truth Guard."""

from __future__ import annotations

import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from resumeai_llm.gateway import LlmGateway
from resumeai_llm.providers import ChatRequest, Completion
from sqlalchemy import select

from resumeai_api.models import JobPosting, User
from resumeai_api.models.ai_usage import AiUsageDay, LlmCall
from resumeai_api.schemas.bullet import BulletStrength
from resumeai_api.schemas.job_posting import JobRequirementItem
from resumeai_api.services.bullet_strength import score_bullet
from test_resumes_api import _build_app

JOB = [
    JobRequirementItem(id="1", text="Kubernetes", keywords=["Kubernetes"]),
    JobRequirementItem(id="2", text="Go", keywords=["Go"]),
    JobRequirementItem(id="3", text="AWS", priority="nice_to_have", keywords=["AWS"]),
    JobRequirementItem(id="4", text="Plan big events", keywords=["plan", "big", "events"]),
]
STRONG = (
    "Reduced checkout latency by 35% by adding a Redis cache in front of the k8s services on AWS"
)
BULLET = "Responsible for billing APIs in Python"


def _score(text: str, job: list[JobRequirementItem] | None = None) -> BulletStrength:
    result = score_bullet(text, job)
    assert result is not None
    return result


def _part(text: str, key: str, job: list[JobRequirementItem] | None = None) -> int:
    return next(item.score for item in _score(text, job).criteria if item.key == key)


def test_identical_input_gives_an_identical_score() -> None:
    assert all(_score(STRONG, JOB) == _score(STRONG, JOB) for _ in range(20))
    # The formatting of the editor does not count.
    assert _score(f"<strong>{STRONG}</strong>", JOB) == _score(STRONG, JOB)
    assert _score(STRONG, JOB).score == 100
    assert score_bullet(" <b> </b> • ") is None


def test_each_improvement_raises_the_score() -> None:
    versions = [
        "Responsible for the checkout",
        "Worked on the checkout and its payment pages for our online shop",
        "Improved the checkout and its payment pages for our online shop",
        "Improved the checkout and its payment pages, raising sales by 12% for our online shop",
        "Improved the checkout on Kubernetes, raising sales by 12% for our online shop in a year",
    ]
    scores = [_score(text, JOB).score for text in versions]
    assert scores == sorted(set(scores))


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Built it", 25),
        ("Successfully led it", 25),
        ("Reviews code", 25),
        ("Interviewed candidates", 20),
        ("Leading a team", 12),
        ("Helped the team", 7),
        ("The team built it", 8),
        ("Responsible for building it", 0),
        ("Python and SQL", 0),
    ],
)
def test_action_verb(text: str, expected: int) -> None:
    assert _part(text, "action_verb") == expected


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Cut costs by $1.2M", 30),
        ("Halved the build time", 30),
        ("Trained 15 nurses", 22),
        ("Led three teams", 22),
        ("Served 1,200 clients in 2023", 22),
        ("Cut p95 latency from 900ms to 200ms", 30),
        ("Migrated 5TB of data", 22),
        ("Streamed 500MB/s to clients", 22),
        ("Reduced recovery time to 24h", 30),
        ("Reduced recovery time to 24 h", 30),
        ("Improved reliability", 12),
        # Years, versions and names are not results.
        ("In 2023, joined the team", 0),
        ("Built APIs with Python 3 and PostgreSQL 15.2", 0),
        ("Gave 24/7 support with 2FA in Q3", 0),
        ("Restored 3D models from the 1990s for 5G and 802.11b", 0),
    ],
)
def test_measurable_result(text: str, expected: int) -> None:
    assert _part(text, "result") == expected


def test_relevance() -> None:
    assert _part("Ran k8s clusters", "relevance", JOB) == 20
    assert _part("Ran k8s clusters in Go", "relevance", JOB) == 25
    assert _part("Ran AWS", "relevance", JOB) == 14
    # An ordinary word, or one of several words, is not proof.
    assert _part("Led go to market work", "relevance", JOB) == 0
    assert _part("Ran events", "relevance", JOB) == 8
    assert _score("Ran k8s clusters", JOB).matched_terms == ["Kubernetes"]
    # No job is selected, or the job has no requirements.
    assert "relevance" not in {item.key for item in _score(STRONG).criteria}
    assert _score(STRONG) == _score(STRONG, [])
    assert _score(STRONG).score == 100


def test_length() -> None:
    by_words = [_part(" ".join(["word"] * count), "length") for count in (3, 5, 8, 12, 28, 35, 45)]
    assert by_words == [0, 7, 14, 20, 20, 14, 7]
    assert _part(" ".join(["word"] * 60), "length") == 0


class _Provider:
    """Answers the rewrite prompt, then the Truth Guard prompt."""

    name = "test"
    model = "static-1"

    def __init__(self, texts: list[str], judge: Callable[[str], str]) -> None:
        self.texts = texts
        self.judge = judge
        self.requests: list[ChatRequest] = []

    def complete(self, request: ChatRequest, timeout: float) -> Completion:
        self.requests.append(request)
        if request.schema_name == "bullet_rewrite":
            items = [{"text": text, "rationale": "Clearer."} for text in self.texts]
            return Completion(json.dumps({"rewrites": items}))
        return Completion(self.judge(request.messages[0].content))


def _no_flags(_text: str) -> str:
    return json.dumps({"flags": []})


def _content() -> dict[str, Any]:
    return {
        "basics": {"name": "Amelia Hart"},
        "work": [
            {
                "id": "w1",
                "name": "Northwind",
                "position": "Engineer",
                "highlights": [
                    {"id": "b1", "text": f"<strong>{BULLET}</strong>"},
                    {"id": "b2", "text": ""},
                    {"id": "b3", "text": "long " * 500},
                ],
            }
        ],
    }


def _setup(tmp_path: Path, provider: _Provider | None = None) -> tuple[TestClient, User, str]:
    client, alice, bob = _build_app(tmp_path)
    client.app.state.llm_gateway = LlmGateway([provider]) if provider else None  # type: ignore[attr-defined]
    with client.app.state.session_factory() as session:  # type: ignore[attr-defined]
        job = JobPosting(
            user_id=alice.id,
            title="Engineer",
            description="Kubernetes",
            requirements=[item.model_dump() for item in JOB],
        )
        session.add(job)
        session.commit()
        return client, bob, str(job.id)


def _runs(client: TestClient) -> int:
    with client.app.state.session_factory() as session:  # type: ignore[attr-defined]
        return session.scalar(select(AiUsageDay.runs)) or 0


def test_score_endpoint(tmp_path: Path) -> None:
    client, bob, job_id = _setup(tmp_path)
    bullets = [{"id": "a", "text": STRONG}, {"id": "b", "text": " "}]
    body = {"bullets": bullets, "job_posting_id": job_id}
    scores = client.post("/v1/bullets/score", json=body).json()["scores"]
    assert list(scores) == ["a"]
    assert scores["a"]["score"] == 100 and scores["a"]["matched_terms"] == ["Kubernetes", "AWS"]
    assert client.post("/v1/bullets/score", json={"bullets": bullets}).status_code == 200

    client._active_user["current"] = bob  # type: ignore[attr-defined]
    assert client.post("/v1/bullets/score", json=body).status_code == 404
    rewrite = {"content": _content(), "bullet_id": "b1", "job_posting_id": job_id}
    assert client.post("/v1/bullets/rewrite", json=rewrite).status_code == 404


def test_rewrites_with_unsupported_claims_are_blocked(tmp_path: Path) -> None:
    good = "Built and maintained billing APIs in Python"
    invented = "Built billing APIs in Python on Kubernetes, cutting costs by 40%"
    exaggerated = "Led the billing strategy for the whole company"

    def judge(prompt: str) -> str:
        if exaggerated not in prompt:
            return _no_flags(prompt)
        flag = {"kind": "semantic", "value": "Led", "reason": "The source does not say this."}
        return json.dumps({"flags": [flag]})

    provider = _Provider([invented, exaggerated, f"- {good}", BULLET], judge)
    client, _, job_id = _setup(tmp_path, provider)
    body = {"content": _content(), "bullet_id": "b1", "job_posting_id": job_id}
    resp = client.post("/v1/bullets/rewrite", json=body)
    assert resp.status_code == 200
    data = resp.json()
    assert data["original_text"] == BULLET

    # The usable rewrite comes first, and the unchanged one is left out.
    rewrites = {item["text"]: item for item in data["rewrites"]}
    assert next(iter(rewrites)) == good and set(rewrites) == {good, invented, exaggerated}
    assert rewrites[good]["status"] == "passed" and rewrites[good]["flags"] == []
    assert rewrites[good]["strength"]["score"] > data["original_strength"]["score"]
    assert rewrites[invented]["status"] == "blocked"
    assert {flag["kind"] for flag in rewrites[invented]["flags"]} == {"number", "tech"}
    assert rewrites[exaggerated]["status"] == "blocked"
    assert rewrites[exaggerated]["flags"][0]["source"] == "semantic"

    # One the rules already block is not sent for a second opinion.
    assert len(provider.requests) == 3
    prompt = provider.requests[0].messages[0].content
    assert "describes a duty" in prompt and "measurable" not in prompt
    assert _runs(client) == 1
    with client.app.state.session_factory() as session:  # type: ignore[attr-defined]
        assert len(session.scalars(select(LlmCall)).all()) == 3


def test_unchecked_rewrites_cannot_be_used_and_are_not_charged(tmp_path: Path) -> None:
    provider = _Provider(["Built billing APIs in Python"], lambda _: "not json")
    client, _, _ = _setup(tmp_path, provider)
    body = {"content": _content(), "bullet_id": "b1"}
    data = client.post("/v1/bullets/rewrite", json=body).json()
    assert [item["status"] for item in data["rewrites"]] == ["unverified"]
    assert _runs(client) == 0

    provider.texts = [" "]
    assert client.post("/v1/bullets/rewrite", json=body).status_code == 503
    assert _runs(client) == 0


def test_rewrite_is_refused_without_text_provider_or_runs(tmp_path: Path) -> None:
    client, _, _ = _setup(tmp_path)

    def post(bullet_id: str) -> int:
        body = {"content": _content(), "bullet_id": bullet_id}
        return client.post("/v1/bullets/rewrite", json=body).status_code

    assert [post(bullet) for bullet in ("nope", "b2", "b3")] == [422, 422, 422]
    assert post("b1") == 503

    provider = _Provider(["Built billing APIs in Python"], _no_flags)
    client.app.state.llm_gateway = LlmGateway([provider])  # type: ignore[attr-defined]
    client.app.state.settings.ai_daily_run_limit = 1  # type: ignore[attr-defined]
    assert [post("b1"), post("b1")] == [200, 429]
