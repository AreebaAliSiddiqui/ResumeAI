"""Bullet rewrites: what reaches the model, and which rewrites may be used."""

from __future__ import annotations

import json
from types import SimpleNamespace

import pytest

from resumeai_llm.bullet_rewrite import CheckedRewrite, clean_bullet, rewrite_bullet
from resumeai_llm.errors import LlmFailedError, ProviderError
from resumeai_llm.gateway import LlmGateway
from resumeai_llm.providers import ChatRequest, Completion
from resumeai_llm.truth_guard import SourceEvidence

EVIDENCE = SourceEvidence(
    source_texts=("Worked with Amelia Hart on billing APIs in Python",),
    employer="Northwind",
    title="Engineer",
)


class _Provider:
    name = "test"
    model = "static"

    def __init__(self, texts: list[str], check: str | ProviderError = '{"flags": []}') -> None:
        self.texts = texts
        self.check = check
        self.sent: list[ChatRequest] = []

    def complete(self, request: ChatRequest, timeout: float) -> Completion:
        self.sent.append(request)
        if request.schema_name == "bullet_rewrite":
            rewrites = [{"text": text, "rationale": " Better. "} for text in self.texts]
            return Completion(json.dumps({"rewrites": rewrites}))
        if isinstance(self.check, ProviderError):
            raise self.check
        return Completion(self.check)


def _run(provider: _Provider) -> list[CheckedRewrite]:
    return rewrite_bullet(
        LlmGateway([provider]),
        EVIDENCE,
        weak_points=["Name your action."],
        job_requirements=["Python"],
        known_names=["Amelia Hart"],
    ).rewrites


def test_passing_rewrite_is_cleaned_and_restored() -> None:
    provider = _Provider(["- **Built** billing APIs in\nPython with [PERSON_1]"])
    [rewrite] = _run(provider)
    assert rewrite.text == "Built billing APIs in Python with Amelia Hart"
    assert (rewrite.status, rewrite.rationale) == ("passed", "Better.")
    prompt = provider.sent[0].messages[0].content
    assert "Engineer at Northwind" in prompt and "- Name your action." in prompt
    assert all("Amelia" not in request.messages[0].content for request in provider.sent)


def test_unsupported_claims_are_blocked_without_a_second_call() -> None:
    provider = _Provider(["Built billing APIs in Python on Kubernetes for 40 teams"])
    [rewrite] = _run(provider)
    assert rewrite.status == "blocked"
    assert {flag.kind for flag in rewrite.flags} == {"tech", "number"}
    assert len(provider.sent) == 1


def test_semantic_flags_block_and_failed_checks_are_never_passed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    flag = {"kind": "semantic", "value": "Owned", "reason": "The source says worked with."}
    [rewrite] = _run(_Provider(["Owned billing APIs in Python"], json.dumps({"flags": [flag]})))
    assert rewrite.status == "blocked"

    [rewrite] = _run(_Provider(["Built billing APIs in Python"], ProviderError("bad_request")))
    assert (rewrite.status, rewrite.flags) == ("unverified", [])

    # No time is left after the first call.
    ticks = iter([0.0, 1000.0])
    clock = SimpleNamespace(monotonic=lambda: next(ticks))
    monkeypatch.setattr("resumeai_llm.bullet_rewrite.time", clock)
    provider = _Provider(["Built billing APIs in Python"])
    assert _run(provider)[0].status == "unverified"
    assert len(provider.sent) == 1


def test_repeats_and_extra_rewrites_are_dropped() -> None:
    texts = [
        EVIDENCE.source_texts[0].upper(),
        "Built APIs",
        "built apis",
        "Made APIs",
        "Ran APIs",
        "Did APIs",
    ]
    assert [item.text for item in _run(_Provider(texts))] == ["Built APIs", "Made APIs", "Ran APIs"]
    with pytest.raises(LlmFailedError):
        _run(_Provider([" ", "•"]))


def test_clean_bullet_keeps_ordinary_symbols() -> None:
    assert clean_bullet(" • Cut  costs by -5% * net ") == "Cut costs by -5% * net"
