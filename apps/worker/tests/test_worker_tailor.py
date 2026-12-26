"""Tests for Quick Tailor extraction, LLM gateway, DOCX/PDF rendering, and cleanup."""

import io
import uuid
from typing import Any
from unittest.mock import MagicMock

import httpx
import pytest
from docx import Document
from pypdf import PdfReader, PdfWriter

from resumeai_worker.cleanup import (
    cleanup_expired_uploads,
    cleanup_unconfirmed_uploads,
    purge_deleted_resumes,
)
from resumeai_worker.extract import (
    ResumeExtractionError,
    extract_resume_text,
    strip_control_chars,
)
from resumeai_worker.llm import TailorLlmError, tailor_resume_text
from resumeai_worker.render import render_docx, render_pdf, resolve_fonts
from resumeai_worker.settings import WorkerSettings
from resumeai_worker.tailor import UNEXPECTED_ERROR, process_next_tailor_job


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


def test_docx_with_pdf_in_its_name_tables_and_header() -> None:
    doc = Document()
    doc.sections[0].header.paragraphs[0].text = "Ada Lovelace"
    table = doc.add_table(rows=1, cols=2)
    table.cell(0, 0).merge(table.cell(0, 1)).text = "Merged skills"
    doc.add_paragraph("After the table")
    buf = io.BytesIO()
    doc.save(buf)
    text = extract_resume_text(buf.getvalue(), "my-pdf-resume.docx")
    assert strip_control_chars("a\x00b\x0c\nc\t") == "ab\nc"
    assert text.split() == ["Ada", "Lovelace", "Merged", "skills", "After", "the", "table"]


def test_aes_encrypted_pdfs() -> None:
    def encrypted(user_password: str) -> bytes:
        writer = PdfWriter(clone_from=io.BytesIO(render_pdf("Readable text")))
        writer.encrypt(user_password, owner_password="owner", algorithm="AES-256")
        buf = io.BytesIO()
        writer.write(buf)
        return buf.getvalue()

    with pytest.raises(ResumeExtractionError, match="Password-protected"):
        extract_resume_text(encrypted("secret"), "locked.pdf")
    # Only editing is restricted, so the file opens without a password.
    assert extract_resume_text(encrypted(""), "resume.pdf") == "Readable text"


@pytest.mark.skipif(resolve_fonts()[0] == "Helvetica", reason="no Unicode font installed")
def test_pdf_keeps_non_latin1_letters() -> None:
    pdf = render_pdf("Łukasz Dąbrowski\nAWS CERTIFIED")
    assert PdfReader(io.BytesIO(pdf)).pages[0].extract_text().split("\n") == [
        "Łukasz Dąbrowski",
        "AWS CERTIFIED",
    ]


def test_llm_markdown_is_removed_and_long_or_cut_off_text_rejected() -> None:
    settings = WorkerSettings(environment="local", llm_api_key="test-key")

    def reply(content: str, finish_reason: str = "stop") -> MagicMock:
        client = MagicMock(spec=httpx.Client)
        client.post.return_value.json.return_value = {
            "choices": [{"message": {"content": content}, "finish_reason": finish_reason}]
        }
        return client

    markdown = "```\n## Skills\n- **Python** and C*\n---\n```"
    assert (
        tailor_resume_text("Resume", "JD", settings, client=reply(markdown))
        == "SKILLS\n• Python and C*"
    )
    with pytest.raises(TailorLlmError, match="cut off"):
        tailor_resume_text("Resume", "JD", settings, client=reply("Half", "length"))
    with pytest.raises(TailorLlmError, match="too long"):
        tailor_resume_text("x" * 60_001, "JD", settings, client=reply("unused"))


def test_unexpected_failure_hides_details_and_removes_outputs() -> None:
    user_id = uuid.uuid4()
    conn = MagicMock()

    def execute(sql: str, params: Any = None) -> MagicMock:
        if sql.startswith("INSERT INTO files"):
            raise RuntimeError("secret database detail")
        result = MagicMock()
        result.fetchone.return_value = {
            "id": uuid.uuid4(),
            "user_id": user_id,
            "payload": {
                "object_key": "uploads/raw.docx",
                "original_filename": "Résumé [final].docx",
                "job_description": "Engineer",
            },
        }
        return result

    conn.execute.side_effect = execute
    storage = MagicMock()
    storage.download_bytes.return_value = _make_docx_bytes("Engineer")
    process_next_tailor_job(WorkerSettings(environment="local"), conn=conn, storage=storage)

    keys = [call.args[0] for call in storage.upload_bytes.call_args_list]
    assert len(keys) == 2 and all(key.isascii() for key in keys)
    assert [call.args[0] for call in storage.delete_object.call_args_list] == keys
    conn.rollback.assert_called_once()
    assert conn.execute.call_args.args[1][0] == UNEXPECTED_ERROR


def test_cleanup_keeps_records_it_cannot_delete_and_removes_unconfirmed_uploads() -> None:
    settings = WorkerSettings(environment="local")
    conn = MagicMock()
    conn.execute.return_value.fetchall.return_value = [{"id": uuid.uuid4(), "object_key": "a"}]
    failing = MagicMock()
    failing.delete_object.side_effect = RuntimeError("storage down")
    assert cleanup_expired_uploads(settings, conn=conn, deleter=failing) == 0
    assert not any("DELETE" in call.args[0] for call in conn.execute.call_args_list)

    storage = MagicMock()
    storage.list_objects_before.return_value = ["uploads/known.pdf", "uploads/orphan.pdf"]
    conn.execute.return_value.fetchone.side_effect = [{"?column?": 1}, None]
    assert cleanup_unconfirmed_uploads(settings, conn=conn, storage=storage) == 1
    storage.delete_object.assert_called_once_with("uploads/orphan.pdf")


def test_purge_only_removes_resumes_deleted_before_the_retention_period() -> None:
    conn = MagicMock()
    conn.execute.return_value.rowcount = 2
    settings = WorkerSettings(environment="local", deleted_resume_retention_days=7)
    assert purge_deleted_resumes(settings, conn=conn) == 2
    query, params = conn.execute.call_args.args
    assert "deleted_at IS NOT NULL" in query
    assert params == (7,)
    conn.commit.assert_called_once()


def test_llm_retries_when_the_provider_is_busy(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("resumeai_worker.llm.time.sleep", lambda _seconds: None)
    settings = WorkerSettings(environment="local", llm_api_key="test-key")
    statuses: list[int] = []

    def tailor(*replies: int) -> str:
        statuses.clear()
        queue = list(replies)

        def handle(_request: httpx.Request) -> httpx.Response:
            statuses.append(queue.pop(0))
            body = {"choices": [{"message": {"content": "Tailored"}}]}
            return httpx.Response(statuses[-1], json=body)

        with httpx.Client(transport=httpx.MockTransport(handle)) as client:
            return tailor_resume_text("Resume", "JD", settings, client=client)

    assert tailor(503, 429, 200) == "Tailored"
    with pytest.raises(TailorLlmError, match="busy"):
        tailor(503, 503, 503)
    with pytest.raises(TailorLlmError, match="failed"):
        tailor(401)
    assert statuses == [401]


def test_output_with_only_control_characters_fails_the_job() -> None:
    conn = MagicMock()
    conn.execute.return_value.fetchone.return_value = {
        "id": uuid.uuid4(),
        "user_id": uuid.uuid4(),
        "payload": {"object_key": "uploads/raw.docx", "original_filename": "cv.docx"},
    }
    storage = MagicMock()
    storage.download_bytes.return_value = _make_docx_bytes("Engineer")
    process_next_tailor_job(
        WorkerSettings(environment="local"),
        conn=conn,
        storage=storage,
        llm_fn=lambda _resume, _job, _settings: "\x00\x0c \n",
    )
    storage.upload_bytes.assert_not_called()
    assert "empty response" in conn.execute.call_args.args[1][0]
