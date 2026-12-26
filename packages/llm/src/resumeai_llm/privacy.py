"""Privacy Shield: swaps personal data for tokens before a request, and back afterwards.

The token map lives only in the ``PrivacyShield`` object of one run. It is never stored or logged.
"""

import logging
import re
import threading
import unicodedata
from collections import Counter
from collections.abc import Iterable, Mapping
from functools import lru_cache
from typing import Any, Literal

from presidio_analyzer import AnalyzerEngine, BatchAnalyzerEngine, RecognizerRegistry
from presidio_analyzer.nlp_engine import NlpEngineProvider
from presidio_analyzer.predefined_recognizers import PhoneRecognizer, SpacyRecognizer

from resumeai_llm.errors import PrivacyError

Kind = Literal["PERSON", "EMAIL", "PHONE", "ADDRESS", "URL", "HANDLE"]
Span = tuple[int, int]

KINDS: tuple[Kind, ...] = ("PERSON", "EMAIL", "PHONE", "ADDRESS", "URL", "HANDLE")
# Models sometimes change the case or the separator, so reading a token is lenient.
TOKEN_RE = re.compile(rf"\[\s*({'|'.join(KINDS)})[\s_-]*(\d+)\s*\]", re.IGNORECASE)

PHONE_REGIONS = tuple(
    "US GB CA AU IE NZ IN PK BD AE SA SG ZA NG KE "
    "DE FR ES IT NL BE CH AT SE NO DK PL PT BR MX".split()
)
HEADER_MAX_LINES = 10
SECTION_HEADINGS = frozenset(
    """summary|profile|professional summary|career summary|executive summary|objective|about|
    about me|experience|work experience|professional experience|employment|employment history|
    work history|education|skills|technical skills|core skills|key skills|core competencies|
    projects|certifications|certificates|languages|volunteering|volunteer experience|awards|
    publications|references|interests|achievements|activities|work|career objective|
    qualifications|training|licenses|licences|hobbies""".replace("\n", "")
    .replace("    ", "")
    .split("|")
)
DOCUMENT_TITLES = frozenset({"resume", "résumé", "cv", "curriculum vitae", "lebenslauf"})
JOB_WORDS = frozenset(
    """engineer developer manager designer analyst architect consultant director lead senior junior
    staff principal head officer specialist administrator scientist intern assistant associate
    coordinator executive accountant nurse teacher software data product project marketing sales
    full stack backend frontend devops cloud security business operations support technician writer
    editor researcher student graduate professional resume cv supervisor cashier operator truck
    warehouse retail customer commercial license licence""".split()
)
# Technology that the name model takes for people or places, and that looks like a web address.
TECH_WORDS = frozenset(
    """ansible airflow angular apache aws azure bash bootstrap cassandra celery cypress datadog
    django docker drupal elasticsearch excel hubspot illustrator indesign mailchimp netsuite
    notion photoshop powerpoint quickbooks sharepoint shopify slack trello xero zendesk
    express fastapi figma flask git github gitlab golang
    grafana graphql gradle hadoop heroku hibernate java javascript jenkins jest jira jquery jupyter
    kafka keras kibana kotlin kubernetes laravel linux looker mariadb matlab maven mongodb mysql
    next.js nginx node.js numpy oracle pandas perl php playwright postgres postgresql power puppet
    pytest python pytorch rabbitmq rails react redis redux ruby rust salesforce sap scala scrum
    selenium sentry snowflake solr spark splunk spring sql svelte swift tableau tailwind tensorflow
    terraform typescript unity vault vercel vite vue vue.js webpack wordpress""".split()
)
TECH_HOSTS = frozenset(
    (
        "asp.net vb.net ado.net ml.net .net socket.io draw.io booking.com deeplearning.ai "
        # Degrees.
        "b.com m.com"
    ).split()
)
# Labels and verbs that the name model takes for names when they stand alone.
NOT_NAMES = frozenset(
    """e-mail email mail telefon telephone phone tel cell mobile handy website linkedin address
    adresse sold led built kept drove taught wrote grew""".split()
)
FILE_ENDINGS = frozenset("js ts jsx tsx mjs py rb go rs java php css html json yml yaml md".split())

EMAIL_RE = re.compile(
    r"[\w.+'-]*[\w+]\s?@\s?[\w-]+(?:\.[\w-]+)+"
    r"|[\w.+-]+\s*[\[(]\s*at\s*[\])]\s*[\w-]+(?:\s*(?:\.|[\[(]\s*dot\s*[\])])\s*[\w-]+)+",
    re.IGNORECASE,
)
_TLDS = (
    "com|org|net|edu|gov|io|dev|me|co|ai|app|info|biz|tech|xyz|site|online|page|blog|cloud|design|"
    "eu|uk|de|fr|es|it|nl|be|ch|at|se|no|dk|pl|pt|ie|us|ca|au|nz|in|pk|bd|ae|sa|sg|za|ng|ke|br|mx"
)
URL_RE = re.compile(
    r"(?:https?://|www\.)[^\s<>\"|]+"
    rf"|(?<![\w@.-])(?:[\w-]+\.)+(?:{_TLDS})(?![\w-]|\.\w)(?:[/?#][^\s<>\"|]*)?"
    r"|(?<![\w@.-])(?:[\w-]+\.)+[a-z]{2,}/[^\s<>\"|]+",
    re.IGNORECASE,
)
AT_HANDLE_RE = re.compile(r"(?<![\w@/.])@[A-Za-z0-9_][\w.-]+")
LABELLED_HANDLE_RE = re.compile(
    r"\b(?:github|gitlab|linkedin|twitter|x|skype|telegram|instagram|facebook|medium|behance|"
    r"dribbble|kaggle|leetcode|stackoverflow|stack overflow|discord)\s*[:/]\s*([\w./@-]{3,})",
    re.IGNORECASE,
)
PHONE_RES = (
    re.compile(r"(?<![\w+])\+\s?\(?\d(?:[\s().\-/]{0,3}\d){6,14}(?!\w)"),
    re.compile(
        r"\b(?:phone|mobile|tel|telephone|cell|whatsapp|call|fax|contact)\b\.?(?:\s*(?:no|number)\b\.?)?"
        r"\s*[:\-]?\s*(\(?\d(?:[\s().\-/]{0,3}\d){5,14})(?!\w)",
        re.IGNORECASE,
    ),
)
YEARS_RE = re.compile(r"(?<!\d)(?:19|20)\d{2}(?!\d)")

_W = r"[^\W\d_][\w.'’-]*"  # noqa: RUF001
_CAP = r"[A-ZÀ-ÖØ-ÞŁŚŻĆ0-9][\w.'’-]*"  # noqa: RUF001
_STREET = (
    "Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Place|Pl|Square|Sq|"
    "Terrace|Way|Parkway|Pkwy|Circle|Highway|Hwy|Crescent|Close|Gardens|Grove|Mews|Colony|Marg|Nagar"
)
_POSTCODE = (
    r"[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}|[A-Z]\d[A-Z]\s?\d[A-Z]\d|[A-Z]{2}\s+\d{5}(?:-\d{4})?"
)
# A space, but not a line break: the line above an address is often the name.
_SP = r"[^\S\r\n]"
# The rest of an address on the same line: ", Springfield, IL 62704".
_ADDRESS_TAIL = rf"(?:,{_SP}*(?:\d{{4,6}}{_SP}+)?{_CAP}(?:{_SP}+{_CAP}){{0,3}}){{0,4}}"
ADDRESS_RES = (
    re.compile(
        rf"(?<!\w)\d{{1,5}}[A-Za-z]?(?:[-/]\d+\w?)?,?\s+(?:{_CAP}\s+){{1,5}}(?:{_STREET})\b\.?"
        rf"(?:,?\s*(?:Apt|Apartment|Suite|Ste|Unit|Flat|Floor|#)\.?\s*[\w-]+)?{_ADDRESS_TAIL}"
    ),
    re.compile(
        r"(?<!\w)[A-ZÄÖÜ][\w-]*(?:straße|strasse|str\.|weg|platz|allee|gasse)\s+\d+\s?[a-z]?\b"
        + _ADDRESS_TAIL
    ),
    re.compile(
        r"(?<!\w)(?:House|Flat|Plot|Apartment|H\.?\s?No)\.?\s*(?:No\.?|\#)?\s*[A-Z]?-?\d+[\w/-]*"
        r"(?:,[^\n|•·]{2,40}){0,5}"
    ),
    # "5 rue des Lilas, 69003 Lyon"
    re.compile(
        rf"(?<!\w)\d{{1,4}}(?:{_SP}?(?:bis|ter))?,?{_SP}+(?i:rue|avenue|boulevard|place|chemin|allée|"
        rf"impasse|quai|route|cours){_SP}+(?:(?:de|du|des|la|le|les){_SP}+|(?:d|l)['’])*"  # noqa: RUF001
        rf"{_CAP}(?:{_SP}+{_CAP}){{0,3}}{_ADDRESS_TAIL}"
    ),
    # "Calle de Alcalá 15, 28014 Madrid"
    re.compile(
        rf"(?<!\w)(?:Calle|Avenida|Paseo|Plaza|Via|Viale|Piazza|Corso|Rua){_SP}+"
        rf"(?:(?:de|del|della|di|da|do|la|las|los){_SP}+)*{_CAP}(?:{_SP}+{_CAP}){{0,3}}"
        rf",?{_SP}+\d{{1,4}}\b{_ADDRESS_TAIL}"
    ),
    re.compile(r"\bP\.?\s?O\.?\s+Box\s+\d+" + _ADDRESS_TAIL, re.IGNORECASE),
    re.compile(rf"(?:{_CAP}(?:{_SP}+{_CAP}){{0,3}},?{_SP}+)?(?<!\w)(?:{_POSTCODE})(?!\w)"),
    re.compile(r"(?im)^[\s•*-]*(?:home\s+)?address\s*:\s*([^\n|]+)"),
)
CITY_STATE_RE = re.compile(rf"{_CAP}(?:{_SP}+{_CAP}){{0,2}},{_SP}*[A-Z]{{2}}(?!\w)")

# A capitalised word, or an initial with its full stop.
_NAME_WORD = r"(?:[^\W\d_a-zß-öø-ÿ]\.|[^\W\d_a-zß-öø-ÿ][^\W\d_]*(?:['’-][^\W\d_]+)*)"  # noqa: RUF001
_PARTICLES = r"(?:(?:de|da|del|der|van|von|bin|al|el|la|le)[ \t]+)*"
_NAME = rf"{_NAME_WORD}(?:[ \t]+{_PARTICLES}{_NAME_WORD}){{0,3}}"
_FULL_NAME = rf"{_NAME_WORD}(?:[ \t]+{_PARTICLES}{_NAME_WORD}){{1,3}}"
_FULL_PLACE = rf"{_NAME_WORD}(?:[ \t]+{_NAME_WORD}){{0,2}}"
TITLED_NAME_RE = re.compile(rf"\b(?:Mr|Mrs|Ms|Miss|Dr|Prof|Professor)\b\.?[ \t]+({_NAME})")
LABELLED_NAME_RE = re.compile(
    r"\b(?i:name|contact|contact person|recruiter|hiring manager|reference|referee|supervisor|"
    rf"line manager|regards)\s*[:,][ \t]*({_NAME})"
)
# The name model often misses a name that directly follows one of these.
PERSON_CONTEXT_RE = re.compile(
    r"\b(?i:mentored|coached|trained|supervised|onboarded|tutored|assisted|managed by|led by|"
    rf"mentored by|supervised by|reports to|reported to|reporting to)[ \t]+({_FULL_NAME})"
)


@lru_cache(maxsize=1)
def _analyzer() -> tuple[BatchAnalyzerEngine, threading.Lock]:
    """Load the language model once per process. It takes a second or two."""
    nlp_engine = NlpEngineProvider(
        nlp_configuration={
            "nlp_engine_name": "spacy",
            "models": [{"lang_code": "en", "model_name": "en_core_web_sm"}],
            "ner_model_configuration": {
                "model_to_presidio_entity_mapping": {
                    "PERSON": "PERSON",
                    "GPE": "LOCATION",
                    "LOC": "LOCATION",
                },
                "labels_to_ignore": (
                    "CARDINAL DATE EVENT FAC LANGUAGE LAW MONEY NORP ORDINAL ORG PERCENT PRODUCT "
                    "QUANTITY TIME WORK_OF_ART"
                ).split(),
            },
        }
    ).create_engine()
    registry = RecognizerRegistry(supported_languages=["en"])
    registry.add_recognizer(SpacyRecognizer(supported_entities=["PERSON", "LOCATION"]))
    registry.add_recognizer(PhoneRecognizer(supported_regions=PHONE_REGIONS))
    # Otherwise it logs a line for every text.
    logging.getLogger("presidio-analyzer").setLevel(logging.WARNING)
    engine = AnalyzerEngine(registry=registry, nlp_engine=nlp_engine, supported_languages=["en"])
    return BatchAnalyzerEngine(analyzer_engine=engine), threading.Lock()


def _fold(text: str) -> str:
    """Remove accents, as people often do in usernames and file names."""
    plain = text.translate(str.maketrans({"ł": "l", "Ł": "L", "ø": "o", "Ø": "O", "ß": "ss"}))
    return "".join(c for c in unicodedata.normalize("NFKD", plain) if not unicodedata.combining(c))


def _heading(line: str) -> str:
    return line.strip(" \t\r\n:•*#-_=").casefold()


def header_length(text: str) -> int:
    """Length of the part above the first section, which holds the contact details."""
    length = lines = 0
    for line in text.splitlines(keepends=True):
        if _heading(line) in SECTION_HEADINGS or lines >= HEADER_MAX_LINES:
            break
        length += len(line)
        lines += bool(line.strip())
    return length


def _header_name(text: str) -> str | None:
    """The candidate's name, which is normally the first line of a resume."""
    for line in text[: header_length(text)].splitlines()[:6]:
        candidate = re.split(r"\s*[|•·,(]\s*|\s{3,}|\s+[-–—]\s+", line.strip())[0]  # noqa: RUF001
        if not candidate or candidate.casefold() in DOCUMENT_TITLES:
            continue
        words = candidate.split()
        if (
            2 <= len(words) <= 5
            and all(re.fullmatch(_W, word) for word in words)
            and words[0][0].isupper()
            and not {word.casefold().strip(".") for word in words} & JOB_WORDS
        ):
            return candidate
        return None
    return None


def _name_pattern(name: str, *, parts: bool) -> str:
    """Match a name as written, in other cases, without accents, and joined as in usernames."""
    words = [w for w in name.split() if any(c.isalpha() for c in w)]
    if not words:
        return ""
    variants = {tuple(words), tuple(_fold(w) for w in words)}
    long_words = [w for w in words if len(w.strip(".")) > 1]
    if len(long_words) >= 2:
        # Without the middle names.
        variants |= {(v[0], v[-1]) for v in [tuple(long_words), tuple(map(_fold, long_words))]}
    options: set[str] = set()
    for variant in variants:
        cases = [variant, *(tuple(f(w) for w in variant) for f in (str.upper, str.title))]
        if len(variant) > 1:
            cases.append(tuple(w.lower() for w in variant))
            options.add(re.escape(", ".join((variant[-1], *variant[:-1]))))
        for words_in_case in cases:
            options.add(r"[\s._-]*".join(re.escape(w) for w in words_in_case))
    if parts:
        for word in long_words:
            if word.casefold().strip(".") in {"de", "da", "del", "der", "van", "von", "bin", "al"}:
                continue
            for form in (word, _fold(word)):
                # Lower case is left alone, because many names are also ordinary words.
                options |= {re.escape(form), re.escape(form.upper()), re.escape(form.title())}
    return "|".join(sorted(options, key=len, reverse=True))


def _strip_span(text: str, start: int, end: int, chars: str) -> Span:
    while end > start and text[end - 1] in chars:
        end -= 1
    while start < end and text[start] in " \t\n":
        start += 1
    return start, end


class PrivacyShield:
    """Redacts the inputs of one run and restores personal data in its output."""

    def __init__(self, known_names: Iterable[str] = ()) -> None:
        # A resume parser may have taken the "Curriculum Vitae" title for the name.
        self._known_names = [
            name.strip()
            for name in known_names
            if name.strip() and name.strip().casefold() not in DOCUMENT_TITLES
        ]
        self._token_by_value: dict[tuple[Kind, str], str] = {}
        self._value_by_key: dict[tuple[str, int], str] = {}
        self._literal_keys: set[tuple[str, int]] = set()
        self._next_number: Counter[str] = Counter()

    # -- redaction -------------------------------------------------------------------------

    def redact(self, inputs: Mapping[str, str], *, resume: str | None = None) -> dict[str, str]:
        """Redact all inputs together, so that a name found in one is also removed from the others.

        ``resume`` names the input that starts with the candidate's contact details.
        """
        for text in inputs.values():
            # Text that already looks like a token must come back unchanged.
            self._literal_keys |= {_token_key(match) for match in TOKEN_RE.finditer(text)}

        names = list(self._known_names)
        if resume is not None and (name := _header_name(inputs[resume])):
            names.append(name)
        for text in inputs.values():
            for pattern in (TITLED_NAME_RE, LABELLED_NAME_RE, PERSON_CONTEXT_RE):
                names += [m[1] for m in pattern.finditer(text) if not _is_other_term(m[1])]
        try:
            detected = {key: _detect(text) for key, text in inputs.items()}
        except Exception as exc:
            raise PrivacyError("Personal data detection failed") from exc
        mentioned = {
            inputs[key][start:end]
            for key, (people, _places, _phones) in detected.items()
            for start, end in people
        }
        patterns = {_name_pattern(name, parts=True) for name in names}
        patterns |= {_name_pattern(name, parts=False) for name in mentioned}
        joined = "|".join(sorted(patterns - {""}, key=len, reverse=True))
        name_re = re.compile(rf"(?<![^\W\d_])(?:{joined})(?![^\W\d_])") if joined else None

        # A username is only recognisable next to its label, but may be repeated elsewhere.
        contact = inputs[resume][: header_length(inputs[resume])] if resume is not None else ""
        handles = {match[1].rstrip(".") for match in LABELLED_HANDLE_RE.finditer(contact)}

        redacted: dict[str, str] = {}
        for key, text in inputs.items():
            _people, places, phones = detected[key]
            header = header_length(text) if key == resume else 0
            redacted[key] = self._replace(
                text, _find(text, header, phones, places, name_re, handles)
            )
        return redacted

    def _replace(self, text: str, found: list[tuple[Kind, Span]]) -> str:
        """Replace the spans. Earlier entries win where they overlap."""
        pieces: list[tuple[Span, Kind]] = []
        taken = bytearray(len(text))
        for kind, (start, end) in found:
            position = start
            while position < end:
                if taken[position]:
                    position += 1
                    continue
                stop = position
                while stop < end and not taken[stop]:
                    taken[stop] = 1
                    stop += 1
                pieces.append(((position, stop), kind))
                position = stop
        parts: list[str] = []
        position = 0
        for (start, end), kind in sorted(pieces):
            start, end = _strip_span(text, start, end, " \t\n")
            value = text[start:end]
            if any(c.isalnum() for c in value):
                parts += [text[position:start], self._token(kind, value)]
                position = end
        return "".join([*parts, text[position:]])

    def _token(self, kind: Kind, value: str) -> str:
        token = self._token_by_value.get((kind, value))
        if token is None:
            self._next_number[kind] += 1
            while (kind, self._next_number[kind]) in self._literal_keys:
                self._next_number[kind] += 1
            number = self._next_number[kind]
            token = f"[{kind}_{number}]"
            self._token_by_value[(kind, value)] = token
            self._value_by_key[(kind, number)] = value
        return token

    # -- restoration -----------------------------------------------------------------------

    def restore(self, value: Any) -> Any:
        """Put personal data back into a string, or into every string of a JSON value."""
        if isinstance(value, str):
            return TOKEN_RE.sub(
                lambda match: self._value_by_key.get(_token_key(match), match[0]), value
            )
        if isinstance(value, list):
            return [self.restore(item) for item in value]
        if isinstance(value, dict):
            return {self.restore(key): self.restore(item) for key, item in value.items()}
        return value

    def unknown_tokens(self, text: str) -> list[str]:
        """Tokens that the model made up and that cannot be restored."""
        known = self._value_by_key.keys() | self._literal_keys
        return sorted({m[0] for m in TOKEN_RE.finditer(text) if _token_key(m) not in known})

    # -- reporting -------------------------------------------------------------------------

    @property
    def summary(self) -> dict[str, int]:
        """How many different values of each kind were hidden."""
        counts = Counter(kind for kind, _value in self._token_by_value)
        return {kind.lower(): counts[kind] for kind in KINDS if counts[kind]}

    def check_clean(self, text: str) -> None:
        """Last check before sending: none of the hidden values may still be in the text."""
        for kind, value in self._token_by_value:
            # A town is only hidden in the contact details, so it may appear elsewhere.
            if kind != "ADDRESS" and _whole_word(value).search(text):
                raise PrivacyError(f"A {kind.lower()} was still present in an outgoing request")


def _whole_word(value: str) -> re.Pattern[str]:
    return re.compile(rf"(?<!\w){re.escape(value)}(?!\w)")


def _token_key(match: re.Match[str]) -> tuple[str, int]:
    return match[1].upper(), int(match[2])


def _is_other_term(value: str) -> bool:
    """Whether a capitalised phrase is a technology or a job title rather than a name."""
    words = {word.casefold().strip(".,") for word in value.split()}
    if value.casefold().strip(" .:•*-") in NOT_NAMES:
        return True
    return bool(words & (TECH_WORDS | JOB_WORDS)) or value.casefold() in TECH_HOSTS


def _detect(text: str) -> tuple[list[Span], list[Span], list[Span]]:
    """Find people, places and phone numbers with Presidio, one line at a time."""
    lines: list[tuple[int, str]] = []
    offset = 0
    for line in text.splitlines(keepends=True):
        if line.strip():
            lines.append((offset, line.rstrip("\r\n")))
        offset += len(line)
    engine, lock = _analyzer()
    with lock:
        results = engine.analyze_iterator([line for _start, line in lines], language="en")
    people: list[Span] = []
    places: list[Span] = []
    phones: list[Span] = []
    for (start, line), entities in zip(lines, results, strict=True):
        for entity in entities:
            value = line[entity.start : entity.end]
            span = (start + entity.start, start + entity.end)
            if entity.entity_type == "PHONE_NUMBER":
                if value.lstrip().startswith("+") or len(YEARS_RE.findall(value)) < 2:
                    phones.append(span)
            elif entity.entity_type == "LOCATION":
                places.append(span)
            elif (
                len(value.split()) <= 5
                and not any(c.isdigit() for c in value)
                and any(c.isupper() for c in value)
                and sum(c.isalpha() for c in value) > 1
                and not _is_other_term(value)
                and _heading(value) not in SECTION_HEADINGS
            ):
                people.append(span)
    return people, places, phones


def _merge(spans: list[Span]) -> list[Span]:
    """Join overlapping spans, so that one address becomes one token."""
    merged: list[Span] = []
    for start, end in sorted(spans):
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(end, merged[-1][1]))
        else:
            merged.append((start, end))
    return merged


def _contact_places(header: str) -> list[Span]:
    """Places that the language model does not know, recognised by where they are written."""
    spans: list[Span] = []
    offset = 0
    for number, line in enumerate(header.splitlines(keepends=True)):
        is_contact_line = EMAIL_RE.search(line) or URL_RE.search(line) or re.search(r"\d{4}", line)
        for part in re.finditer(r"[^|•·\r\n]+", line):
            value = part[0].strip()
            # "Leeds" between an email address and a phone number, or "Lahore, Pakistan".
            is_place = re.fullmatch(rf"{_FULL_PLACE}(?:,\s*{_FULL_PLACE}){{0,2}}", value) and (
                (is_contact_line and value != line.strip()) or ("," in value and number > 0)
            )
            if is_place and not _is_other_term(value):
                spans.append((offset + part.start(), offset + part.end()))
        offset += len(line)
    return spans


def _find(
    text: str,
    header: int,
    phones: list[Span],
    places: list[Span],
    name_re: re.Pattern[str] | None,
    handles: set[str],
) -> list[tuple[Kind, Span]]:
    """All spans to hide, the most specific kinds first."""
    found: list[tuple[Kind, Span]] = [("EMAIL", m.span()) for m in EMAIL_RE.finditer(text)]
    for match in URL_RE.finditer(text):
        start, end = _strip_span(text, *match.span(), ".,;:!?)]}'\"")
        host = re.split(r"[/?#]", re.sub(r"^https?://", "", text[start:end].lower()))[0]
        if host not in TECH_HOSTS and host.rsplit(".", 1)[-1] not in FILE_ENDINGS:
            found.append(("URL", (start, end)))
    found += [("HANDLE", m.span()) for m in AT_HANDLE_RE.finditer(text)]
    found += [
        ("HANDLE", m.span()) for handle in handles for m in _whole_word(handle).finditer(text)
    ]
    addresses = [
        _strip_span(text, *match.span(pattern.groups), " \t.,;")
        for pattern in ADDRESS_RES
        for match in pattern.finditer(text)
    ]
    found += [("ADDRESS", span) for span in _merge(addresses)]
    for pattern in PHONE_RES:
        for match in pattern.finditer(text):
            if len(YEARS_RE.findall(match[0])) < 2:
                found.append(("PHONE", match.span(pattern.groups)))
    found += [("PHONE", span) for span in phones]
    # Home towns are personal, but the location of an employer is not.
    found += [("ADDRESS", m.span()) for m in CITY_STATE_RE.finditer(text[:header])]
    if name_re:
        found += [("PERSON", m.span()) for m in name_re.finditer(text)]
    found += [
        ("ADDRESS", (start, end))
        for start, end in places
        if end <= header and not _is_other_term(text[start:end])
    ]
    found += [("ADDRESS", span) for span in _contact_places(text[:header])]
    return found
