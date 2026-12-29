"""ATS Lens: re-parses an exported PDF and reports what a tracking system would trip over.

Everything here is rule-based, so the same PDF always gets the same report.
"""

import io
import re
import statistics
from collections import Counter, defaultdict
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from typing import Any, Literal

import pdfplumber

from resumeai_api.rendering.view import build_view
from resumeai_api.schemas.ats import AtsField, AtsFlag, AtsFlagKind, AtsReport, AtsTextLine
from resumeai_api.schemas.resume import ResumeDocument
from resumeai_api.services.import_pipeline.parsers import normalize_text
from resumeai_api.services.import_pipeline.structurer import structure_from_text

MAX_PAGES = 20
MAX_LINES = 1500
MAX_EXAMPLES = 3

# Points taken off once per kind, however often the problem occurs.
PENALTIES: dict[AtsFlagKind, int] = {
    "no_text": 100,
    "multi_column": 25,
    "table": 20,
    "header_footer": 15,
    "image": 15,
    "icon": 10,
}
MISSING_FIELD_PENALTY = 10

# All sizes are in points. 72 points are an inch.
COLUMN_GAP = 12.0
MIN_COLUMN_LINES = 4
ALIGN_TOLERANCE = 3.0
MARGIN_BAND = 60.0
MARGIN_GAP = 18.0
EDGE_BAND = 28.0
ICON_SIZES = (7.0, 30.0)

BULLET_GLYPHS = frozenset("\uf0b7\uf0a7\uf0d8\uf076")
ICON_FONT_RE = re.compile(r"awesome|icon|glyph|dingbat|webdings|emoji", re.IGNORECASE)
_MONTHS = r"jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec"
DATE_WORD_RE = re.compile(
    rf"\b(?:(?:{_MONTHS})[a-z]*|spring|summer|autumn|fall|winter|present|now|current|ongoing|"
    r"today|to|until|since)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class _Segment:
    """Words on one line without a wide gap between them."""

    x0: float
    x1: float
    top: float
    bottom: float
    size: float
    text: str


@dataclass
class _Findings:
    pages: dict[AtsFlagKind, set[int]] = field(default_factory=lambda: defaultdict(set))
    examples: dict[AtsFlagKind, list[str]] = field(default_factory=lambda: defaultdict(list))

    def add(self, kind: AtsFlagKind, page: int, example: str = "") -> None:
        self.pages[kind].add(page)
        example = " ".join(example.split())[:80]
        found = self.examples[kind]
        if example and example not in found and len(found) < MAX_EXAMPLES:
            found.append(example)


def _is_icon_char(char: dict[str, Any]) -> bool:
    text = str(char["text"])
    if not text.strip() or text in BULLET_GLYPHS:
        return False
    code = ord(text[0])
    return (
        0xE000 <= code <= 0xF8FF  # private use: icon fonts
        or 0x2600 <= code <= 0x26FF  # symbols such as a telephone
        or (0x2700 <= code <= 0x27BF and text not in "✓✔➢➤")  # dingbats, apart from list markers
        or 0x1F000 <= code <= 0x1FAFF  # emoji
        or text in "☎✆⌂⌨"
        or ICON_FONT_RE.search(str(char.get("fontname", ""))) is not None
    )


def _segments(words: Sequence[dict[str, Any]]) -> list[_Segment]:
    """Group words into visual lines, split where a wide gap suggests a separate column."""
    lines: list[list[dict[str, Any]]] = []
    for word in sorted(words, key=lambda w: (w["top"] + w["bottom"], w["x0"])):
        middle = (word["top"] + word["bottom"]) / 2
        if lines:
            first = lines[-1][0]
            if middle - (first["top"] + first["bottom"]) / 2 < (word["bottom"] - word["top"]) * 0.4:
                lines[-1].append(word)
                continue
        lines.append([word])

    segments: list[_Segment] = []
    for line in lines:
        groups: list[list[dict[str, Any]]] = []
        for word in sorted(line, key=lambda w: float(w["x0"])):
            if groups and word["x0"] - groups[-1][-1]["x1"] < COLUMN_GAP:
                groups[-1].append(word)
            else:
                groups.append([word])
        segments += [
            _Segment(
                x0=group[0]["x0"],
                x1=max(w["x1"] for w in group),
                top=min(w["top"] for w in group),
                bottom=max(w["bottom"] for w in group),
                size=max(w["bottom"] - w["top"] for w in group),
                text=" ".join(w["text"] for w in group),
            )
            for group in groups
        ]
    return segments


def _is_date(text: str) -> bool:
    return not re.search(r"[^\W\d_]", DATE_WORD_RE.sub("", text))


def _second_column(segments: Sequence[_Segment], page_width: float) -> list[str]:
    """Return the text of a column to the right of other text, or nothing.

    Dates at the right edge of an entry are normal in one-column resumes and do not count.
    """
    body = [s for s in segments if not _is_date(s.text)]
    for start in sorted({s.x0 for s in body if s.x0 > page_width * 0.2}):
        column = [s for s in body if 0 <= s.x0 - start <= ALIGN_TOLERANCE]
        if len(column) < MIN_COLUMN_LINES:
            continue
        top, bottom = min(s.top for s in column), max(s.bottom for s in column)
        beside = [s for s in body if s.bottom > top and s.top < bottom]
        left = [s for s in beside if s.x1 <= start - COLUMN_GAP / 2]
        crossing = [s for s in beside if s.x0 < start - 1 and s.x1 > start]
        if len(left) >= MIN_COLUMN_LINES and len(crossing) <= 0.1 * (len(left) + len(column)):
            return [s.text for s in column]
    return []


def _find_tables(page: Any) -> list[tuple[tuple[float, float, float, float], str]]:
    """Ruled tables with at least two rows and columns of text."""
    tables = []
    for table in page.find_tables():
        rows = [[cell for cell in row if cell and cell.strip()] for row in table.extract()]
        if sum(len(row) >= 2 for row in rows) >= 2:
            tables.append((table.bbox, " | ".join(next(row for row in rows if len(row) >= 2))))
    return tables


def _inside(word: dict[str, Any], box: tuple[float, float, float, float]) -> bool:
    x, y = (word["x0"] + word["x1"]) / 2, (word["top"] + word["bottom"]) / 2
    return bool(box[0] <= x <= box[2] and box[1] <= y <= box[3])


def _margin_lines(
    page: Any, words: Sequence[dict[str, Any]], body_size: float
) -> tuple[list[str], list[tuple[str, int, str]]]:
    """Header and footer text: what is certain from this page, and what may repeat on others."""
    height = float(page.height)
    artifacts = "".join(
        str(c["text"])
        for c in page.chars
        if c.get("tag") == "Artifact"
        and (c["bottom"] < height * 0.12 or c["top"] > height * 0.88)
        and str(c["text"]).isalnum()
    )
    # Word marks headers and footers this way. A lone list marker is not a header.
    certain = [artifacts] if len(artifacts) > 1 else []

    by_line: dict[int, list[_Segment]] = defaultdict(list)
    for segment in _segments(words):
        by_line[round(segment.top)].append(segment)
    lines = [
        _Segment(
            x0=min(s.x0 for s in group),
            x1=max(s.x1 for s in group),
            top=min(s.top for s in group),
            bottom=max(s.bottom for s in group),
            size=max(s.size for s in group),
            text=" ".join(s.text for s in group),
        )
        for _, group in sorted(by_line.items())
    ]
    repeating: list[tuple[str, int, str]] = []
    for index, line in enumerate(lines):
        above = lines[index - 1] if index else None
        below = lines[index + 1] if index + 1 < len(lines) else None
        in_top = line.bottom <= MARGIN_BAND
        in_bottom = line.top >= height - MARGIN_BAND
        if not (in_top or in_bottom) or not re.search(r"\w", line.text):
            continue
        key = re.sub(r"\d+", "#", line.text.casefold())
        repeating.append((key, round(line.top / 4), line.text))
        # The name at the top is set larger than the text, while a header is not.
        small = line.size <= body_size * 1.15
        alone_at_top = in_top and small and below and below.top - line.bottom >= MARGIN_GAP
        alone_at_bottom = (
            in_bottom and small and above and line.top - above.bottom >= MARGIN_GAP and not below
        )
        at_edge = line.bottom <= EDGE_BAND or line.top >= height - EDGE_BAND
        if at_edge or alone_at_top or alone_at_bottom:
            certain.append(line.text)
    return certain, repeating


def _read_lines(page: Any, number: int) -> list[AtsTextLine]:
    """Text lines in the order they are stored in the file."""
    lines: list[list[dict[str, Any]]] = []
    for word in page.extract_words(use_text_flow=True):
        previous = lines[-1][-1] if lines else None
        if (
            previous is not None
            and abs(word["bottom"] - previous["bottom"]) < (word["bottom"] - word["top"]) * 0.5
            and word["x0"] >= previous["x0"]
        ):
            lines[-1].append(word)
        else:
            lines.append([word])
    texts = (normalize_text(" ".join(str(w["text"]) for w in line)) for line in lines)
    return [AtsTextLine(page=number, text=text) for text in texts if text]


def _inspect_page(page: Any, number: int, findings: _Findings) -> list[tuple[str, int, str]]:
    """Record the problems on a page. Returns its margin lines, to compare with other pages."""
    words = page.extract_words()
    icons = [c for c in page.chars if _is_icon_char(c)]
    for char in icons:
        code = ord(str(char["text"])[0])
        # Private-use characters have no meaning outside their own font.
        findings.add("icon", number, "" if 0xE000 <= code <= 0xF8FF else str(char["text"]))

    small, large = ICON_SIZES
    for image in page.images:
        width, height = image["x1"] - image["x0"], image["bottom"] - image["top"]
        if width > large or height > large:
            findings.add("image", number)
        elif min(width, height) > 2:
            findings.add("icon", number)
    for curve in page.curves:
        width, height = curve["x1"] - curve["x0"], curve["bottom"] - curve["top"]
        # Smaller curves are the list markers that browsers draw.
        if small <= width <= large and small <= height <= large:
            findings.add("icon", number)

    tables = _find_tables(page)
    for _, example in tables:
        findings.add("table", number, example)

    outside = [w for w in words if not any(_inside(w, box) for box, _ in tables)]
    for text in _second_column(_segments(outside), float(page.width))[:MAX_EXAMPLES]:
        findings.add("multi_column", number, text)

    if not words:
        return []
    body_size = statistics.median(w["bottom"] - w["top"] for w in words)
    certain, repeating = _margin_lines(page, words, body_size)
    for text in certain:
        findings.add("header_footer", number, text)
    return repeating


def _find_repeated_margins(margins: dict[int, list[tuple[str, int, str]]], out: _Findings) -> None:
    """Text at the same place in the margin of several pages is a header or footer."""
    seen = Counter(key for lines in margins.values() for key in {line[:2] for line in lines})
    for page, lines in margins.items():
        for key, position, text in lines:
            if seen[(key, position)] > 1:
                out.add("header_footer", page, text)


# How build_view writes an entry.
_HEADING_PARTS: tuple[Literal["title", "subtitle"], ...] = ("title", "subtitle")
_RANGE_DASH = "\u2013"


def _plain(text: str) -> str:
    return re.sub(r"[\W_]", "", text.casefold())


def _compare_fields(doc: ResumeDocument, lines: Sequence[AtsTextLine]) -> list[AtsField]:
    """Compare the visible resume with what our import parser reads back from the PDF."""
    text = "\n".join(line.text for line in lines)
    plain_text = _plain(text)
    parsed = structure_from_text(text).document
    view = build_view(doc)
    fields: list[AtsField] = []

    def add(
        key: str, label: str, expected: str, extracted: str, normalise: Callable[[str], str]
    ) -> None:
        wanted = normalise(expected)
        if not wanted:
            return
        if normalise(extracted) == wanted:
            status = "found"
        else:
            # The text is there, but it was not recognised as this field.
            status = "unclear" if wanted in normalise(text) else "missing"
        fields.append(
            AtsField.model_validate(
                {
                    "key": key,
                    "label": label,
                    "status": status,
                    "expected": expected,
                    "extracted": extracted or None,
                }
            )
        )

    add("name", "Name", view["name"], parsed.basics.name, _plain)
    add("email", "Email", (doc.basics.email or "").strip(), parsed.basics.email or "", _plain)
    add(
        "phone",
        "Phone",
        (doc.basics.phone or "").strip(),
        parsed.basics.phone or "",
        lambda value: re.sub(r"\D", "", value),
    )

    counts = {
        "work": len(parsed.work),
        "education": len(parsed.education),
        "projects": len(parsed.projects),
        "certificates": len(parsed.certificates),
        "volunteer": len(parsed.volunteer),
    }
    present = {
        "basics": bool(parsed.basics.summary),
        "skills": bool(parsed.skills),
        "languages": bool(parsed.languages),
    }
    for section in view["sections"]:
        key, total = section["key"], len(section["entries"])
        found = counts.get(key, 0) if key in counts else int(present.get(key, False))
        if key in counts and found < total:
            # The parser starts an entry at a date range, so it merges a current role that has no
            # end date into its neighbour. Count those entries if every heading was read.
            headings = [_plain(e[part]) for e in section["entries"] for part in _HEADING_PARTS]
            if all(heading in plain_text for heading in headings):
                without_range = sum(_RANGE_DASH not in e["dates"] for e in section["entries"])
                found = min(total, found + without_range)
        expected = f"{total} {'entry' if total == 1 else 'entries'}" if key in counts else "Present"
        if key in counts:
            extracted = f"{found} {'entry' if found == 1 else 'entries'}" if found else None
            complete = found == total
        else:
            extracted = "Present" if found else None
            complete = bool(found)
        in_text = _plain(section["title"]) in plain_text
        fields.append(
            AtsField(
                key=key,
                label=section["title"],
                status="found" if complete else "unclear" if found or in_text else "missing",
                expected=expected,
                extracted=extracted,
            )
        )
    return fields


_ADVICE: dict[AtsFlagKind, tuple[str, str]] = {
    "no_text": (
        "No readable text",
        "The PDF is a picture of a page, so a tracking system reads nothing. Export it with real "
        "text.",
    ),
    "multi_column": (
        "Multi-column layout",
        "Text sits side by side. Many systems read straight across the page and mix the columns "
        "together. Use a single column.",
    ),
    "table": (
        "Table",
        "Cells are often joined in the wrong order or dropped. Write the rows as plain lines or "
        "bullets.",
    ),
    "header_footer": (
        "Header or footer text",
        "Many systems skip the page margins. Move anything important, such as contact details, "
        "into the page itself.",
    ),
    "image": (
        "Image",
        "Images are ignored, including any text in them. Remove photos and logos.",
    ),
    "icon": (
        "Icons",
        "Icons turn into random characters or disappear. Use words, such as “Phone”.",
    ),
}


def analyze_pdf(raw_bytes: bytes, doc: ResumeDocument | None = None) -> AtsReport:
    """Read a PDF like a parser would. With the resume, also check that its fields survived.

    Raises an exception from the PDF library when the file is not a readable PDF.
    """
    findings = _Findings()
    lines: list[AtsTextLine] = []
    margins: dict[int, list[tuple[str, int, str]]] = {}
    with pdfplumber.open(io.BytesIO(raw_bytes)) as pdf:
        page_count = len(pdf.pages)
        for number, page in enumerate(pdf.pages[:MAX_PAGES], start=1):
            lines += _read_lines(page, number)
            margins[number] = _inspect_page(page, number, findings)
            page.close()
    _find_repeated_margins(margins, findings)
    if not lines:
        findings.add("no_text", 1)

    flags = [
        AtsFlag(
            kind=kind,
            title=_ADVICE[kind][0],
            message=_ADVICE[kind][1],
            penalty=penalty,
            pages=sorted(findings.pages[kind]),
            examples=findings.examples[kind],
        )
        for kind, penalty in PENALTIES.items()
        if kind in findings.pages
    ]
    fields = _compare_fields(doc, lines) if doc is not None else []
    flags += [
        AtsFlag(
            kind="missing_field",
            title=f"{item.label} not found",
            message="This is on your resume, but it could not be read back from the PDF.",
            penalty=MISSING_FIELD_PENALTY,
        )
        for item in fields
        if item.status == "missing"
    ]
    return AtsReport(
        score=max(0, 100 - sum(flag.penalty for flag in flags)),
        page_count=page_count,
        lines=lines[:MAX_LINES],
        truncated=page_count > MAX_PAGES or len(lines) > MAX_LINES,
        flags=flags,
        fields=fields,
    )
