"""Errors raised by the LLM gateway. Their messages never contain prompts or replies."""

from typing import Literal

FailureKind = Literal[
    "timeout",
    "network",
    "rate_limited",
    "server_error",
    "auth",
    "bad_request",
    "empty",
    "truncated",
    "blocked",
    "invalid_output",
]

# Worth trying again later. Anything else would fail in the same way.
TEMPORARY: frozenset[FailureKind] = frozenset(
    {"timeout", "network", "rate_limited", "server_error"}
)


class LlmError(Exception):
    """Base class for every gateway failure."""


class LlmNotConfiguredError(LlmError):
    """No provider has an API key."""


class PrivacyError(LlmError):
    """Personal data could not be removed safely, so nothing was sent."""


class ProvidersUnavailableError(LlmError):
    """Every usable provider is rate limited or down. The run can be repeated later."""

    def __init__(self, retry_after: float) -> None:
        super().__init__(f"All LLM providers are unavailable; retry in {retry_after:.0f}s")
        self.retry_after = retry_after


class LlmFailedError(LlmError):
    """No provider gave a usable reply, and trying again later would not help."""

    def __init__(self, kind: FailureKind) -> None:
        super().__init__(f"No LLM provider gave a usable reply ({kind})")
        self.kind: FailureKind = kind


class ProviderError(LlmError):
    """One failed request to one provider."""

    def __init__(
        self, kind: FailureKind, detail: str = "", *, retry_after: float | None = None
    ) -> None:
        super().__init__(f"{kind}: {detail}" if detail else kind)
        self.kind: FailureKind = kind
        self.retry_after = retry_after
