"""Bullet Strength: a rule-based score for resume bullets.

The score uses only the text and the job's saved requirements, so identical input always gets an
identical score. The word lists are English; other languages mostly score on numbers and length.
"""

import re
from collections.abc import Sequence
from functools import lru_cache

from resumeai_llm.truth_guard import TECH_ALIASES

from resumeai_api.rendering.view import plain_inline
from resumeai_api.schemas.bullet import (
    BulletCriterion,
    BulletCriterionScore,
    BulletLevel,
    BulletStrength,
)
from resumeai_api.schemas.job_posting import JobRequirementItem

MAX_ACTION_VERB = 25
MAX_RESULT = 30
MAX_RELEVANCE = 25
MAX_LENGTH = 20
STRONG_SCORE = 75
FAIR_SCORE = 50
MAX_MATCHED_TERMS = 6

LABELS: dict[BulletCriterion, str] = {
    "action_verb": "Action verb",
    "result": "Measurable result",
    "relevance": "Job relevance",
    "length": "Length",
}


def _words(text: str) -> frozenset[str]:
    return frozenset(text.split())


# Base form and past tense.
STRONG_VERBS = _words(
    """
    accelerate accelerated achieve achieved administer administered advise advised analyse analysed
    analyze analyzed architect architected audit audited author authored automate automated balance
    balanced boost boosted budget budgeted build built centralize centralized champion championed
    coach coached code coded complete completed conduct conducted configure configured consolidate
    consolidated convert converted coordinate coordinated create created cultivate cultivated curate
    curated cut debug debugged decrease decreased define defined deliver delivered deploy deployed
    design designed develop developed devise devised diagnose diagnosed direct directed double
    doubled draft drafted drive drove earn earned edit edited educate educated eliminate eliminated
    enable enabled enforce enforced engineer engineered establish established evaluate evaluated
    exceed exceeded execute executed expand expanded facilitate facilitated forecast forecasted
    forge forged form formed formulate formulated found founded generate generated grow grew guide
    guided halve halved identify identified implement implemented improve improved increase
    increased initiate initiated inspect inspected install installed instruct instructed integrate
    integrated introduce introduced investigate investigated launch launched lead led lower lowered
    maintain maintained manage managed mentor mentored migrate migrated modernize modernized
    monitor monitored negotiate negotiated operate operated optimise optimised optimize optimized
    orchestrate orchestrated organise organised organize organized overhaul overhauled oversee
    oversaw perform performed pilot piloted pioneer pioneered plan planned prepare prepared present
    presented prevent prevented prioritize prioritized process processed produce produced program
    programmed prototype prototyped provision provisioned publish published raise raised rebuild
    rebuilt recruit recruited redesign redesigned reduce reduced refactor refactored replace
    replaced research researched resolve resolved restructure restructured revamp revamped review
    reviewed run ran save saved scale scaled schedule scheduled secure secured sell sold serve
    served ship shipped simplify simplified solve solved spearhead spearheaded standardize
    standardized start started streamline streamlined strengthen strengthened supervise supervised
    surpass surpassed synthesize synthesized teach taught test tested trace traced train trained
    transform transformed translate translated treat treated triage triaged triple tripled
    troubleshoot troubleshot unify unified upgrade upgraded validate validated win won write wrote
    """
)
WEAK_VERBS = _words(
    "aided assisted attended contributed did familiar handled helped involved joined "
    "learned made observed participated supported tasked used was were worked"
)
WEAK_PHRASE_RE = re.compile(
    r"^(?:responsible for|responsibilities|in charge of|duties|part of|member of|exposure to|"
    r"experience (?:with|in)|knowledge of|familiar with)\b",
    re.IGNORECASE,
)

# Units that are often written without a space, such as "900ms" or "5TB". A listed unit is needed,
# because "2FA" and "3D" are names. The escapes are the two characters used for "micro".
_JOINED_UNITS = (
    r"(?i:[kmgtp]i?b)(?:ps|/s)?|[KMGT]bps|[kMG]?Hz|[kMG]Wh?|[n\u00b5\u03bc]s|(?i:ms)|s|secs?|mins?|"
    r"h|hrs?|kg|km|lbs?|rps|qps|tps|rpm|fps|B"
)
_NUMBER_RE = re.compile(
    r"(?<![\w./,-])(?P<currency>[$€£¥₹]\s?|(?:USD|EUR|GBP|PKR|INR|CAD|AUD)\s?)?"
    r"(?P<number>\d+(?:,\d{3})*(?:\.\d+)?)"
    r"(?P<unit>\s?(?:%|percent\b|[x×](?!\w)|\+|(?:[kKmM]|bn|million|billion|thousand)\b"  # noqa: RUF001
    rf"|(?:{_JOINED_UNITS})\b))?"
    r"(?![\w/]|\.\d)"
)
_YEAR_RE = re.compile(r"(?:19|20)\d{2}")
_NUMBER_WORD_RE = re.compile(
    r"\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|"
    r"fifty|dozens?|hundreds?|thousands|millions|doubled|tripled|quadrupled|halved)\b",
    re.IGNORECASE,
)
_OUTCOME_RE = re.compile(
    r"\b(?:accelerat|boost|decreas|doubl|eliminat|exceed|generat|halv|improv|increas|lower|prevent|"
    r"quadrupl|rais|reduc|sav|shorten|surpass|tripl)(?:e|es|ed|ing|s)?\b"
    r"|\b(?:cut|cuts|cutting|grew|grow|growing|won|earned)\b"
    r"|\b(?:resulting in|leading to|so that)\b",
    re.IGNORECASE,
)

_WORD_RE = re.compile(r"[^\W_]+(?:['’.+#/&-][^\W_]+)*")  # noqa: RUF001
_GENERIC_TERMS = _words(
    "ability candidate experience experienced good knowledge preferred proficiency proficient "
    "required role skill skills strong team teams understanding work working year years"
)


def _criterion(
    key: BulletCriterion, score: int, max_score: int, message: str
) -> BulletCriterionScore:
    share = score / max_score
    level: BulletLevel = "strong" if share >= 0.8 else "fair" if share >= 0.4 else "weak"
    return BulletCriterionScore(
        key=key,
        label=LABELS[key],
        score=score,
        max_score=max_score,
        level=level,
        message=message,
    )


def _score_action_verb(text: str) -> BulletCriterionScore:
    def result(score: int, message: str) -> BulletCriterionScore:
        return _criterion("action_verb", score, MAX_ACTION_VERB, message)

    if match := WEAK_PHRASE_RE.search(text):
        return result(
            0, f"“{match[0]}” describes a duty. Start with what you did, such as “Built” or “Led”."
        )
    words = [word.lower() for word in _WORD_RE.findall(text)]
    # "Successfully led" still starts with an action.
    while len(words) > 1 and words[0].endswith("ly") and words[0] not in STRONG_VERBS:
        words.pop(0)
    first = words[0] if words else ""
    if first in STRONG_VERBS or (first.endswith("s") and first[:-1] in STRONG_VERBS):
        return result(MAX_ACTION_VERB, f"Starts with a clear action: “{first.capitalize()}”.")
    if first in WEAK_VERBS:
        return result(
            7, f"“{first.capitalize()}” hides your part. Name the action you took yourself."
        )
    if first.endswith("ed") and len(first) > 4:
        return result(20, f"Starts with an action: “{first.capitalize()}”.")
    if first.endswith("ing") and len(first) > 5:
        return result(12, "Use the past tense for finished work, such as “Led” for “Leading”.")
    if any(word in STRONG_VERBS for word in words[1:]):
        return result(8, "Move the action to the start of the bullet.")
    return result(0, "Start with an action verb, such as “Built”, “Led” or “Reduced”.")


def _has_quantity(text: str) -> bool:
    """Whether the text has an amount, rather than a year or the version of a product."""
    for match in _NUMBER_RE.finditer(text):
        is_year = _YEAR_RE.fullmatch(match["number"]) is not None
        # "1990s" is a decade, not a number of seconds.
        if match["currency"] or (match["unit"] and not (is_year and match["unit"] == "s")):
            return True
        if is_year:
            continue
        before = text[: match.start()].split()
        # "PostgreSQL 15" is a version, but "Trained 15 nurses" is an amount.
        if len(before) > 1 and before[-1][0].isupper() and before[-1][-1].isalnum():
            continue
        return True
    return _NUMBER_WORD_RE.search(text) is not None


def _score_result(text: str) -> BulletCriterionScore:
    outcome = _OUTCOME_RE.search(text) is not None
    if _has_quantity(text):
        if outcome:
            return _criterion("result", 30, MAX_RESULT, "Shows a result with a number.")
        return _criterion(
            "result", 22, MAX_RESULT, "Has a number. Say what changed because of your work too."
        )
    if outcome:
        return _criterion(
            "result", 12, MAX_RESULT, "Names a result. If you know the number, add how much."
        )
    return _criterion(
        "result",
        0,
        MAX_RESULT,
        "No measurable result. Add a real number, such as time saved, people helped or money.",
    )


@lru_cache(maxsize=2048)
def _term_pattern(term: str) -> re.Pattern[str]:
    """Match a term and its known aliases, such as k8s for Kubernetes."""
    canonical = TECH_ALIASES.get(term.lower())
    names = {term}
    if canonical is not None:
        names |= {alias for alias, name in TECH_ALIASES.items() if name == canonical}
    # "Go" and "R" are also ordinary words, so short names have to match the case exactly.
    patterns = [
        re.escape(name) if len(name) <= 2 else rf"(?i:{re.escape(name)}s?)"
        for name in sorted(names)
        if len(name) > 2 or name == term
    ]
    return re.compile(rf"(?<![\w.])(?:{'|'.join(patterns)})(?!\w)")


def _is_specific(term: str) -> bool:
    """Whether one mention is enough, as for a tool, an acronym or a phrase."""
    return (
        term.lower() in TECH_ALIASES
        or re.search(r"[^\w]|\d", term) is not None
        or any(char.isupper() for char in term[1:])
    )


def _score_relevance(
    text: str, requirements: Sequence[JobRequirementItem]
) -> tuple[BulletCriterionScore, list[str]]:
    must = nice = loose = 0
    matched: dict[str, str] = {}
    for item in requirements:
        terms = [
            term
            for raw in item.keywords or [item.text]
            if re.search(r"[^\W\d_]", term := raw.strip()) and term.lower() not in _GENERIC_TERMS
        ]
        hits = [term for term in terms if _term_pattern(term).search(text)]
        if not hits:
            continue
        for term in hits:
            matched.setdefault(TECH_ALIASES.get(term.lower(), term.lower()), term)
        if len(hits) * 2 >= len(terms) or any(_is_specific(term) for term in hits):
            if item.priority == "must_have":
                must += 1
            else:
                nice += 1
        else:
            loose += 1

    found = list(matched.values())[:MAX_MATCHED_TERMS]
    if must:
        score = 25 if must + nice > 1 else 20
    elif nice:
        score = 18 if nice > 1 else 14
    else:
        score = 8 if loose else 0
    message = (
        f"Matches the job on {', '.join(found)}."
        if found
        else "Does not mention anything the job asks for. That is fine if other bullets do."
    )
    return _criterion("relevance", score, MAX_RELEVANCE, message), found


def _score_length(text: str) -> BulletCriterionScore:
    count = len(_WORD_RE.findall(text))
    words = f"{count} {'word' if count == 1 else 'words'}"
    if 12 <= count <= 28:
        return _criterion("length", 20, MAX_LENGTH, f"{words}: easy to scan.")
    if count < 12:
        score = 14 if count >= 8 else 7 if count >= 5 else 0
        return _criterion(
            "length", score, MAX_LENGTH, f"{words}: short. Add how you did it or why it mattered."
        )
    score = 14 if count <= 35 else 7 if count <= 45 else 0
    return _criterion(
        "length", score, MAX_LENGTH, f"{words}: long. Aim for 12 to 28, or split it in two."
    )


def score_bullet(
    raw_text: str, requirements: Sequence[JobRequirementItem] | None = None
) -> BulletStrength | None:
    """Score a bullet, or return None when it is empty.

    Without a job, or for a job without requirements, relevance is left out and the other criteria
    make up the whole score.
    """
    text = " ".join(plain_inline(raw_text).split())
    if not _WORD_RE.search(text):
        return None
    criteria = [_score_action_verb(text), _score_result(text)]
    matched: list[str] = []
    if requirements:
        relevance, matched = _score_relevance(text, requirements)
        criteria.append(relevance)
    criteria.append(_score_length(text))
    total = round(
        100 * sum(item.score for item in criteria) / sum(item.max_score for item in criteria)
    )
    return BulletStrength(
        score=total,
        level="strong" if total >= STRONG_SCORE else "fair" if total >= FAIR_SCORE else "weak",
        criteria=criteria,
        matched_terms=matched,
    )
