"""Deterministic + optional LLM-assisted resume structuring with confidence scores."""

import logging
import re
import uuid
from collections.abc import Callable, Iterable
from dataclasses import dataclass, replace
from typing import TYPE_CHECKING

from pydantic import BaseModel

from resumeai_api.schemas.ai import PrivacyReport
from resumeai_api.schemas.resume import (
    BasicsSection,
    BulletItem,
    CertificateItem,
    EducationItem,
    LanguageItem,
    LocationInfo,
    ProjectItem,
    ResumeDocument,
    SkillItem,
    SocialProfile,
    VolunteerItem,
    WorkItem,
)
from resumeai_api.services.import_pipeline.parsers import LinkedInExportData

if TYPE_CHECKING:
    from resumeai_llm.gateway import CallRecord, LlmGateway

logger = logging.getLogger("resumeai_api.import")

# Longer resumes keep the parser's result, since a reply for them would be cut off.
MAX_LLM_CHARS = 30_000
LLM_DEADLINE_SECONDS = 90.0

LOW_CONFIDENCE_THRESHOLD = 0.75
DOCUMENT_TITLES = frozenset({"resume", "résumé", "cv", "curriculum vitae"})

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
PHONE_RE = re.compile(r"(?:\+?\d[\d\s\-().]{7,}\d)")
URL_RE = re.compile(r"(?:https?://|www\.)[^\s,;)\]>]+", re.IGNORECASE)
LINKEDIN_RE = re.compile(r"(?:https?://)?(?:www\.)?linkedin\.com/in/([A-Za-z0-9\-_%]+)", re.I)
GITHUB_RE = re.compile(r"(?:https?://)?(?:www\.)?github\.com/([A-Za-z0-9\-_]+)", re.I)
BULLET_PREFIX_RE = re.compile(r"^\s*(?:[•●○■▪▸◦‣∙·➢✓*\-–—]|\d+[.)])\s+")  # noqa: RUF001

_MONTH = (
    r"(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|"
    r"Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?"
)
_DATE = rf"(?:{_MONTH}\s+\d{{4}}|\d{{1,2}}/\d{{4}}|(?:19|20)\d{{2}}(?:-(?:0[1-9]|1[0-2]))?)"
DATE_RANGE_RE = re.compile(
    rf"\b({_DATE})\s*(?:[-–—]|\bto\b)\s*(Present|Current|Now|{_DATE})\b",  # noqa: RUF001
    re.IGNORECASE,
)
SINGLE_DATE_RE = re.compile(rf"\b((?:{_MONTH}\s+)?(?:19|20)\d{{2}})\b", re.IGNORECASE)
YEAR_RE = re.compile(r"\b(?:19|20)\d{2}\b")
SCORE_RE = re.compile(r"\b(?:GPA|CGPA|Grade)[:\s]*([0-9.]+(?:/[0-9.]+)?)", re.IGNORECASE)
SCHOOL_RE = re.compile(
    r"\b(?:universit|college|school|institut|academy|polytechnic)", re.IGNORECASE
)
JOB_TITLE_RE = re.compile(
    r"\b(?:engineer|developer|manager|analyst|designer|intern|director|lead|consultant|scientist|"
    r"officer|assistant|associate|specialist|coordinator|architect|administrator|teacher|nurse|"
    r"accountant|representative|supervisor|technician|editor|writer|researcher|head|founder|"
    r"president|executive|volunteer|tutor|mentor)\b",
    re.IGNORECASE,
)
MAX_HEADER_CHARS = 140

SECTION_HEADERS: dict[str, tuple[str, ...]] = {
    "summary": (
        "summary",
        "professional summary",
        "profile",
        "objective",
        "about",
        "about me",
        "executive summary",
    ),
    "work": (
        "experience",
        "work experience",
        "professional experience",
        "employment",
        "employment history",
        "career history",
        "work history",
    ),
    "education": (
        "education",
        "academic background",
        "academics",
        "qualifications",
    ),
    "skills": (
        "skills",
        "technical skills",
        "core competencies",
        "competencies",
        "technologies",
        "skills & tools",
        "expertise",
    ),
    "projects": (
        "projects",
        "selected projects",
        "key projects",
        "personal projects",
    ),
    "certificates": (
        "certifications",
        "certificates",
        "licenses",
        "licenses & certifications",
    ),
    "languages": (
        "languages",
        "spoken languages",
    ),
    "volunteer": (
        "volunteer",
        "volunteering",
        "volunteer experience",
    ),
}


@dataclass
class StructuringResult:
    """Output of structuring a parsed resume."""

    document: ResumeDocument
    confidence: dict[str, float]
    low_confidence_fields: list[str]
    used_llm: bool = False
    privacy: PrivacyReport | None = None
    warnings: list[str] | None = None


def _new_id() -> str:
    return str(uuid.uuid4())


def _match_section_header(line: str) -> str | None:
    cleaned = re.sub(r"[:\-–—_]+$", "", line.strip()).strip().lower()  # noqa: RUF001
    if not cleaned or len(cleaned) > 40:
        return None
    for section, aliases in SECTION_HEADERS.items():
        if cleaned in aliases:
            return section
    return None


def _split_sections(text: str) -> tuple[list[str], dict[str, list[str]]]:
    header_lines: list[str] = []
    sections: dict[str, list[str]] = {}
    current: str | None = None

    for raw_line in text.split("\n"):
        line = raw_line.strip()
        matched = _match_section_header(line)
        if matched is not None:
            current = matched
            sections.setdefault(current, [])
            continue
        if current is None:
            header_lines.append(raw_line)
        else:
            sections.setdefault(current, []).append(raw_line)
    return header_lines, sections


def _clean_remainder(text: str) -> str:
    """Tidy what is left of a line once its date is removed, such as empty brackets."""
    without_brackets = re.sub(r"[(\[]\s*[)\]]", " ", text)
    return re.sub(r"\s+", " ", without_brackets).strip(" |,-–—·•\t")  # noqa: RUF001


def _parse_date_range(text: str) -> tuple[str | None, str | None, str]:
    match = DATE_RANGE_RE.search(text)
    if not match:
        return None, None, text.strip()
    start = match.group(1).strip()
    end = match.group(2).strip()
    return start, end, _clean_remainder(text[: match.start()] + " " + text[match.end() :])


def _looks_like_name(line: str) -> bool:
    stripped = line.strip()
    if not stripped or len(stripped) > 80:
        return False
    if EMAIL_RE.search(stripped) or URL_RE.search(stripped):
        return False
    if sum(c.isdigit() for c in stripped) >= 3:
        return False
    words = stripped.split()
    return 1 <= len(words) <= 6


def _extract_basics(header_lines: list[str], summary_lines: list[str]) -> BasicsSection:
    joined_header = "\n".join(header_lines)
    non_empty = [ln.strip() for ln in header_lines if ln.strip()]
    if non_empty and non_empty[0].casefold() in DOCUMENT_TITLES:
        del non_empty[0]

    name = ""
    label: str | None = None
    for idx, line in enumerate(non_empty[:4]):
        if _looks_like_name(line) and _match_section_header(line) is None:
            name = line
            if idx + 1 < len(non_empty):
                candidate = non_empty[idx + 1]
                if (
                    not EMAIL_RE.search(candidate)
                    and not PHONE_RE.search(candidate)
                    and not URL_RE.search(candidate)
                    and len(candidate) <= 80
                ):
                    label = candidate
            break

    email_match = EMAIL_RE.search(joined_header)
    phone_match = PHONE_RE.search(joined_header)
    url_match = URL_RE.search(joined_header)

    profiles: list[SocialProfile] = []
    li_match = LINKEDIN_RE.search(joined_header)
    if li_match:
        profiles.append(
            SocialProfile(
                network="LinkedIn",
                username=li_match.group(1),
                url=f"https://linkedin.com/in/{li_match.group(1)}",
            )
        )
    gh_match = GITHUB_RE.search(joined_header)
    if gh_match:
        profiles.append(
            SocialProfile(
                network="GitHub",
                username=gh_match.group(1),
                url=f"https://github.com/{gh_match.group(1)}",
            )
        )

    summary = " ".join(ln.strip() for ln in summary_lines if ln.strip()).strip() or None

    return BasicsSection(
        name=name,
        label=label,
        email=email_match.group(0) if email_match else None,
        phone=phone_match.group(0).strip() if phone_match else None,
        url=url_match.group(0) if url_match else None,
        summary=summary,
        location=LocationInfo(),
        profiles=profiles,
    )


@dataclass(frozen=True)
class _Line:
    """A non-empty section line and how it relates to its neighbours."""

    text: str
    is_bullet: bool
    blank_before: bool


def _to_lines(raw_lines: list[str]) -> list[_Line]:
    lines: list[_Line] = []
    blank = False
    pending_bullet = False
    for raw in raw_lines:
        text = raw.strip()
        if not text:
            blank = True
            continue
        # Some PDFs put the bullet symbol and its text on separate lines.
        if len(text) == 1 and BULLET_PREFIX_RE.match(f"{text} "):
            pending_bullet = True
            continue
        bullet_text = BULLET_PREFIX_RE.sub("", text).strip()
        is_bullet = pending_bullet or bullet_text != text
        lines.append(_Line(bullet_text if is_bullet else text, is_bullet, blank and bool(lines)))
        blank = pending_bullet = False

    # Double-spaced text has a blank line everywhere, so there it separates nothing.
    if len(lines) > 2 and sum(ln.blank_before for ln in lines) >= 0.8 * (len(lines) - 1):
        lines = [_Line(ln.text, ln.is_bullet, False) for ln in lines]
    return lines


def _looks_like_header(text: str) -> bool:
    return len(text) <= 100 and not text.endswith((".", ";", ",")) and not text[0].islower()


def _split_entries(raw_lines: list[str], date_re: re.Pattern[str]) -> list[list[_Line]]:
    """Group section lines into entries (jobs, degrees, projects).

    Dates mark entries. Resumes format every entry alike, so the number of lines above the first
    date tells where the later entries begin, even without blank lines between them.
    """
    lines = _to_lines(raw_lines)
    if not lines:
        return []

    dated = [
        i
        for i, ln in enumerate(lines)
        if not ln.is_bullet and len(ln.text) <= MAX_HEADER_CHARS and date_re.search(ln.text)
    ]
    starts = {0}
    header_size = 0
    if dated:
        while header_size < min(dated[0], 3) and not lines[dated[0] - header_size - 1].is_bullet:
            header_size += 1

    previous = dated[0] if dated else -1
    for idx in dated[1:]:
        floor = previous + 1
        for i in range(previous + 1, idx):
            if lines[i].is_bullet:
                floor = i + 1
        previous = idx
        block_start = idx
        while block_start > floor and not lines[block_start].blank_before:
            block_start -= 1
        if lines[block_start].blank_before and idx - block_start <= 3:
            _, _, title = _parse_date_range(lines[idx].text)
            if block_start < idx or title:
                starts.add(block_start)
                continue
        starts.add(max(floor, idx - header_size))

    # Entries without dates are only recognisable by the blank line above them.
    for i in range(1, len(lines)):
        if lines[i].is_bullet or not lines[i].blank_before or not _looks_like_header(lines[i].text):
            continue
        following = next((s for s in sorted(starts) if s > i), len(lines))
        upcoming_date = next((d for d in dated if i <= d < following), None)
        after_bullet = lines[i - 1].is_bullet
        if upcoming_date is None and (after_bullet or not dated):
            starts.add(i)

    ordered = sorted(starts)
    return [
        lines[begin:end] for begin, end in zip(ordered, [*ordered[1:], len(lines)], strict=True)
    ]


def _split_entry(entry: list[_Line], confidence: float) -> tuple[list[str], list[BulletItem]]:
    """Separate an entry's plain lines from its bullets, rejoining bullets that wrapped."""
    plain: list[str] = []
    bullets: list[str] = []
    for line in entry:
        if line.is_bullet:
            bullets.append(line.text)
        elif bullets and not line.blank_before:
            bullets[-1] = f"{bullets[-1]} {line.text}"
        else:
            plain.append(line.text)
    return plain, [BulletItem(id=_new_id(), text=b, confidence=confidence) for b in bullets if b]


def _split_role_and_company(header_line: str) -> tuple[str, str]:
    for sep in (" | ", " — ", " – ", " - ", " at ", ", "):  # noqa: RUF001
        if sep in header_line:
            left, right = header_line.split(sep, 1)
            return left.strip(), right.strip()
    return header_line.strip(), ""


@dataclass(frozen=True)
class _DatedEntry:
    first: str
    second: str
    start: str | None
    end: str | None
    rest: list[str]


def _read_header(plain: list[str]) -> _DatedEntry:
    """Read the two names (role/company or degree/school) and the dates of an entry."""
    start: str | None = None
    end: str | None = None
    names: list[str] = []
    rest: list[str] = []
    for text in plain:
        if start is None and len(text) <= MAX_HEADER_CHARS:
            start, end, remainder = _parse_date_range(text)
            if start is not None:
                if remainder:
                    names.append(remainder)
                continue
        if len(names) < 2 and not rest and _looks_like_header(text):
            names.append(text)
        else:
            rest.append(text)

    first, second = _split_role_and_company(names[0]) if names else ("", "")
    if len(names) > 1:
        if second:
            rest.insert(0, names[1])
        else:
            second = names[1]
    return _DatedEntry(first, second, start, end, rest)


def _extract_work(lines: list[str]) -> list[WorkItem]:
    items: list[WorkItem] = []
    for entry in _split_entries(lines, DATE_RANGE_RE):
        plain, bullets = _split_entry(entry, 0.82)
        header = _read_header(plain)
        position, company = header.first, header.second
        # Many resumes put the employer first.
        if JOB_TITLE_RE.search(company) and not JOB_TITLE_RE.search(position):
            position, company = company, position
        if not (position or company or bullets):
            continue
        items.append(
            WorkItem(
                id=_new_id(),
                name=company,
                position=position,
                startDate=header.start,
                endDate=header.end,
                summary=" ".join(header.rest) or None,
                highlights=bullets,
            )
        )
    return items


def _extract_volunteer(lines: list[str]) -> list[VolunteerItem]:
    return [
        VolunteerItem(
            id=item.id,
            organization=item.name,
            position=item.position,
            startDate=item.startDate,
            endDate=item.endDate,
            summary=item.summary,
            highlights=item.highlights,
        )
        for item in _extract_work(lines)
    ]


def _extract_education(lines: list[str]) -> list[EducationItem]:
    items: list[EducationItem] = []
    for entry in _split_entries(lines, YEAR_RE):
        texts = [ln.text for ln in entry]
        score_match = SCORE_RE.search(" | ".join(texts))
        plain = [t for t in texts if not SCORE_RE.match(t)]
        header = _read_header(plain)
        study_type, institution = header.first, header.second
        start_date, end_date = header.start, header.end
        if start_date is None:
            names: list[str] = []
            for text in plain:
                year = SINGLE_DATE_RE.search(text)
                if year and end_date is None:
                    end_date = year.group(1)
                    text = _clean_remainder(text[: year.start()] + " " + text[year.end() :])
                if text:
                    names.append(text)
            study_type, institution = _split_role_and_company(names[0]) if names else ("", "")
            if not institution and len(names) > 1:
                institution = names[1]
        if SCHOOL_RE.search(study_type) and not SCHOOL_RE.search(institution):
            study_type, institution = institution, study_type
        if not (study_type or institution):
            continue
        items.append(
            EducationItem(
                id=_new_id(),
                institution=institution,
                studyType=study_type or None,
                startDate=start_date,
                endDate=end_date,
                score=score_match.group(1) if score_match else None,
            )
        )
    return items


def _extract_skills(lines: list[str]) -> list[SkillItem]:
    items: list[SkillItem] = []
    for raw in lines:
        ln = BULLET_PREFIX_RE.sub("", raw.strip()).strip()
        if not ln:
            continue
        if ":" in ln:
            group_name, rest = ln.split(":", 1)
            keywords = [k.strip() for k in re.split(r"[,;|/•]", rest) if k.strip()]
            if keywords:
                items.append(SkillItem(id=_new_id(), name=group_name.strip(), keywords=keywords))
        else:
            keywords = [k.strip() for k in re.split(r"[,;|•]", ln) if k.strip()]
            if keywords:
                items.append(SkillItem(id=_new_id(), name="Skills", keywords=keywords))
    return items


def _extract_projects(lines: list[str]) -> list[ProjectItem]:
    items: list[ProjectItem] = []
    parsed = _to_lines(lines)
    # Project names rarely have dates, so a new one starts at each plain line after the bullets.
    entries: list[list[_Line]] = []
    for line in parsed:
        starts_entry = not line.is_bullet and _looks_like_header(line.text)
        after_bullet = bool(entries) and entries[-1][-1].is_bullet
        if not entries or (starts_entry and (after_bullet or line.blank_before)):
            entries.append([line])
        else:
            entries[-1].append(line)
    for entry in entries:
        plain, bullets = _split_entry(entry, 0.8)
        start, end, name = _parse_date_range(plain[0]) if plain else (None, None, "")
        items.append(
            ProjectItem(
                id=_new_id(),
                name=name,
                description=" ".join(plain[1:]) or None,
                highlights=bullets,
                startDate=start,
                endDate=end,
            )
        )
    return items


def _extract_certificates(lines: list[str]) -> list[CertificateItem]:
    items: list[CertificateItem] = []
    for raw in lines:
        ln = BULLET_PREFIX_RE.sub("", raw.strip()).strip()
        if not ln:
            continue
        name, issuer = _split_role_and_company(ln)
        year_match = re.search(r"\b(19\d{2}|20\d{2})\b", ln)
        items.append(
            CertificateItem(
                id=_new_id(),
                name=name,
                issuer=issuer or None,
                date=year_match.group(1) if year_match else None,
            )
        )
    return items


def _extract_languages(lines: list[str]) -> list[LanguageItem]:
    items: list[LanguageItem] = []
    for raw in lines:
        ln = BULLET_PREFIX_RE.sub("", raw.strip()).strip()
        if not ln:
            continue
        for token in re.split(r"[,;|]", ln):
            piece = token.strip()
            if not piece:
                continue
            m = re.match(r"^(.+?)\s*\((.+?)\)$", piece)
            if m:
                items.append(
                    LanguageItem(id=_new_id(), language=m.group(1).strip(), fluency=m.group(2))
                )
            else:
                items.append(LanguageItem(id=_new_id(), language=piece))
    return items


def compute_confidence(doc: ResumeDocument) -> tuple[dict[str, float], list[str]]:
    """Compute per-field confidence scores and list fields below the review threshold."""
    scores: dict[str, float] = {}

    scores["basics.name"] = 0.92 if doc.basics.name.strip() else 0.15
    scores["basics.email"] = (
        0.96
        if doc.basics.email and EMAIL_RE.fullmatch(doc.basics.email.strip())
        else (0.2 if not doc.basics.email else 0.55)
    )
    scores["basics.phone"] = 0.88 if doc.basics.phone else 0.45
    scores["basics.summary"] = 0.82 if doc.basics.summary else 0.5

    for idx, item in enumerate(doc.work):
        scores[f"work.{idx}.name"] = 0.85 if item.name.strip() else 0.45
        scores[f"work.{idx}.position"] = 0.88 if item.position.strip() else 0.45
        scores[f"work.{idx}.startDate"] = 0.86 if item.startDate else 0.4
        scores[f"work.{idx}.endDate"] = 0.84 if item.endDate else 0.5
        for b_idx, bullet in enumerate(item.highlights):
            scores[f"work.{idx}.highlights.{b_idx}"] = (
                bullet.confidence if bullet.confidence is not None else 0.8
            )

    for idx, edu in enumerate(doc.education):
        scores[f"education.{idx}.institution"] = 0.85 if edu.institution.strip() else 0.45
        scores[f"education.{idx}.studyType"] = 0.82 if edu.studyType else 0.5
        scores[f"education.{idx}.endDate"] = 0.8 if edu.endDate else 0.5

    scores["skills"] = 0.86 if doc.skills else 0.35

    low = [field for field, score in scores.items() if score < LOW_CONFIDENCE_THRESHOLD]
    return scores, low


def structure_from_text(text: str) -> StructuringResult:
    """Structure plain resume text deterministically with confidence scores."""
    header_lines, sections = _split_sections(text)
    basics = _extract_basics(header_lines, sections.get("summary", []))
    work = _extract_work(sections.get("work", []))
    education = _extract_education(sections.get("education", []))
    skills = _extract_skills(sections.get("skills", []))
    projects = _extract_projects(sections.get("projects", []))
    certificates = _extract_certificates(sections.get("certificates", []))
    languages = _extract_languages(sections.get("languages", []))
    volunteer = _extract_volunteer(sections.get("volunteer", []))

    doc = ResumeDocument(
        basics=basics,
        work=work,
        education=education,
        skills=skills,
        projects=projects,
        certificates=certificates,
        languages=languages,
        volunteer=volunteer,
    )
    confidence, low = compute_confidence(doc)
    return StructuringResult(document=doc, confidence=confidence, low_confidence_fields=low)


def structure_from_linkedin(data: LinkedInExportData) -> StructuringResult:
    """Structure parsed LinkedIn CSV rows directly into a JSON Resume document."""
    profile = data.profile[0] if data.profile else {}
    full_name = f"{profile.get('First Name', '')} {profile.get('Last Name', '')}".strip()
    email = data.emails[0].get("Email Address") if data.emails else None
    phone = data.phones[0].get("Number") if data.phones else None

    basics = BasicsSection(
        name=full_name,
        label=profile.get("Headline") or None,
        email=email or None,
        phone=phone or None,
        summary=profile.get("Summary") or None,
        location=LocationInfo(
            city=profile.get("Geo Location") or None,
        ),
    )

    work: list[WorkItem] = []
    for row in data.positions:
        desc = row.get("Description", "")
        bullets = [
            BulletItem(id=_new_id(), text=BULLET_PREFIX_RE.sub("", ln).strip(), confidence=0.95)
            for ln in desc.split("\n")
            if ln.strip()
        ]
        work.append(
            WorkItem(
                id=_new_id(),
                name=row.get("Company Name", ""),
                position=row.get("Title", ""),
                startDate=row.get("Started On") or None,
                endDate=row.get("Finished On") or None,
                highlights=bullets,
            )
        )

    education = [
        EducationItem(
            id=_new_id(),
            institution=row.get("School Name", ""),
            studyType=row.get("Degree Name") or None,
            startDate=row.get("Start Date") or None,
            endDate=row.get("End Date") or None,
        )
        for row in data.education
    ]

    skill_names = [row.get("Name", "") for row in data.skills if row.get("Name")]
    skills = [SkillItem(id=_new_id(), name="Skills", keywords=skill_names)] if skill_names else []

    projects = [
        ProjectItem(
            id=_new_id(),
            name=row.get("Title", ""),
            description=row.get("Description") or None,
            url=row.get("Url") or None,
            startDate=row.get("Started On") or None,
            endDate=row.get("Finished On") or None,
        )
        for row in data.projects
    ]

    certificates = [
        CertificateItem(
            id=_new_id(),
            name=row.get("Name", ""),
            issuer=row.get("Authority") or None,
            date=row.get("Started On") or None,
            url=row.get("Url") or None,
        )
        for row in data.certifications
    ]

    languages = [
        LanguageItem(
            id=_new_id(),
            language=row.get("Name", ""),
            fluency=row.get("Proficiency") or None,
        )
        for row in data.languages
        if row.get("Name")
    ]

    doc = ResumeDocument(
        basics=basics,
        work=work,
        education=education,
        skills=skills,
        projects=projects,
        certificates=certificates,
        languages=languages,
    )
    confidence, low = compute_confidence(doc)
    # LinkedIn CSV exports are structured, so populated fields have high confidence.
    for key in list(confidence.keys()):
        if key == "basics.name" and doc.basics.name:
            confidence[key] = 0.99
        elif key.startswith("work.") and confidence[key] >= 0.8:
            confidence[key] = 0.96
    low = [field for field, score in confidence.items() if score < LOW_CONFIDENCE_THRESHOLD]
    return StructuringResult(document=doc, confidence=confidence, low_confidence_fields=low)


class FieldConfidence(BaseModel):
    """How sure the model is about one field."""

    field: str
    score: float


class ImportedResume(BaseModel):
    """Reply to the ``resume_import`` prompt."""

    basics: BasicsSection
    work: list[WorkItem]
    education: list[EducationItem]
    skills: list[SkillItem]
    projects: list[ProjectItem]
    certificates: list[CertificateItem]
    languages: list[LanguageItem]
    volunteer: list[VolunteerItem]
    confidence: list[FieldConfidence]


def structure_with_llm(
    text: str,
    gateway: "LlmGateway | None",
    *,
    fallback: StructuringResult,
    known_names: Iterable[str] = (),
    on_call: "Callable[[CallRecord], None] | None" = None,
) -> StructuringResult:
    """Read the resume with an LLM, keeping the parser's result if that is not possible."""
    if gateway is None:
        return fallback
    try:
        result = gateway.run(
            "resume_import",
            {"resume": text},
            ImportedResume,
            resume_input="resume",
            known_names=[*known_names, fallback.document.basics.name],
            omit_fields={"id", "factIds"},
            temperature=0.1,
            deadline_seconds=LLM_DEADLINE_SECONDS,
            on_call=on_call,
        )
    except Exception as exc:
        # Only the type, since other details could contain resume text.
        logger.warning("LLM structuring failed: %s", type(exc).__name__)
        return replace(
            fallback,
            warnings=[
                *(fallback.warnings or []),
                "LLM structuring was unavailable; fell back to deterministic parser output.",
            ],
        )
    document = ResumeDocument.model_validate(result.output.model_dump(exclude={"confidence"}))
    confidence = {
        item.field: max(0.0, min(1.0, item.score)) for item in result.output.confidence
    } or compute_confidence(document)[0]
    return StructuringResult(
        document=document,
        confidence=confidence,
        low_confidence_fields=[f for f, s in confidence.items() if s < LOW_CONFIDENCE_THRESHOLD],
        used_llm=True,
        privacy=PrivacyReport(
            redactions=result.redactions,
            provider=result.provider,
            model=result.model,
            sent_text=result.sent_text,
        ),
    )
