"""Renders a resume view as HTML, plain text, or a standard JSON Resume document."""

import base64
import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from jinja2 import Environment, FileSystemLoader, StrictUndefined

from resumeai_api.rendering.design import CSS_PX_PER_MM, FONT_PAIRS, ResolvedStyle
from resumeai_api.rendering.view import ResumeView
from resumeai_api.schemas.resume import ResumeDocument

# Part of every cache key: raise it when a change alters the look of existing exports.
RENDER_VERSION = "1"

PACKAGE_DIR = Path(__file__).resolve().parent
FONTS_DIR = PACKAGE_DIR / "fonts"
FONT_URL_PREFIX = "/v1/render/fonts/"
FONT_WEIGHTS = (400, 700)
# The browser downloads the second file only when a resume uses those letters.
FONT_SUBSETS = {
    "latin": (
        "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,"
        "U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"
    ),
    "latin-ext": (
        "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,"
        "U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,"
        "U+2C60-2C7F,U+A720-A7FF"
    ),
}
FONT_FILES = frozenset(path.name for path in FONTS_DIR.glob("*.woff2"))

_environment = Environment(
    loader=FileSystemLoader(PACKAGE_DIR / "templates"),
    autoescape=True,
    undefined=StrictUndefined,
    trim_blocks=True,
    lstrip_blocks=True,
)


@lru_cache(maxsize=len(FONT_FILES) or 1)
def _font_data_uri(filename: str) -> str:
    encoded = base64.b64encode((FONTS_DIR / filename).read_bytes()).decode("ascii")
    return f"data:font/woff2;base64,{encoded}"


def _font_faces(style: ResolvedStyle, *, embed: bool) -> list[dict[str, object]]:
    faces: list[dict[str, object]] = []
    for font in dict.fromkeys(FONT_PAIRS[style.font_pair]):
        for weight in FONT_WEIGHTS:
            for subset, unicode_range in FONT_SUBSETS.items():
                filename = f"{font.file_stem}-{subset}-{weight}-normal.woff2"
                faces.append(
                    {
                        "family": font.family,
                        "weight": weight,
                        "unicode_range": unicode_range,
                        "url": (
                            _font_data_uri(filename) if embed else f"{FONT_URL_PREFIX}{filename}"
                        ),
                    }
                )
    return faces


def render_html(view: ResumeView, style: ResolvedStyle, *, embed_fonts: bool) -> str:
    """Render the page shown in the preview and printed to PDF.

    ``embed_fonts`` makes the page self-contained for the PDF service. The preview links to the
    font files instead, so the browser can cache them.
    """
    heading, body = FONT_PAIRS[style.font_pair]
    return _environment.get_template("resume.html.j2").render(
        view=view,
        style=style,
        faces=_font_faces(style, embed=embed_fonts),
        heading_font=heading,
        body_font=body,
        page_width_px=round(style.page_width_mm * CSS_PX_PER_MM, 3),
        page_height_px=round(style.page_height_mm * CSS_PX_PER_MM, 3),
    )


_WHITE_LUMINANCE = 1.0
_MIN_TEXT_CONTRAST = 4.5


def _luminance(rgb: list[float]) -> float:
    channels = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]


def readable_accent(color: str) -> str:
    """Darken an accent colour until its text is readable on white (WCAG AA)."""
    rgb = [int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    while (_WHITE_LUMINANCE + 0.05) / (_luminance(rgb) + 0.05) < _MIN_TEXT_CONTRAST:
        rgb = [channel * 0.95 for channel in rgb]
    return "#" + "".join(f"{int(channel * 255):02x}" for channel in rgb)


def render_shared(view: ResumeView, style: ResolvedStyle) -> tuple[str, str]:
    """Render the resume for a share page: an HTML fragment, and CSS that only applies to it."""
    heading, body = FONT_PAIRS[style.font_pair]
    fragment = _environment.get_template("_page.html.j2").render(view=view, style=style)
    css = _environment.get_template("shared.css.j2").render(
        style=style,
        accent=readable_accent(style.accent),
        faces=_font_faces(style, embed=False),
        heading_font=heading,
        body_font=body,
    )
    return fragment, css


def render_text(view: ResumeView) -> str:
    """Render plain text for job forms that only accept pasted text."""
    blocks: list[str] = []
    header = [view["name"], view["headline"], " | ".join(c["text"] for c in view["contacts"])]
    if any(header):
        blocks.append("\n".join(line for line in header if line))
    for section in view["sections"]:
        parts = [*section["paragraphs"]]
        parts += [
            f"{line['label']}: {line['text']}" if line["label"] else line["text"]
            for line in section["lines"]
        ]
        body = ["\n".join(parts)] if parts else []
        for entry in section["entries"]:
            names = " - ".join(n for n in (entry["title"], entry["subtitle"]) if n)
            lines = [names, entry["dates"], *entry["paragraphs"]]
            lines += [f"- {bullet}" for bullet in entry["bullets"]]
            body.append("\n".join(line for line in lines if line))
        blocks.append(f"{section['title'].upper()}\n" + "\n\n".join(body))
    return "\n\n".join(blocks) + "\n"


def _without_empty(value: Any) -> Any:
    if isinstance(value, dict):
        cleaned = {key: _without_empty(item) for key, item in value.items()}
        return {key: item for key, item in cleaned.items() if item not in (None, "", [], {})}
    if isinstance(value, list):
        return [item for entry in value if (item := _without_empty(entry)) not in (None, "", {})]
    return value


def render_json(doc: ResumeDocument) -> str:
    """Render a standard JSON Resume file, without our internal IDs and confidence scores."""
    data = doc.model_dump(mode="json", exclude={"meta"})
    for section, items in data.items():
        if section == "basics":
            continue
        for item in items:
            item.pop("id", None)
            if "highlights" in item:
                item["highlights"] = [
                    text for bullet in item["highlights"] if (text := bullet["text"].strip())
                ]
    schema = "https://raw.githubusercontent.com/jsonresume/resume-schema/v1.0.0/schema.json"
    return json.dumps({"$schema": schema, **_without_empty(data)}, ensure_ascii=False, indent=2)
