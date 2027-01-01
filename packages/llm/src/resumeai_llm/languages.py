"""The languages that resumes and letters can be written in."""

import re
from dataclasses import dataclass
from typing import Literal

Language = Literal["en", "de", "es", "fr", "it", "nl", "pt"]
# "auto" keeps the language of the resume.
TailorLanguage = Literal["auto", "en", "de", "es", "fr", "it", "nl", "pt"]


@dataclass(frozen=True)
class LanguageInfo:
    """A language, and the fixed parts of a letter in it."""

    name: str
    greeting: str
    closing: str
    email_greeting: str
    email_closing: str


LANGUAGES: dict[str, LanguageInfo] = {
    "en": LanguageInfo("English", "Dear Hiring Manager,", "Sincerely,", "Hello,", "Best regards,"),
    "de": LanguageInfo(
        "German",
        "Sehr geehrte Damen und Herren,",
        "Mit freundlichen Grüßen",
        "Guten Tag,",
        "Mit freundlichen Grüßen",
    ),
    "es": LanguageInfo(
        "Spanish", "Estimado equipo de selección:", "Atentamente,", "Hola:", "Un saludo,"
    ),
    "fr": LanguageInfo("French", "Madame, Monsieur,", "Cordialement,", "Bonjour,", "Cordialement,"),
    "it": LanguageInfo(
        "Italian",
        "Gentile responsabile delle selezioni,",
        "Cordiali saluti,",
        "Buongiorno,",
        "Cordiali saluti,",
    ),
    "nl": LanguageInfo(
        "Dutch",
        "Geachte heer, mevrouw,",
        "Met vriendelijke groet,",
        "Goedendag,",
        "Met vriendelijke groet,",
    ),
    "pt": LanguageInfo(
        "Portuguese",
        "Prezada equipe de recrutamento,",
        "Atenciosamente,",
        "Olá,",
        "Atenciosamente,",
    ),
}


def describe_language(code: str) -> str:
    """The language as a prompt names it."""
    return LANGUAGES[code].name if code in LANGUAGES else "The language of the resume"


def is_english(code: str) -> bool:
    """Whether the rules for English sentences apply. They always did when none is given."""
    return code in ("en", "auto")


_SCALE_WORDS = (
    (r"tausend|mil|mille|mila|duizend", "thousand"),
    (
        r"millionen|million|mio\.?|millón|millones|millions?|milioni|milione|miljoen|milhão|milhões",
        "million",
    ),
    (r"milliarden|milliarde|mrd\.?|milliards?|miliardi|miliardo|miljard|bilhões|bilhão", "billion"),
    (r"prozent|por ciento|pour cent|per cento|procent|por cento", "%"),
)


def normalise_numbers(text: str) -> str:
    """Rewrite "1.200,5" and "2 Millionen" the English way, so that numbers can be compared."""
    # Thousands are grouped with a dot, a space or an apostrophe, and decimals follow a comma.
    text = re.sub(
        r"(?<![\d.,])\d{1,3}(?:[.\u00a0\u202f '’]\d{3})+(?!\d)",  # noqa: RUF001
        lambda match: re.sub(r"\D", "", match[0]),
        text,
    )
    text = re.sub(r"(?<=\d),(?=\d{1,2}(?!\d))", ".", text)
    for words, english in _SCALE_WORDS:
        text = re.sub(rf"(?<=\d)\s*(?:{words})(?!\w)", f" {english}", text, flags=re.IGNORECASE)
    return text
