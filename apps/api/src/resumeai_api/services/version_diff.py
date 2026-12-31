"""Compares two resume documents field by field and bullet by bullet."""

import re
from collections import Counter
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from difflib import SequenceMatcher
from typing import Any, Literal, Protocol

from resumeai_api.rendering.view import plain_inline
from resumeai_api.schemas.resume import BulletItem, ResumeDocument
from resumeai_api.schemas.version_tree import (
    DiffEntry,
    DiffLine,
    DiffSection,
    DiffSegment,
    LineStatus,
)

# A word and the space after it. Spaces are not words of their own, or texts without a common word
# would still match at every space, which is very slow.
_TOKENS = re.compile(r"(\S*)(\s*)")
# An upper limit for the comparisons that matching the words of one text can take, about half a
# second. Longer rewrites are shown as one change.
MAX_WORD_COMPARISONS = 20_000_000


class Identified(Protocol):
    id: str


@dataclass(frozen=True)
class SectionSpec:
    """How a list section is shown: what names an entry, and which fields it has."""

    title: str
    names: tuple[str, ...]
    fields: tuple[tuple[str, str], ...]


_DATES = (("startDate", "Start date"), ("endDate", "End date"))
SECTIONS: dict[str, SectionSpec] = {
    "work": SectionSpec(
        "Experience",
        ("position", "name"),
        (
            ("position", "Position"),
            ("name", "Company"),
            *_DATES,
            ("url", "Link"),
            ("summary", "Summary"),
        ),
    ),
    "education": SectionSpec(
        "Education",
        ("studyType", "area", "institution"),
        (
            ("studyType", "Degree"),
            ("area", "Field of study"),
            ("institution", "Institution"),
            *_DATES,
            ("score", "Grade"),
            ("courses", "Courses"),
            ("url", "Link"),
        ),
    ),
    "skills": SectionSpec(
        "Skills", ("name",), (("name", "Group"), ("level", "Level"), ("keywords", "Skills"))
    ),
    "projects": SectionSpec(
        "Projects",
        ("name",),
        (
            ("name", "Name"),
            *_DATES,
            ("keywords", "Keywords"),
            ("url", "Link"),
            ("description", "Description"),
        ),
    ),
    "certificates": SectionSpec(
        "Certifications",
        ("name", "issuer"),
        (("name", "Name"), ("issuer", "Issuer"), ("date", "Date"), ("url", "Link")),
    ),
    "languages": SectionSpec(
        "Languages", ("language",), (("language", "Language"), ("fluency", "Fluency"))
    ),
    "volunteer": SectionSpec(
        "Volunteering",
        ("position", "organization"),
        (
            ("position", "Position"),
            ("organization", "Organisation"),
            *_DATES,
            ("url", "Link"),
            ("summary", "Summary"),
        ),
    ),
}


def pair_items[T: Identified](
    base: Sequence[T], target: Sequence[T], key: Callable[[T], str]
) -> list[tuple[T | None, T | None]]:
    """Match items by ID, then by content. Copies made elsewhere have other IDs."""
    matches: dict[int, int] = {}
    unmatched = set(range(len(base)))
    for identify in (lambda item: item.id, key):
        positions: dict[str, list[int]] = {}
        for index in sorted(unmatched):
            if value := identify(base[index]):
                positions.setdefault(value, []).append(index)
        for index, item in enumerate(target):
            found = positions.get(identify(item)) if index not in matches else None
            if found:
                matches[index] = found.pop(0)
                unmatched.discard(matches[index])
    pairs: list[tuple[T | None, T | None]] = [
        (base[matches[index]] if index in matches else None, item)
        for index, item in enumerate(target)
    ]
    return pairs + [(base[index], None) for index in sorted(unmatched)]


def is_reordered[T: Identified](
    base: Sequence[T], pairs: Sequence[tuple[T | None, T | None]]
) -> bool:
    place = {id(item): index for index, item in enumerate(base)}
    places = [place[id(b)] for b, t in pairs if b is not None and t is not None]
    return places != sorted(places)


def _split_words(text: str) -> list[tuple[str, str]]:
    return [(word, space) for word, space in _TOKENS.findall(text) if word or space]


def _match_words(old: Sequence[str], new: Sequence[str]) -> list[tuple[int, int, int]]:
    """Runs of equal words as (start in old, start in new, length), in order."""
    # Most edits change a small part, and then only that part has to be matched.
    shortest = min(len(old), len(new))
    start = next((i for i in range(shortest) if old[i] != new[i]), shortest)
    rest = shortest - start
    end = next((i for i in range(rest) if old[-1 - i] != new[-1 - i]), rest)
    middle_old, middle_new = old[start : len(old) - end], new[start : len(new) - end]
    counts = Counter(middle_new)
    equal_pairs = sum(times * counts[word] for word, times in Counter(middle_old).items())
    runs = [(0, 0, start)]
    if equal_pairs * min(len(middle_old), len(middle_new)) <= MAX_WORD_COMPARISONS:
        matcher = SequenceMatcher(None, middle_old, middle_new, autojunk=False)
        runs += [(start + a, start + b, size) for a, b, size in matcher.get_matching_blocks()]
    runs.append((len(old) - end, len(new) - end, end))
    return [run for run in runs if run[2]]


def diff_words(before: str, after: str) -> list[DiffSegment]:
    if before == after:
        return [DiffSegment(op="equal", text=after)] if after else []
    old, new = _split_words(before), _split_words(after)
    segments: list[DiffSegment] = []

    def add(op: Literal["equal", "insert", "delete"], text: str) -> None:
        if not text:
            return
        if segments and segments[-1].op == op:
            segments[-1].text += text
        else:
            segments.append(DiffSegment(op=op, text=text))

    old_at = new_at = 0
    runs = _match_words([word for word, _ in old], [word for word, _ in new])
    for old_from, new_from, size in [*runs, (len(old), len(new), 0)]:
        add("delete", "".join(word + space for word, space in old[old_at:old_from]))
        add("insert", "".join(word + space for word, space in new[new_at:new_from]))
        old_at, new_at = old_from + size, new_from + size
        for (word, old_space), (_, new_space) in zip(
            old[old_from:old_at], new[new_from:new_at], strict=True
        ):
            add("equal", word)
            if old_space == new_space:
                add("equal", old_space)
            else:
                add("delete", old_space)
                add("insert", new_space)
    return segments


def _text(value: object) -> str:
    if isinstance(value, list):
        return ", ".join(str(item).strip() for item in value if str(item).strip())
    return str(value or "").strip()


def _plain(raw: str) -> str:
    return "\n".join(plain_inline(line) for line in raw.splitlines())


def diff_line(label: str, before: str, after: str, bullet_id: str | None = None) -> DiffLine | None:
    """Compare one text, or return None when both sides are empty."""
    if not before and not after:
        return None
    status: LineStatus = (
        "unchanged"
        if before == after
        else "added"
        if not before
        else "removed"
        if not after
        else "changed"
    )
    old, new = _plain(before), _plain(after)
    return DiffLine(
        label=label,
        bullet_id=bullet_id,
        status=status,
        before=old or None,
        after=new or None,
        segments=diff_words(old, new),
    )


def entry_name(entry: Any, spec: SectionSpec) -> str:
    return ", ".join(text for name in spec.names if (text := _text(getattr(entry, name))))


def bullet_text(bullet: BulletItem) -> str:
    return plain_inline(bullet.text)


def _entry_status(is_new: bool, is_gone: bool, lines: list[DiffLine]) -> LineStatus:
    if is_new:
        return "added"
    if is_gone:
        return "removed"
    return "changed" if any(line.status != "unchanged" for line in lines) else "unchanged"


def _diff_entry(before: Any, after: Any, spec: SectionSpec) -> DiffEntry:
    lines = [
        diff_line(label, _text(getattr(before, field, "")), _text(getattr(after, field, "")))
        for field, label in spec.fields
    ]
    old_bullets: list[BulletItem] = getattr(before, "highlights", [])
    pairs = pair_items(old_bullets, getattr(after, "highlights", []), bullet_text)
    for old, new in pairs:
        bullet = new or old
        lines.append(
            diff_line(
                "",
                old.text.strip() if old else "",
                new.text.strip() if new else "",
                bullet.id if bullet else None,
            )
        )
    shown = [line for line in lines if line is not None]
    return DiffEntry(
        title=entry_name(after if after is not None else before, spec),
        status=_entry_status(before is None, after is None, shown),
        reordered=is_reordered(old_bullets, pairs),
        lines=shown,
    )


def _section(
    key: str, title: str, entries: list[DiffEntry], *, reordered: bool = False
) -> DiffSection:
    changes = sum(line.status != "unchanged" for entry in entries for line in entry.lines)
    changes += reordered + sum(entry.reordered for entry in entries)
    return DiffSection(
        key=key, title=title, change_count=changes, reordered=reordered, entries=entries
    )


def _single(key: str, title: str, lines: list[DiffLine | None]) -> DiffSection:
    shown = [line for line in lines if line is not None]
    entry = DiffEntry(
        title="", status=_entry_status(False, False, shown), reordered=False, lines=shown
    )
    return _section(key, title, [entry] if shown else [])


def _basics(doc: ResumeDocument) -> dict[str, str]:
    basics, place = doc.basics, doc.basics.location
    location = [place.address, place.postalCode, place.city, place.region, place.countryCode]
    return {
        "Name": _text(basics.name),
        "Headline": _text(basics.label),
        "Email": _text(basics.email),
        "Phone": _text(basics.phone),
        "Website": _text(basics.url),
        "Location": _text([part or "" for part in location]),
        "Profiles": _text([profile.url or profile.network for profile in basics.profiles]),
        "Summary": _text(basics.summary),
    }


def _design(doc: ResumeDocument) -> dict[str, str]:
    style = doc.meta.style
    return {
        "Accent colour": _text(style.accentColor),
        "Fonts": _text(style.fontPair),
        "Spacing": style.density,
        "Page size": style.pageSize,
        "Section order": _text(list(doc.meta.sectionOrder)),
        "Hidden sections": _text(list(doc.meta.hiddenSections)),
    }


def diff_documents(base: ResumeDocument, target: ResumeDocument) -> list[DiffSection]:
    """Every section that has content on either side, with unchanged lines included."""
    old_basics, new_basics = _basics(base), _basics(target)
    sections = [
        _single(
            "basics",
            "Contact and summary",
            [diff_line(label, old_basics[label], new_basics[label]) for label in old_basics],
        )
    ]
    for key, spec in SECTIONS.items():
        old_entries = getattr(base, key)

        def name(entry: Any, spec: SectionSpec = spec) -> str:
            return entry_name(entry, spec).casefold()

        pairs = pair_items(old_entries, getattr(target, key), name)
        entries = [_diff_entry(before, after, spec) for before, after in pairs]
        sections.append(
            _section(
                key,
                spec.title,
                [entry for entry in entries if entry.lines],
                reordered=is_reordered(old_entries, pairs),
            )
        )
    old_design, new_design = _design(base), _design(target)
    sections.append(
        _single(
            "design",
            "Design",
            [diff_line(label, old_design[label], new_design[label]) for label in old_design],
        )
    )
    return [section for section in sections if section.entries]
