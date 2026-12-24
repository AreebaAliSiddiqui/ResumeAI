"""S3-compatible object storage helpers (Cloudflare R2 / Supabase Storage)."""

from collections.abc import Callable
from typing import Annotated, Protocol
from urllib.parse import quote

import boto3  # type: ignore[import-untyped]
from botocore.config import Config  # type: ignore[import-untyped]
from botocore.exceptions import ClientError  # type: ignore[import-untyped]
from fastapi import Depends, HTTPException, Request, status

from resumeai_api.core.config import Settings


class StorageService(Protocol):
    """Protocol for S3-compatible presigned URLs, object inspection, and deletion."""

    def create_presigned_upload_url(
        self, object_key: str, content_type: str, size_bytes: int, expires_in: int = 900
    ) -> str: ...

    def create_presigned_download_url(
        self, object_key: str, filename: str, expires_in: int = 3600
    ) -> str: ...

    def get_object_size(self, object_key: str) -> int | None: ...

    def read_object_header(self, object_key: str, byte_count: int = 64) -> bytes: ...

    def delete_object(self, object_key: str) -> None: ...

    def ensure_24h_upload_lifecycle(self, prefix: str = "uploads/") -> None: ...


def _attachment_header(filename: str) -> str:
    """Build a Content-Disposition value that keeps non-ASCII filenames intact."""
    fallback = "".join(c if c.isascii() and c.isprintable() else "_" for c in filename)
    fallback = fallback.replace('"', "_").replace("\\", "_")
    return f"attachment; filename=\"{fallback}\"; filename*=UTF-8''{quote(filename, safe='')}"


class S3StorageService:
    """Boto3-backed S3/R2 storage service."""

    def __init__(self, settings: Settings) -> None:
        self._bucket = settings.r2_bucket_name or ""
        self._client = boto3.client(
            "s3",
            endpoint_url=settings.r2_endpoint_url,
            region_name=settings.r2_region,
            aws_access_key_id=settings.r2_access_key_id,
            aws_secret_access_key=settings.r2_secret_access_key,
            config=Config(
                signature_version="s3v4",
                s3={"addressing_style": "path"},
                connect_timeout=5,
                read_timeout=20,
            ),
        )

    def create_presigned_upload_url(
        self, object_key: str, content_type: str, size_bytes: int, expires_in: int = 900
    ) -> str:
        # Signing the length makes storage refuse any other size, so the limit cannot be bypassed.
        url: str = self._client.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": self._bucket,
                "Key": object_key,
                "ContentType": content_type,
                "ContentLength": size_bytes,
            },
            ExpiresIn=expires_in,
        )
        return url

    def create_presigned_download_url(
        self, object_key: str, filename: str, expires_in: int = 3600
    ) -> str:
        url: str = self._client.generate_presigned_url(
            "get_object",
            Params={
                "Bucket": self._bucket,
                "Key": object_key,
                "ResponseContentDisposition": _attachment_header(filename),
            },
            ExpiresIn=expires_in,
        )
        return url

    def get_object_size(self, object_key: str) -> int | None:
        try:
            head = self._client.head_object(Bucket=self._bucket, Key=object_key)
            return int(head["ContentLength"])
        except ClientError as exc:
            if exc.response.get("ResponseMetadata", {}).get("HTTPStatusCode") == 404:
                return None
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="File storage is unavailable. Please try again.",
            ) from exc

    def read_object_header(self, object_key: str, byte_count: int = 64) -> bytes:
        resp = self._client.get_object(
            Bucket=self._bucket,
            Key=object_key,
            Range=f"bytes=0-{max(byte_count - 1, 0)}",
        )
        body = resp["Body"]
        try:
            return bytes(body.read())
        finally:
            body.close()

    def delete_object(self, object_key: str) -> None:
        self._client.delete_object(Bucket=self._bucket, Key=object_key)

    def ensure_24h_upload_lifecycle(self, prefix: str = "uploads/") -> None:
        """Configure a 24-hour (1-day) expiration rule on raw uploads."""
        self._client.put_bucket_lifecycle_configuration(
            Bucket=self._bucket,
            LifecycleConfiguration={
                "Rules": [
                    {
                        "ID": "expire-raw-uploads-24h",
                        "Filter": {"Prefix": prefix},
                        "Status": "Enabled",
                        "Expiration": {"Days": 1},
                    }
                ]
            },
        )


def build_storage_service(settings: Settings) -> StorageService | None:
    """Create an S3StorageService when R2/S3 credentials are configured."""
    if not (
        settings.r2_endpoint_url
        and settings.r2_bucket_name
        and settings.r2_access_key_id
        and settings.r2_secret_access_key
    ):
        return None
    return S3StorageService(settings)


def get_optional_storage_service(request: Request) -> StorageService | None:
    """FastAPI dependency returning the shared StorageService, or None if unconfigured."""
    injected: StorageService | None = getattr(request.app.state, "storage_service", None)
    if injected is not None:
        return injected
    built = build_storage_service(request.app.state.settings)
    request.app.state.storage_service = built
    return built


def get_storage_service(
    storage: Annotated[StorageService | None, Depends(get_optional_storage_service)],
) -> StorageService:
    """FastAPI dependency returning the configured StorageService or 503."""
    if storage is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Object storage is not configured.",
        )
    return storage


def create_storage_prefix_deleter(settings: Settings) -> Callable[[str], None] | None:
    """Return a function deleting every object under a prefix, or None if unconfigured."""
    if not (
        settings.r2_endpoint_url
        and settings.r2_bucket_name
        and settings.r2_access_key_id
        and settings.r2_secret_access_key
    ):
        return None

    bucket = settings.r2_bucket_name
    client = boto3.client(
        "s3",
        endpoint_url=settings.r2_endpoint_url,
        region_name=settings.r2_region,
        aws_access_key_id=settings.r2_access_key_id,
        aws_secret_access_key=settings.r2_secret_access_key,
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            connect_timeout=5,
            read_timeout=20,
        ),
    )

    def delete_prefix(prefix: str) -> None:
        if not prefix.strip("/"):
            raise ValueError("Refusing to delete an empty storage prefix.")
        paginator = client.get_paginator("list_objects_v2")
        for page in paginator.paginate(Bucket=bucket, Prefix=prefix):
            # Single deletes: bulk DeleteObjects needs checksums some S3 clones reject.
            for item in page.get("Contents", []):
                client.delete_object(Bucket=bucket, Key=item["Key"])

    return delete_prefix
