"""Tests for Tailor Run LLM tasks, check validation, semantic check, and failover."""

from __future__ import annotations

import json

import pytest

from resumeai_llm.errors import LlmFailedError, ProviderError
from resumeai_llm.gateway import LlmGateway
from resumeai_llm.providers import ChatRequest, Completion
from resumeai_llm.tailor_run import (
    TailorTargetInput,
    generate_tailor_proposals,
    run_semantic_check,
)
from resumeai_llm.truth_guard import SourceEvidence


class _FailingProvider:
    name = "primary"
    model = "fail-1"

    def __init__(self, error: Exception) -> None:
        self._error = error
        self.calls = 0

    def complete(self, request: ChatRequest, timeout: float) -> Completion:
        self.calls += 1
        raise self._error


class _SequenceProvider:
    name = "secondary"
    model = "ok-1"

    def __init__(self, replies: list[str]) -> None:
        self._replies = list(replies)
        self.calls = 0

    def complete(self, request: ChatRequest, timeout: float) -> Completion:
        self.calls += 1
        text = self._replies.pop(0) if len(self._replies) > 1 else self._replies[0]
        return Completion(text)


def _targets() -> list[TailorTargetInput]:
    return [
        TailorTargetInput(
            target_id="basics.summary",
            section="basics",
            entry_label="Summary",
            original_text="Backend engineer building Python APIs.",
        ),
        TailorTargetInput(
            target_id="w1:b1",
            section="work",
            entry_label="Acme — Software Engineer",
            employer="Acme",
            title="Software Engineer",
            start_date="2021-01",
            end_date="2024-01",
            original_text="Cut latency by 35% using Redis.",
        ),
    ]


def test_proposals_reject_missing_and_unknown_ids_then_accept_valid() -> None:
    bad_missing = json.dumps(
        {
            "proposals": [
                {
                    "target_id": "basics.summary",
                    "proposed_text": "Python backend engineer.",
                    "rationale": "Concise.",
                }
            ]
        }
    )
    bad_unknown = json.dumps(
        {
            "proposals": [
                {
                    "target_id": "basics.summary",
                    "proposed_text": "Python backend engineer.",
                    "rationale": "Concise.",
                },
                {
                    "target_id": "invented:b9",
                    "proposed_text": "Extra bullet.",
                    "rationale": "Nope.",
                },
            ]
        }
    )
    good = json.dumps(
        {
            "proposals": [
                {
                    "target_id": "basics.summary",
                    "proposed_text": "Backend engineer specializing in Python APIs.",
                    "rationale": "Clearer alignment.",
                },
                {
                    "target_id": "w1:b1",
                    "proposed_text": "Reduced latency by 35% with Redis caching.",
                    "rationale": "Stronger verb.",
                },
            ]
        }
    )
    provider = _SequenceProvider([bad_missing, bad_unknown, good])
    gateway = LlmGateway([provider])
    res = generate_tailor_proposals(gateway, _targets(), "Python engineer role")
    assert [p.target_id for p in res.output.proposals] == ["basics.summary", "w1:b1"]
    assert provider.calls >= 2


def test_provider_failover_on_transient_error() -> None:
    primary = _FailingProvider(ProviderError("server_error", "503 upstream overloaded"))
    secondary = _SequenceProvider(
        [
            json.dumps(
                {
                    "proposals": [
                        {
                            "target_id": "basics.summary",
                            "proposed_text": "Backend engineer building Python APIs.",
                            "rationale": "Aligned.",
                        },
                        {
                            "target_id": "w1:b1",
                            "proposed_text": "Cut latency by 35% using Redis.",
                            "rationale": "Kept exact facts.",
                        },
                    ]
                }
            )
        ]
    )
    gateway = LlmGateway([primary, secondary])
    res = generate_tailor_proposals(gateway, _targets(), "Python backend role")
    assert primary.calls >= 1
    assert secondary.calls == 1
    assert res.provider == "secondary"
    assert res.model == "ok-1"


def test_semantic_check_passed_flagged_and_unverified() -> None:
    ev = SourceEvidence(
        source_texts=("Helped teammates debug Redis caching issues.",),
        employer="Acme",
        title="Software Engineer",
    )

    ok_gw = LlmGateway([_SequenceProvider([json.dumps({"flags": []})])])
    passed = run_semantic_check(ok_gw, "Assisted teammates with Redis debugging.", ev)
    assert passed.status == "passed"
    assert passed.flags == []

    flagged_gw = LlmGateway(
        [
            _SequenceProvider(
                [
                    json.dumps(
                        {
                            "flags": [
                                {
                                    "kind": "semantic",
                                    "value": "Led the infrastructure team",
                                    "reason": "Source says helped teammates, not led the team.",
                                }
                            ]
                        }
                    )
                ]
            )
        ]
    )
    flagged = run_semantic_check(flagged_gw, "Led the infrastructure team on Redis debugging.", ev)
    assert flagged.status == "flagged"
    assert len(flagged.flags) == 1
    assert flagged.flags[0].source == "semantic"

    failing_gw = LlmGateway([_FailingProvider(ProviderError("timeout", "timeout"))])
    unverified = run_semantic_check(failing_gw, "Assisted teammates with Redis.", ev)
    assert unverified.status == "unverified"
    assert unverified.error is not None


def test_semantic_check_invalid_json_returns_unverified() -> None:
    ev = SourceEvidence(source_texts=("Built APIs.",))
    bad_gw = LlmGateway([_SequenceProvider(["not json at all"])])
    res = run_semantic_check(bad_gw, "Built REST APIs.", ev)
    assert res.status == "unverified"


def test_semantic_check_empty_object_or_blank_flag_returns_unverified() -> None:
    ev = SourceEvidence(source_texts=("Built APIs.",))
    empty_obj_gw = LlmGateway([_SequenceProvider(["{}"])])
    assert run_semantic_check(empty_obj_gw, "Built APIs.", ev).status == "unverified"

    blank_flag_gw = LlmGateway(
        [
            _SequenceProvider(
                [json.dumps({"flags": [{"kind": "semantic", "value": "  ", "reason": "x"}]})]
            )
        ]
    )
    assert run_semantic_check(blank_flag_gw, "Built APIs.", ev).status == "unverified"


def test_proposals_raises_when_missing_ids_persist() -> None:
    only_one = json.dumps(
        {
            "proposals": [
                {
                    "target_id": "basics.summary",
                    "proposed_text": "Backend engineer.",
                    "rationale": "x",
                }
            ]
        }
    )
    gw = LlmGateway([_SequenceProvider([only_one])])
    with pytest.raises(LlmFailedError):
        generate_tailor_proposals(gw, _targets(), "Python role")
