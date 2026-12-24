"""Tests for secure uploads, magic-byte validation, isolation, and Quick Tailor SSE."""

import json
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from resumeai_api.core.auth import JwksVerifier
from resumeai_api.core.config import Settings
from resumeai_api.db.base import Base
from resumeai_api.db.session import create_session_factory
from resumeai_api.main import create_app
from resumeai_api.models.job import JobRecord
from resumeai_api.models.user import User


class _StubStorage:
    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}
        self.deleted: list[str] = []

    def create_presigned_upload_url(
        self, object_key: str, content_type: str, expires_in: int = 900
    ) -> str:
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

    def ensure_24h_upload_lifecycle(self, prefix: str = "uploads/") -> None:
        _ = prefix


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
        session.commit()

    retried = client.post(f"/v1/tailor/jobs/{job_id}/retry", headers=headers_a)
    assert retried.status_code == 202
    assert retried.json()["status"] == "queued"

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
