"""Deterministic + optional LLM-assisted resume structuring with confidence scores."""

import json
import re
import uuid
from dataclasses import dataclass

import httpx

from resumeai_api.core.config import Settings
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
    WorkItem,
)
from resumeai_api.services.import_pipeline.parsers import LinkedInExportData

LOW_CONFIDENCE_THRESHOLD = 0.75

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
PHONE_RE = re.compile(r"(?:\+?\d[\d\s\-().]{7,}\d)")
URL_RE = re.compile(r"(?:https?://|www\.)[^\s,;)\]>]+", re.IGNORECASE)
LINKEDIN_RE = re.compile(r"(?:https?://)?(?:www\.)?linkedin\.com/in/([A-Za-z0-9\-_%]+)", re.I)
GITHUB_RE = re.compile(r"(?:https?://)?(?:www\.)?github\.com/([A-Za-z0-9\-_]+)", re.I)
BULLET_PREFIX_RE = re.compile(r"^\s*(?:[•▪▸◦‣*\-–—]|\d+[.)])\s+")  # noqa: RUF001

DATE_RANGE_RE = re.compile(
    r"((?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|"
    r"Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4}"
    r"|\d{4}(?:-\d{2})?)"
    r"\s*(?:[-–—]|to)\s*"  # noqa: RUF001
    r"(Present|Current|Now|"
    r"(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|"
    r"Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4}"
    r"|\d{4}(?:-\d{2})?)",
    re.IGNORECASE,
)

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


def _parse_date_range(text: str) -> tuple[str | None, str | None, str]:
    match = DATE_RANGE_RE.search(text)
    if not match:
        return None, None, text.strip()
    start = match.group(1).strip()
    end = match.group(2).strip()
    remainder = (text[: match.start()] + " " + text[match.end() :]).strip(
        " |,-–—\t"  # noqa: RUF001
    )
    return start, end, remainder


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


def _split_blocks(lines: list[str]) -> list[list[str]]:
    blocks: list[list[str]] = []
    current: list[str] = []
    for raw in lines:
        if not raw.strip():
            if current:
                blocks.append(current)
                current = []
        else:
            current.append(raw.strip())
    if current:
        blocks.append(current)
    return blocks


def _split_role_and_company(header_line: str) -> tuple[str, str]:
    for sep in (" | ", " — ", " – ", " - ", " at ", ", "):  # noqa: RUF001
        if sep in header_line:
            left, right = header_line.split(sep, 1)
            return left.strip(), right.strip()
    return header_line.strip(), ""


def _extract_work(lines: list[str]) -> list[WorkItem]:
    items: list[WorkItem] = []
    blocks = _split_blocks(lines)

    # If lines weren't blank-line separated, group by new date-range headers.
    if len(blocks) == 1 and len(blocks[0]) > 4:
        regrouped: list[list[str]] = []
        cur: list[str] = []
        for ln in blocks[0]:
            is_bullet = bool(BULLET_PREFIX_RE.match(ln))
            has_date = bool(DATE_RANGE_RE.search(ln))
            if has_date and not is_bullet and cur:
                regrouped.append(cur)
                cur = [ln]
            else:
                cur.append(ln)
        if cur:
            regrouped.append(cur)
        blocks = regrouped

    for block in blocks:
        first = block[0]
        start_date, end_date, remainder = _parse_date_range(first)
        position, company = _split_role_and_company(remainder or first)
        bullet_start = 1

        if start_date is None and len(block) > 1 and not BULLET_PREFIX_RE.match(block[1]):
            s2, e2, rem2 = _parse_date_range(block[1])
            if s2 is not None:
                start_date, end_date = s2, e2
                if rem2 and not company:
                    company = rem2
                bullet_start = 2

        bullets: list[BulletItem] = []
        summary_parts: list[str] = []
        for ln in block[bullet_start:]:
            if BULLET_PREFIX_RE.match(ln):
                cleaned = BULLET_PREFIX_RE.sub("", ln).strip()
                if cleaned:
                    bullets.append(
                        BulletItem(
                            id=_new_id(),
                            text=cleaned,
                            confidence=0.82,
                        )
                    )
            else:
                s_extra, e_extra, _ = _parse_date_range(ln)
                if s_extra and start_date is None:
                    start_date, end_date = s_extra, e_extra
                else:
                    summary_parts.append(ln)

        if not (position or company or bullets):
            continue
        items.append(
            WorkItem(
                id=_new_id(),
                name=company,
                position=position,
                startDate=start_date,
                endDate=end_date,
                summary=" ".join(summary_parts) or None,
                highlights=bullets,
            )
        )
    return items


def _extract_education(lines: list[str]) -> list[EducationItem]:
    items: list[EducationItem] = []
    for block in _split_blocks(lines):
        joined = " | ".join(block)
        start_date, end_date, remainder = _parse_date_range(block[0])
        if start_date is None:
            year_match = re.search(r"\b(19\d{2}|20\d{2})\b", joined)
            if year_match:
                end_date = year_match.group(1)
        study_type, institution = _split_role_and_company(remainder or block[0])
        if not institution and len(block) > 1:
            institution = block[1]
        score_match = re.search(r"(?:GPA|CGPA|Grade)[:\s]*([0-9.]+(?:/[0-9.]+)?)", joined, re.I)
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
    for block in _split_blocks(lines):
        name = block[0]
        bullets: list[BulletItem] = []
        desc_parts: list[str] = []
        for ln in block[1:]:
            if BULLET_PREFIX_RE.match(ln):
                cleaned = BULLET_PREFIX_RE.sub("", ln).strip()
                if cleaned:
                    bullets.append(BulletItem(id=_new_id(), text=cleaned, confidence=0.8))
            else:
                desc_parts.append(ln)
        items.append(
            ProjectItem(
                id=_new_id(),
                name=name,
                description=" ".join(desc_parts) or None,
                highlights=bullets,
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


def structure_with_llm(
    text: str,
    settings: Settings,
    *,
    fallback: StructuringResult,
) -> StructuringResult:
    """Optionally refine parsed resume via an OpenAI-compatible LLM endpoint."""
    api_key = (settings.llm_api_key or "").strip()
    if not api_key:
        return fallback

    base_url = settings.llm_api_base_url.rstrip("/")
    prompt = (
        "Extract this resume into strict JSON with keys: "
        "document (JSON Resume compatible: basics, work, education, skills, projects, "
        "certificates, languages, volunteer where every highlight is {id, text, confidence}) "
        "and confidence (object mapping dotted field paths to float scores 0.0-1.0). "
        "Do not fabricate experience.\n\n"
        f"RESUME TEXT:\n{text[:30000]}"
    )

    try:
        with httpx.Client(timeout=settings.llm_timeout_seconds) as client:
            resp = client.post(
                f"{base_url}/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json={
                    "model": settings.llm_model,
                    "response_format": {"type": "json_object"},
                    "temperature": 0.1,
                    "messages": [
                        {"role": "system", "content": "Return valid JSON only."},
                        {"role": "user", "content": prompt},
                    ],
                },
            )
            resp.raise_for_status()
            payload = resp.json()
            raw_content = payload["choices"][0]["message"]["content"]
            parsed = json.loads(raw_content)
            doc_raw = parsed.get("document", parsed)
            doc = ResumeDocument.model_validate(doc_raw)
            conf_raw = parsed.get("confidence")
            if isinstance(conf_raw, dict):
                confidence = {
                    str(k): max(0.0, min(1.0, float(v)))
                    for k, v in conf_raw.items()
                    if isinstance(v, (int, float))
                }
            else:
                confidence, _ = compute_confidence(doc)
            low = [f for f, s in confidence.items() if s < LOW_CONFIDENCE_THRESHOLD]
            return StructuringResult(
                document=doc,
                confidence=confidence,
                low_confidence_fields=low,
                used_llm=True,
            )
    except Exception:
        warnings = list(fallback.warnings or [])
        warnings.append(
            "LLM structuring was unavailable; fell back to deterministic parser output."
        )
        return StructuringResult(
            document=fallback.document,
            confidence=fallback.confidence,
            low_confidence_fields=fallback.low_confidence_fields,
            used_llm=False,
            warnings=warnings,
        )
