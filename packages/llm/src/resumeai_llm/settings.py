"""LLM settings shared by the API and the worker."""

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings

PROVIDER_NAMES = ("gemini", "groq", "openrouter", "custom")


class LlmSettings(BaseSettings):
    """A provider is used when its key is set, in the order of ``llm_providers``."""

    llm_providers: str = "gemini,groq,openrouter,custom"
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-3.5-flash-lite"
    groq_api_key: str | None = None
    groq_model: str = "openai/gpt-oss-20b"
    openrouter_api_key: str | None = None
    openrouter_model: str = "anthropic/claude-haiku-5.5"
    # Any other OpenAI-compatible API.
    llm_api_base_url: str = "https://api.openai.com/v1"
    llm_api_key: str | None = None
    llm_model: str = "gpt-4o-mini"
    llm_timeout_seconds: float = Field(default=60.0, gt=0)

    @field_validator("llm_providers")
    @classmethod
    def validate_llm_providers(cls, value: str) -> str:
        if unknown := set(_split(value)) - set(PROVIDER_NAMES):
            raise ValueError(f"Unknown LLM_PROVIDERS: {', '.join(sorted(unknown))}")
        return value

    @property
    def llm_provider_order(self) -> list[str]:
        """The providers to use, best first."""
        keys = {
            "gemini": self.gemini_api_key,
            "groq": self.groq_api_key,
            "openrouter": self.openrouter_api_key,
            "custom": self.llm_api_key,
        }
        return [
            name for name in dict.fromkeys(_split(self.llm_providers)) if (keys[name] or "").strip()
        ]


def _split(value: str) -> list[str]:
    return [name.strip().lower() for name in value.split(",") if name.strip()]
