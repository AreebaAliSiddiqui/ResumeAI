"""S3-compatible object storage helpers (Cloudflare R2 / Supabase Storage)."""

from collections.abc import Callable

import boto3  # type: ignore[import-untyped]
from botocore.config import Config  # type: ignore[import-untyped]

from resumeai_api.core.config import Settings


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
