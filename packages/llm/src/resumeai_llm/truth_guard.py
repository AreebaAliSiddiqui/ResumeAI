"""Pure-Python Truth Guard rule validator for tailored resume proposals.

Compares a proposed bullet or summary against its cited source evidence (source bullets
plus that entry's employer, title, and dates) and flags unsupported numbers, dates,
titles/seniority, employers, and technical entities without false positives on ordinary
English words or paraphrases.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass, field
from typing import Literal

from resumeai_llm.languages import is_english, normalise_numbers

FlagKind = Literal["number", "date", "title", "employer", "tech", "semantic"]


@dataclass(frozen=True)
class TruthFlag:
    """One unsupported claim detected by Truth Guard."""

    kind: FlagKind
    value: str
    reason: str
    source: Literal["rule", "semantic"] = "rule"
    confirmed: bool = False

    def to_dict(self) -> dict[str, object]:
        return {
            "kind": self.kind,
            "value": self.value,
            "reason": self.reason,
            "source": self.source,
            "confirmed": self.confirmed,
        }


@dataclass(frozen=True)
class SourceEvidence:
    """Evidence bundle supporting a single tailored proposal."""

    source_texts: tuple[str, ...]
    employer: str | None = None
    title: str | None = None
    start_date: str | None = None
    end_date: str | None = None
    resume_skills: tuple[str, ...] = field(default_factory=tuple)
    job_terms: tuple[str, ...] = field(default_factory=tuple)

    def combined_text(self) -> str:
        parts = list(self.source_texts)
        for extra in (self.employer, self.title, self.start_date, self.end_date):
            if extra:
                parts.append(extra)
        return "\n".join(parts)

    def number_evidence_text(self) -> str:
        """Evidence text for number checks — excludes entry dates so 2024-06 doesn't back '6'."""
        parts = list(self.source_texts)
        for extra in (self.employer, self.title):
            if extra:
                parts.append(extra)
        return "\n".join(parts)


# ---------------------------------------------------------------------------
# Number normalisation
# ---------------------------------------------------------------------------

_ONES: dict[str, int] = {
    "zero": 0,
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
    "eleven": 11,
    "twelve": 12,
    "thirteen": 13,
    "fourteen": 14,
    "fifteen": 15,
    "sixteen": 16,
    "seventeen": 17,
    "eighteen": 18,
    "nineteen": 19,
}
_TENS: dict[str, int] = {
    "twenty": 20,
    "thirty": 30,
    "forty": 40,
    "fifty": 50,
    "sixty": 60,
    "seventy": 70,
    "eighty": 80,
    "ninety": 90,
}
_SCALES: dict[str, float] = {
    "hundred": 100.0,
    "thousand": 1_000.0,
    "k": 1_000.0,
    "million": 1_000_000.0,
    "m": 1_000_000.0,
    "billion": 1_000_000_000.0,
    "b": 1_000_000_000.0,
}

# Matches numeric expressions with optional commas, decimal, scale suffix, and unit.
_UNIT_SUFFIXES = (
    r"%|percent|pct|k|m|b|thousand|million|billion|x|"
    r"ms|msec|msecs|s|sec|secs|second|seconds|min|mins|minute|minutes|hr|hrs|hour|hours|"
    r"kb|mb|gb|tb|pb|kbps|mbps|gbps|rps|qps|tps|fps|hz|khz|mhz|ghz"
)
_NUMERIC_RE = re.compile(
    r"(?<![A-Za-z0-9_])"
    r"(\$?\d{1,3}(?:,\d{3})*(?:\.\d+)?|\$?\d+(?:\.\d+)?)"
    rf"\s*({_UNIT_SUFFIXES})?"
    r"(?![A-Za-z0-9_])",
    re.IGNORECASE,
)

# Fraction / multiplier words equivalent to numbers.
_WORD_EQUIVALENTS: dict[str, tuple[float, str]] = {
    "half": (50.0, "%"),
    "halved": (50.0, "%"),
    "quarter": (25.0, "%"),
    "double": (2.0, "x"),
    "doubled": (2.0, "x"),
    "triple": (3.0, "x"),
    "tripled": (3.0, "x"),
}
_WORD_EQUIV_RE = re.compile(
    rf"\b({'|'.join(_WORD_EQUIVALENTS)})\b",
    re.IGNORECASE,
)

# Matches single or hyphenated/spaced number words ("five", "thirty-five", "two hundred").
_WORD_NUM_PARTS = sorted({*_ONES, *_TENS}, key=len, reverse=True)
_WORD_NUM_PATTERN = "|".join(_WORD_NUM_PARTS)
_WORD_NUMBER_RE = re.compile(
    rf"\b({_WORD_NUM_PATTERN})(?:[-\s]+({_WORD_NUM_PATTERN}))?"
    r"(?:\s+(hundred|thousand|million|billion|%|percent|pct))?\b",
    re.IGNORECASE,
)

# Ignore years inside number extraction; dates are checked separately.
_YEAR_LIKE_RE = re.compile(r"^(?:19[7-9]\d|20[0-3]\d)$")


@dataclass(frozen=True)
class _NormNumber:
    value: float
    unit: str  # "", "%", "x", "$"
    raw: str

    def key(self) -> tuple[float, str]:
        # Round to avoid float representation noise (e.g. 1.2 * 1000).
        return (round(self.value, 4), self.unit)


def _extract_numbers(text: str, *, english: bool = True) -> list[_NormNumber]:
    """Numbers in a text. Words such as "double" mean something else in other languages."""
    results: list[_NormNumber] = []
    # Strip month-year dates so "2022" is handled by date validator.
    for m in _NUMERIC_RE.finditer(text):
        raw_num = m.group(1)
        suffix = (m.group(2) or "").lower()
        is_currency = raw_num.startswith("$")
        clean_num = raw_num.lstrip("$").replace(",", "")
        if not is_currency and not suffix and _YEAR_LIKE_RE.match(clean_num):
            continue
        value = float(clean_num)
        unit = "$" if is_currency else ""
        if suffix in ("%", "percent", "pct"):
            unit = "%"
        elif suffix == "x":
            unit = "x"
        elif suffix in _SCALES:
            value *= _SCALES[suffix]
        elif suffix:
            # Keep normalised unit like "ms", "gb", "s", "mbps" so 200ms != 200.
            unit = suffix
        results.append(_NormNumber(value=value, unit=unit, raw=m.group(0).strip()))

    if not english:
        return results

    for m in _WORD_EQUIV_RE.finditer(text):
        word = m.group(1).lower()
        val, unit = _WORD_EQUIVALENTS[word]
        results.append(_NormNumber(value=val, unit=unit, raw=m.group(0).strip()))

    for m in _WORD_NUMBER_RE.finditer(text):
        w1 = m.group(1).lower()
        w2 = m.group(2).lower() if m.group(2) else None
        suffix = (m.group(3) or "").lower()
        # Skip ambiguous standalone "one" unless scaled/percentage (e.g. "one of the", "one team").
        if w1 == "one" and not w2 and not suffix:
            continue
        val = float(_ONES.get(w1, _TENS.get(w1, 0)))
        if w2:
            if w1 in _TENS and w2 in _ONES and _ONES[w2] < 10:
                val += _ONES[w2]
            else:
                # Two unrelated words; record only first if it's meaningful.
                val = float(_ONES.get(w1, _TENS.get(w1, 0)))
        unit = ""
        if suffix in ("%", "percent", "pct"):
            unit = "%"
        elif suffix in _SCALES:
            val *= _SCALES[suffix]
        results.append(_NormNumber(value=val, unit=unit, raw=m.group(0).strip()))

    return results


def _check_numbers(
    proposal: str, evidence: SourceEvidence, *, english: bool = True
) -> list[TruthFlag]:
    # Exclude entry dates so "2024-06" does not serve as evidence for "Mentored 6 engineers".
    evidence_text = evidence.number_evidence_text()
    ev_numbers = _extract_numbers(evidence_text)
    if not english:
        # The resume may already be written in the language of the proposal.
        ev_numbers += _extract_numbers(normalise_numbers(evidence_text))
        proposal = normalise_numbers(proposal)
    supported_keys = {n.key() for n in ev_numbers}
    # Also allow matching numeric value without unit if source has same value bare (e.g. 35 -> 35).
    supported_bare = {round(n.value, 4) for n in ev_numbers}

    flags: list[TruthFlag] = []
    seen: set[tuple[float, str]] = set()
    for num in _extract_numbers(proposal, english=english):
        k = num.key()
        if k in seen:
            continue
        if k in supported_keys:
            continue
        # If proposal adds "%" or "$" when source only has a bare number, flag it!
        if num.unit == "" and round(num.value, 4) in supported_bare:
            continue
        seen.add(k)
        flags.append(
            TruthFlag(
                kind="number",
                value=num.raw,
                reason=f"Number '{num.raw}' is not supported by the source evidence.",
            )
        )
    return flags


# ---------------------------------------------------------------------------
# Date normalisation
# ---------------------------------------------------------------------------

_MONTHS = (
    "jan|january|feb|february|mar|march|apr|april|may|jun|june|"
    "jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december"
)
_MONTH_MAP: dict[str, int] = {
    "jan": 1,
    "january": 1,
    "feb": 2,
    "february": 2,
    "mar": 3,
    "march": 3,
    "apr": 4,
    "april": 4,
    "may": 5,
    "jun": 6,
    "june": 6,
    "jul": 7,
    "july": 7,
    "aug": 8,
    "august": 8,
    "sep": 9,
    "sept": 9,
    "september": 9,
    "oct": 10,
    "october": 10,
    "nov": 11,
    "november": 11,
    "dec": 12,
    "december": 12,
}
_YEAR_RE = re.compile(r"\b(19[7-9]\d|20[0-3]\d)\b")
_MONTH_YEAR_RE = re.compile(rf"\b({_MONTHS})\.?\s+(19[7-9]\d|20[0-3]\d)\b", re.IGNORECASE)
_ISO_DATE_RE = re.compile(r"\b(19[7-9]\d|20[0-3]\d)-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?\b")


def _extract_years_and_months(text: str) -> tuple[set[str], set[tuple[int, int]]]:
    years = set(_YEAR_RE.findall(text))
    months: set[tuple[int, int]] = set()
    for m in _MONTH_YEAR_RE.finditer(text):
        months.add((int(m.group(2)), _MONTH_MAP[m.group(1).lower()]))
    for m in _ISO_DATE_RE.finditer(text):
        years.add(m.group(1))
        months.add((int(m.group(1)), int(m.group(2))))
    return years, months


def _check_dates(proposal: str, evidence: SourceEvidence) -> list[TruthFlag]:
    ev_years, ev_months = _extract_years_and_months(evidence.combined_text())
    prop_years, prop_months = _extract_years_and_months(proposal)
    flags: list[TruthFlag] = []
    flagged_years: set[str] = set()

    for year in sorted(prop_years - ev_years):
        flagged_years.add(year)
        flags.append(
            TruthFlag(
                kind="date",
                value=year,
                reason=f"Year '{year}' is not supported by the entry dates or source bullets.",
            )
        )
    for year_int, month in sorted(prop_months - ev_months):
        if str(year_int) in flagged_years:
            continue
        # Only flag month mismatch when evidence actually has a different month for that year.
        ev_same_year_months = {m for y, m in ev_months if y == year_int}
        if ev_same_year_months and month not in ev_same_year_months:
            label = f"{year_int}-{month:02d}"
            flags.append(
                TruthFlag(
                    kind="date",
                    value=label,
                    reason=(
                        f"Date '{label}' does not match the month in the entry dates "
                        "or source bullets."
                    ),
                )
            )
    return flags


# ---------------------------------------------------------------------------
# Title & seniority inflation check
# ---------------------------------------------------------------------------

_SENIORITY_TERMS = (
    "cto",
    "ceo",
    "cfo",
    "coo",
    "cio",
    "ciso",
    "chief",
    "vp",
    "vice president",
    "svp",
    "evp",
    "director",
    "head of",
    "principal",
    "staff",
    "distinguished",
    "fellow",
    "tech lead",
    "lead",
    "senior",
    "sr.",
    "sr",
    "architect",
    "manager",
)
_SENIORITY_NORMALISE: dict[str, str] = {
    "sr.": "senior",
    "sr": "senior",
    "vp": "vice president",
    "vice president": "vice president",
    "head of": "head",
    "cto": "cto",
    "ceo": "ceo",
    "cfo": "cfo",
    "coo": "coo",
    "cio": "cio",
    "ciso": "ciso",
}
_SENIORITY_ROLE_RE = re.compile(
    r"\b("
    r"chief|vice\s+president|vp|svp|evp|director|head\s+of|principal|staff|"
    r"distinguished|fellow|lead|senior|sr\.?|architect|manager"
    r")\b(?:\s+(?:software|backend|frontend|full[-\s]?stack|data|ml|ai|platform|"
    r"product|engineering|cloud|security|site\s+reliability|devops|systems|"
    r"technical|solutions|enterprise))?\s*"
    r"(?:engineer|developer|architect|manager|lead|scientist|analyst|designer|"
    r"director|officer|president|consultant|specialist|owner|administrator|sre)?\b",
    re.IGNORECASE,
)


def _normalise_seniority(term: str) -> str:
    t = re.sub(r"\s+", " ", term.strip().lower())
    return _SENIORITY_NORMALISE.get(t, t)


def _extract_seniority_claims(text: str) -> list[tuple[str, str]]:
    """Return (normalised_term, display_text) only when used as a role/title modifier."""
    claims: list[tuple[str, str]] = []
    # Standalone C-level titles and explicit multi-word leadership titles.
    standalone_re = re.compile(
        r"\b(CTO|CEO|CFO|COO|CIO|CISO|Tech\s+Lead|Head\s+of\s+[A-Z][A-Za-z]+"
        r"|VP\s+of\s+[A-Z][A-Za-z]+|Engineering\s+Manager)\b",
    )
    for m in standalone_re.finditer(text):
        raw = m.group(1)
        claims.append((_normalise_seniority(raw), raw.strip()))

    # Explicit seniority term followed by a role noun.
    role_nouns = (
        r"(?:software|backend|frontend|full[-\s]?stack|data|ml|ai|platform|product|"
        r"engineering|cloud|security|devops|systems|technical|solutions|enterprise|"
        r"qa|mobile|web|infra|infrastructure|research)?\s*"
        r"(?:engineer|developer|architect|manager|scientist|analyst|designer|"
        r"director|officer|president|consultant|specialist|owner|administrator|sre|lead|team)"
    )
    pattern = re.compile(
        rf"\b(chief|vice\s+president|vp|svp|evp|director|principal|staff|"
        rf"distinguished|fellow|lead|senior|sr\.?|architect|manager)\b"
        rf"(?=\s+{role_nouns}\b)",
        re.IGNORECASE,
    )
    for m in pattern.finditer(text):
        raw = m.group(1)
        claims.append((_normalise_seniority(raw), raw.strip()))

    # Also catch explicit "as Senior Engineer", "promoted to Principal", etc.
    promoted_re = re.compile(
        r"\b(?:as\s+(?:a|an)\s+|promoted\s+to\s+|served\s+as\s+|role\s+as\s+)"
        r"(cto|ceo|cfo|coo|cio|ciso|chief|vice\s+president|vp|svp|evp|director|"
        r"head\s+of|principal|staff|tech\s+lead|lead|senior|sr\.?|architect|manager)\b",
        re.IGNORECASE,
    )
    for m in promoted_re.finditer(text):
        raw = m.group(1)
        claims.append((_normalise_seniority(raw), raw.strip()))
    return claims


def _check_titles(proposal: str, evidence: SourceEvidence) -> list[TruthFlag]:
    # Use word-boundary matching so "leading" doesn't match "lead" and "classroom" != "sr".
    ev_text = evidence.combined_text()
    ev_terms = {_normalise_seniority(t) for t in _SENIORITY_TERMS if _contains_term(ev_text, t)}
    if evidence.title:
        for t in _SENIORITY_TERMS:
            if _contains_term(evidence.title, t):
                ev_terms.add(_normalise_seniority(t))
    if re.search(r"\b(?:sr\.?|senior)\b", ev_text, re.IGNORECASE):
        ev_terms.add("senior")
    if re.search(r"\bhead\s+of\b", ev_text, re.IGNORECASE):
        ev_terms.add("head")
    if re.search(r"\btech\s+lead\b", ev_text, re.IGNORECASE):
        ev_terms.add("tech lead")
    if re.search(r"\bengineering\s+manager\b", ev_text, re.IGNORECASE):
        ev_terms.add("engineering manager")

    flags: list[TruthFlag] = []
    seen: set[str] = set()
    for norm, raw in _extract_seniority_claims(proposal):
        if norm in ev_terms or norm in seen:
            continue
        seen.add(norm)
        flags.append(
            TruthFlag(
                kind="title",
                value=raw,
                reason=(
                    f"Seniority or title claim '{raw}' is not supported by the entry title "
                    "or source bullets."
                ),
            )
        )
    return flags


# ---------------------------------------------------------------------------
# Employer check
# ---------------------------------------------------------------------------

_EMPLOYER_CUE_RE = re.compile(
    r"\b(?:at|for|with|joined|left)\s+([A-Z][A-Za-z0-9&.\-]*(?:\s+[A-Z][A-Za-z0-9&.\-]*){0,2})"
    r"(?=[,.;:\s]|$)"
)
# Also catch mid-sentence proper noun directly modifying API/platform/service/latency.
_EMPLOYER_PRODUCT_RE = re.compile(
    r"(?<=[a-z,]\s)([A-Z][A-Za-z0-9&.\-]+)\s+(?:API|APIs|platform|service|services|backend|frontend|app|apps|cloud)\b"
)
_NON_EMPLOYER_WORDS = {
    "the",
    "a",
    "an",
    "scale",
    "production",
    "enterprise",
    "startup",
    "company",
    "client",
    "clients",
    "team",
    "teams",
    "cross",
    "global",
    "local",
    "national",
    "international",
    "annual",
    "quarterly",
    "monthly",
    "weekly",
    "daily",
    "january",
    "february",
    "march",
    "april",
    "may",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
    "q1",
    "q2",
    "q3",
    "q4",
    "north",
    "south",
    "east",
    "west",
    "us",
    "usa",
    "uk",
    "eu",
    "emea",
    "apac",
    "engineering",
    "product",
    "design",
    "sales",
    "marketing",
    "finance",
    "operations",
    "support",
    "customer",
    "customers",
    "stakeholders",
    "executives",
    "leadership",
    "management",
    "internal",
    "external",
    "multiple",
    "various",
    "several",
    "agile",
    "scrum",
    "kanban",
}


def _check_employers(proposal: str, evidence: SourceEvidence) -> list[TruthFlag]:
    ev_lower = evidence.combined_text().lower()
    known_employers: set[str] = set()
    if evidence.employer:
        known_employers.add(evidence.employer.strip().lower())

    flags: list[TruthFlag] = []
    seen: set[str] = set()
    for pattern in (_EMPLOYER_CUE_RE, _EMPLOYER_PRODUCT_RE):
        for m in pattern.finditer(proposal):
            candidate = m.group(1).strip().rstrip(".,;:")
            cand_lower = candidate.lower()
            first_word = cand_lower.split()[0]
            if first_word in _NON_EMPLOYER_WORDS:
                continue
            # Skip single words that are known technical entities (handled by tech check).
            if _normalise_tech(cand_lower) in _CANONICAL_TECH:
                continue
            if cand_lower in ev_lower or cand_lower in known_employers or cand_lower in seen:
                continue
            # Avoid flagging sentence-initial pronouns or months.
            if len(cand_lower) <= 2:
                continue
            seen.add(cand_lower)
            flags.append(
                TruthFlag(
                    kind="employer",
                    value=candidate,
                    reason=(
                        f"Employer or organization '{candidate}' is not in the source evidence."
                    ),
                )
            )
    return flags


# ---------------------------------------------------------------------------
# Technical entity detection & alias normalisation
# ---------------------------------------------------------------------------

# Maps alias -> canonical name.
TECH_ALIASES: dict[str, str] = {
    # Languages
    "python": "python",
    "py": "python",
    "javascript": "javascript",
    "js": "javascript",
    "typescript": "typescript",
    "ts": "typescript",
    "c++": "c++",
    "cpp": "c++",
    "c#": "c#",
    "csharp": "c#",
    ".net": ".net",
    "dotnet": ".net",
    "golang": "go",
    "java": "java",
    "kotlin": "kotlin",
    "swift": "swift",
    "rust": "rust",
    "scala": "scala",
    "ruby": "ruby",
    "php": "php",
    "elixir": "elixir",
    "clojure": "clojure",
    "haskell": "haskell",
    "perl": "perl",
    "matlab": "matlab",
    "solidity": "solidity",
    "sql": "sql",
    "nosql": "nosql",
    "bash": "bash",
    "powershell": "powershell",
    "wasm": "webassembly",
    "webassembly": "webassembly",
    "html": "html",
    "html5": "html",
    "css": "css",
    "css3": "css",
    "sass": "sass",
    "scss": "sass",
    # Web / Backend Frameworks
    "node": "node.js",
    "node.js": "node.js",
    "nodejs": "node.js",
    "react": "react",
    "react.js": "react",
    "reactjs": "react",
    "next.js": "next.js",
    "nextjs": "next.js",
    "vue": "vue.js",
    "vue.js": "vue.js",
    "vuejs": "vue.js",
    "angular": "angular",
    "svelte": "svelte",
    "nuxt": "nuxt",
    "nuxt.js": "nuxt",
    "remix": "remix",
    "fastapi": "fastapi",
    "django": "django",
    "flask": "flask",
    "rails": "ruby on rails",
    "ruby on rails": "ruby on rails",
    "spring boot": "spring boot",
    "spring framework": "spring",
    "nestjs": "nestjs",
    "nest.js": "nestjs",
    "express.js": "express.js",
    "expressjs": "express.js",
    "tailwind": "tailwindcss",
    "tailwindcss": "tailwindcss",
    "tailwind css": "tailwindcss",
    "graphql": "graphql",
    "grpc": "grpc",
    "rest api": "rest",
    "restful": "rest",
    "openapi": "openapi",
    "swagger": "openapi",
    "sqlalchemy": "sqlalchemy",
    "prisma": "prisma",
    "typeorm": "typeorm",
    "celery": "celery",
    "langchain": "langchain",
    # Databases & Data
    "postgres": "postgresql",
    "postgresql": "postgresql",
    "psql": "postgresql",
    "pgvector": "pgvector",
    "mysql": "mysql",
    "mariadb": "mariadb",
    "sqlite": "sqlite",
    "oracle": "oracle",
    "mssql": "sql server",
    "sql server": "sql server",
    "mongo": "mongodb",
    "mongodb": "mongodb",
    "redis": "redis",
    "dynamodb": "dynamodb",
    "cassandra": "cassandra",
    "elasticsearch": "elasticsearch",
    "elastic": "elasticsearch",
    "opensearch": "opensearch",
    "snowflake": "snowflake",
    "bigquery": "bigquery",
    "redshift": "redshift",
    "clickhouse": "clickhouse",
    "dbt": "dbt",
    "airflow": "airflow",
    "apache airflow": "airflow",
    "kafka": "kafka",
    "apache kafka": "kafka",
    "rabbitmq": "rabbitmq",
    "apache spark": "apache spark",
    "pyspark": "apache spark",
    "hadoop": "hadoop",
    "databricks": "databricks",
    "supabase": "supabase",
    "firebase": "firebase",
    "pinecone": "pinecone",
    "qdrant": "qdrant",
    "weaviate": "weaviate",
    "milvus": "milvus",
    "chromadb": "chroma",
    # Cloud & Infra
    "aws": "aws",
    "amazon web services": "aws",
    "gcp": "gcp",
    "google cloud": "gcp",
    "google cloud platform": "gcp",
    "azure": "azure",
    "microsoft azure": "azure",
    "kubernetes": "kubernetes",
    "k8s": "kubernetes",
    "docker": "docker",
    "helm": "helm",
    "terraform": "terraform",
    "tf": "terraform",
    "ansible": "ansible",
    "pulumi": "pulumi",
    "cloudformation": "cloudformation",
    "istio": "istio",
    "envoy": "envoy",
    "consul": "consul",
    "vault": "vault",
    "argocd": "argocd",
    "nginx": "nginx",
    "linux": "linux",
    "ubuntu": "linux",
    "jenkins": "jenkins",
    "circleci": "circleci",
    "github actions": "github actions",
    "gitlab ci": "gitlab ci",
    "prometheus": "prometheus",
    "grafana": "grafana",
    "datadog": "datadog",
    "sentry": "sentry",
    "splunk": "splunk",
    "opentelemetry": "opentelemetry",
    "otel": "opentelemetry",
    "cloudflare": "cloudflare",
    "vercel": "vercel",
    "netlify": "netlify",
    "heroku": "heroku",
    "ec2": "ec2",
    "ecs": "ecs",
    "eks": "eks",
    "lambda": "aws lambda",
    "aws lambda": "aws lambda",
    "s3": "s3",
    "rds": "rds",
    "sqs": "sqs",
    "sns": "sns",
    "cloudfront": "cloudfront",
    "ci/cd": "ci/cd",
    # ML / AI
    "pytorch": "pytorch",
    "tensorflow": "tensorflow",
    "keras": "keras",
    "scikit-learn": "scikit-learn",
    "sklearn": "scikit-learn",
    "pandas": "pandas",
    "numpy": "numpy",
    "xgboost": "xgboost",
    "lightgbm": "lightgbm",
    "huggingface": "hugging face",
    "hugging face": "hugging face",
    "openai": "openai",
    "anthropic": "anthropic",
    "cuda": "cuda",
    "onnx": "onnx",
    # Testing / Tooling
    "pytest": "pytest",
    "playwright": "playwright",
    "cypress": "cypress",
    "selenium": "selenium",
    "jest": "jest",
    "vitest": "vitest",
    "storybook": "storybook",
    "webpack": "webpack",
    "vite": "vite",
    "stripe": "stripe",
    "twilio": "twilio",
    "oauth": "oauth",
    "oauth2": "oauth",
    "oidc": "oidc",
    "saml": "saml",
    "jwt": "jwt",
    "tableau": "tableau",
    "power bi": "power bi",
    "looker": "looker",
    "jira": "jira",
    "figma": "figma",
}

_CANONICAL_TECH: set[str] = set(TECH_ALIASES.values())

# Ambiguous names that require explicit technical context to be treated as tech entities.
_AMBIGUOUS_TECH: dict[str, str] = {
    "go": "go",
    "r": "r",
    "spring": "spring",
    "express": "express.js",
    "spark": "apache spark",
}

# Context patterns indicating an ambiguous token is used as a technology.
_TECH_CONTEXT_PATTERNS: dict[str, list[re.Pattern[str]]] = {
    "go": [
        re.compile(
            r"\b(?:in|using|with|via|written in|built in|migrated to|adopted|programming in)\s+Go\b"
        ),
        re.compile(
            r"\bGo\s+(?:backend|service|services|microservice|microservices|api|apis|"
            r"server|servers|cli|runtime|worker|workers|codebase|language|program|programs|"
            r"engineer|developer|application|apps?|stack)\b",
            re.IGNORECASE,
        ),
        re.compile(r"\bGo\s*/\s*(?:Python|Rust|Java|TypeScript|Node|C\+\+)\b"),
        re.compile(r"\b(?:Python|Rust|Java|TypeScript|Node|C\+\+)\s*/\s*Go\b"),
        re.compile(r",\s*Go(?:\s*,|\s+and\b|\.)"),
    ],
    "r": [
        re.compile(r"\b(?:in|using|with|via|written in)\s+R\b"),
        re.compile(r"\bR\s+(?:scripts?|packages?|programming|language|studio|shiny|model)\b"),
        re.compile(r"\b(?:Python|SQL|SAS)\s*(?:,|/|and)\s*R\b"),
    ],
    "spring": [
        re.compile(r"\bSpring\s+(?:Boot|Framework|Cloud|Security|MVC|Data|Batch|API)\b"),
        re.compile(r"\b(?:in|using|with|via|built with)\s+Spring\b"),
        re.compile(r"\bJava\s*(?:,|/|and)\s*Spring\b"),
    ],
    "express": [
        re.compile(
            r"\bExpress(?:\.js|js)?\s+(?:API|APIs|server|middleware|app|backend|route|router)\b"
        ),
        re.compile(r"\b(?:in|using|with|via|built with)\s+Express\b"),
        re.compile(r"\bNode(?:\.js)?\s*(?:,|/|and|\+)\s*Express\b"),
    ],
    "spark": [
        re.compile(r"\bApache\s+Spark\b", re.IGNORECASE),
        re.compile(
            r"\bSpark\s+(?:jobs?|pipelines?|clusters?|streaming|sql|dataframes?|etl)\b",
            re.IGNORECASE,
        ),
        re.compile(r"\b(?:using|with|in|on)\s+Spark\b"),
        re.compile(r"\b(?:Hadoop|Kafka|Airflow|Scala|PySpark)\s*(?:,|/|and)\s*Spark\b"),
    ],
}

# Technical-looking name shapes: C++, C#, .NET, Node.js, FastAPI, PostgreSQL, ALL-CAPS acronyms
# that aren't common English words (checked below).
_TECH_SHAPE_RE = re.compile(
    r"(?<![A-Za-z0-9_])"
    r"(?:C\+\+|C#|\.NET|[A-Za-z]+(?:\.js|\.py|\.ts|\.rs|\.go)|"
    r"[a-z]+[A-Z][A-Za-z0-9]+|[A-Z]{2,}[a-z]+[A-Z][A-Za-z0-9]*)"
    r"(?![A-Za-z0-9_])"
)
_IGNORED_TECH_SHAPES = {
    "github",
    "linkedin",
    "youtube",
    "macbook",
    "iphone",
    "ipad",
    "devops",
    "devsecops",
    "saas",
    "paas",
    "iaas",
    "b2b",
    "b2c",
    "phD",
    "phd",
    "mba",
    "ceo",
    "cto",
    "cfo",
    "coo",
    "kpi",
    "kpis",
    "okr",
    "okrs",
    "roi",
    "sla",
    "slas",
    "slo",
    "sli",
    "prd",
    "rfp",
    "poc",
    "mvp",
    "ui",
    "ux",
    "qa",
    "ci",
    "cd",
    "api",
    "apis",
    "sdk",
    "cli",
    "ide",
    "url",
    "urls",
    "pdf",
    "csv",
    "json",
    "xml",
    "yaml",
    "http",
    "https",
    "dns",
    "vpn",
    "ssh",
    "ftp",
    "smtp",
    "cpu",
    "gpu",
    "ram",
    "ssd",
}


def _normalise_tech(name: str) -> str:
    clean = re.sub(r"\s+", " ", name.strip().lower()).rstrip(".,;:")
    return TECH_ALIASES.get(clean, clean)


def _contains_term(text: str, term: str) -> bool:
    """Word-boundary check that handles symbols like C++, C#, .NET, Node.js."""
    escaped = re.escape(term)
    pattern = rf"(?<![A-Za-z0-9_.]){escaped}(?![A-Za-z0-9_])"
    return bool(re.search(pattern, text, re.IGNORECASE))


def _find_tech_entities(
    text: str,
    *,
    extra_candidates: Iterable[str] = (),
    require_context_for_ambiguous: bool = True,
) -> dict[str, str]:
    """Return mapping of canonical_name -> matched_display_text found in ``text``."""
    found: dict[str, str] = {}

    # 1. Known tech aliases (longest first so "spring boot" beats "spring").
    for alias in sorted(TECH_ALIASES, key=len, reverse=True):
        # Skip ultra-short aliases like "py"/"js"/"ts"/"tf" unless exact uppercase or lowercase
        # preceded/followed by punctuation/slash to avoid false positives in prose.
        if (
            len(alias) <= 2
            and alias not in ("c#", "go", "r")
            and not re.search(rf"(?<![A-Za-z0-9_.]){re.escape(alias)}(?![A-Za-z0-9_])", text)
        ):
            continue
        if _contains_term(text, alias):
            canonical = TECH_ALIASES[alias]
            found.setdefault(canonical, alias)

    # 2. Ambiguous names: only with technical context when validating proposals.
    for word, canonical in _AMBIGUOUS_TECH.items():
        if canonical in found:
            continue
        if not require_context_for_ambiguous:
            if _contains_term(text, word):
                found[canonical] = word
            continue
        patterns = _TECH_CONTEXT_PATTERNS.get(word, [])
        if any(p.search(text) for p in patterns):
            found[canonical] = word.capitalize() if word in ("go", "spring", "express") else "R"

    # 3. Extra candidates from resume skills & job requirement terms.
    for raw in extra_candidates:
        term = raw.strip()
        if not term or len(term) < 2:
            continue
        norm = _normalise_tech(term)
        if norm in _AMBIGUOUS_TECH or norm in _IGNORED_TECH_SHAPES:
            continue
        if _contains_term(text, term):
            found.setdefault(norm, term)

    # 4. Technical-looking shapes (C++, Node.js, FastAPI, Next.js, etc.).
    for m in _TECH_SHAPE_RE.finditer(text):
        raw = m.group(0)
        if raw.lower() in _IGNORED_TECH_SHAPES:
            continue
        norm = _normalise_tech(raw)
        found.setdefault(norm, raw)

    return found


def _check_tech_entities(proposal: str, evidence: SourceEvidence) -> list[TruthFlag]:
    extra = (*evidence.resume_skills, *evidence.job_terms)
    ev_text = evidence.combined_text()
    ev_entities = _find_tech_entities(
        ev_text,
        extra_candidates=extra,
        require_context_for_ambiguous=False,
    )
    prop_entities = _find_tech_entities(
        proposal,
        extra_candidates=extra,
        require_context_for_ambiguous=True,
    )

    flags: list[TruthFlag] = []
    for canonical, display in sorted(prop_entities.items()):
        if canonical in ev_entities:
            continue
        # Also allow substring match against source text for exact alias spellings.
        if _contains_term(ev_text, canonical) or _contains_term(ev_text, display):
            continue
        flags.append(
            TruthFlag(
                kind="tech",
                value=display,
                reason=(
                    f"Technical entity '{display}' is not supported by the cited source bullets."
                ),
            )
        )
    return flags


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


def validate_proposal(
    proposal_text: str, evidence: SourceEvidence, *, language: str = "en"
) -> list[TruthFlag]:
    """Run all deterministic Truth Guard rules against one proposed bullet/summary.

    Titles and employers are recognised by the English words around them. In other languages they
    are left to the semantic check, which every text has to pass as well.
    """
    if not proposal_text.strip():
        return []
    flags: list[TruthFlag] = []
    english = is_english(language)
    flags.extend(_check_numbers(proposal_text, evidence, english=english))
    flags.extend(_check_dates(proposal_text, evidence))
    if english:
        flags.extend(_check_titles(proposal_text, evidence))
        flags.extend(_check_employers(proposal_text, evidence))
    tech = _check_tech_entities(proposal_text, evidence)
    if not english:
        # Some names are everyday words elsewhere, such as "vite", which is French for "quickly".
        tech = [
            flag
            for flag in tech
            if not re.search(rf"(?<!\w){re.escape(flag.value.lower())}(?!\w)", proposal_text)
        ]
    flags.extend(tech)
    return flags
