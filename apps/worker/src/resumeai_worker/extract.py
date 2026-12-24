"""PDF and DOCX text extraction with strict corruption, encryption, and scan checks."""

import io
import zipfile
from collections.abc import Iterator

from docx import Document
from docx.document import Document as DocxDocument
from docx.section import _Header
from docx.table import Table, _Cell
from pypdf import PdfReader

# A small archive can unpack to gigabytes, so the unpacked size is limited too.
MAX_UNPACKED_DOCX_BYTES = 100 * 1024 * 1024


class ResumeExtractionError(Exception):
    """Raised when an uploaded PDF or DOCX cannot be parsed or has no text."""


def extract_resume_text(raw_bytes: bytes, content_type_or_ext: str) -> str:
    """Extract readable text from a PDF or DOCX resume, rejecting invalid files."""
    if not raw_bytes:
        raise ResumeExtractionError("Uploaded file is empty.")

    kind = content_type_or_ext.lower()
    if kind.endswith("pdf"):
        return strip_control_chars(_extract_pdf_text(raw_bytes))
    if kind.endswith("docx") or "wordprocessingml" in kind:
        return strip_control_chars(_extract_docx_text(raw_bytes))
    raise ResumeExtractionError("Unsupported resume file format.")


def strip_control_chars(text: str) -> str:
    """Drop control characters, which JSONB columns and DOCX files cannot store."""
    return "".join(c for c in text if c in "\n\t" or ord(c) >= 32).strip()


def _extract_pdf_text(raw_bytes: bytes) -> str:
    # pypdf raises many exception types on malformed files, so all of them mean "unreadable".
    try:
        reader = PdfReader(io.BytesIO(raw_bytes), strict=False)
        # Files with only an owner password open without one in every PDF viewer.
        locked = reader.is_encrypted and not reader.decrypt("")
        pages = [] if locked else [(page.extract_text() or "").strip() for page in reader.pages]
    except Exception as exc:
        raise ResumeExtractionError("The uploaded PDF is corrupted and could not be read.") from exc

    if locked:
        raise ResumeExtractionError(
            "Password-protected PDFs are not supported. Remove the password and try again."
        )
    combined = "\n\n".join(page for page in pages if page)
    if not combined:
        raise ResumeExtractionError(
            "No readable text found in this PDF (it may be a scanned image). "
            "Please upload a text-based PDF or DOCX."
        )
    return combined


def _iter_docx_lines(container: DocxDocument | _Cell | _Header) -> Iterator[str]:
    """Yield text in reading order, including tables, which many resumes use for layout."""
    for block in container.iter_inner_content():
        if isinstance(block, Table):
            for row in block.rows:
                seen: list[object] = []
                for cell in row.cells:
                    # A merged cell is returned once for every column it spans.
                    if cell._tc not in seen:
                        seen.append(cell._tc)
                        yield from _iter_docx_lines(cell)
        elif block.text.strip():
            yield block.text.strip()


def _extract_docx_text(raw_bytes: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as archive:
            unpacked = sum(item.file_size for item in archive.infolist())
        if unpacked > MAX_UNPACKED_DOCX_BYTES:
            raise ResumeExtractionError("The uploaded DOCX is too large to process.")
        doc = Document(io.BytesIO(raw_bytes))
        # Name and contact details are often in the page header.
        lines = [*_iter_docx_lines(doc.sections[0].header)] if doc.sections else []
        lines.extend(_iter_docx_lines(doc))
    except ResumeExtractionError:
        raise
    except Exception as exc:
        raise ResumeExtractionError(
            "The uploaded DOCX is corrupted or invalid and could not be read."
        ) from exc

    combined = "\n".join(lines).strip()
    if not combined:
        raise ResumeExtractionError("The uploaded DOCX contains no readable text.")
    return combined
