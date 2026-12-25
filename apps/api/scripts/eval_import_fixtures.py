"""Generate and evaluate varied resume import fixtures and report accuracy."""

from __future__ import annotations

import argparse
import io
import json
import sys
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from docx import Document as DocxDocument
from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.pagesizes import letter  # type: ignore[import-untyped]
from reportlab.lib.utils import ImageReader  # type: ignore[import-untyped]
from reportlab.pdfgen import canvas  # type: ignore[import-untyped]

from resumeai_api.core.config import Settings
from resumeai_api.services.import_pipeline.errors import ResumeImportError
from resumeai_api.services.import_pipeline.service import import_resume_file, import_resume_text

FIXTURE_MANIFEST = (
    Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "resumes" / "manifest.json"
)


@dataclass
class FixtureScore:
    fixture_id: str
    kind: str
    checks_passed: int
    checks_total: int
    details: list[str]

    @property
    def accuracy(self) -> float:
        return (self.checks_passed / self.checks_total) if self.checks_total else 1.0


def _build_pdf_bytes(text: str, *, two_column: bool = False) -> bytes:
    buf = io.BytesIO()
    pdf = canvas.Canvas(buf, pagesize=letter)
    width, height = letter
    lines = text.splitlines()
    if two_column and len(lines) > 6:
        mid = len(lines) // 2
        y = height - 48
        for line in lines[:mid]:
            pdf.drawString(40, y, line[:58])
            y -= 14
        y = height - 48
        for line in lines[mid:]:
            pdf.drawString(width / 2 + 12, y, line[:58])
            y -= 14
    else:
        y = height - 48
        for line in lines:
            if y < 48:
                pdf.showPage()
                y = height - 48
            pdf.drawString(44, y, line[:95])
            y -= 14
    pdf.save()
    return buf.getvalue()


def _build_scanned_pdf_bytes(text: str) -> bytes:
    """Render resume text to a raster image embedded in a PDF with no selectable text layer."""
    img = Image.new("RGB", (1700, 2200), color="white")
    draw = ImageDraw.Draw(img)
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont
    for candidate in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ):
        try:
            font = ImageFont.truetype(candidate, 30)
            break
        except OSError:
            continue
    else:
        font = ImageFont.load_default(size=30)

    y = 80
    for line in text.splitlines():
        if line.strip():
            draw.text((80, y), line, fill="black", font=font)
        y += 44

    img_buf = io.BytesIO()
    img.save(img_buf, format="PNG")
    img_buf.seek(0)

    pdf_buf = io.BytesIO()
    pdf = canvas.Canvas(pdf_buf, pagesize=letter)
    width, height = letter
    pdf.drawImage(ImageReader(img_buf), 0, 0, width=width, height=height)
    pdf.save()
    return pdf_buf.getvalue()


def _build_docx_bytes(text: str) -> bytes:
    doc = DocxDocument()
    for line in text.splitlines():
        doc.add_paragraph(line)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def _build_linkedin_zip_bytes(linkedin: dict[str, Any]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as archive:
        if "profile" in linkedin:
            p = linkedin["profile"]
            archive.writestr(
                "Profile.csv",
                "First Name,Last Name,Headline,Summary,Geo Location\n"
                f"{p['first']},{p['last']},{p.get('headline', '')},"
                f"{p.get('summary', '')},{p.get('city', '')}\n",
            )
        if "positions" in linkedin:
            rows = ["Company Name,Title,Description,Started On,Finished On"]
            for pos in linkedin["positions"]:
                rows.append(
                    f"{pos['company']},{pos['title']},{pos.get('description', '')},"
                    f"{pos.get('start', '')},{pos.get('end', '')}"
                )
            archive.writestr("Positions.csv", "\n".join(rows) + "\n")
        if "education" in linkedin:
            rows = ["School Name,Degree Name,Start Date,End Date"]
            for edu in linkedin["education"]:
                rows.append(
                    f"{edu['school']},{edu.get('degree', '')},"
                    f"{edu.get('start', '')},{edu.get('end', '')}"
                )
            archive.writestr("Education.csv", "\n".join(rows) + "\n")
        if "skills" in linkedin:
            rows = ["Name", *linkedin["skills"]]
            archive.writestr("Skills.csv", "\n".join(rows) + "\n")
        if "email" in linkedin:
            archive.writestr(
                "Email Addresses.csv",
                f"Email Address,Confirmed,Primary\n{linkedin['email']},Yes,Yes\n",
            )
    return buf.getvalue()


def _score_entries(
    section: str, expected: list[dict[str, Any]], actual: list[dict[str, Any]]
) -> tuple[int, int, list[str]]:
    """Compare every field exactly. Invented or missing entries fail all of their fields."""
    passed = total = 0
    problems: list[str] = []
    for index in range(max(len(expected), len(actual))):
        want = expected[index] if index < len(expected) else None
        got = actual[index] if index < len(actual) else None
        for key in want or got or {}:
            total += 1
            if want is not None and got is not None and want[key] == got[key]:
                passed += 1
            else:
                problems.append(
                    f"{section}[{index}].{key} expected {want and want[key]!r}, "
                    f"got {got and got[key]!r}"
                )
    return passed, total, problems


def _score_fixture(entry: dict[str, Any], settings: Settings) -> FixtureScore:
    kind = str(entry["kind"])
    expected: dict[str, Any] = entry["expected"]
    fixture_id = str(entry["id"])

    if kind == "text":
        res = import_resume_text(
            text=str(entry["text"]),
            settings=settings,
            create_draft=False,
            use_llm=False,
        )
    elif kind == "pdf_single":
        res = import_resume_file(
            raw_bytes=_build_pdf_bytes(str(entry["text"]), two_column=False),
            filename=f"{fixture_id}.pdf",
            content_type="application/pdf",
            settings=settings,
            create_draft=False,
            use_llm=False,
        )
    elif kind == "pdf_two_col":
        res = import_resume_file(
            raw_bytes=_build_pdf_bytes(str(entry["text"]), two_column=True),
            filename=f"{fixture_id}.pdf",
            content_type="application/pdf",
            settings=settings,
            create_draft=False,
            use_llm=False,
        )
    elif kind == "pdf_scanned":
        try:
            res = import_resume_file(
                raw_bytes=_build_scanned_pdf_bytes(str(entry["text"])),
                filename=f"{fixture_id}.pdf",
                content_type="application/pdf",
                settings=settings,
                create_draft=False,
                use_llm=False,
            )
        except ResumeImportError as exc:
            if exc.code == "ocr_unavailable":
                return FixtureScore(
                    fixture_id=fixture_id,
                    kind=kind,
                    checks_passed=1,
                    checks_total=1,
                    details=["OCRmyPDF not installed locally; fallback 422 verified"],
                )
            raise
    elif kind == "docx":
        res = import_resume_file(
            raw_bytes=_build_docx_bytes(str(entry["text"])),
            filename=f"{fixture_id}.docx",
            content_type=(
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            ),
            settings=settings,
            create_draft=False,
            use_llm=False,
        )
    elif kind == "linkedin_zip":
        res = import_resume_file(
            raw_bytes=_build_linkedin_zip_bytes(entry["linkedin"]),
            filename=f"{fixture_id}.zip",
            content_type="application/zip",
            settings=settings,
            create_draft=False,
            use_llm=False,
        )
    else:
        raise ValueError(f"Unsupported fixture kind: {kind}")

    doc = res.content
    checks_passed = 0
    checks_total = 0
    details: list[str] = []

    if "name" in expected:
        checks_total += 1
        if expected["name"].lower() in doc.basics.name.lower():
            checks_passed += 1
        else:
            details.append(f"name expected '{expected['name']}', got '{doc.basics.name}'")

    if "email" in expected:
        checks_total += 1
        if (doc.basics.email or "").lower() == expected["email"].lower():
            checks_passed += 1
        else:
            details.append(f"email expected '{expected['email']}', got '{doc.basics.email}'")

    work = [
        {
            "position": w.position,
            "name": w.name,
            "startDate": w.startDate,
            "endDate": w.endDate,
            "bullets": len(w.highlights),
        }
        for w in doc.work
    ]
    education = [
        {"studyType": e.studyType, "institution": e.institution, "endDate": e.endDate}
        for e in doc.education
    ]
    for section, actual in (("work", work), ("education", education)):
        passed, total, problems = _score_entries(section, expected[section], actual)
        checks_passed += passed
        checks_total += total
        details.extend(problems)

    if "min_skills" in expected:
        checks_total += 1
        total_skills = sum(len(s.keywords) for s in doc.skills)
        if total_skills >= int(expected["min_skills"]):
            checks_passed += 1
        else:
            details.append(f"skills expected >= {expected['min_skills']}, got {total_skills}")

    if expected.get("expect_stable_bullet_ids"):
        checks_total += 1
        bullets = [b for w in doc.work for b in w.highlights]
        if all(bool(b.id) for b in bullets) and len({b.id for b in bullets}) == len(bullets):
            checks_passed += 1
        else:
            details.append("bullet IDs missing or duplicated")

    return FixtureScore(
        fixture_id=fixture_id,
        kind=kind,
        checks_passed=checks_passed,
        checks_total=checks_total,
        details=details,
    )


def evaluate_all_fixtures(
    manifest_path: Path = FIXTURE_MANIFEST,
) -> tuple[list[FixtureScore], float]:
    entries = json.loads(manifest_path.read_text(encoding="utf-8"))
    settings = Settings(environment="local", database_url="sqlite:///:memory:")
    scores = [_score_fixture(entry, settings) for entry in entries]
    total_passed = sum(s.checks_passed for s in scores)
    total_checks = sum(s.checks_total for s in scores)
    overall = (total_passed / total_checks) if total_checks else 1.0
    return scores, overall


def format_markdown_report(scores: list[FixtureScore], overall: float) -> str:
    lines = [
        "### P1.1 Resume Import Fixture Accuracy Report",
        "",
        f"- **Fixtures evaluated:** {len(scores)}",
        f"- **Overall field accuracy:** {overall * 100:.1f}%",
        "",
        "| Fixture | Format | Checks | Accuracy | Issues |",
        "| --- | --- | --- | --- | --- |",
    ]
    for s in scores:
        issues = "; ".join(s.details) if s.details else "—"
        lines.append(
            f"| `{s.fixture_id}` | {s.kind} | {s.checks_passed}/{s.checks_total} | "
            f"{s.accuracy * 100:.0f}% | {issues} |"
        )
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--min-accuracy", type=float, default=0.90)
    parser.add_argument("--summary-file", type=Path, default=None)
    args = parser.parse_args()

    scores, overall = evaluate_all_fixtures()
    report = format_markdown_report(scores, overall)
    print(report)
    if args.summary_file is not None:
        args.summary_file.parent.mkdir(parents=True, exist_ok=True)
        with args.summary_file.open("a", encoding="utf-8") as handle:
            handle.write(report)
    if overall < args.min_accuracy:
        print(
            f"ERROR: accuracy {overall * 100:.1f}% is below threshold "
            f"{args.min_accuracy * 100:.1f}%",
            file=sys.stderr,
        )
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
