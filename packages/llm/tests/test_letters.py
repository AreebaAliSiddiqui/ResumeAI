"""Letters and messages may only say what the resume says about their sender."""

from __future__ import annotations

import json
from typing import Any

import pytest

from resumeai_llm.errors import LlmFailedError
from resumeai_llm.gateway import LlmGateway
from resumeai_llm.letters import (
    CHARACTER_LIMITS,
    LetterEvidence,
    LetterKind,
    LetterResult,
    count_characters,
    find_rule_flags,
    write_letter,
)
from resumeai_llm.providers import ChatRequest, Completion
from resumeai_llm.truth_guard import SourceEvidence

TEXTS = ("Amelia Hart", "Engineer", "Northwind", "Moved 3 services to Kubernetes")
EVIDENCE = LetterEvidence(
    resume_text="\n".join((*TEXTS, "amelia@example.com", "2021-06")),
    rules=SourceEvidence(source_texts=TEXTS, start_date="2021-06", job_terms=("Terraform",)),
    job_title="Senior Platform Engineer",
    company="Fabrikam",
)
GOOD = "I am applying for the Senior Platform Engineer role. At Northwind I moved 3 services."


class _Provider:
    name = "test"
    model = "static"

    def __init__(self, *drafts: Any, flags: Any = ()) -> None:
        self.drafts = list(drafts)
        self.flags = flags
        self.sent: list[ChatRequest] = []

    def complete(self, request: ChatRequest, timeout: float) -> Completion:
        self.sent.append(request)
        if request.schema_name == "truth_guard_letter":
            return Completion(
                self.flags if isinstance(self.flags, str) else json.dumps({"flags": [*self.flags]})
            )
        return Completion(json.dumps(self.drafts.pop(0) if self.drafts else {}))


def _write(provider: _Provider, kind: LetterKind = "cover_letter") -> LetterResult:
    return write_letter(
        LlmGateway([provider]),
        kind,
        EVIDENCE,
        job_details="Terraform is required.",
        sender="Amelia Hart",
        known_names=["Amelia Hart"],
    )


def _letter(*paragraphs: str) -> dict[str, Any]:
    return {"paragraphs": list(paragraphs)}


def test_a_cover_letter_is_complete_and_hides_personal_data() -> None:
    provider = _Provider(_letter(GOOD, " ", "I would like\nto talk."))
    result = _write(provider)
    assert result.status == "passed"
    assert result.body.splitlines() == [
        "Dear Hiring Manager,",
        GOOD,
        "I would like to talk.",
        "Sincerely,",
        "Amelia Hart",
    ]
    sent = " ".join(message.content for r in provider.sent for message in r.messages)
    assert "Senior Platform Engineer at Fabrikam" in sent
    assert "Amelia" not in sent
    assert "amelia@example.com" not in sent


@pytest.mark.parametrize(
    ("text", "kind"),
    [
        ("I cut costs by 40%.", "number"),
        ("I led a team of 6 engineers.", "number"),
        ("I worked there until 2024.", "date"),
        ("As a Senior Platform Engineer, I moved services.", "title"),
        ("In my Senior Platform Engineer role I moved services.", "title"),
        ("I moved services to Kubernetes with Terraform.", "tech"),
        ("I moved services at Contoso.", "employer"),
        ("I have worked at Fabrikam before.", "employer"),
    ],
)
def test_rules_flag_fabrications(text: str, kind: str) -> None:
    assert [flag.kind for flag in find_rule_flags(text, EVIDENCE)] == [kind]


@pytest.mark.parametrize(
    "text",
    [
        GOOD,
        "I am applying for the Senior Platform Engineer position at Fabrikam.",
        "I would like to work for Fabrikam and to discuss the role with Fabrikam.",
        "Dear Hiring Manager,\nThank you.\nSincerely,\nAmelia Hart",
    ],
)
@pytest.mark.parametrize(
    "subject",
    ["Application: Senior Platform Engineer", "Application for Senior Platform Engineer"],
)
def test_rules_accept_the_job_applied_for(text: str, subject: str) -> None:
    assert find_rule_flags(text, EVIDENCE, subject) == []


def test_the_subject_is_checked_apart_from_the_message() -> None:
    subject = "Application for Senior Platform Engineer"
    assert find_rule_flags(f"Hello,\n\n{GOOD}", EVIDENCE, subject) == []
    flags = find_rule_flags(GOOD, EVIDENCE, "40% lower costs")
    assert [(flag.kind, flag.reason) for flag in flags] == [
        ("number", "The resume does not show this number.")
    ]


def test_a_blocked_draft_is_written_once_more() -> None:
    provider = _Provider(_letter("I cut costs by 40%."), _letter(GOOD))
    assert _write(provider).status == "passed"
    assert "- 40%: " in provider.sent[1].messages[0].content

    provider = _Provider(_letter("I cut costs by 40%."), _letter("I cut costs by 50%."))
    result = _write(provider)
    assert (result.status, result.flags[0].value) == ("blocked", "50%")
    assert len(provider.sent) == 2


def test_the_first_draft_is_kept_when_the_second_fails() -> None:
    result = _write(_Provider(_letter("I cut costs by 40%.")))
    assert (result.status, result.flags[0].value) == ("blocked", "40%")


def test_the_semantic_check_blocks_and_never_passes_on_failure() -> None:
    flag = {"kind": "semantic", "value": "I love it", "reason": "Not in the resume."}
    blocked = _write(_Provider(_letter(GOOD), _letter(GOOD), flags=[flag]))
    assert (blocked.status, blocked.flags[0].source) == ("blocked", "semantic")
    assert _write(_Provider(_letter(GOOD), flags="not json")).status == "unverified"


def test_messages_fit_their_limits() -> None:
    limit = CHARACTER_LIMITS["linkedin"]
    too_long = {"subject": "Ignored", "body": "Hi, " + "I moved services. " * 20}
    provider = _Provider(too_long, {"subject": "Ignored", "body": f"Hi, {GOOD}"})
    result = _write(provider, "linkedin")
    assert (result.subject, result.body) == ("", f"Hi, {GOOD}")
    assert count_characters(result.body) <= limit
    assert "characters too long" in provider.sent[1].messages[-1].content

    provider = _Provider({"subject": "Senior Platform Engineer", "body": f"{GOOD}\nCan we talk?"})
    email = _write(provider, "email")
    assert (email.status, email.subject) == ("passed", "Senior Platform Engineer")
    assert email.body == (f"Hello,\n\n{GOOD}\n\nCan we talk?\n\nBest regards,\nAmelia Hart")


def test_an_empty_letter_is_an_error() -> None:
    with pytest.raises(LlmFailedError):
        _write(_Provider(_letter(" "), _letter(), _letter()))


def test_characters_are_counted_like_in_a_browser() -> None:
    assert count_characters("aé👋") == 4
