"""Unit tests for multi-format resume parsers, LinkedIn ZIP validation, and LLM structuring."""

from __future__ import annotations

import io
import json
import zipfile
from unittest.mock import patch

import httpx
import pytest
from docx import Document as DocxDocument
from reportlab.lib.pagesizes import letter  # type: ignore[import-untyped]
from reportlab.pdfgen import canvas  # type: ignore[import-untyped]

from resumeai_api.core.config import Settings
from resumeai_api.services.import_pipeline.errors import ResumeImportError
from resumeai_api.services.import_pipeline.parsers import (
    parse_docx,
    parse_linkedin_zip,
    parse_pasted_text,
    parse_scanned_pdf,
    parse_text_pdf,
)
from resumeai_api.services.import_pipeline.service import import_resume_file
from resumeai_api.services.import_pipeline.structurer import (
    structure_from_text,
    structure_with_llm,
)


def _sample_pdf(text: str) -> bytes:
    buf = io.BytesIO()
    pdf = canvas.Canvas(buf, pagesize=letter)
    y = 740
    for line in text.splitlines():
        pdf.drawString(48, y, line)
        y -= 16
    pdf.save()
    return buf.getvalue()


def _sample_docx(lines: list[str]) -> bytes:
    doc = DocxDocument()
    for line in lines:
        doc.add_paragraph(line)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def test_parse_text_pdf_and_docx() -> None:
    pdf_bytes = _sample_pdf("Ada Lovelace\nada@example.com\nEXPERIENCE\nEngineer - Analytical Inc")
    pdf_text, _ = parse_text_pdf(pdf_bytes)
    assert "Ada Lovelace" in pdf_text
    assert "ada@example.com" in pdf_text

    docx_bytes = _sample_docx(["Grace Hopper", "grace@example.com", "SKILLS", "COBOL, Compilers"])
    docx_text, _ = parse_docx(docx_bytes)
    assert "Grace Hopper" in docx_text
    assert "COBOL" in docx_text


def test_parse_pasted_text_rejects_empty() -> None:
    with pytest.raises(ResumeImportError) as exc_info:
        parse_pasted_text("   \n  ")
    assert exc_info.value.code == "empty_text"


def test_parse_scanned_pdf_when_ocr_unavailable() -> None:
    with (
        patch("resumeai_api.services.import_pipeline.parsers.shutil.which", return_value=None),
        pytest.raises(ResumeImportError) as exc_info,
    ):
        parse_scanned_pdf(b"%PDF-1.4 fake")
    assert exc_info.value.code == "ocr_unavailable"
    assert exc_info.value.status_code == 422


def test_parse_linkedin_zip_valid_and_malformed() -> None:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as archive:
        archive.writestr(
            "Profile.csv",
            "First Name,Last Name,Headline,Summary\nAreeba,Ali,Software Engineer,Builds APIs\n",
        )
        archive.writestr(
            "Positions.csv",
            "Company Name,Title,Description,Started On,Finished On\n"
            "Acme,Backend Engineer,Shipped microservices,2022,Present\n",
        )
        archive.writestr("Skills.csv", "Name\nPython\nFastAPI\n")

    data, source_text, warnings = parse_linkedin_zip(buf.getvalue())
    assert data.profile[0]["First Name"] == "Areeba"
    assert len(data.positions) == 1
    assert "Areeba Ali" in source_text
    assert warnings == []

    # Corrupted bytes
    with pytest.raises(ResumeImportError) as bad:
        parse_linkedin_zip(b"not a zip file")
    assert bad.value.code == "malformed_linkedin_zip"

    # ZIP with no LinkedIn CSVs
    unrelated = io.BytesIO()
    with zipfile.ZipFile(unrelated, "w") as archive:
        archive.writestr("notes.txt", "hello")
    with pytest.raises(ResumeImportError) as missing:
        parse_linkedin_zip(unrelated.getvalue())
    assert missing.value.code == "malformed_linkedin_zip"

    # Path traversal rejected
    evil = io.BytesIO()
    with zipfile.ZipFile(evil, "w") as archive:
        archive.writestr("../evil.csv", "a,b\n1,2\n")
    with pytest.raises(ResumeImportError) as traversal:
        parse_linkedin_zip(evil.getvalue())
    assert traversal.value.code == "malformed_linkedin_zip"


def test_unsupported_file_type_error() -> None:
    settings = Settings(environment="local", database_url="sqlite:///:memory:")
    with pytest.raises(ResumeImportError) as exc_info:
        import_resume_file(
            raw_bytes=b"hello",
            filename="resume.exe",
            content_type="application/octet-stream",
            settings=settings,
            create_draft=False,
        )
    assert exc_info.value.code == "unsupported_file_type"
    assert exc_info.value.status_code == 415


def test_structure_with_llm_and_fallback() -> None:
    fallback = structure_from_text("Jane Doe\njane@example.com")
    settings_no_key = Settings(environment="local", database_url="sqlite:///:memory:")
    same = structure_with_llm("Jane Doe", settings_no_key, fallback=fallback)
    assert same.used_llm is False

    settings_with_key = Settings(
        environment="local",
        database_url="sqlite:///:memory:",
        llm_api_key="test-key",
    )
    mock_payload = {
        "choices": [
            {
                "message": {
                    "content": json.dumps(
                        {
                            "document": {
                                "basics": {"name": "Jane Doe", "email": "jane@example.com"},
                                "work": [],
                            },
                            "confidence": {"basics.name": 0.99, "basics.email": 0.98},
                        }
                    )
                }
            }
        ]
    }
    mock_resp = httpx.Response(200, json=mock_payload, request=httpx.Request("POST", "https://x"))
    with patch("resumeai_api.services.import_pipeline.structurer.httpx.Client") as mock_client:
        mock_client.return_value.__enter__.return_value.post.return_value = mock_resp
        result = structure_with_llm("Jane Doe", settings_with_key, fallback=fallback)
    assert result.used_llm is True
    assert result.confidence["basics.name"] == 0.99
