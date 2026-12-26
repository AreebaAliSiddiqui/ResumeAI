"""Tests for the import endpoints' failure handling and responsiveness."""

from __future__ import annotations

import inspect
import io
import subprocess
from pathlib import Path
from unittest.mock import patch

from reportlab.pdfgen import canvas  # type: ignore[import-untyped]

from resumeai_api.routers import resumes as resumes_router
from test_resumes_api import _build_app

PARSERS = "resumeai_api.services.import_pipeline.parsers"


def test_import_does_not_run_on_the_event_loop() -> None:
    # FastAPI runs coroutine endpoints on the event loop, where OCR would block every request.
    assert not inspect.iscoroutinefunction(resumes_router.import_resume_upload)
    assert not inspect.iscoroutinefunction(resumes_router.import_pasted_resume)


def test_long_titles_are_shortened(tmp_path: Path) -> None:
    client, _, _ = _build_app(tmp_path)
    resp = client.post(
        "/v1/resumes/import",
        files={"file": ("cv.txt", b"Jane Doe\njane@example.com")},
        data={"title": "T" * 300},
    )
    assert resp.status_code == 200
    assert resp.json()["resume"]["title"] == "T" * 255


def test_oversized_file_is_rejected(tmp_path: Path) -> None:
    client, _, _ = _build_app(tmp_path)
    client.app.state.settings.max_upload_bytes = 10  # type: ignore[attr-defined]
    resp = client.post("/v1/resumes/import", files={"file": ("cv.txt", b"x" * 11)})
    assert resp.status_code == 413


def test_ocr_timeout_is_a_clear_error(tmp_path: Path) -> None:
    client, _, _ = _build_app(tmp_path)
    buf = io.BytesIO()
    pdf = canvas.Canvas(buf)
    pdf.rect(10, 10, 50, 50)
    pdf.save()
    with (
        patch(f"{PARSERS}.shutil.which", return_value="ocrmypdf"),
        patch(f"{PARSERS}.subprocess.run", side_effect=subprocess.TimeoutExpired("ocrmypdf", 120)),
    ):
        resp = client.post("/v1/resumes/import", files={"file": ("scan.pdf", buf.getvalue())})
    assert resp.status_code == 422
    assert "too long" in resp.json()["detail"]
