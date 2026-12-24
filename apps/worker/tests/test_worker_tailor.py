"""Tests for Quick Tailor extraction, LLM gateway, DOCX/PDF rendering, and cleanup."""

import io
import uuid
from typing import Any
from unittest.mock import MagicMock

import httpx
import pytest
from docx import Document
from pypdf import PdfWriter

from resumeai_worker.cleanup import cleanup_expired_uploads
from resumeai_worker.extract import ResumeExtractionError, extract_resume_text
from resumeai_worker.llm import TailorLlmError, tailor_resume_text
from resumeai_worker.render import render_docx, render_pdf
from resumeai_worker.settings import WorkerSettings
from resumeai_worker.tailor import process_next_tailor_job


def _make_docx_bytes(text: str) -> bytes:
    doc = Document()
    doc.add_paragraph(text)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def _make_blank_pdf_bytes(encrypted: bool = False) -> bytes:
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    if encrypted:
        writer.encrypt("secret")
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def test_extract_and_render_docx_and_pdf() -> None:
    docx_bytes = _make_docx_bytes("Senior Software Engineer with Python and FastAPI experience.")
    extracted_docx = extract_resume_text(docx_bytes, "resume.docx")
    assert "Senior Software Engineer" in extracted_docx

    pdf_bytes = render_pdf("SUMMARY\nExperienced Python Engineer", title="Alex Resume")
    assert pdf_bytes.startswith(b"%PDF-")
    extracted_pdf = extract_resume_text(pdf_bytes, "resume.pdf")
    assert "Experienced Python Engineer" in extracted_pdf

    rendered_docx = render_docx("SUMMARY\nTailored bullet", title="Alex Resume")
    assert rendered_docx.startswith(b"PK\x03\x04")


def test_extract_rejects_corrupted_encrypted_and_scanned_files() -> None:
    with pytest.raises(ResumeExtractionError, match="corrupted"):
        extract_resume_text(b"%PDF-1.4\nnot-valid-xref-garbage", "broken.pdf")

    with pytest.raises(ResumeExtractionError, match="Password-protected"):
        extract_resume_text(_make_blank_pdf_bytes(encrypted=True), "locked.pdf")

    with pytest.raises(ResumeExtractionError, match="scanned"):
        extract_resume_text(_make_blank_pdf_bytes(encrypted=False), "scan.pdf")

    with pytest.raises(ResumeExtractionError, match="corrupted"):
        extract_resume_text(b"not-a-docx", "fake.docx")


def test_llm_gateway_handles_timeout_empty_and_success() -> None:
    settings = WorkerSettings(environment="local", llm_api_key="test-key")

    timeout_client = MagicMock(spec=httpx.Client)
    timeout_client.post.side_effect = httpx.ReadTimeout("timed out")
    with pytest.raises(TailorLlmError, match="timed out"):
        tailor_resume_text("Resume", "JD", settings, client=timeout_client)

    empty_resp = MagicMock()
    empty_resp.json.return_value = {"choices": [{"message": {"content": "   "}}]}
    empty_client = MagicMock(spec=httpx.Client)
    empty_client.post.return_value = empty_resp
    with pytest.raises(TailorLlmError, match="empty response"):
        tailor_resume_text("Resume", "JD", settings, client=empty_client)

    ok_resp = MagicMock()
    ok_resp.json.return_value = {"choices": [{"message": {"content": "Tailored Resume"}}]}
    ok_client = MagicMock(spec=httpx.Client)
    ok_client.post.return_value = ok_resp
    assert tailor_resume_text("Resume", "JD", settings, client=ok_client) == "Tailored Resume"


def test_process_next_tailor_job_and_cleanup() -> None:
    job_id = uuid.uuid4()
    user_id = uuid.uuid4()
    raw_docx = _make_docx_bytes("Alice Engineer - Built distributed APIs.")

    class _FakeStorage:
        def __init__(self) -> None:
            self.uploaded: dict[str, bytes] = {}
            self.deleted: list[str] = []

        def download_bytes(self, object_key: str) -> bytes:
            assert object_key == f"uploads/{user_id}/raw.docx"
            return raw_docx

        def upload_bytes(self, object_key: str, data: bytes, content_type: str) -> None:
            self.uploaded[object_key] = data

        def delete_object(self, object_key: str) -> None:
            self.deleted.append(object_key)

    fake_conn = MagicMock()
    fake_conn.execute.return_value.fetchone.return_value = {
        "id": job_id,
        "user_id": user_id,
        "payload": {
            "object_key": f"uploads/{user_id}/raw.docx",
            "original_filename": "alice.docx",
            "job_description": "Staff Backend Engineer",
        },
    }
    storage = _FakeStorage()
    settings = WorkerSettings(environment="local")
    assert process_next_tailor_job(settings, conn=fake_conn, storage=storage) is True
    assert any(k.endswith(".pdf") for k in storage.uploaded)
    assert any(k.endswith(".docx") for k in storage.uploaded)

    # Cleanup deletes expired uploads
    cleanup_conn = MagicMock()
    expired_id = uuid.uuid4()
    cleanup_conn.execute.return_value.fetchall.return_value = [
        {"id": expired_id, "object_key": f"uploads/{user_id}/old.pdf"}
    ]
    removed = cleanup_expired_uploads(settings, conn=cleanup_conn, deleter=storage)
    assert removed == 1
    assert f"uploads/{user_id}/old.pdf" in storage.deleted
    assert isinstance(fake_conn.execute.call_args_list[-1][0][1], tuple)
    _: Any = None
