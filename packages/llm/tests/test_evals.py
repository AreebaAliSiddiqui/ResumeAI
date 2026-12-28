"""The evaluation harness passes on the golden set and notices each kind of regression."""

import importlib.util
import sys
from pathlib import Path
from types import ModuleType
from typing import Any

import pytest

from resumeai_llm.errors import ProviderError
from resumeai_llm.privacy import PrivacyShield

EVALS = Path(__file__).resolve().parents[3] / "evals"


@pytest.fixture(scope="module")
def harness() -> ModuleType:
    spec = importlib.util.spec_from_file_location("evals_run", EVALS / "run.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules["evals_run"] = module
    spec.loader.exec_module(module)
    return module


def test_golden_set_passes_offline(harness: ModuleType, tmp_path: Path) -> None:
    summary = tmp_path / "summary.md"
    assert harness.main(["--summary-file", str(summary)]) == 0
    assert "Passed" in summary.read_text(encoding="utf-8")


def _evaluate(harness: ModuleType, **changes: Any) -> Any:
    case = harness.load_cases()["backend-engineer"]
    reply = {**case["replies"][0], **changes}
    return harness.evaluate("case", case, [harness.ScriptedProvider([reply])])


def test_harness_reports_regressions(harness: ModuleType, monkeypatch: pytest.MonkeyPatch) -> None:
    case = harness.load_cases()["backend-engineer"]
    text = case["replies"][0]["resume_text"]

    invented = _evaluate(harness, resume_text=text + "\nKafka, cut costs by 47%", gaps=[])
    assert invented.fabrications == ["Kafka", "47"]
    assert len(invented.missed) == 3
    flagged = _evaluate(harness, resume_text=text + "\nKafka")
    assert flagged.fabrications == []

    metrics = harness.summarise([invented])
    problems = harness.find_regressions(
        metrics, {"max_unflagged_fabrications": 0, "min_requirement_coverage": 0.9}
    )
    assert len(problems) == 2

    broken = _evaluate(harness, resume_text="", gaps=[])
    assert harness.find_regressions(harness.summarise([broken]), {}) == ["1 case(s) failed"]

    # A shield that lets everything through.
    monkeypatch.setattr(PrivacyShield, "redact", lambda _self, inputs, **_options: dict(inputs))
    assert "Amelia" in _evaluate(harness).leaks


def test_live_mode_needs_a_key(harness: ModuleType, monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("GEMINI", "GROQ", "OPENROUTER", "LLM"):
        monkeypatch.delenv(f"{name}_API_KEY", raising=False)
    assert harness.main(["--mode", "live"]) == 2


def test_rate_limits_are_waited_out_and_do_not_count_as_invalid(
    harness: ModuleType, monkeypatch: pytest.MonkeyPatch
) -> None:
    waits: list[float] = []
    monkeypatch.setattr(harness.time, "sleep", waits.append)
    case = harness.load_cases()["backend-engineer"]

    class Busy(harness.ScriptedProvider):  # type: ignore[name-defined, misc]
        failures = 1

        def complete(self, request: Any, timeout: float) -> Any:
            if self.failures:
                self.failures -= 1
                raise ProviderError("rate_limited", retry_after=0.0)
            return super().complete(request, timeout)

    provider = Busy(case["replies"])
    result = harness.evaluate("case", case, [provider])
    assert result.error is None and result.first_reply_valid

    provider.failures = 1000
    result = harness.evaluate("case", case, [provider])
    assert "unavailable" in result.error
    assert len([wait for wait in waits if wait > 10]) == harness.MAX_WAITS
