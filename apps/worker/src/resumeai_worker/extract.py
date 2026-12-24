"""PDF and DOCX text extraction with strict corruption, encryption, and scan checks."""

import io
import zipfile

from docx import Document
from docx.opc.exceptions import PackageNotFoundError
from pypdf import PdfReader
from pypdf.errors import PdfReadError


class ResumeExtractionError(Exception):
    """Raised when an uploaded PDF or DOCX cannot be parsed or has no text."""


def extract_resume_text(raw_bytes: bytes, content_type_or_ext: str) -> str:
    """Extract readable text from a PDF or DOCX resume, rejecting invalid files."""
    if not raw_bytes:
        raise ResumeExtractionError("Uploaded file is empty.")

    kind = content_type_or_ext.lower()
    if "pdf" in kind:
        return _extract_pdf_text(raw_bytes)
    if "wordprocessingml" in kind or kind.endswith(".docx") or kind == "docx":
        return _extract_docx_text(raw_bytes)
    raise ResumeExtractionError("Unsupported resume file format.")


def _extract_pdf_text(raw_bytes: bytes) -> str:
    try:
        reader = PdfReader(io.BytesIO(raw_bytes), strict=False)
    except (PdfReadError, ValueError, EOFError, OSError) as exc:
        raise ResumeExtractionError("The uploaded PDF is corrupted and could not be read.") from exc

    if reader.is_encrypted:
        raise ResumeExtractionError(
            "Password-protected PDFs are not supported. Remove the password and try again."
        )

    pages: list[str] = []
    try:
        for page in reader.pages:
            text = page.extract_text() or ""
            if text.strip():
                pages.append(text.strip())
    except (PdfReadError, ValueError, KeyError, OSError) as exc:
        raise ResumeExtractionError("The uploaded PDF is corrupted and could not be read.") from exc

    combined = "\n\n".join(pages).strip()
    if not combined:
        raise ResumeExtractionError(
            "No readable text found in this PDF (it may be a scanned image). "
            "Please upload a text-based PDF or DOCX."
        )
    return combined


def _extract_docx_text(raw_bytes: bytes) -> str:
    try:
        doc = Document(io.BytesIO(raw_bytes))
    except (PackageNotFoundError, zipfile.BadZipFile, ValueError, KeyError, OSError) as exc:
        raise ResumeExtractionError(
            "The uploaded DOCX is corrupted or invalid and could not be read."
        ) from exc

    parts: list[str] = []
    for paragraph in doc.paragraphs:
        if paragraph.text.strip():
            parts.append(paragraph.text.strip())
    for table in doc.tables:
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
            if cells:
                parts.append(" | ".join(cells))

    combined = "\n".join(parts).strip()
    if not combined:
        raise ResumeExtractionError("The uploaded DOCX contains no readable text.")
    return combined
