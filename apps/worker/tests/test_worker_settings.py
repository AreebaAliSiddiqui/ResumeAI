"""Smoke tests for the ResumeAI worker configuration."""

from resumeai_worker import WorkerSettings


def test_worker_settings_defaults() -> None:
    settings = WorkerSettings()
    assert settings.environment == "local"
    assert settings.log_level == "INFO"
    assert settings.redis_url.startswith("redis://")
