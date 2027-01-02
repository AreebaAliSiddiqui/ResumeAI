"""Tests for the structured Tailor Run worker loop, retries, and refund behavior."""

from __future__ import annotations

import json
import uuid
from typing import Any
from unittest.mock import MagicMock

from resumeai_llm.errors import ProviderError, ProvidersUnavailableError
from resumeai_llm.gateway import LlmGateway
from resumeai_llm.providers import ChatRequest, Completion

from resumeai_worker.tailor_run import (
    CLAIM_RUN_SQL,
    REFUND_AI_SQL,
    execute_tailor_run,
    process_next_tailor_run,
)


class _SequenceProvider:
    name = "fake"
    model = "fake-1"

    def __init__(self, replies: list[str | Exception]) -> None:
        self._replies = list(replies)
        self.calls = 0

    def complete(self, request: ChatRequest, timeout: float) -> Completion:
        self.calls += 1
        item = self._replies.pop(0) if len(self._replies) > 1 else self._replies[0]
        if isinstance(item, Exception):
            raise item
        return Completion(item)


def _sample_row() -> dict[str, Any]:
    return {
        "id": uuid.uuid4(),
        "user_id": uuid.uuid4(),
        "resume_id": uuid.uuid4(),
        "job_posting_id": uuid.uuid4(),
        "user_name": "Alice Example",
        "tone": "balanced",
        "length": "same",
        "job_description": "Backend Engineer with Python, PostgreSQL, and Kubernetes.",
        "job_requirements": [{"id": "r1", "text": "Kubernetes", "priority": "must"}],
        "resume_snapshot": {
            "basics": {"name": "Alice Example", "summary": "Backend engineer using Python."},
            "work": [
                {
                    "id": "w1",
                    "name": "Acme Corp",
                    "position": "Software Engineer",
                    "startDate": "2021-01",
                    "endDate": "2024-06",
                    "highlights": [
                        {"id": "b1", "text": "Cut checkout latency by 35% using Redis."},
                    ],
                }
            ],
            "skills": [{"id": "s1", "name": "Backend", "keywords": ["Python", "Redis"]}],
        },
    }


def _mock_conn(row: dict[str, Any] | None) -> tuple[MagicMock, list[tuple[str, Any]]]:
    executed: list[tuple[str, Any]] = []
    conn = MagicMock()
    conn.__enter__.return_value = conn
    conn.__exit__.return_value = None

    def _execute(sql: str, params: Any = None) -> MagicMock:
        executed.append((sql, params))
        result = MagicMock()
        if sql is CLAIM_RUN_SQL:
            result.fetchone.return_value = row
        return result

    conn.execute.side_effect = _execute
    return conn, executed


def test_success_saves_proposals_flags_and_marks_completed(monkeypatch: Any) -> None:
    row = _sample_row()
    proposals_reply = json.dumps(
        {
            "proposals": [
                {
                    "target_id": "basics.summary",
                    "proposed_text": "Backend engineer using Python and Kubernetes.",
                    "rationale": "Match JD.",
                },
                {
                    "target_id": "b1",
                    "proposed_text": "Reduced checkout latency by 35 percent using Redis.",
                    "rationale": "Stronger verb.",
                },
            ]
        }
    )
    semantic_ok = json.dumps({"flags": []})
    gateway = LlmGateway([_SequenceProvider([proposals_reply, semantic_ok, semantic_ok])])

    conn, executed = _mock_conn(row)
    monkeypatch.setattr("resumeai_worker.tailor_run.psycopg.connect", lambda *_a, **_kw: conn)

    assert process_next_tailor_run("postgresql://user:pass@localhost/db", gateway) is True
    update_sql, update_params = executed[-1]
    assert "SET status = 'completed'" in update_sql
    saved_proposals = update_params[0].obj
    assert len(saved_proposals) == 2

    summary_prop = next(p for p in saved_proposals if p["target_id"] == "basics.summary")
    assert any(
        f["kind"] == "tech" and "kubernetes" in f["value"].lower() for f in summary_prop["flags"]
    )
    assert summary_prop["semantic_status"] == "passed"

    b1_prop = next(p for p in saved_proposals if p["target_id"] == "b1")
    assert b1_prop["flags"] == []
    assert b1_prop["semantic_status"] == "passed"


def test_german_proposals_are_checked_as_german() -> None:
    proposals = [
        {
            "target_id": "basics.summary",
            "proposed_text": "Entwicklerin mit Python.",
            "rationale": "",
        },
        {"target_id": "b1", "proposed_text": "Wartezeit um 50 Prozent gesenkt.", "rationale": ""},
    ]
    provider = _SequenceProvider([json.dumps({"proposals": proposals}), *['{"flags": []}'] * 2])
    row = {**_sample_row(), "language": "de"}
    saved, *_ = execute_tailor_run(row, LlmGateway([provider]))
    by_id = {proposal["target_id"]: proposal["flags"] for proposal in saved}
    assert by_id["basics.summary"] == []
    assert [flag["kind"] for flag in by_id["b1"]] == ["number"]  # type: ignore[attr-defined]


def test_bad_or_unknown_target_ids_rejected_and_refunded(monkeypatch: Any) -> None:
    row = _sample_row()
    bad_reply = json.dumps(
        {
            "proposals": [
                {
                    "target_id": "unknown-id",
                    "proposed_text": "Invented bullet.",
                    "rationale": "Bad.",
                }
            ]
        }
    )
    gateway = LlmGateway([_SequenceProvider([bad_reply])])
    conn, executed = _mock_conn(row)
    monkeypatch.setattr("resumeai_worker.tailor_run.psycopg.connect", lambda *_a, **_kw: conn)

    assert process_next_tailor_run("postgresql://user:pass@localhost/db", gateway) is True
    sqls = [s for s, _ in executed]
    assert REFUND_AI_SQL in sqls
    assert any("SET status = 'failed'" in s for s in sqls)


def test_semantic_check_failure_marks_unverified_never_passed() -> None:
    row = _sample_row()
    proposals_reply = json.dumps(
        {
            "proposals": [
                {
                    "target_id": "basics.summary",
                    "proposed_text": "Backend engineer using Python.",
                    "rationale": "Clean.",
                },
                {
                    "target_id": "b1",
                    "proposed_text": "Cut checkout latency by 35% using Redis.",
                    "rationale": "Clean.",
                },
            ]
        }
    )
    gateway = LlmGateway(
        [
            _SequenceProvider(
                [
                    proposals_reply,
                    ProviderError("timeout", "semantic check timed out"),
                    "not-json",
                ]
            )
        ]
    )
    proposals, _privacy, _provider, _model, _calls = execute_tailor_run(row, gateway)
    assert len(proposals) == 2
    assert all(p["semantic_status"] == "unverified" for p in proposals)
    assert all(p["semantic_error"] for p in proposals)


def test_all_providers_unavailable_requeues_for_later_without_refund(monkeypatch: Any) -> None:
    row = _sample_row()
    gateway = MagicMock(spec=LlmGateway)
    monkeypatch.setattr(
        "resumeai_worker.tailor_run.generate_tailor_proposals",
        MagicMock(side_effect=ProvidersUnavailableError(retry_after=120.0)),
    )
    conn, executed = _mock_conn(row)
    monkeypatch.setattr("resumeai_worker.tailor_run.psycopg.connect", lambda *_a, **_kw: conn)

    assert process_next_tailor_run("postgresql://user:pass@localhost/db", gateway) is True
    sqls = [s for s, _ in executed]
    assert REFUND_AI_SQL not in sqls
    assert any("SET status = 'queued', run_after =" in s for s in sqls)
    assert not any("SET status = 'failed'" in s for s in sqls)


def test_permanent_failure_marks_failed_and_refunds_ai_run(monkeypatch: Any) -> None:
    row = _sample_row()
    gateway = MagicMock(spec=LlmGateway)
    monkeypatch.setattr(
        "resumeai_worker.tailor_run.generate_tailor_proposals",
        MagicMock(side_effect=RuntimeError("boom")),
    )
    conn, executed = _mock_conn(row)
    monkeypatch.setattr("resumeai_worker.tailor_run.psycopg.connect", lambda *_a, **_kw: conn)

    assert process_next_tailor_run("postgresql://user:pass@localhost/db", gateway) is True
    sqls = [s for s, _ in executed]
    assert REFUND_AI_SQL in sqls
    assert any("SET status = 'failed'" in s for s in sqls)


def test_job_picked_up_only_once_and_uses_skip_locked(monkeypatch: Any) -> None:
    assert "FOR UPDATE SKIP LOCKED" in CLAIM_RUN_SQL
    gateway = MagicMock(spec=LlmGateway)
    conn, _executed = _mock_conn(None)
    monkeypatch.setattr("resumeai_worker.tailor_run.psycopg.connect", lambda *_a, **_kw: conn)

    assert process_next_tailor_run("postgresql://user:pass@localhost/db", gateway) is False
