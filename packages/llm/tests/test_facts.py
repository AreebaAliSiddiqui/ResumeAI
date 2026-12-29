"""Bullets, interview questions and STAR answers may only say what the cited facts say."""

from __future__ import annotations

import json
from typing import Any

import pytest

from resumeai_llm.errors import LlmFailedError
from resumeai_llm.facts import (
    CheckedBullet,
    CheckedStarAnswer,
    FactSource,
    write_fact_bullets,
    write_interview_questions,
    write_star_answer,
)
from resumeai_llm.gateway import LlmGateway
from resumeai_llm.providers import ChatRequest, Completion

FACTS = [
    FactSource("a", "I moved 3 services to Kubernetes with Amelia Hart", "Which work was it?"),
    FactSource(
        "b", "Releases took 10 minutes instead of an hour", "What came of it with Terraform?"
    ),
]


class _Provider:
    name = "test"
    model = "static"

    def __init__(self, reply: dict[str, Any], flags: list[dict[str, str]] | None = None) -> None:
        self.reply = reply
        self.flags = flags or []
        self.sent: list[ChatRequest] = []

    def complete(self, request: ChatRequest, timeout: float) -> Completion:
        self.sent.append(request)
        if request.schema_name == "truth_guard_semantic":
            return Completion(json.dumps({"flags": self.flags}))
        return Completion(json.dumps(self.reply))


def _bullets(provider: _Provider) -> list[CheckedBullet]:
    return write_fact_bullets(
        LlmGateway([provider]),
        FACTS,
        requirement="Kubernetes and Terraform",
        keywords=["Terraform"],
        known_names=["Amelia Hart"],
    ).bullets


def _bullet(text: str, *sources: str) -> dict[str, Any]:
    return {"text": text, "rationale": "Fits.", "source_ids": list(sources)}


def test_a_bullet_is_checked_against_the_facts_it_cites() -> None:
    provider = _Provider(
        {
            "bullets": [
                _bullet("- Moved 3 services to Kubernetes with [PERSON_1]", "F1", "F1"),
                # True, but not according to the cited fact.
                _bullet("Cut releases to 10 minutes", "F1"),
                # Only the question and the requirement mention Terraform.
                _bullet("Cut releases to 10 minutes with Terraform", "F2"),
            ]
        }
    )
    good, wrong_source, from_question = _bullets(provider)
    assert good.text == "Moved 3 services to Kubernetes with Amelia Hart"
    assert (good.status, good.fact_ids) == ("passed", ["a"])
    assert (wrong_source.status, wrong_source.flags[0].kind) == ("blocked", "number")
    assert (from_question.status, from_question.flags[0].value) == ("blocked", "terraform")
    assert all("Amelia" not in request.messages[0].content for request in provider.sent)


def test_no_experience_gives_no_bullets_and_unknown_sources_are_refused() -> None:
    assert _bullets(_Provider({"bullets": []})) == []
    for sources in (["F9"], []):
        with pytest.raises(LlmFailedError):
            _bullets(_Provider({"bullets": [_bullet("Moved services", *sources)]}))


def test_questions_are_grouped_by_requirement_and_limited() -> None:
    replies = [("R2", "Why SQL?"), ("R1", " A? "), ("R1", "A?"), ("R1", "B?"), ("R1", "C?")]
    provider = _Provider(
        {"questions": [{"requirement_id": key, "question": text} for key, text in replies]}
    )
    questions = write_interview_questions(LlmGateway([provider]), {"x": "Python", "y": "SQL"})
    assert questions == [("x", "A?"), ("x", "B?"), ("y", "Why SQL?")]
    provider.reply = {"questions": [{"requirement_id": "R7", "question": "A?"}]}
    with pytest.raises(LlmFailedError):
        write_interview_questions(LlmGateway([provider]), {"x": "Python"})


def _star(provider: _Provider) -> CheckedStarAnswer:
    question = "Tell me about a time you used Kubernetes."
    return write_star_answer(LlmGateway([provider]), question, FACTS, known_names=["Amelia Hart"])


def test_star_answer_keeps_missing_parts_empty_and_blocks_inventions() -> None:
    reply = {
        "situation": "",
        "task": " ",
        "action": "I moved 3 services to Kubernetes.",
        "result": "Releases took 10 minutes instead of an hour.",
        "source_ids": ["F1", "F2"],
    }
    answer = _star(_Provider(reply))
    assert (answer.status, answer.fact_ids) == ("passed", ["a", "b"])
    assert answer.parts["situation"] == answer.parts["task"] == ""

    assert _star(_Provider({**reply, "result": "We saved 40%."})).status == "blocked"
    flag = {"kind": "semantic", "value": "moved", "reason": "No."}
    assert _star(_Provider(reply, [flag])).status == "blocked"


def test_star_answer_without_a_matching_fact_is_empty() -> None:
    parts = dict.fromkeys(("situation", "task", "action", "result"), "")
    provider = _Provider({**parts, "source_ids": []})
    assert _star(provider).status == "empty"
    assert len(provider.sent) == 1
