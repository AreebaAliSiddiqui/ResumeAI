"""Shared fixtures for the worker tests."""

import pytest

from resumeai_worker.settings import WorkerSettings


@pytest.fixture(autouse=True)
def ignore_local_env_file(monkeypatch: pytest.MonkeyPatch) -> None:
    """Keep a developer's .env, and the real services it points to, out of the tests."""
    monkeypatch.setitem(WorkerSettings.model_config, "env_file", None)
