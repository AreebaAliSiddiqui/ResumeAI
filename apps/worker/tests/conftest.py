"""Shared fixtures for the worker tests."""

import os
import socket
from collections.abc import Iterator
from typing import Any

import pytest

from resumeai_worker.settings import WorkerSettings

REAL_SERVICES = ("_API_KEY", "SMTP_", "R2_", "SENTRY_", "REDIS_URL")
# The last name is reserved and reaches nothing. A test needs the error.
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "0.0.0.0", "", None, "invalid"}


@pytest.fixture(autouse=True)
def no_real_services(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """Drop real credentials, and fail a test that tries to leave this computer."""
    for name in list(os.environ):
        if any(part in name for part in REAL_SERVICES):
            monkeypatch.delenv(name)
    # The .env file of the developer points to real services.
    monkeypatch.setitem(WorkerSettings.model_config, "env_file", None)
    blocked: list[str] = []

    def check(host: object) -> None:
        name = host.decode() if isinstance(host, bytes) else host
        if name not in LOCAL_HOSTS:
            blocked.append(str(name))
            raise OSError(f"Tests must not connect to {name}")

    connect, getaddrinfo = socket.socket.connect, socket.getaddrinfo

    def guarded_connect(self: socket.socket, address: Any) -> None:
        if self.family in (socket.AF_INET, socket.AF_INET6):
            check(address[0])
        connect(self, address)

    def guarded_getaddrinfo(host: Any, *args: Any, **kwargs: Any) -> Any:
        check(host)
        return getaddrinfo(host, *args, **kwargs)

    monkeypatch.setattr(socket.socket, "connect", guarded_connect)
    monkeypatch.setattr(socket, "getaddrinfo", guarded_getaddrinfo)
    yield
    # Some code hides connection errors, so check what was tried as well.
    assert not blocked, f"The test tried to reach {sorted(set(blocked))}"
