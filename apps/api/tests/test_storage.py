"""Tests for the storage prefix deleter used by account deletion."""

from unittest.mock import MagicMock, patch

import pytest
from botocore.exceptions import ClientError  # type: ignore[import-untyped]
from fastapi import HTTPException

from resumeai_api.core.config import Settings
from resumeai_api.services.storage import build_storage_service, create_storage_prefix_deleter


def _settings(**overrides: str | None) -> Settings:
    values: dict[str, str | None] = {
        "r2_endpoint_url": "https://storage.example.com",
        "r2_bucket_name": "bucket",
        "r2_access_key_id": "key",
        "r2_secret_access_key": "secret",
        **overrides,
    }
    return Settings(environment="local", database_url="sqlite:///:memory:", **values)  # type: ignore[arg-type]


def test_deleter_is_none_without_credentials() -> None:
    assert create_storage_prefix_deleter(_settings(r2_access_key_id=None)) is None


def test_deleter_removes_every_page_and_rejects_empty_prefix() -> None:
    client = MagicMock()
    client.get_paginator.return_value.paginate.return_value = [
        {"Contents": [{"Key": "u1/a"}, {"Key": "u1/b"}]},
        {"Contents": [{"Key": "u1/c"}]},
        {},
    ]
    with patch("resumeai_api.services.storage.boto3.client", return_value=client):
        delete_prefix = create_storage_prefix_deleter(_settings())
    assert delete_prefix is not None

    delete_prefix("u1/")
    deleted = [call.kwargs["Key"] for call in client.delete_object.call_args_list]
    assert deleted == ["u1/a", "u1/b", "u1/c"]

    with pytest.raises(ValueError, match="empty"):
        delete_prefix("/")


def test_read_object_limits_the_size_and_reports_missing_files() -> None:
    client = MagicMock()
    with patch("resumeai_api.services.storage.boto3.client", return_value=client):
        storage = build_storage_service(_settings())
    assert storage is not None
    client.get_object.return_value["Body"].read.return_value = b"12345"
    assert storage.read_object("u1/a", 5) == b"12345"
    with pytest.raises(HTTPException) as too_large:
        storage.read_object("u1/a", 4)
    assert too_large.value.status_code == 413

    for code, expected in (("NoSuchKey", 404), ("SlowDown", 503)):
        response = {"Error": {"Code": code}, "ResponseMetadata": {"HTTPStatusCode": expected}}
        client.get_object.side_effect = ClientError(response, "GetObject")
        with pytest.raises(HTTPException) as failed:
            storage.read_object("u1/a", 5)
        assert failed.value.status_code == expected
