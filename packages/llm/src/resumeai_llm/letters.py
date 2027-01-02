"""Cover letters and recruiter messages, checked by Truth Guard against the resume."""

from __future__ import annotations

import re
import time
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from typing import Literal

from pydantic import BaseModel, Field

from resumeai_llm.bullet_rewrite import SEMANTIC_DEADLINE_SECONDS, RewriteStatus
from resumeai_llm.errors import LlmError
from resumeai_llm.gateway import CallRecord, GatewayResult, LlmGateway
from resumeai_llm.languages import LANGUAGES, describe_language, is_english
from resumeai_llm.tailor_run import run_semantic_check
from resumeai_llm.truth_guard import SourceEvidence, TruthFlag, validate_proposal

COVER_LETTER_TASK = "cover_letter"
MESSAGE_TASK = "recruiter_message"
CHECK_TASK = "truth_guard_letter"

LetterKind = Literal["cover_letter", "linkedin", "email"]
MessageChannel = Literal["linkedin", "email"]
Tone = Literal["professional", "friendly", "confident"]
Length = Literal["short", "medium", "long"]

# LinkedIn cuts off the note of a connection request here. The limit for emails is our own.
CHARACTER_LIMITS: dict[MessageChannel, int] = {"linkedin": 300, "email": 1200}
SUBJECT_LIMIT = 100

TONES: dict[Tone, str] = {
    "professional": "Professional: polite, factual and calm",
    "friendly": "Friendly: warm and natural, still respectful",
    "confident": "Confident: direct and assured, without exaggeration",
}
LENGTHS: dict[Length, str] = {
    "short": "Two short paragraphs, about 120 words",
    "medium": "Three paragraphs, about 220 words",
    "long": "Four paragraphs, about 330 words",
}
# The rules speak of source bullets and entries, which a letter does not have.
RULE_REASONS: dict[str, str] = {
    "number": "The resume does not show this number.",
    "date": "The resume does not show this date.",
    "title": "The resume does not show this title or level.",
    "employer": "The resume does not show this employer or organization.",
    "tech": "The resume does not show this skill or technology.",
}
MAX_ATTEMPTS = 2


class CoverLetterOutput(BaseModel):
    """Reply to the ``cover_letter`` prompt."""

    paragraphs: list[str]


class RecruiterMessageOutput(BaseModel):
    """Reply to the ``recruiter_message`` prompt."""

    subject: str
    body: str = Field(min_length=1)


@dataclass(frozen=True)
class LetterEvidence:
    """What a letter may say about its sender, and the job it is for.

    ``rules`` holds the same resume in the form the rules need, with the dates kept apart so that
    "2024-06" does not support the number 6.
    """

    resume_text: str
    rules: SourceEvidence
    job_title: str
    company: str = ""

    @property
    def target(self) -> str:
        return " at ".join(part for part in (self.job_title, self.company) if part)


@dataclass(frozen=True)
class LetterResult:
    """A complete letter, one paragraph per line, and the verdict of Truth Guard."""

    subject: str
    body: str
    status: RewriteStatus
    flags: list[TruthFlag]
    generation: GatewayResult[CoverLetterOutput] | GatewayResult[RecruiterMessageOutput]


_Draft = tuple[str, str, GatewayResult[CoverLetterOutput] | GatewayResult[RecruiterMessageOutput]]


def count_characters(text: str) -> int:
    """Length in UTF-16 units, which is how browsers and LinkedIn count."""
    return len(text.encode("utf-16-le")) // 2


def _plain(text: str) -> str:
    return " ".join(re.sub(r"\*\*(.+?)\*\*", r"\1", text).split())


def _phrase(text: str) -> str:
    """A pattern for a name, whatever the spacing between its words."""
    return rf"(?<!\w){r'\s+'.join(map(re.escape, text.split()))}(?!\w)"


def _hide_target(text: str, evidence: LetterEvidence) -> str:
    """Remove mentions of the job applied for, which would look like invented titles or employers.

    A title only counts as such next to a word like "role" or "applying for". Anywhere else it is
    a claim about the person.
    """
    if evidence.job_title.strip():
        title = _phrase(evidence.job_title)
        nouns = r"(?:role|position|opening|vacancy|opportunity|job|post|application)"
        text = re.sub(
            rf"(?<!\bmy )(?<!\bmy current )(?<!\bmy previous )(?<!\bmy last )"
            rf"{title}(?=\s+{nouns}\b)"
            rf"|(?<=\brole of ){title}|(?<=\bposition of ){title}"
            rf"|(?<=\bfor the ){title}|(?<=\bapplying for ){title}|(?<=\bapplication for ){title}",
            "advertised",
            text,
            flags=re.IGNORECASE,
        )
    if evidence.company.strip():
        text = re.sub(_phrase(evidence.company), "the company", text, flags=re.IGNORECASE)
    return text


def _check_target_employer(text: str, evidence: LetterEvidence) -> list[TruthFlag]:
    """Flag claims to have worked for the company that the letter is addressed to."""
    if not evidence.company.strip():
        return []
    company = _phrase(evidence.company)
    if re.search(company, evidence.resume_text, re.IGNORECASE):
        return []
    claim = re.search(
        rf"\b(?:worked|employed|interned|consulted|contracted|my time|my years|my role|while)\s+"
        rf"(?:at|for|with|by|in)\s+{company}",
        text,
        re.IGNORECASE,
    )
    if claim is None:
        return []
    return [
        TruthFlag(
            kind="employer",
            value=" ".join(claim[0].split()),
            reason=f"The resume does not show any work for {evidence.company}.",
        )
    ]


def find_rule_flags(
    body: str, evidence: LetterEvidence, subject: str = "", language: str = "en"
) -> list[TruthFlag]:
    """The part of the check that needs no AI."""
    if evidence.job_title.strip():
        # A subject line names the job in many ways, such as "Application: Senior Engineer".
        subject = re.sub(_phrase(evidence.job_title), "", subject, flags=re.IGNORECASE)
    flags: list[TruthFlag] = []
    # One at a time, or "Application for" and "Hello" would read as one phrase.
    for text in (subject.strip(), body.strip()):
        if text:
            if is_english(language):
                flags += _check_target_employer(text, evidence)
            flags += (
                replace(flag, reason=RULE_REASONS.get(flag.kind, flag.reason))
                for flag in validate_proposal(
                    _hide_target(text, evidence), evidence.rules, language=language
                )
            )
    return list(dict.fromkeys(flags))


def check_letter(
    gateway: LlmGateway,
    body: str,
    evidence: LetterEvidence,
    *,
    subject: str = "",
    language: str = "en",
    seconds_left: float = SEMANTIC_DEADLINE_SECONDS,
    known_names: Iterable[str] = (),
    on_call: Callable[[CallRecord], None] | None = None,
) -> tuple[RewriteStatus, list[TruthFlag]]:
    """Run the rules, and the semantic check when they find nothing."""
    if flags := find_rule_flags(body, evidence, subject, language):
        return "blocked", flags
    if seconds_left <= 0:
        return "unverified", []
    semantic = run_semantic_check(
        gateway,
        f"{subject}\n{body}".strip(),
        SourceEvidence(source_texts=(evidence.resume_text,)),
        task=CHECK_TASK,
        extra_inputs={"target_job": evidence.target or "Not given"},
        known_names=known_names,
        deadline_seconds=min(seconds_left, SEMANTIC_DEADLINE_SECONDS),
        on_call=on_call,
    )
    if semantic.flags:
        return "blocked", semantic.flags
    return ("passed" if semantic.status == "passed" else "unverified"), []


def _wrap(lines: Sequence[str], greeting: str, closing: str, name: str) -> str:
    return "\n".join(part for part in (greeting, *lines, closing, name) if part)


def write_letter(
    gateway: LlmGateway,
    kind: LetterKind,
    evidence: LetterEvidence,
    *,
    job_details: str,
    tone: Tone = "professional",
    length: Length = "medium",
    language: str = "en",
    sender: str = "",
    known_names: Iterable[str] = (),
    deadline_seconds: float = 100.0,
    on_call: Callable[[CallRecord], None] | None = None,
) -> LetterResult:
    """Write a cover letter or message. A blocked draft is written once more without its flags."""
    deadline = time.monotonic() + deadline_seconds
    names = list(known_names)
    sender = _plain(sender)
    result: LetterResult | None = None

    for _ in range(MAX_ATTEMPTS):
        inputs = {
            "language": describe_language(language),
            "tone": TONES[tone],
            "avoid": "\n".join(f"- {f.value}: {f.reason}" for f in result.flags)
            if result
            else "Nothing",
            "job": "\n".join(
                part
                for part in (
                    f"Job title: {evidence.job_title}",
                    f"Company: {evidence.company}" if evidence.company else "",
                    job_details,
                )
                if part
            ),
            "resume": evidence.resume_text,
        }
        seconds_left = deadline - time.monotonic()
        if result is not None and seconds_left <= 0:
            break
        try:
            draft: _Draft
            if kind == "cover_letter":
                draft = _write_cover_letter(
                    gateway, inputs, length, language, sender, names, seconds_left, on_call
                )
            else:
                draft = _write_message(
                    gateway, inputs, kind, language, sender, names, seconds_left, on_call
                )
        except LlmError:
            if result is None:
                raise
            break
        subject, body, generation = draft
        status, flags = check_letter(
            gateway,
            body,
            evidence,
            subject=subject,
            language=language,
            seconds_left=deadline - time.monotonic(),
            known_names=names,
            on_call=on_call,
        )
        result = LetterResult(subject, body, status, flags, generation)
        if status != "blocked":
            break
    assert result is not None
    return result


def _write_cover_letter(
    gateway: LlmGateway,
    inputs: dict[str, str],
    length: Length,
    language: str,
    sender: str,
    names: list[str],
    seconds: float,
    on_call: Callable[[CallRecord], None] | None,
) -> tuple[str, str, GatewayResult[CoverLetterOutput]]:
    def check(output: CoverLetterOutput, _inputs: Mapping[str, str]) -> None:
        if not any(_plain(text) for text in output.paragraphs):
            raise ValueError("paragraphs needs at least one paragraph with text")

    generation = gateway.run(
        COVER_LETTER_TASK,
        {**inputs, "length": LENGTHS[length]},
        CoverLetterOutput,
        resume_input="resume",
        known_names=names,
        check=check,
        deadline_seconds=seconds,
        on_call=on_call,
    )
    paragraphs = [_plain(text) for text in generation.output.paragraphs]
    words = LANGUAGES[language]
    body = _wrap(paragraphs, words.greeting, words.closing, sender)
    return "", body, generation


def _write_message(
    gateway: LlmGateway,
    inputs: dict[str, str],
    channel: MessageChannel,
    language: str,
    sender: str,
    names: list[str],
    seconds: float,
    on_call: Callable[[CallRecord], None] | None,
) -> tuple[str, str, GatewayResult[RecruiterMessageOutput]]:
    def wrap(body: str) -> str:
        if channel == "linkedin":
            return _plain(body)
        text = "\n\n".join(_plain(line) for line in body.splitlines() if line.strip())
        words = LANGUAGES[language]
        return f"{words.email_greeting}\n\n{text}\n\n{words.email_closing}\n{sender}".strip()

    limit = CHARACTER_LIMITS[channel]

    def check(output: RecruiterMessageOutput, _inputs: Mapping[str, str]) -> None:
        if not output.body.strip():
            raise ValueError("body is empty")
        if channel == "email" and not output.subject.strip():
            raise ValueError("subject is empty")
        if (size := count_characters(wrap(output.body))) > limit:
            raise ValueError(f"body is {size - limit} characters too long. Write a shorter one")
        if count_characters(output.subject) > SUBJECT_LIMIT:
            raise ValueError(f"subject may have at most {SUBJECT_LIMIT} characters")

    generation = gateway.run(
        MESSAGE_TASK,
        # Models count badly, so they are asked for less than what is allowed.
        {**inputs, "channel": channel, "max_characters": str(int(limit * 0.8))},
        RecruiterMessageOutput,
        resume_input="resume",
        known_names=names,
        check=check,
        deadline_seconds=seconds,
        on_call=on_call,
    )
    subject = _plain(generation.output.subject) if channel == "email" else ""
    return subject, wrap(generation.output.body), generation
