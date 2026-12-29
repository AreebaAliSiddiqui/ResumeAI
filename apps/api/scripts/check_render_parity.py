"""Check that the preview and the exported PDF look the same for every template and page size.

Also checks that ATS Lens reads every field back and finds no problem in our own templates.

Uses Gotenberg by default, like production:
    uv run python scripts/check_render_parity.py --gotenberg-url http://localhost:3030
Without Docker, a local Chromium works too:
    uv run --with playwright python scripts/check_render_parity.py --chromium path/to/chrome
"""

from __future__ import annotations

import argparse
import io
import sys
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import httpx
import pypdfium2 as pdfium  # type: ignore[import-untyped]
from PIL import Image, ImageChops, ImageFilter

from resumeai_api.rendering.design import CSS_PX_PER_MM, TEMPLATES, ResolvedStyle, resolve_style
from resumeai_api.rendering.render import render_html
from resumeai_api.rendering.view import build_view
from resumeai_api.schemas.resume import PageSize, ResumeDocument, ResumeStyle
from resumeai_api.services.ats_lens import analyze_pdf

# Share of pixels that may differ. Text is smoothed differently on screen and in a PDF, so the
# images are blurred slightly first and only clear differences count.
MAX_DIFFERENCE = 0.01
BLUR_RADIUS = 1.5
PIXEL_TOLERANCE = 40
PAGE_SIZES: tuple[PageSize, ...] = ("A4", "Letter")

Screenshot = Callable[[str, ResolvedStyle], bytes]
PrintPdf = Callable[[str, ResolvedStyle], bytes]


def sample_resume(jobs: int = 2) -> ResumeDocument:
    return ResumeDocument.model_validate(
        {
            "basics": {
                "name": "Zoë Łukaszewska-Müller",
                "label": "Senior Backend Engineer",
                "email": "zoe@example.com",
                "phone": "+1 555 010 0199",
                "url": "https://example.com",
                "summary": "Backend engineer who builds reliable payment systems for large teams.",
            },
            "work": [
                {
                    "position": "Senior Engineer",
                    "name": f"Acme & Sons {index}",
                    "startDate": "Jan 2020",
                    "endDate": "Present",
                    "highlights": [
                        {"text": "Rebuilt billing, cutting failed payments by 35% in six months"},
                        {"text": "Mentored four engineers and introduced on-call reviews"},
                        {"text": f"Shipped release {index} to three regions without downtime"},
                    ],
                }
                for index in range(1, jobs + 1)
            ],
            "education": [
                {"studyType": "MSc Computing", "institution": "University of Kraków"},
            ],
            "skills": [{"name": "Languages", "keywords": ["Python", "TypeScript", "SQL"]}],
        }
    )


@contextmanager
def gotenberg(url: str) -> Iterator[tuple[Screenshot, PrintPdf]]:
    # The worker's client, so that CI checks the settings production uses.
    sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "worker" / "src"))
    from resumeai_worker.gotenberg import (  # type: ignore[import-not-found, unused-ignore]
        html_to_pdf,
        html_to_thumbnail,
    )
    from resumeai_worker.settings import (  # type: ignore[import-not-found, unused-ignore]
        WorkerSettings,
    )

    settings = WorkerSettings(environment="local", gotenberg_url=url)
    with httpx.Client(timeout=60) as client:
        yield (
            lambda html, style: bytes(html_to_thumbnail(settings, html, style.to_dict(), client)),
            lambda html, style: bytes(html_to_pdf(settings, html, style.to_dict(), client)),
        )


@contextmanager
def local_chromium(executable: str) -> Iterator[tuple[Screenshot, PrintPdf]]:
    from playwright.sync_api import sync_playwright  # type: ignore[import-not-found, unused-ignore]

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=executable)
        page: Any = browser.new_page()

        def load(html: str, style: ResolvedStyle) -> None:
            page.set_viewport_size(
                {
                    "width": round(style.page_width_mm * CSS_PX_PER_MM),
                    "height": round(style.page_height_mm * CSS_PX_PER_MM),
                }
            )
            page.set_content(html)
            page.evaluate("document.fonts.ready")

        def screenshot(html: str, style: ResolvedStyle) -> bytes:
            load(html, style)
            return bytes(page.screenshot())

        def print_pdf(html: str, style: ResolvedStyle) -> bytes:
            load(html, style)
            return bytes(page.pdf(prefer_css_page_size=True, print_background=True))

        yield screenshot, print_pdf
        browser.close()


def first_page(pdf: bytes, size: tuple[int, int]) -> Image.Image:
    document = pdfium.PdfDocument(pdf)
    try:
        image: Image.Image = document[0].render(scale=96 / 72 * 2).to_pil()
    finally:
        document.close()
    return image.resize(size, Image.Resampling.LANCZOS)


def pdf_text(pdf: bytes) -> tuple[int, str]:
    document = pdfium.PdfDocument(pdf)
    try:
        pages = [page.get_textpage().get_text_range() for page in document]
    finally:
        document.close()
    return len(pages), " ".join(" ".join(pages).split())


def difference(first: Image.Image, second: Image.Image) -> float:
    """Return the share of pixels that clearly differ."""
    blurred = [
        image.convert("L").filter(ImageFilter.GaussianBlur(BLUR_RADIUS))
        for image in (first, second)
    ]
    counts = ImageChops.difference(*blurred).histogram()
    return sum(counts[PIXEL_TOLERANCE:]) / sum(counts)


def run(screenshot: Screenshot, print_pdf: PrintPdf, output: Path | None) -> list[str]:
    problems: list[str] = []
    previews: dict[str, Image.Image] = {}
    view = build_view(sample_resume())
    long_view = build_view(sample_resume(jobs=40))
    for page_size in PAGE_SIZES:
        for slug in TEMPLATES:
            name = f"{slug}-{page_size}"
            style = resolve_style(slug, ResumeStyle(pageSize=page_size))
            html = render_html(view, style, embed_fonts=True)
            preview = Image.open(io.BytesIO(screenshot(html, style))).convert("RGB")
            pdf = print_pdf(html, style)
            printed = first_page(pdf, preview.size)
            previews[name] = preview
            share = difference(preview, printed)
            print(f"{name:32} {share:.3%} different")
            if output is not None:
                output.mkdir(parents=True, exist_ok=True)
                preview.save(output / f"{name}-preview.png")
                printed.save(output / f"{name}-pdf.png")
            if share > MAX_DIFFERENCE:
                problems.append(f"{name}: preview and PDF differ by {share:.3%}")
            pages, text = pdf_text(pdf)
            report = analyze_pdf(pdf, sample_resume())
            if report.score < 100 or any(f.status != "found" for f in report.fields):
                kinds = [flag.title for flag in report.flags]
                problems.append(f"{name}: ATS Lens scored {report.score}, flags {kinds}")
            if pages != 1 or "Łukaszewska" not in text:
                problems.append(f"{name}: expected one page with the full name, got {pages}")

        style = resolve_style("clean-classic", ResumeStyle(pageSize=page_size))
        pages, text = pdf_text(print_pdf(render_html(long_view, style, embed_fonts=True), style))
        missing = [i for i in range(1, 41) if f"Shipped release {i} to" not in text]
        print(f"long resume {page_size}: {pages} pages")
        if pages < 3 or missing:
            problems.append(f"long resume {page_size}: {pages} pages, missing jobs {missing}")

    # Proves the check can fail: two different templates must not count as equal.
    control = difference(previews["clean-classic-A4"], previews["modern-minimal-A4"])
    print(f"control (two different templates) {control:.3%} different")
    if control <= MAX_DIFFERENCE:
        problems.append("The comparison cannot tell two templates apart")
    return problems


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    engine = parser.add_mutually_exclusive_group(required=True)
    engine.add_argument("--gotenberg-url")
    engine.add_argument("--chromium", help="Path to a local Chromium or Chrome executable")
    parser.add_argument("--output", type=Path, help="Folder for the compared images")
    args = parser.parse_args()
    renderer = (
        gotenberg(args.gotenberg_url) if args.gotenberg_url else local_chromium(args.chromium)
    )
    with renderer as (screenshot, print_pdf):
        problems = run(screenshot, print_pdf, args.output)
    for problem in problems:
        print(f"ERROR: {problem}", file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())
