"""Privacy Shield: nothing personal leaves, and everything comes back exactly."""

import re

import pytest

from resumeai_llm import privacy
from resumeai_llm.errors import PrivacyError
from resumeai_llm.privacy import PrivacyShield

RESUME = """JOSÉ NÚÑEZ GARCÍA
Senior Software Engineer | Austin, TX | (512) 555-0147 | jose.nunez@example.com
742 Evergreen Terrace, Apt 4B, Austin, TX 78701
linkedin.com/in/jose-nunez-garcia · https://github.com/josenunez?tab=repos · GitHub: josenunez

SUMMARY
José builds APIs with Node.js, Django, Spring Boot, Jenkins, ASP.NET and Socket.io.
EXPERIENCE
Acme Corp, Berlin — Staff Engineer (01/2019 - 03/2021)
• Cut p95 from 1,200 ms to 300 ms and saved $1,250,000 in 2020-2021
• Mentored Priya Raman; reported to Dr. Alan Turing.
• Portfolio www.josenunez.dev/work and Jose_Nunez_Resume.pdf, made by @josenunez
REFERENCES
Maria Lopez, +49 30 901820, maria (at) example (dot) org
"""
JOB = "Hiring manager: Sarah Connor (sarah@skynet.io, 555-201-3344). Python in San Francisco."
PERSONAL = """José Jose NÚÑEZ Nunez josenunez GARCÍA garcia 555-0147 @example Evergreen 78701
linkedin.com github.com Priya Raman Turing Lopez 901820 maria Sarah Connor skynet 3344""".split()


def test_resume_and_job_contain_no_personal_data_and_are_restored_exactly() -> None:
    inputs = {"resume": RESUME, "job": JOB}
    shield = PrivacyShield()
    redacted = shield.redact(inputs, resume="resume")
    sent = "\n".join(redacted.values())
    assert [value for value in PERSONAL if value in sent] == []
    for kept in (
        "Node.js, Django, Spring Boot, Jenkins, ASP.NET and Socket.io",
        "Acme Corp, Berlin — Staff Engineer (01/2019 - 03/2021)",
        "from 1,200 ms to 300 ms and saved $1,250,000 in 2020-2021",
        "Python in San Francisco.",
    ):
        assert kept in sent
    assert {key: shield.restore(text) for key, text in redacted.items()} == inputs
    assert shield.summary.keys() == {"person", "email", "phone", "address", "url", "handle"}


def test_repeated_values_share_a_token_and_each_spelling_is_restored() -> None:
    text = "Jane Doe\nJane Doe, JANE DOE, jane doe, Jane and Doe and Jane"
    shield = PrivacyShield()
    redacted = shield.redact({"resume": text}, resume="resume")["resume"]
    assert not re.search("jane|doe", redacted, re.IGNORECASE)
    tokens = re.findall(r"\[PERSON_\d+\]", redacted)
    assert tokens[0] == tokens[1]
    assert tokens[-1] == tokens[-3]
    assert shield.restore(redacted) == text


def test_account_name_is_hidden_when_the_resume_does_not_start_with_it() -> None:
    text = "Curriculum Vitae\nProfile\nLi Wei-Ling writes code. Files: github.com/x/liweiling"
    shield = PrivacyShield(["Li Wei-Ling", ""])
    redacted = shield.redact({"resume": text}, resume="resume")["resume"]
    assert "Li " not in redacted and "ling" not in redacted.lower()
    assert shield.restore(redacted) == text


@pytest.mark.parametrize(
    "text",
    [
        "Phone: 0300 1234567",
        "Mobile - (021) 3456 7890",
        "+44 20 7946 0958",
        "10 Downing Street, London SW1A 2AA",
        "House No. 12-B, Gulberg III, Lahore",
        "Hauptstraße 5, 10115 Berlin",
        "P.O. Box 1234, Dubai",
        "5 rue des Lilas, 69003 Lyon",
        "12 bis avenue de l'Opéra, 75001 Paris",
        "Calle de Alcalá 15, 28014 Madrid",
        "Via Roma, 12, 00184 Roma",
        "https://example.com/a?name=x#y",
        "my-site.dev",
        "Mr. O'Brien-Smith",
    ],
)
def test_single_values_are_hidden(text: str) -> None:
    shield = PrivacyShield()
    redacted = shield.redact({"text": text})["text"]
    letters_and_digits = re.sub(r"\[[A-Z]+_\d+\]", "", redacted)
    assert not re.search(r"\d", letters_and_digits)
    assert not re.search(
        r"O'Brien|example|my-site|Downing|Gulberg|Haupt|Lilas|Opéra|Alcalá|Roma", redacted
    )
    assert shield.restore(redacted) == text


def test_ordinary_resume_text_is_left_alone() -> None:
    text = (
        "Led 12 engineers from 2018 - 2021 (06/2018 – 12/2021), grew revenue 45% to $3,400,000.\n"  # noqa: RUF001
        "Truck Driver, B.Com graduate, 3 route changes and 2 place settings.\n"
        "Skills: Zendesk, QuickBooks, Node.js/Express, CI/CD, C++, TCP/IP, ISO 27001, "
        "Python 3.12, AWS EC2 and S3"
    )
    shield = PrivacyShield()
    assert shield.redact({"text": text})["text"] == text
    assert shield.summary == {}


def test_text_that_looks_like_a_token_is_not_confused_with_one() -> None:
    text = "Jane Doe\nUses [PERSON_1] and [person 2] as placeholders"
    shield = PrivacyShield()
    redacted = shield.redact({"resume": text}, resume="resume")["resume"]
    assert redacted.startswith("[PERSON_3]")
    assert shield.restore(redacted) == text
    assert shield.unknown_tokens("[PERSON_1] [PERSON_3] [EMAIL_9]") == ["[EMAIL_9]"]


def test_restores_nested_values_and_tokens_that_the_model_reformatted() -> None:
    shield = PrivacyShield()
    shield.redact({"resume": "Jane Doe\njane@doe.org"}, resume="resume")
    reply = {"name": "[person 1]", "links": ["[ EMAIL_1 ]", 3, None]}
    assert shield.restore(reply) == {"name": "Jane Doe", "links": ["jane@doe.org", 3, None]}


def test_nothing_is_sent_when_detection_fails(monkeypatch: pytest.MonkeyPatch) -> None:
    def broken(_text: str) -> None:
        raise OSError("model missing")

    monkeypatch.setattr(privacy, "_detect", broken)
    with pytest.raises(PrivacyError):
        PrivacyShield().redact({"text": "Jane Doe"})


def test_final_check_rejects_a_leftover_value() -> None:
    shield = PrivacyShield()
    shield.redact({"resume": "Jane Doe\njane@doe.org"}, resume="resume")
    shield.check_clean("[PERSON_1]")
    with pytest.raises(PrivacyError, match="email") as caught:
        shield.check_clean("Write to jane@doe.org")
    assert "jane" not in str(caught.value)


def test_document_title_given_as_a_name_is_not_hidden() -> None:
    text = "Curriculum Vitae\nJane Doe\njane@example.com"
    redacted = PrivacyShield(["Curriculum Vitae"]).redact({"resume": text}, resume="resume")
    assert redacted["resume"] == "Curriculum Vitae\n[PERSON_1]\n[EMAIL_1]"


def test_name_labels_and_place_in_the_header_are_kept_apart() -> None:
    text = "Marcus Bell\nAustin, TX\nTelefon: +49 221 5550 134\nEmail: marcus@example.com"
    redacted = PrivacyShield().redact({"resume": text}, resume="resume")["resume"]
    assert redacted == "[PERSON_1]\n[ADDRESS_1]\nTelefon: [PHONE_1]\nEmail: [EMAIL_1]"
