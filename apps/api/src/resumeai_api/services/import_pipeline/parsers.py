"""Multi-format resume parsers: text PDF, scanned PDF (OCRmyPDF), DOCX, text, LinkedIn ZIP."""

import csv
import io
import os
import re
import shutil
import subprocess
import tempfile
import zipfile
from dataclasses import dataclass, field
from html.parser import HTMLParser
from pathlib import PurePosixPath

import mammoth  # type: ignore[import-untyped]
import pdfplumber
import pypdfium2 as pdfium  # type: ignore[import-untyped]

from resumeai_api.services.import_pipeline.errors import ResumeImportError

MAX_UNPACKED_BYTES = 50 * 1024 * 1024  # 50 MiB zip-bomb guard
MAX_ZIP_ENTRIES = 500
MAX_PASTED_TEXT_CHARS = 200_000
OCR_TIMEOUT_SECONDS = 120

LINKEDIN_KNOWN_CSVS = frozenset(
    {
        "profile.csv",
        "positions.csv",
        "education.csv",
        "skills.csv",
        "projects.csv",
        "certifications.csv",
        "languages.csv",
        "email addresses.csv",
        "phone numbers.csv",
    }
)


@dataclass
class LinkedInExportData:
    """Normalized CSV rows extracted from a LinkedIn data export archive."""

    profile: list[dict[str, str]] = field(default_factory=list)
    positions: list[dict[str, str]] = field(default_factory=list)
    education: list[dict[str, str]] = field(default_factory=list)
    skills: list[dict[str, str]] = field(default_factory=list)
    projects: list[dict[str, str]] = field(default_factory=list)
    certifications: list[dict[str, str]] = field(default_factory=list)
    languages: list[dict[str, str]] = field(default_factory=list)
    emails: list[dict[str, str]] = field(default_factory=list)
    phones: list[dict[str, str]] = field(default_factory=list)


def normalize_text(raw: str) -> str:
    """Normalize line endings and strip non-printable control characters."""
    cleaned = raw.replace("\r\n", "\n").replace("\r", "\n")
    # Bullets drawn with symbol fonts reach us as private-use characters or raw glyph numbers.
    cleaned = re.sub(r"(?m)^(\s*)(?:\(cid:\d+\)|[\uf0b7\uf0a7\uf0d8\uf076])\s*", r"\1• ", cleaned)
    cleaned = "".join(ch for ch in cleaned if ch in ("\n", "\t") or ord(ch) >= 32)
    lines = [line.rstrip() for line in cleaned.split("\n")]
    # Collapse runs of 3+ blank lines to 1 blank line for readability.
    out: list[str] = []
    blank_count = 0
    for line in lines:
        if not line.strip():
            blank_count += 1
            if blank_count <= 1:
                out.append("")
        else:
            blank_count = 0
            out.append(line)
    return "\n".join(out).strip()


def _extract_columns_from_words(words: list[dict[str, object]], page_width: float) -> str:
    """Reassemble text honoring two-column layouts when a clear vertical gutter exists."""
    if not words:
        return ""
    mid = page_width / 2.0
    left_words = [w for w in words if float(str(w.get("x1", 0))) <= mid + 8]
    right_words = [w for w in words if float(str(w.get("x0", 0))) >= mid - 8]
    spanning = [
        w
        for w in words
        if float(str(w.get("x0", 0))) < mid - 8 and float(str(w.get("x1", 0))) > mid + 8
    ]

    # Detect genuine two-column body when few words cross the center and both halves are populated.
    is_two_col = (
        len(left_words) >= 8
        and len(right_words) >= 8
        and len(spanning) <= max(4, int(0.12 * len(words)))
    )

    def _group_lines(items: list[dict[str, object]]) -> list[str]:
        sorted_items = sorted(
            items,
            key=lambda w: (round(float(str(w.get("top", 0))) / 3.0), float(str(w.get("x0", 0)))),
        )
        lines: list[str] = []
        current_bucket: int | None = None
        current_line: list[str] = []
        for item in sorted_items:
            bucket = round(float(str(item.get("top", 0))) / 3.0)
            token = str(item.get("text", "")).strip()
            if not token:
                continue
            if current_bucket is None or bucket == current_bucket:
                current_line.append(token)
                current_bucket = bucket
            else:
                lines.append(" ".join(current_line))
                current_line = [token]
                current_bucket = bucket
        if current_line:
            lines.append(" ".join(current_line))
        return lines

    if not is_two_col:
        return "\n".join(_group_lines(words))

    header_lines = _group_lines(spanning)
    left_lines = _group_lines(left_words)
    right_lines = _group_lines(right_words)
    sections = []
    if header_lines:
        sections.append("\n".join(header_lines))
    sections.append("\n".join(left_lines))
    sections.append("\n".join(right_lines))
    return "\n\n".join(s for s in sections if s)


def _extract_pdf_with_pdfplumber(raw_bytes: bytes) -> str:
    pages_text: list[str] = []
    with pdfplumber.open(io.BytesIO(raw_bytes)) as pdf:
        for page in pdf.pages:
            words = page.extract_words(keep_blank_chars=False, use_text_flow=False)
            if words:
                text = _extract_columns_from_words(words, float(page.width))
            else:
                text = page.extract_text() or ""
            if text.strip():
                pages_text.append(text.strip())
    return "\n\n".join(pages_text)


def _extract_pdf_with_pypdfium2(raw_bytes: bytes) -> str:
    pages_text: list[str] = []
    doc = pdfium.PdfDocument(raw_bytes)
    try:
        for idx in range(len(doc)):
            page = doc[idx]
            try:
                textpage = page.get_textpage()
                try:
                    text = textpage.get_text_range() or ""
                    if text.strip():
                        pages_text.append(text.strip())
                finally:
                    textpage.close()
            finally:
                page.close()
    finally:
        doc.close()
    return "\n\n".join(pages_text)


def parse_text_pdf(raw_bytes: bytes) -> tuple[str, list[str]]:
    """Extract text from a text-based PDF using pdfplumber with pypdfium2 fallback."""
    if not raw_bytes:
        raise ResumeImportError("The uploaded PDF file is empty.", code="empty_file")

    warnings: list[str] = []
    text = ""
    plumber_error: Exception | None = None
    try:
        text = _extract_pdf_with_pdfplumber(raw_bytes)
    except Exception as exc:
        plumber_error = exc

    if not text.strip():
        try:
            text = _extract_pdf_with_pypdfium2(raw_bytes)
            if plumber_error is not None and text.strip():
                warnings.append("Used fallback PDF reader (pypdfium2) to extract text.")
        except Exception as exc:
            if plumber_error is not None:
                raise ResumeImportError(
                    "The uploaded PDF is corrupted, password-protected, or unreadable.",
                    code="invalid_pdf",
                ) from exc
            raise ResumeImportError(
                "The uploaded PDF could not be read.",
                code="invalid_pdf",
            ) from exc

    return normalize_text(text), warnings


def parse_scanned_pdf(raw_bytes: bytes) -> tuple[str, list[str]]:
    """Run OCRmyPDF on a scanned/image-only PDF and extract the resulting text."""
    if not raw_bytes:
        raise ResumeImportError("The uploaded PDF file is empty.", code="empty_file")

    ocrmypdf_bin = shutil.which("ocrmypdf")
    if ocrmypdf_bin is None:
        raise ResumeImportError(
            "This PDF appears to be scanned (no selectable text), and OCR is not "
            "available on this server. Please upload a text-based PDF, DOCX, or paste text.",
            code="ocr_unavailable",
            status_code=422,
        )

    with tempfile.TemporaryDirectory(prefix="resumeai_ocr_") as tmpdir:
        src_path = os.path.join(tmpdir, "input.pdf")
        dst_path = os.path.join(tmpdir, "output.pdf")
        with open(src_path, "wb") as handle:
            handle.write(raw_bytes)

        try:
            proc = subprocess.run(
                [
                    ocrmypdf_bin,
                    "--skip-text",
                    "--optimize",
                    "0",
                    "--output-type",
                    "pdf",
                    src_path,
                    dst_path,
                ],
                capture_output=True,
                text=True,
                timeout=OCR_TIMEOUT_SECONDS,
                check=False,
            )
        except subprocess.TimeoutExpired as exc:
            raise ResumeImportError(
                "Reading this scanned PDF took too long. Please upload fewer pages, a text-based "
                "PDF or DOCX, or paste the text.",
                code="ocr_timeout",
                status_code=422,
            ) from exc
        if proc.returncode != 0 or not os.path.isfile(dst_path):
            raise ResumeImportError(
                "OCR failed on the scanned PDF. Ensure the scan is legible and try again, "
                "or paste the text directly.",
                code="ocr_failed",
                status_code=422,
            )
        with open(dst_path, "rb") as handle:
            ocr_bytes = handle.read()

    text, warnings = parse_text_pdf(ocr_bytes)
    if not text.strip():
        raise ResumeImportError(
            "OCR completed but no readable text was found in this scanned PDF.",
            code="ocr_empty",
            status_code=422,
        )
    warnings.append("Extracted text via OCRmyPDF; please review carefully for OCR typos.")
    return text, warnings


class _DocxLines(HTMLParser):
    """Turns mammoth's HTML into one line per paragraph, marking list items with a bullet."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.lines: list[str] = [""]

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "li":
            self.lines.append("• ")
        elif tag in ("p", "br", "h1", "h2", "h3", "h4", "h5", "h6") and self.lines[-1] != "• ":
            self.lines.append("")

    def handle_data(self, data: str) -> None:
        self.lines[-1] += data


def _read_docx(raw_bytes: bytes) -> str:
    # Raw text extraction drops list markers and separates every paragraph with a blank line.
    html = mammoth.convert_to_html(
        io.BytesIO(raw_bytes),
        ignore_empty_paragraphs=False,
        convert_image=mammoth.images.img_element(lambda _image: {}),
    ).value
    parser = _DocxLines()
    parser.feed(html)
    parser.close()
    return "\n".join(parser.lines)


def parse_docx(raw_bytes: bytes) -> tuple[str, list[str]]:
    """Extract text from a DOCX resume using mammoth with archive safety checks."""
    if not raw_bytes:
        raise ResumeImportError("The uploaded DOCX file is empty.", code="empty_file")

    try:
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as archive:
            infos = archive.infolist()
            if len(infos) > MAX_ZIP_ENTRIES:
                raise ResumeImportError(
                    "The uploaded DOCX contains too many internal files.",
                    code="docx_too_large",
                )
            unpacked = sum(info.file_size for info in infos)
            if unpacked > MAX_UNPACKED_BYTES:
                raise ResumeImportError(
                    "The uploaded DOCX exceeds the maximum allowed unpacked size.",
                    code="docx_too_large",
                )
    except ResumeImportError:
        raise
    except (zipfile.BadZipFile, OSError) as exc:
        raise ResumeImportError(
            "The uploaded DOCX file is corrupted or invalid.",
            code="invalid_docx",
        ) from exc

    try:
        text = normalize_text(_read_docx(raw_bytes))
    except Exception as exc:
        raise ResumeImportError(
            "Could not extract text from the uploaded DOCX file.",
            code="invalid_docx",
        ) from exc

    if not text:
        raise ResumeImportError(
            "The uploaded DOCX contains no readable text.",
            code="empty_document",
        )
    return text, []


def parse_pasted_text(text: str) -> tuple[str, list[str]]:
    """Normalize pasted resume text."""
    if not text or not text.strip():
        raise ResumeImportError(
            "Please paste your resume text before importing.", code="empty_text"
        )
    if len(text) > MAX_PASTED_TEXT_CHARS:
        raise ResumeImportError(
            "Pasted text is too long. Please shorten it to under 200,000 characters.",
            code="text_too_large",
        )
    normalized = normalize_text(text)
    if not normalized:
        raise ResumeImportError(
            "Pasted text contains no readable characters.",
            code="empty_text",
        )
    return normalized, []


def _read_csv_rows(raw_bytes: bytes) -> list[dict[str, str]]:
    text = raw_bytes.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    rows: list[dict[str, str]] = []
    for row in reader:
        cleaned = {
            (k.strip() if k else ""): (v.strip() if isinstance(v, str) else "")
            for k, v in row.items()
            if k is not None
        }
        if any(cleaned.values()):
            rows.append(cleaned)
    return rows


def parse_linkedin_zip(raw_bytes: bytes) -> tuple[LinkedInExportData, str, list[str]]:
    """Validate and parse a LinkedIn data export ZIP archive."""
    if not raw_bytes:
        raise ResumeImportError("The uploaded ZIP file is empty.", code="empty_file")

    try:
        archive = zipfile.ZipFile(io.BytesIO(raw_bytes))
    except (zipfile.BadZipFile, OSError) as exc:
        raise ResumeImportError(
            "The uploaded file is not a valid ZIP archive. Please export your LinkedIn "
            "data as a ZIP and try again.",
            code="malformed_linkedin_zip",
        ) from exc

    warnings: list[str] = []
    data = LinkedInExportData()
    matched_files: list[str] = []

    with archive:
        infos = archive.infolist()
        if not infos:
            raise ResumeImportError(
                "The uploaded LinkedIn ZIP archive is empty.",
                code="malformed_linkedin_zip",
            )
        if len(infos) > MAX_ZIP_ENTRIES:
            raise ResumeImportError(
                "The uploaded ZIP contains too many files to be a valid LinkedIn export.",
                code="malformed_linkedin_zip",
            )

        total_unpacked = 0
        for info in infos:
            if info.is_dir():
                continue
            posix = PurePosixPath(info.filename.replace("\\", "/"))
            if posix.is_absolute() or ".." in posix.parts:
                raise ResumeImportError(
                    "The uploaded ZIP contains unsafe file paths and was rejected.",
                    code="malformed_linkedin_zip",
                )
            if info.flag_bits & 0x1:
                raise ResumeImportError(
                    "Password-protected ZIP archives are not supported. "
                    "Please upload an unencrypted LinkedIn export ZIP.",
                    code="malformed_linkedin_zip",
                )
            total_unpacked += info.file_size
            if total_unpacked > MAX_UNPACKED_BYTES:
                raise ResumeImportError(
                    "The uploaded ZIP exceeds the maximum allowed unpacked size (50 MB).",
                    code="malformed_linkedin_zip",
                )

            base = posix.name.lower()
            if base not in LINKEDIN_KNOWN_CSVS:
                continue

            try:
                content = archive.read(info)
                rows = _read_csv_rows(content)
            except Exception as exc:
                raise ResumeImportError(
                    f"Could not read '{posix.name}' inside the LinkedIn ZIP archive.",
                    code="malformed_linkedin_zip",
                ) from exc

            matched_files.append(posix.name)
            if base == "profile.csv":
                data.profile = rows
            elif base == "positions.csv":
                data.positions = rows
            elif base == "education.csv":
                data.education = rows
            elif base == "skills.csv":
                data.skills = rows
            elif base == "projects.csv":
                data.projects = rows
            elif base == "certifications.csv":
                data.certifications = rows
            elif base == "languages.csv":
                data.languages = rows
            elif base == "email addresses.csv":
                data.emails = rows
            elif base == "phone numbers.csv":
                data.phones = rows

    if not matched_files:
        raise ResumeImportError(
            "This ZIP does not look like a LinkedIn data export. Expected files such as "
            "Profile.csv, Positions.csv, Education.csv, or Skills.csv.",
            code="malformed_linkedin_zip",
        )

    if not (data.profile or data.positions or data.education or data.skills):
        warnings.append(
            "LinkedIn export contained no profile, position, education, or skill entries."
        )

    # Build human-readable source text for side-by-side review.
    lines: list[str] = []
    for p in data.profile:
        name = f"{p.get('First Name', '')} {p.get('Last Name', '')}".strip()
        if name:
            lines.append(name)
        if p.get("Headline"):
            lines.append(p["Headline"])
        if p.get("Summary"):
            lines.append(p["Summary"])
    if data.positions:
        lines.append("\nEXPERIENCE")
        for pos in data.positions:
            lines.append(
                f"{pos.get('Title', '')} — {pos.get('Company Name', '')} "
                f"({pos.get('Started On', '')} - {pos.get('Finished On', 'Present')})"
            )
            if pos.get("Description"):
                lines.append(pos["Description"])
    if data.education:
        lines.append("\nEDUCATION")
        for edu in data.education:
            lines.append(
                f"{edu.get('Degree Name', '')} | {edu.get('School Name', '')} "
                f"({edu.get('Start Date', '')} - {edu.get('End Date', '')})"
            )
    if data.skills:
        lines.append("\nSKILLS")
        lines.append(", ".join(s.get("Name", "") for s in data.skills if s.get("Name")))
    if data.projects:
        lines.append("\nPROJECTS")
        for proj in data.projects:
            lines.append(proj.get("Title", ""))
            if proj.get("Description"):
                lines.append(proj["Description"])
    if data.certifications:
        lines.append("\nCERTIFICATIONS")
        for cert in data.certifications:
            lines.append(f"{cert.get('Name', '')} — {cert.get('Authority', '')}")
    if data.languages:
        lines.append("\nLANGUAGES")
        for lang in data.languages:
            lines.append(f"{lang.get('Name', '')} ({lang.get('Proficiency', '')})")

    return data, normalize_text("\n".join(lines)), warnings
