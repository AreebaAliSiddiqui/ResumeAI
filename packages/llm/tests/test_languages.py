"""Output in other languages than English, and what Truth Guard still checks there."""

import json
from typing import get_args

import pytest

from resumeai_llm.gateway import LlmGateway
from resumeai_llm.languages import LANGUAGES, Language, TailorLanguage, normalise_numbers
from resumeai_llm.letters import LetterKind, LetterResult, write_letter
from resumeai_llm.quick_tailor import tailor_resume
from resumeai_llm.tailor_run import TailorTargetInput, generate_tailor_proposals
from resumeai_llm.truth_guard import SourceEvidence, validate_proposal
from test_letters import EVIDENCE, _letter, _Provider

SOURCE = SourceEvidence(
    source_texts=("Cut costs by 1,200.5 euros for 2M users, 35% faster, using Python",),
    employer="Northwind",
    start_date="2021-06",
)


def _write(provider: _Provider, kind: LetterKind, language: str) -> LetterResult:
    return write_letter(
        LlmGateway([provider]),
        kind,
        EVIDENCE,
        job_details="",
        language=language,
        sender="Amelia Hart",
        known_names=["Amelia Hart"],
    )


def test_every_language_is_complete() -> None:
    assert set(get_args(Language)) == set(LANGUAGES)
    assert set(get_args(TailorLanguage)) == {"auto", *LANGUAGES}
    for info in LANGUAGES.values():
        assert all(vars(info).values())


def test_letters_open_and_close_in_their_language() -> None:
    provider = _Provider(_letter("Bei Northwind habe ich 3 Dienste umgezogen."))
    result = _write(provider, "cover_letter", "de")
    assert result.status == "passed"
    assert result.body.splitlines() == [
        "Sehr geehrte Damen und Herren,",
        "Bei Northwind habe ich 3 Dienste umgezogen.",
        "Mit freundlichen Grüßen",
        "Amelia Hart",
    ]
    assert "<language>German</language>" in provider.sent[0].messages[-1].content

    provider = _Provider({"subject": "Poste SRE", "body": "Chez Northwind, 3 services."})
    result = _write(provider, "email", "fr")
    assert result.body.startswith("Bonjour,\n\n")
    assert result.body.endswith("Cordialement,\nAmelia Hart")


def test_an_invented_number_is_blocked_in_every_language() -> None:
    draft = _letter("Ich habe die Kosten um 40 Prozent gesenkt.")
    result = _write(_Provider(draft, draft), "cover_letter", "de")
    assert (result.status, [flag.kind for flag in result.flags]) == ("blocked", ["number"])


def test_the_semantic_check_decides_about_titles_and_employers() -> None:
    flag = {"kind": "employer", "value": "bei Fabrikam", "reason": "Not shown."}
    draft = _letter("Ich habe bei Fabrikam gearbeitet.")
    result = _write(_Provider(draft, draft, flags=[flag]), "cover_letter", "de")
    assert (result.status, result.flags[0].source) == ("blocked", "semantic")


@pytest.mark.parametrize(
    ("language", "text"),
    [
        ("de", "1.200,5 Euro gespart, 2 Millionen Nutzer, 35 Prozent schneller mit Python"),
        ("fr", "1\u202f200,5 euros pour 2 millions d'utilisateurs, 35 % plus vite"),
        ("es", "1.200,5 euros para 2 millones de usuarios, un 35 % más rápido"),
        ("pt", "1.200,5 euros para 2 milhões de usuários, 35 por cento mais rápido"),
        # A model may keep the English way of writing numbers.
        ("nl", "35% sneller, de helft double voor 2M gebruikers"),
    ],
)
def test_localised_numbers_match_their_source(language: str, text: str) -> None:
    assert validate_proposal(text, SOURCE, language=language) == []


def test_rules_that_still_apply() -> None:
    flags = validate_proposal(
        "Seit 2015 für 3 Millionen Nutzer mit Kubernetes", SOURCE, language="de"
    )
    assert {flag.kind for flag in flags} == {"date", "number", "tech"}
    assert normalise_numbers("am 3.5.2021 um 12:30, Version 1.2.3") == (
        "am 3.5.2021 um 12:30, Version 1.2.3"
    )


def test_tailoring_names_the_language() -> None:
    provider = _Provider(
        {"resume_text": "PROFIL\nText", "gaps": []},
        {"proposals": [{"target_id": "a", "proposed_text": "Texte", "rationale": "Fits."}]},
        {"resume_text": "SUMMARY\nText", "gaps": []},
    )
    gateway = LlmGateway([provider])
    tailor_resume(gateway, "Some resume", "A job", language="de")
    target = TailorTargetInput(target_id="a", section="work", original_text="Text")
    generate_tailor_proposals(gateway, [target], "A job", language="fr")
    tailor_resume(gateway, "Some resume", "A job")
    sent = [json.dumps([m.content for m in request.messages]) for request in provider.sent]
    assert "<language>German</language>" in sent[0]
    assert "<language>French</language>" in sent[1]
    assert "<language>The language of the resume</language>" in sent[2]
