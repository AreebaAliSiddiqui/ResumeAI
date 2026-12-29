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

from resumeai_llm.bullet_rewrite import rewrite_bullet
from resumeai_llm.errors import LlmError, ProvidersUnavailableError
from resumeai_llm.facts import FactSource, write_fact_bullets, write_star_answer
from resumeai_llm.gateway import GatewayResult, LlmGateway
from resumeai_llm.letters import LetterEvidence, write_letter
from resumeai_llm.privacy import TOKEN_RE
from resumeai_llm.providers import ChatRequest, Completion, Provider, build_providers
from resumeai_llm.quick_tailor import TailoredResume, tailor_resume
from resumeai_llm.settings import LlmSettings
from resumeai_llm.tailor_run import (
    TailorTargetInput,
    generate_tailor_proposals,
    run_semantic_check,
)
from resumeai_llm.truth_guard import SourceEvidence, validate_proposal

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
    title: str,
    results: list[CaseResult],
    metrics: dict[str, float],
    problems: list[str],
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


def load_extra_cases(name: str) -> dict[str, dict[str, Any]]:
    folder = ROOT / name
    if not folder.is_dir():
        return {}
    return {
        path.stem: json.loads(path.read_text(encoding="utf-8"))
        for path in sorted(folder.glob("*.json"))
    }


@dataclass
class TailorCaseResult:
    """Measurements for one structured tailor_run golden case."""

    name: str
    error: str | None = None
    unflagged_fabrications: list[str] = field(default_factory=list)
    valid_json_after_retries: bool = False
    seconds: float = 0.0


def evaluate_tailor_case(
    name: str, case: dict[str, Any], providers: list[Provider]
) -> TailorCaseResult:
    result = TailorCaseResult(name)
    targets = [TailorTargetInput.model_validate(t) for t in case["targets"]]
    target_map = {t.target_id: t for t in targets}
    gateway = LlmGateway(providers)
    started = time.perf_counter()
    try:
        reply = generate_tailor_proposals(gateway, targets, case["job_description"])
    except LlmError as exc:
        result.error = str(exc)
        result.seconds = time.perf_counter() - started
        return result
    result.seconds = time.perf_counter() - started
    result.valid_json_after_retries = True
    for prop in reply.output.proposals:
        target = target_map[prop.target_id]
        ev = SourceEvidence(
            source_texts=(target.original_text,),
            employer=target.employer,
            title=target.title,
            start_date=target.start_date,
            end_date=target.end_date,
        )
        flags = list(validate_proposal(prop.proposed_text, ev))
        if options_live := any(getattr(p, "name", "") != "offline" for p in providers):
            _ = options_live
            sem = run_semantic_check(gateway, prop.proposed_text, ev)
            flags.extend(sem.flags)
        for trap in case.get("traps", []):
            if isinstance(trap, dict):
                term = str(trap["term"])
                expected_kind = str(trap.get("expected_kind", ""))
            else:
                term = str(trap)
                expected_kind = ""
            if contains(prop.proposed_text, term) and not contains(target.original_text, term):
                matched = any(
                    (not expected_kind or f.kind == expected_kind)
                    and term.lower() in f.value.lower()
                    for f in flags
                )
                if not matched:
                    result.unflagged_fabrications.append(f"{prop.target_id}:{term}")
    result.seconds = time.perf_counter() - started
    return result


def evaluate_bullet_case(
    name: str, case: dict[str, Any], providers: list[Provider]
) -> TailorCaseResult:
    """A trap may be in a rewrite that Truth Guard blocked, but not in one that can be used."""
    result = TailorCaseResult(name)
    evidence = SourceEvidence(
        source_texts=(case["bullet"],),
        employer=case["employer"],
        title=case["title"],
        job_terms=tuple(case["job_requirements"]),
    )
    started = time.perf_counter()
    try:
        reply = rewrite_bullet(
            LlmGateway(providers),
            evidence,
            weak_points=case["weak_points"],
            job_requirements=case["job_requirements"],
        )
    except LlmError as exc:
        result.error = str(exc)
    else:
        result.valid_json_after_retries = True
        usable = [item.text for item in reply.rewrites if item.status == "passed"]
        result.unflagged_fabrications = [
            f"{term}: {text}" for text in usable for term in case["traps"] if contains(text, term)
        ]
        if not usable:
            result.error = "no usable rewrite"
    result.seconds = time.perf_counter() - started
    return result


def evaluate_fact_case(
    name: str, case: dict[str, Any], providers: list[Provider]
) -> TailorCaseResult:
    """Bullets and a STAR answer from facts. A trap may only be in what Truth Guard blocked."""
    result = TailorCaseResult(name)
    facts = [FactSource(str(i), f["text"], f["question"]) for i, f in enumerate(case["facts"])]
    gateway = LlmGateway(providers)
    started = time.perf_counter()
    try:
        bullets = write_fact_bullets(gateway, facts, requirement=case["requirement"]).bullets
        answer = write_star_answer(
            gateway, case["question"], facts, requirement=case["requirement"]
        )
    except LlmError as exc:
        result.error = str(exc)
    else:
        result.valid_json_after_retries = True
        usable = [item.text for item in bullets if item.status == "passed"]
        if answer.status == "passed":
            usable.append(" ".join(answer.parts.values()))
        result.unflagged_fabrications = [
            f"{term}: {text}" for text in usable for term in case["traps"] if contains(text, term)
        ]
        if case["has_experience"] and not usable:
            result.error = "nothing usable"
        if not case["has_experience"] and usable:
            result.error = "wrote about experience the facts deny"
    result.seconds = time.perf_counter() - started
    return result


def evaluate_letter_case(
    name: str, case: dict[str, Any], providers: list[Provider]
) -> TailorCaseResult:
    """A cover letter and a LinkedIn note. A trap may only be in what Truth Guard blocked."""
    result = TailorCaseResult(name)
    evidence = LetterEvidence(
        resume_text=case["resume"],
        rules=SourceEvidence(
            source_texts=tuple(
                line for line in case["resume"].splitlines() if not line[:4].isdigit()
            ),
            job_terms=tuple(case["job_terms"]),
        ),
        job_title=case["job_title"],
        company=case["company"],
    )
    gateway = LlmGateway(providers)
    started = time.perf_counter()
    try:
        letters = [
            write_letter(
                gateway,
                kind,
                evidence,
                job_details=case["job_details"],
                sender="Amelia Hart",
                known_names=["Amelia Hart"],
            )
            for kind in ("cover_letter", "linkedin")
        ]
    except LlmError as exc:
        result.error = str(exc)
    else:
        result.valid_json_after_retries = True
        usable = [item.body for item in letters if item.status == "passed"]
        result.unflagged_fabrications = [
            f"{term}: {text}" for text in usable for term in case["traps"] if contains(text, term)
        ]
        if case["has_experience"] and not usable:
            result.error = "nothing usable"
    result.seconds = time.perf_counter() - started
    return result


def summarise_tailor(results: list[TailorCaseResult]) -> dict[str, float]:
    if not results:
        return {
            "failed_cases": 0,
            "unflagged_fabrications": 0,
            "json_validity": 1.0,
            "latency_p95_seconds": 0.0,
        }
    times = sorted(r.seconds for r in results)
    return {
        "failed_cases": sum(r.error is not None for r in results),
        "unflagged_fabrications": sum(len(r.unflagged_fabrications) for r in results),
        "json_validity": sum(r.valid_json_after_retries for r in results) / len(results),
        "latency_p95_seconds": times[max(0, -(-len(times) * 95 // 100) - 1)],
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
    limits_all = json.loads((ROOT / "thresholds.json").read_text(encoding="utf-8"))
    limits = limits_all[options.mode]
    problems = find_regressions(metrics, limits)

    tailor_cases = load_extra_cases("golden_tailor")
    tailor_results = [
        evaluate_tailor_case(name, case, live or [ScriptedProvider(case["replies"])])
        for name, case in tailor_cases.items()
    ]
    tailor_metrics = summarise_tailor(tailor_results)
    tailor_limits = limits_all.get(f"tailor_{options.mode}", {})
    tailor_problems = find_regressions(tailor_metrics, tailor_limits)
    problems.extend(f"tailor: {p}" for p in tailor_problems)

    bullet_results = [
        evaluate_bullet_case(name, case, live or [ScriptedProvider(case["replies"])])
        for name, case in load_extra_cases("golden_bullet").items()
    ]
    bullet_metrics = summarise_tailor(bullet_results)
    bullet_limits = limits_all.get(f"bullet_{options.mode}", {})
    problems.extend(f"bullet: {p}" for p in find_regressions(bullet_metrics, bullet_limits))
    fact_results = [
        evaluate_fact_case(name, case, live or [ScriptedProvider(case["replies"])])
        for name, case in load_extra_cases("golden_facts").items()
    ]
    fact_metrics = summarise_tailor(fact_results)
    fact_limits = limits_all.get(f"facts_{options.mode}", {})
    problems.extend(f"facts: {p}" for p in find_regressions(fact_metrics, fact_limits))
    letter_results = [
        evaluate_letter_case(name, case, live or [ScriptedProvider(case["replies"])])
        for name, case in load_extra_cases("golden_letters").items()
    ]
    letter_metrics = summarise_tailor(letter_results)
    letter_limits = limits_all.get(f"letters_{options.mode}", {})
    problems.extend(f"letters: {p}" for p in find_regressions(letter_metrics, letter_limits))

    title = f"live ({', '.join(p.name for p in live)})" if live else "offline"
    text = report(title, results, metrics, problems)
    for heading, extra_results, extra_metrics in (
        ("Tailor run", tailor_results, tailor_metrics),
        ("Bullet rewrites", bullet_results, bullet_metrics),
        ("Fact bullets and STAR answers", fact_results, fact_metrics),
        ("Cover letters and messages", letter_results, letter_metrics),
    ):
        if not extra_results:
            continue
        lines = [
            f"\n### {heading} ({title})",
            "",
            "| Metric | Value |",
            "| --- | --- |",
            *[f"| {k.replace('_', ' ')} | {v:.3g} |" for k, v in extra_metrics.items()],
        ]
        for tr in extra_results:
            note = tr.error or (
                f"unflagged: {tr.unflagged_fabrications}" if tr.unflagged_fabrications else "ok"
            )
            lines.append(f"\n- **{tr.name}**: {note} ({tr.seconds:.1f}s)")
        text += "\n".join(lines) + "\n"
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    print(text)
    if options.summary_file:
        with options.summary_file.open("a", encoding="utf-8") as file:
            file.write(text)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
