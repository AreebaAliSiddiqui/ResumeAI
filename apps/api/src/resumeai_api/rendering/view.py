"""Turns a resume document into the display structure that every output format shares."""

import re
from typing import TypedDict
from urllib.parse import urlsplit

from resumeai_api.schemas.resume import BulletItem, ResumeDocument

# XML, and so DOCX, cannot contain these characters.
_CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]")
_BARE_DOMAIN = re.compile(r"^[\w-]+(?:\.[\w-]+)+(?:[/?#]\S*)?$")


class ContactView(TypedDict):
    text: str
    url: str


class EntryView(TypedDict):
    title: str
    subtitle: str
    dates: str
    paragraphs: list[str]
    bullets: list[str]


class LineView(TypedDict):
    label: str
    text: str


class SectionView(TypedDict):
    key: str
    title: str
    paragraphs: list[str]
    entries: list[EntryView]
    lines: list[LineView]


class ResumeView(TypedDict):
    name: str
    headline: str
    locale: str
    contacts: list[ContactView]
    sections: list[SectionView]


def _clean(value: str | None) -> str:
    return _CONTROL_CHARS.sub("", value or "").strip()


def _paragraphs(value: str | None) -> list[str]:
    return [line.strip() for line in _clean(value).splitlines() if line.strip()]


def _join(parts: list[str | None], separator: str) -> str:
    return separator.join(cleaned for part in parts if (cleaned := _clean(part)))


def safe_url(value: str | None) -> str:
    """Return a web link, or an empty string for anything else, such as javascript: URLs."""
    url = _clean(value)
    if _BARE_DOMAIN.match(url):
        url = f"https://{url}"
    try:
        parts = urlsplit(url)
    except ValueError:
        return ""
    return url if parts.scheme.lower() in ("http", "https") and parts.netloc else ""


def _entry(
    title: str | None,
    subtitle: str | None,
    start: str | None,
    end: str | None,
    text: str | None = None,
    bullets: list[BulletItem] | None = None,
) -> EntryView | None:
    names = [cleaned for part in (title, subtitle) if (cleaned := _clean(part))]
    entry = EntryView(
        title=names[0] if names else "",
        subtitle=names[1] if len(names) > 1 else "",
        dates=_join([start, end], " – "),  # noqa: RUF001
        paragraphs=_paragraphs(text),
        bullets=[cleaned for bullet in bullets or [] if (cleaned := _clean(bullet.text))],
    )
    has_content = names or entry["paragraphs"] or entry["bullets"]
    return entry if has_content else None


def _section(
    key: str,
    title: str,
    *,
    paragraphs: list[str] | None = None,
    entries: list[EntryView | None] | None = None,
    lines: list[LineView] | None = None,
) -> SectionView:
    return SectionView(
        key=key,
        title=title,
        paragraphs=paragraphs or [],
        entries=[entry for entry in entries or [] if entry is not None],
        lines=[line for line in lines or [] if line["text"]],
    )


def _contacts(doc: ResumeDocument) -> list[ContactView]:
    basics = doc.basics
    contacts: list[ContactView] = []
    if email := _clean(basics.email):
        contacts.append(ContactView(text=email, url=f"mailto:{email}" if "@" in email else ""))
    if phone := _clean(basics.phone):
        contacts.append(ContactView(text=phone, url=""))
    if place := _join([basics.location.city, basics.location.region], ", "):
        contacts.append(ContactView(text=place, url=""))
    seen: set[str] = set()
    for link in [basics.url, *(profile.url for profile in basics.profiles)]:
        text = re.sub(r"^https?://(?:www\.)?", "", _clean(link), flags=re.IGNORECASE).rstrip("/")
        if text and text.lower() not in seen:
            seen.add(text.lower())
            contacts.append(ContactView(text=text, url=safe_url(link)))
    return contacts


def build_view(doc: ResumeDocument) -> ResumeView:
    """Build the display structure, leaving out everything that is empty."""
    sections = {
        "basics": _section("basics", "Summary", paragraphs=_paragraphs(doc.basics.summary)),
        "work": _section(
            "work",
            "Experience",
            entries=[
                _entry(w.position, w.name, w.startDate, w.endDate, w.summary, w.highlights)
                for w in doc.work
            ],
        ),
        "education": _section(
            "education",
            "Education",
            entries=[
                _entry(
                    _join([e.studyType, e.area], ", "),
                    e.institution,
                    e.startDate,
                    e.endDate,
                    "\n".join(
                        line
                        for line in (
                            f"Grade: {_clean(e.score)}" if _clean(e.score) else "",
                            _join(list(e.courses), ", "),
                        )
                        if line
                    ),
                )
                for e in doc.education
            ],
        ),
        "skills": _section(
            "skills",
            "Skills",
            lines=[
                LineView(
                    # A group called "Skills" would only repeat the section heading.
                    label="" if _clean(s.name).lower() == "skills" else _clean(s.name),
                    text=_join(list(s.keywords), ", "),
                )
                for s in doc.skills
            ],
        ),
        "projects": _section(
            "projects",
            "Projects",
            entries=[
                _entry(
                    p.name,
                    _join(list(p.keywords), ", "),
                    p.startDate,
                    p.endDate,
                    p.description,
                    p.highlights,
                )
                for p in doc.projects
            ],
        ),
        "certificates": _section(
            "certificates",
            "Certifications",
            entries=[_entry(c.name, c.issuer, c.date, None) for c in doc.certificates],
        ),
        "languages": _section(
            "languages",
            "Languages",
            lines=[
                LineView(
                    label="",
                    text=", ".join(
                        f"{_clean(item.language)} ({_clean(item.fluency)})"
                        if _clean(item.fluency)
                        else _clean(item.language)
                        for item in doc.languages
                        if _clean(item.language)
                    ),
                )
            ],
        ),
        "volunteer": _section(
            "volunteer",
            "Volunteering",
            entries=[
                _entry(v.position, v.organization, v.startDate, v.endDate, v.summary, v.highlights)
                for v in doc.volunteer
            ],
        ),
    }
    # Sections missing from the saved order still appear, so nothing silently disappears.
    order = dict.fromkeys([*(k for k in doc.meta.sectionOrder if k in sections), *sections])
    return ResumeView(
        name=_clean(doc.basics.name),
        headline=_clean(doc.basics.label),
        locale=_clean(doc.meta.locale) or "en",
        contacts=_contacts(doc),
        sections=[
            section
            for key in order
            if (section := sections[key])["paragraphs"] or section["entries"] or section["lines"]
        ],
    )
