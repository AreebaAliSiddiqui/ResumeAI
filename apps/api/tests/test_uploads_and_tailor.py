"""Tests for secure uploads, magic-byte validation, isolation, and Quick Tailor SSE."""

import json
import uuid
from datetime import UTC, datetime, timedelta
from unittest.mock import MagicMock
from urllib.parse import parse_qs, urlparse

import pytest
from botocore.exceptions import (  # type: ignore[import-untyped]
    ClientError,
    EndpointConnectionError,
)
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from resumeai_api.core.auth import JwksVerifier
from resumeai_api.core.config import Settings
from resumeai_api.db.base import Base
from resumeai_api.db.session import create_session_factory
from resumeai_api.main import create_app
from resumeai_api.models.file import FileRecord
from resumeai_api.models.job import JobRecord
from resumeai_api.models.user import User
from resumeai_api.services.storage import S3StorageService


class _StubStorage:
    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}
        self.deleted: list[str] = []

    def create_presigned_upload_url(
        self, object_key: str, content_type: str, size_bytes: int, expires_in: int = 900
    ) -> str:
        _ = size_bytes
        return f"https://storage.test/upload/{object_key}?ct={content_type}&exp={expires_in}"

    def create_presigned_download_url(
        self, object_key: str, filename: str, expires_in: int = 3600
    ) -> str:
        return f"https://storage.test/download/{object_key}?fn={filename}&exp={expires_in}"

    def get_object_size(self, object_key: str) -> int | None:
        data = self.objects.get(object_key)
        return len(data) if data is not None else None

    def read_object_header(self, object_key: str, byte_count: int = 64) -> bytes:
        return self.objects.get(object_key, b"")[:byte_count]

    def delete_object(self, object_key: str) -> None:
        self.deleted.append(object_key)
        self.objects.pop(object_key, None)


class _SubTokenVerifier(JwksVerifier):
    def decode_token(self, token: str) -> dict[str, object]:
        return {"sub": token}


def _setup() -> tuple[TestClient, _StubStorage, sessionmaker[Session], User, User]:
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    session_factory = create_session_factory(engine)

    with session_factory() as session:
        user_a = User(name="Alice", email="alice@example.com", email_verified=True)
        user_b = User(name="Bob", email="bob@example.com", email_verified=True)
        session.add_all([user_a, user_b])
        session.commit()
        session.refresh(user_a)
        session.refresh(user_b)

    settings = Settings(environment="local", database_url="sqlite:///:memory:")
    app = create_app(settings=settings)
    app.state.session_factory = session_factory
    app.state.jwks_verifier = _SubTokenVerifier()
    storage = _StubStorage()
    app.state.storage_service = storage
    return TestClient(app), storage, session_factory, user_a, user_b


def test_upload_validation_and_per_user_isolation() -> None:
    client, storage, _sf, user_a, user_b = _setup()
    headers_a = {"Authorization": f"Bearer {user_a.id}"}
    headers_b = {"Authorization": f"Bearer {user_b.id}"}

    # Reject empty, oversized (>10 MB), and unsupported extension
    assert (
        client.post(
            "/v1/uploads/presign",
            headers=headers_a,
            json={"filename": "empty.pdf", "content_type": "application/pdf", "size_bytes": 0},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/v1/uploads/presign",
            headers=headers_a,
            json={
                "filename": "huge.pdf",
                "content_type": "application/pdf",
                "size_bytes": 11 * 1024 * 1024,
            },
        ).status_code
        == 413
    )
    assert (
        client.post(
            "/v1/uploads/presign",
            headers=headers_a,
            json={"filename": "script.sh", "content_type": "text/plain", "size_bytes": 128},
        ).status_code
        == 400
    )

    # Presign valid PDF for user A
    presign_a = client.post(
        "/v1/uploads/presign",
        headers=headers_a,
        json={"filename": "resume.pdf", "content_type": "application/pdf", "size_bytes": 1024},
    )
    assert presign_a.status_code == 200
    key_a = presign_a.json()["object_key"]
    assert key_a.startswith(f"uploads/{user_a.id}/")

    # Renamed fake PDF (plain text bytes) must be rejected & deleted
    storage.objects[key_a] = b"NOT A REAL PDF"
    bad_confirm = client.post(
        "/v1/uploads/confirm",
        headers=headers_a,
        json={
            "object_key": key_a,
            "original_filename": "resume.pdf",
            "content_type": "application/pdf",
        },
    )
    assert bad_confirm.status_code == 400
    assert key_a in storage.deleted

    # Valid PDF magic bytes succeed
    storage.objects[key_a] = b"%PDF-1.7\n%valid"
    ok_a = client.post(
        "/v1/uploads/confirm",
        headers=headers_a,
        json={
            "object_key": key_a,
            "original_filename": "resume.pdf",
            "content_type": "application/pdf",
        },
    )
    assert ok_a.status_code == 201
    assert ok_a.json()["original_filename"] == "resume.pdf"

    # User B cannot confirm User A's object key
    assert (
        client.post(
            "/v1/uploads/confirm",
            headers=headers_b,
            json={
                "object_key": key_a,
                "original_filename": "resume.pdf",
                "content_type": "application/pdf",
            },
        ).status_code
        == 403
    )

    # User B uploads a DOCX with identical base name; isolation keeps lists separate
    docx_ct = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    presign_b = client.post(
        "/v1/uploads/presign",
        headers=headers_b,
        json={
            "filename": "resume.docx",
            "content_type": docx_ct,
            "size_bytes": 512,
        },
    )
    key_b = presign_b.json()["object_key"]
    storage.objects[key_b] = b"PK\x03\x04fake-zip-header"
    assert (
        client.post(
            "/v1/uploads/confirm",
            headers=headers_b,
            json={
                "object_key": key_b,
                "original_filename": "resume.docx",
                "content_type": docx_ct,
            },
        ).status_code
        == 201
    )

    list_a = client.get("/v1/uploads", headers=headers_a).json()
    list_b = client.get("/v1/uploads", headers=headers_b).json()
    assert len(list_a) == 1 and list_a[0]["original_filename"] == "resume.pdf"
    assert len(list_b) == 1 and list_b[0]["original_filename"] == "resume.docx"


def test_quick_tailor_job_lifecycle_sse_and_retry() -> None:
    client, storage, session_factory, user_a, user_b = _setup()
    headers_a = {"Authorization": f"Bearer {user_a.id}"}
    headers_b = {"Authorization": f"Bearer {user_b.id}"}

    presign = client.post(
        "/v1/uploads/presign",
        headers=headers_a,
        json={"filename": "cv.pdf", "content_type": "application/pdf", "size_bytes": 256},
    )
    key = presign.json()["object_key"]
    storage.objects[key] = b"%PDF-1.4\nhello"
    file_id = client.post(
        "/v1/uploads/confirm",
        headers=headers_a,
        json={
            "object_key": key,
            "original_filename": "cv.pdf",
            "content_type": "application/pdf",
        },
    ).json()["id"]

    # User B cannot create a job using User A's file
    assert (
        client.post(
            "/v1/tailor/jobs",
            headers=headers_b,
            json={
                "file_id": file_id,
                "job_description": "Looking for a Staff Python Backend Engineer with FastAPI.",
            },
        ).status_code
        == 404
    )

    # Create job for User A
    created = client.post(
        "/v1/tailor/jobs",
        headers=headers_a,
        json={
            "file_id": file_id,
            "job_description": (
                "Looking for a Staff Python Backend Engineer with FastAPI and Postgres."
            ),
        },
    )
    assert created.status_code == 202
    job_id = created.json()["id"]

    # Simulate worker failing then retrying
    with session_factory() as session:
        job = session.get(JobRecord, uuid.UUID(job_id))
        assert job is not None
        job.status = "failed"
        job.error_message = "AI tailoring timed out."
        job.result = {"stage": "tailoring", "progress": 60}
        session.commit()
    failed = client.get(f"/v1/tailor/jobs/{job_id}", headers=headers_a).json()
    assert failed["stage"] == "tailoring"

    retried = client.post(f"/v1/tailor/jobs/{job_id}/retry", headers=headers_a)
    assert retried.status_code == 202
    assert retried.json()["status"] == "queued"
    assert retried.json()["stage"] == "reading"

    # Simulate worker completing job with PDF + DOCX outputs
    with session_factory() as session:
        job = session.get(JobRecord, uuid.UUID(job_id))
        assert job is not None
        job.status = "done"
        job.result = {
            "stage": "done",
            "progress": 100,
            "tailored_text": "Tailored Resume Summary",
            "outputs": [
                {
                    "format": "pdf",
                    "filename": "cv-tailored.pdf",
                    "object_key": f"outputs/{user_a.id}/{job_id}/cv-tailored.pdf",
                },
                {
                    "format": "docx",
                    "filename": "cv-tailored.docx",
                    "object_key": f"outputs/{user_a.id}/{job_id}/cv-tailored.docx",
                },
            ],
        }
        session.commit()

    # SSE stream returns progress event with both signed download URLs
    with client.stream("GET", f"/v1/tailor/jobs/{job_id}/events", headers=headers_a) as resp:
        assert resp.status_code == 200
        body = "".join(resp.iter_text())
    assert "event: progress" in body
    data_line = next(line for line in body.splitlines() if line.startswith("data: "))
    payload = json.loads(data_line[6:])
    assert payload["status"] == "done"
    assert len(payload["outputs"]) == 2
    assert {o["format"] for o in payload["outputs"]} == {"pdf", "docx"}


def _confirmed_upload(client: TestClient, storage: _StubStorage, user: User) -> dict[str, str]:
    headers = {"Authorization": f"Bearer {user.id}"}
    body = {"filename": "cv.pdf", "content_type": "application/pdf", "size_bytes": 13}
    key = client.post("/v1/uploads/presign", headers=headers, json=body).json()["object_key"]
    storage.objects[key] = b"%PDF-1.4\nbody"
    confirm = {
        "object_key": key,
        "original_filename": "C:\\docs\\cv.pdf",
        "content_type": "application/pdf",
    }
    first = client.post("/v1/uploads/confirm", headers=headers, json=confirm)
    repeated = client.post("/v1/uploads/confirm", headers=headers, json=confirm)
    assert first.status_code == repeated.status_code == 201
    assert first.json()["id"] == repeated.json()["id"]
    assert first.json()["original_filename"] == "cv.pdf"
    return {"id": first.json()["id"], "key": key}


def test_expired_uploads_cannot_be_used_or_retried() -> None:
    client, storage, session_factory, user, _other = _setup()
    headers = {"Authorization": f"Bearer {user.id}"}
    file_id = _confirmed_upload(client, storage, user)["id"]
    body = {"file_id": file_id, "job_description": "Staff Python engineer with FastAPI."}
    job_id = client.post("/v1/tailor/jobs", headers=headers, json=body).json()["id"]

    with session_factory() as session:
        record = session.get(FileRecord, uuid.UUID(file_id))
        job = session.get(JobRecord, uuid.UUID(job_id))
        assert record is not None and job is not None
        record.expires_at = datetime.now(UTC) - timedelta(minutes=1)
        job.status = "failed"
        session.commit()

    assert client.get("/v1/uploads", headers=headers).json() == []
    assert client.post("/v1/tailor/jobs", headers=headers, json=body).status_code == 404
    assert client.post(f"/v1/tailor/jobs/{job_id}/retry", headers=headers).status_code == 409


def test_blank_job_description_and_unknown_stream_are_rejected() -> None:
    client, storage, _sf, user, _other = _setup()
    headers = {"Authorization": f"Bearer {user.id}"}
    file_id = _confirmed_upload(client, storage, user)["id"]
    blank = {"file_id": file_id, "job_description": " " * 40}
    assert client.post("/v1/tailor/jobs", headers=headers, json=blank).status_code == 422
    unknown = client.get(f"/v1/tailor/jobs/{uuid.uuid4()}/events", headers=headers)
    assert unknown.status_code == 404


def _storage_settings() -> Settings:
    return Settings(
        environment="local",
        database_url="sqlite:///:memory:",
        r2_endpoint_url="https://storage.test",
        r2_region="us-east-1",
        r2_bucket_name="bucket",
        r2_access_key_id="id",
        r2_secret_access_key="secret",
    )


def test_signed_urls_fix_the_size_and_keep_unicode_filenames() -> None:
    storage = S3StorageService(_storage_settings())
    upload = storage.create_presigned_upload_url("uploads/a.pdf", "application/pdf", 42)
    signed = parse_qs(urlparse(upload).query)["X-Amz-SignedHeaders"][0]
    assert "content-length" in signed
    download = storage.create_presigned_download_url("outputs/a.pdf", 'Résumé "1".pdf')
    disposition = parse_qs(urlparse(download).query)["response-content-disposition"][0]
    assert 'filename="R_sum_ _1_.pdf"' in disposition
    assert "filename*=UTF-8''R%C3%A9sum%C3%A9%20%221%22.pdf" in disposition


def test_confirm_accepts_only_keys_shaped_like_issued_ones() -> None:
    client, storage, _sf, user, _other = _setup()
    headers = {"Authorization": f"Bearer {user.id}"}
    file_uuid = str(uuid.uuid4())
    for name in (
        "resume.pdf",
        f"nested/{file_uuid}.pdf",
        f"../{user.id}/{file_uuid}.pdf",
        f"{file_uuid}.docx",
        f"{file_uuid}.PDF",
        f"{file_uuid.replace('-', '')}.pdf",
        file_uuid,
        ".pdf",
    ):
        key = f"uploads/{user.id}/{name}"
        storage.objects[key] = b"%PDF-1.7"
        body = {
            "object_key": key,
            "original_filename": "resume.pdf",
            "content_type": "application/pdf",
        }
        response = client.post("/v1/uploads/confirm", headers=headers, json=body)
        assert response.status_code == 400, name


@pytest.mark.parametrize(
    ("error", "expected"),
    [
        (ClientError({"ResponseMetadata": {"HTTPStatusCode": 404}}, "GetObject"), 404),
        (ClientError({"ResponseMetadata": {"HTTPStatusCode": 403}}, "GetObject"), 503),
        (EndpointConnectionError(endpoint_url="https://storage.test"), 503),
    ],
)
def test_storage_errors_while_reading_a_header(error: Exception, expected: int) -> None:
    storage = S3StorageService(_storage_settings())
    storage._client = MagicMock()
    storage._client.get_object.side_effect = error
    with pytest.raises(HTTPException) as caught:
        storage.read_object_header("uploads/a.pdf")
    assert caught.value.status_code == expected
