"""Resume bullets, interview questions and STAR answers written from the user's own facts."""

from __future__ import annotations

import time
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, Field

from resumeai_llm.bullet_rewrite import RewriteStatus, check_against_source, clean_bullet
from resumeai_llm.gateway import CallRecord, GatewayResult, LlmGateway
from resumeai_llm.truth_guard import SourceEvidence, TruthFlag

BULLETS_TASK = "fact_bullets"
QUESTIONS_TASK = "interview_questions"
STAR_TASK = "star_answer"
MAX_BULLETS = 3
MAX_QUESTIONS_PER_REQUIREMENT = 2

StarPart = Literal["situation", "task", "action", "result"]
STAR_PARTS: tuple[StarPart, ...] = ("situation", "task", "action", "result")


@dataclass(frozen=True)
class FactSource:
    """One fact. Only ``text`` is evidence: the question may name things the user never did."""

    id: str
    text: str
    question: str = ""


class FactBulletItem(BaseModel):
    text: str = Field(min_length=1)
    rationale: str = Field(default="")
    source_ids: list[str]


class FactBulletsOutput(BaseModel):
    """Reply to the ``fact_bullets`` prompt."""

    bullets: list[FactBulletItem]


class InterviewQuestionItem(BaseModel):
    requirement_id: str
    question: str = Field(min_length=1)


class InterviewQuestionsOutput(BaseModel):
    """Reply to the ``interview_questions`` prompt."""

    questions: list[InterviewQuestionItem]


class StarAnswerOutput(BaseModel):
    """Reply to the ``star_answer`` prompt. A part the facts do not cover is empty."""

    situation: str
    task: str
    action: str
    result: str
    source_ids: list[str]


@dataclass(frozen=True)
class CheckedBullet:
    """A bullet, the facts it cites, and the verdict of Truth Guard on exactly those facts."""

    text: str
    rationale: str
    fact_ids: list[str]
    status: RewriteStatus
    flags: list[TruthFlag]


@dataclass(frozen=True)
class FactBulletsResult:
    bullets: list[CheckedBullet]
    generation: GatewayResult[FactBulletsOutput]


@dataclass(frozen=True)
class CheckedStarAnswer:
    """``status`` is ``empty`` when none of the facts answer the question."""

    parts: dict[StarPart, str]
    fact_ids: list[str]
    status: RewriteStatus | Literal["empty"]
    flags: list[TruthFlag]
    generation: GatewayResult[StarAnswerOutput]


def _label(facts: Sequence[FactSource]) -> dict[str, FactSource]:
    # Short labels, because models copy them more reliably than UUIDs.
    return {f"F{index}": fact for index, fact in enumerate(facts, start=1)}


def _render(facts: Mapping[str, FactSource]) -> str:
    blocks = []
    for label, fact in facts.items():
        question = f"Question: {_one_line(fact.question)}\n" if fact.question.strip() else ""
        blocks.append(f"[{label}]\n{question}Fact: {_one_line(fact.text)}")
    return "\n\n".join(blocks)


def _one_line(text: str) -> str:
    return " ".join(text.split())


def _check_sources(source_ids: Iterable[str], known: Mapping[str, FactSource]) -> None:
    ids = list(source_ids)
    if not ids:
        raise ValueError("source_ids must name at least one fact")
    if unknown := [item for item in ids if item not in known]:
        raise ValueError(f"These source_ids do not exist: {', '.join(unknown)}")


def _evidence(
    cited: Sequence[FactSource], requirement: str, keywords: Iterable[str]
) -> SourceEvidence:
    return SourceEvidence(
        source_texts=tuple(_one_line(fact.text) for fact in cited),
        # Only the names to look for. They do not count as evidence.
        job_terms=tuple(term for term in (requirement, *keywords) if term.strip()),
    )


def write_fact_bullets(
    gateway: LlmGateway,
    facts: Sequence[FactSource],
    *,
    requirement: str = "",
    keywords: Sequence[str] = (),
    known_names: Iterable[str] = (),
    deadline_seconds: float = 90.0,
    on_call: Callable[[CallRecord], None] | None = None,
) -> FactBulletsResult:
    """Write bullets from facts. There are none when the facts contain nothing to write about."""
    deadline = time.monotonic() + deadline_seconds
    names = list(known_names)
    labelled = _label(facts)

    def check(output: FactBulletsOutput, _inputs: Mapping[str, str]) -> None:
        for item in output.bullets:
            _check_sources(item.source_ids, labelled)

    generation = gateway.run(
        BULLETS_TASK,
        {"requirement": requirement or "Not given", "facts": _render(labelled)},
        FactBulletsOutput,
        known_names=names,
        check=check,
        deadline_seconds=deadline_seconds,
        on_call=on_call,
    )
    seen = {""}
    bullets: list[CheckedBullet] = []
    for item in generation.output.bullets:
        text = clean_bullet(item.text)
        if text.casefold() in seen or len(bullets) == MAX_BULLETS:
            continue
        seen.add(text.casefold())
        cited = [labelled[label] for label in dict.fromkeys(item.source_ids)]
        status, flags = check_against_source(
            gateway,
            text,
            _evidence(cited, requirement, keywords),
            seconds_left=deadline - time.monotonic(),
            known_names=names,
            on_call=on_call,
        )
        bullets.append(
            CheckedBullet(text, item.rationale.strip(), [f.id for f in cited], status, flags)
        )
    return FactBulletsResult(bullets, generation)


def write_interview_questions(
    gateway: LlmGateway,
    requirements: Mapping[str, str],
    *,
    job_title: str = "",
    known_names: Iterable[str] = (),
    deadline_seconds: float = 60.0,
    on_call: Callable[[CallRecord], None] | None = None,
) -> list[tuple[str, str]]:
    """Likely questions as pairs of requirement ID and question, in the order of the job."""
    labelled = {f"R{index}": key for index, key in enumerate(requirements, start=1)}

    def check(output: InterviewQuestionsOutput, _inputs: Mapping[str, str]) -> None:
        if unknown := [
            q.requirement_id for q in output.questions if q.requirement_id not in labelled
        ]:
            raise ValueError(f"These requirement_ids do not exist: {', '.join(unknown)}")
        if not any(q.question.strip() for q in output.questions):
            raise ValueError("questions needs at least one question")

    generation = gateway.run(
        QUESTIONS_TASK,
        {
            "job_title": job_title or "Not given",
            "requirements": "\n".join(
                f"[{label}] {_one_line(requirements[key])}" for label, key in labelled.items()
            ),
        },
        InterviewQuestionsOutput,
        known_names=known_names,
        check=check,
        deadline_seconds=deadline_seconds,
        on_call=on_call,
    )
    found: list[tuple[str, str]] = []
    for label, key in labelled.items():
        texts = (
            _one_line(q.question) for q in generation.output.questions if q.requirement_id == label
        )
        unique = list(dict.fromkeys(text for text in texts if text))
        found.extend((key, text) for text in unique[:MAX_QUESTIONS_PER_REQUIREMENT])
    return found


def write_star_answer(
    gateway: LlmGateway,
    question: str,
    facts: Sequence[FactSource],
    *,
    requirement: str = "",
    known_names: Iterable[str] = (),
    deadline_seconds: float = 90.0,
    on_call: Callable[[CallRecord], None] | None = None,
) -> CheckedStarAnswer:
    """Draft a STAR answer from facts and check it against the ones it cites."""
    deadline = time.monotonic() + deadline_seconds
    names = list(known_names)
    labelled = _label(facts)

    def read_parts(output: StarAnswerOutput) -> dict[StarPart, str]:
        return {part: _one_line(str(getattr(output, part))) for part in STAR_PARTS}

    def check(output: StarAnswerOutput, _inputs: Mapping[str, str]) -> None:
        if any(read_parts(output).values()):
            _check_sources(output.source_ids, labelled)

    generation = gateway.run(
        STAR_TASK,
        {
            "question": _one_line(question),
            "requirement": requirement or "Not given",
            "facts": _render(labelled),
        },
        StarAnswerOutput,
        known_names=names,
        check=check,
        deadline_seconds=deadline_seconds,
        on_call=on_call,
    )
    parts = read_parts(generation.output)
    if not any(parts.values()):
        return CheckedStarAnswer(parts, [], "empty", [], generation)
    cited = [labelled[label] for label in dict.fromkeys(generation.output.source_ids)]
    status, flags = check_against_source(
        gateway,
        "\n".join(text for text in parts.values() if text),
        _evidence(cited, requirement, ()),
        seconds_left=deadline - time.monotonic(),
        known_names=names,
        on_call=on_call,
    )
    return CheckedStarAnswer(parts, [fact.id for fact in cited], status, flags, generation)
