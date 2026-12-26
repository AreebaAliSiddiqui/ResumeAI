"""Regression test ensuring the resume import fixtures meet the accuracy bar."""

from __future__ import annotations

import sys
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent.parent / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from eval_import_fixtures import _score_entries, evaluate_all_fixtures  # noqa: E402


def test_resume_fixtures_accuracy() -> None:
    scores, overall = evaluate_all_fixtures()
    assert len(scores) >= 30
    assert overall >= 0.90, f"Fixture accuracy {overall:.3f} fell below 0.90"


def test_invented_entries_lower_the_score() -> None:
    entry = {"position": "Engineer", "name": "Acme"}
    assert _score_entries("work", [entry], [entry])[:2] == (2, 2)
    assert _score_entries("work", [entry], [entry, entry])[:2] == (2, 4)
