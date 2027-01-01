"""Turns a resume document into the display structure that every output format shares."""

import html
import re
from html.parser import HTMLParser
from typing import TypedDict
from urllib.parse import urlsplit

from resumeai_api.rendering.headings import find_headings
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
    paragraphs_html: list[str]
    bullets: list[str]
    bullets_html: list[str]


class LineView(TypedDict):
    label: str
    text: str


class SectionView(TypedDict):
    key: str
    title: str
    paragraphs: list[str]
    paragraphs_html: list[str]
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


# A line without any of these is plain text. INLINE_TAG in the web app's inline-html.ts must match.
_INLINE_TAG_RE = re.compile(r"</?(?:strong|b|em|i|a|p)(?:\s+[^>]*)?>")


class _InlineSanitizer(HTMLParser):
    """Allow only bold, italic, and safe http/https links from Tiptap inline HTML."""

    _ALLOWED = frozenset({"b", "strong", "i", "em", "a"})

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.html_parts: list[str] = []
        self.text_parts: list[str] = []
        self._open_links: list[bool] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t == "p" and self.text_parts:
            # Paragraphs in one bullet share a line, so keep their words apart.
            self.handle_data(" ")
        if t not in self._ALLOWED:
            return
        if t == "a":
            href = safe_url(dict(attrs).get("href"))
            if href:
                self.html_parts.append(f'<a href="{html.escape(href, quote=True)}">')
                self._open_links.append(True)
            else:
                self._open_links.append(False)
        else:
            self.html_parts.append(f"<{t}>")

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t not in self._ALLOWED:
            return
        if t == "a":
            if self._open_links and self._open_links.pop():
                self.html_parts.append("</a>")
        else:
            self.html_parts.append(f"</{t}>")

    def handle_data(self, data: str) -> None:
        self.html_parts.append(html.escape(data, quote=False))
        self.text_parts.append(data)


def _format_inline(raw: str) -> tuple[str, str]:
    """Return (plain_text, sanitized_html) for a bullet or paragraph."""
    cleaned = _clean(raw)
    if not cleaned:
        return "", ""
    if not _INLINE_TAG_RE.search(cleaned):
        return cleaned, html.escape(cleaned, quote=False)
    parser = _InlineSanitizer()
    parser.feed(cleaned)
    parser.close()
    plain = "".join(parser.text_parts).strip()
    rich = "".join(parser.html_parts).strip()
    return plain, rich


def plain_inline(raw: str) -> str:
    """The text of a bullet or paragraph without the formatting of the editor."""
    return _format_inline(raw)[0]


def _entry(
    title: str | None,
    subtitle: str | None,
    start: str | None,
    end: str | None,
    text: str | None = None,
    bullets: list[BulletItem] | None = None,
) -> EntryView | None:
    names = [cleaned for part in (title, subtitle) if (cleaned := _clean(part))]
    raw_paragraphs = _paragraphs(text)
    formatted_paragraphs = [_format_inline(p) for p in raw_paragraphs]
    formatted_bullets = [pair for b in bullets or [] if (pair := _format_inline(b.text))[0]]
    entry = EntryView(
        title=names[0] if names else "",
        subtitle=names[1] if len(names) > 1 else "",
        dates=_join([start, end], " – "),  # noqa: RUF001
        paragraphs=[p[0] for p in formatted_paragraphs if p[0]],
        paragraphs_html=[p[1] for p in formatted_paragraphs if p[0]],
        bullets=[b[0] for b in formatted_bullets],
        bullets_html=[b[1] for b in formatted_bullets],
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
    formatted_paragraphs = [pair for p in paragraphs or [] if (pair := _format_inline(p))[0]]
    return SectionView(
        key=key,
        title=title,
        paragraphs=[p[0] for p in formatted_paragraphs],
        paragraphs_html=[p[1] for p in formatted_paragraphs],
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


LETTER_SECTION = "letter"


def build_letter_view(resume: ResumeView, body: str, language: str = "en") -> ResumeView:
    """A letter under the header of the resume. The body has one paragraph per line."""
    section = _section(LETTER_SECTION, "", paragraphs=_paragraphs(body))
    return {**resume, "locale": language, "sections": [section]}


def build_view(doc: ResumeDocument) -> ResumeView:
    """Build the display structure, leaving out everything that is empty."""
    locale = _clean(doc.meta.locale) or "en"
    words = find_headings(locale)
    sections = {
        "basics": _section("basics", words["basics"], paragraphs=_paragraphs(doc.basics.summary)),
        "work": _section(
            "work",
            words["work"],
            entries=[
                _entry(w.position, w.name, w.startDate, w.endDate, w.summary, w.highlights)
                for w in doc.work
            ],
        ),
        "education": _section(
            "education",
            words["education"],
            entries=[
                _entry(
                    _join([e.studyType, e.area], ", "),
                    e.institution,
                    e.startDate,
                    e.endDate,
                    "\n".join(
                        line
                        for line in (
                            f"{words['grade']}: {_clean(e.score)}" if _clean(e.score) else "",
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
            words["skills"],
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
            words["projects"],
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
            words["certificates"],
            entries=[_entry(c.name, c.issuer, c.date, None) for c in doc.certificates],
        ),
        "languages": _section(
            "languages",
            words["languages"],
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
            words["volunteer"],
            entries=[
                _entry(v.position, v.organization, v.startDate, v.endDate, v.summary, v.highlights)
                for v in doc.volunteer
            ],
        ),
    }
    # Sections missing from the saved order still appear, so nothing silently disappears.
    hidden = set(doc.meta.hiddenSections)
    order = dict.fromkeys([*(k for k in doc.meta.sectionOrder if k in sections), *sections])
    return ResumeView(
        name=_clean(doc.basics.name),
        headline=_clean(doc.basics.label),
        locale=locale,
        contacts=_contacts(doc),
        sections=[
            section
            for key in order
            if key not in hidden
            and ((section := sections[key])["paragraphs"] or section["entries"] or section["lines"])
        ],
    )
