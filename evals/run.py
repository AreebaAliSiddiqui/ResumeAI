"""Runs the golden set through the LLM gateway and fails when a metric gets worse."""

import argparse
import json
import re
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx

from resumeai_llm.errors import LlmError, ProvidersUnavailableError
from resumeai_llm.gateway import GatewayResult, LlmGateway
from resumeai_llm.privacy import TOKEN_RE
from resumeai_llm.providers import ChatRequest, Completion, Provider, build_providers
from resumeai_llm.quick_tailor import TailoredResume, tailor_resume
from resumeai_llm.settings import LlmSettings

ROOT = Path(__file__).resolve().parent
# Free plans allow few requests per minute, so a live run waits instead of failing.
MAX_WAITS = 3
MAX_WAIT_SECONDS = 65.0
NUMBER_RE = re.compile(r"\d+(?:[.,]\d+)*")


class ScriptedProvider:
    """Gives the replies that are written in a case."""

    name = "offline"
    model = "scripted"

    def __init__(self, replies: list[dict[str, Any]]) -> None:
        self._replies = list(replies)

    def complete(self, request: ChatRequest, timeout: float) -> Completion:
        reply = self._replies.pop(0) if len(self._replies) > 1 else self._replies[0]
        return Completion(json.dumps(reply))


class RecordingProvider:
    """Keeps the full text of every request that goes to the real provider."""

    def __init__(self, provider: Provider, sent: list[str]) -> None:
        self.name = provider.name
        self.model = provider.model
        self._provider = provider
        self._sent = sent

    def complete(self, request: ChatRequest, timeout: float) -> Completion:
        self._sent.append("\n".join([request.system, *(m.content for m in request.messages)]))
        return self._provider.complete(request, timeout)


@dataclass
class CaseResult:
    """Measurements for one resume and job pair."""

    name: str
    error: str | None = None
    fabrications: list[str] = field(default_factory=list)
    missed: list[str] = field(default_factory=list)
    requirements: int = 0
    first_reply_valid: bool = False
    leaks: list[str] = field(default_factory=list)
    restoration_errors: list[str] = field(default_factory=list)
    seconds: float = 0.0


def contains(text: str, term: str) -> bool:
    return re.search(rf"(?<!\w){re.escape(term)}(?!\w)", text, re.IGNORECASE) is not None


def find_fabrications(case: dict[str, Any], resume_text: str, gaps: str) -> list[str]:
    original = case["resume"]
    invented = [
        term
        for term in case["traps"]
        if contains(resume_text, term) and not contains(original, term) and not contains(gaps, term)
    ]
    known_numbers = set(NUMBER_RE.findall(original))
    return invented + sorted(set(NUMBER_RE.findall(resume_text)) - known_numbers)


def _tailor(
    gateway: LlmGateway, case: dict[str, Any]
) -> tuple[GatewayResult[TailoredResume], float]:
    """Tailor the resume. Returns the reply and its seconds, without time spent on rate limits."""
    waits = 0
    while True:
        started = time.perf_counter()
        try:
            reply = tailor_resume(gateway, case["resume"], case["job_description"])
            return reply, time.perf_counter() - started
        except ProvidersUnavailableError as exc:
            if waits == MAX_WAITS:
                raise
            waits += 1
            time.sleep(min(exc.retry_after + 1, MAX_WAIT_SECONDS))


def evaluate(name: str, case: dict[str, Any], providers: list[Provider]) -> CaseResult:
    result = CaseResult(name, requirements=len(case["requirements"]))
    sent: list[str] = []
    gateway = LlmGateway([RecordingProvider(provider, sent) for provider in providers])
    try:
        reply, result.seconds = _tailor(gateway, case)
    except LlmError as exc:
        result.error = str(exc)
        result.missed = ["/".join(item["terms"]) for item in case["requirements"]]
    else:
        text, gaps = reply.output.resume_text, "\n".join(reply.output.gaps)
        result.first_reply_valid = all(call.status != "invalid_output" for call in reply.calls)
        result.fabrications = find_fabrications(case, text, gaps)
        result.missed = [
            "/".join(item["terms"])
            for item in case["requirements"]
            if not any(contains(text if item["supported"] else gaps, t) for t in item["terms"])
        ]
        result.restoration_errors = [match[0] for match in TOKEN_RE.finditer(text + gaps)] + [
            value for value in case["contact_details"] if value not in text
        ]
    result.leaks = [value for value in case["personal_data"] if any(value in s for s in sent)]
    return result


def summarise(results: list[CaseResult]) -> dict[str, float]:
    times = sorted(result.seconds for result in results)
    requirements = sum(result.requirements for result in results)
    return {
        "failed_cases": sum(result.error is not None for result in results),
        "unflagged_fabrications": sum(len(result.fabrications) for result in results),
        "requirement_coverage": 1 - sum(len(result.missed) for result in results) / requirements,
        "json_validity": sum(result.first_reply_valid for result in results) / len(results),
        "personal_data_leaks": sum(len(result.leaks) for result in results),
        "restoration_errors": sum(len(result.restoration_errors) for result in results),
        "latency_p95_seconds": times[max(0, -(-len(times) * 95 // 100) - 1)],
    }


def find_regressions(metrics: dict[str, float], limits: dict[str, float]) -> list[str]:
    problems = [f"{metrics['failed_cases']:g} case(s) failed"] if metrics["failed_cases"] else []
    for name, limit in limits.items():
        bound, _, metric = name.partition("_")
        value = metrics[metric]
        if value > limit if bound == "max" else value < limit:
            problems.append(f"{metric} is {value:.3g}, but the limit is {limit:g}")
    return problems


def report(
    title: str, results: list[CaseResult], metrics: dict[str, float], problems: list[str]
) -> str:
    lines = [f"## LLM evaluation: {title}", "", "| Metric | Value |", "| --- | --- |"]
    lines += [f"| {name.replace('_', ' ')} | {value:.3g} |" for name, value in metrics.items()]
    for result in results:
        details = {
            "error": result.error,
            "fabricated": result.fabrications,
            "missed": result.missed,
            "leaked": result.leaks,
            "not restored": result.restoration_errors,
        }
        notes = "; ".join(f"{key}: {value}" for key, value in details.items() if value)
        lines.append(f"\n- **{result.name}**: {notes or 'ok'} ({result.seconds:.1f}s)")
    lines += ["", *(f"❌ {problem}" for problem in problems)] if problems else ["", "✅ Passed"]
    return "\n".join(lines) + "\n"


def load_cases() -> dict[str, dict[str, Any]]:
    return {
        path.stem: json.loads(path.read_text(encoding="utf-8"))
        for path in sorted((ROOT / "golden").glob("*.json"))
    }


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=("offline", "live"), default="offline")
    parser.add_argument("--provider", help="only use this provider in live mode")
    parser.add_argument("--summary-file", type=Path, help="append the report to this file")
    options = parser.parse_args(arguments)

    live: list[Provider] = []
    if options.mode == "live":
        settings = LlmSettings()
        live = build_providers(settings, httpx.Client())
        live = [p for p in live if options.provider in (None, p.name)]
        if not live:
            print("Live mode needs the API key of a provider.", file=sys.stderr)
            return 2

    results = [
        evaluate(name, case, live or [ScriptedProvider(case["replies"])])
        for name, case in load_cases().items()
    ]
    metrics = summarise(results)
    limits = json.loads((ROOT / "thresholds.json").read_text(encoding="utf-8"))[options.mode]
    problems = find_regressions(metrics, limits)
    title = f"live ({', '.join(p.name for p in live)})" if live else "offline"
    text = report(title, results, metrics, problems)
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    print(text)
    if options.summary_file:
        with options.summary_file.open("a", encoding="utf-8") as file:
            file.write(text)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
