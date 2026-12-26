"""Provider adapters. Each one sends a chat with a JSON Schema and returns the reply's text."""

import json
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from typing import Any, Literal, Protocol

import httpx

from resumeai_llm.errors import FailureKind, ProviderError
from resumeai_llm.settings import LlmSettings


@dataclass(frozen=True)
class Message:
    role: Literal["user", "assistant"]
    content: str


@dataclass(frozen=True)
class ChatRequest:
    """One request, which must not contain personal data."""

    system: str
    messages: tuple[Message, ...]
    schema_name: str
    schema: dict[str, Any]
    temperature: float
    max_output_tokens: int


@dataclass(frozen=True)
class Completion:
    text: str
    input_tokens: int | None = None
    output_tokens: int | None = None


class Provider(Protocol):
    """What the gateway needs from a provider."""

    @property
    def name(self) -> str: ...

    @property
    def model(self) -> str: ...

    def complete(self, request: ChatRequest, timeout: float) -> Completion: ...


def _retry_after(headers: Mapping[str, str]) -> float | None:
    value = headers.get("retry-after", "").strip()
    if not value:
        return None
    try:
        return max(0.0, float(value))
    except ValueError:
        pass
    try:
        moment = parsedate_to_datetime(value)
    except ValueError:
        return None
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=UTC)
    return max(0.0, (moment - datetime.now(UTC)).total_seconds())


def _kind_of_status(status: int) -> FailureKind:
    if status == 429:
        return "rate_limited"
    if status == 408:
        return "timeout"
    if status >= 500:
        return "server_error"
    if status in (401, 402, 403):
        return "auth"
    return "bad_request"


def _as_dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _first(value: Any) -> dict[str, Any]:
    return _as_dict(value[0]) if isinstance(value, list) and value else {}


def _count(value: Any) -> int | None:
    return value if isinstance(value, int) else None


def _post(
    client: httpx.Client, url: str, headers: dict[str, str], body: dict[str, Any], timeout: float
) -> dict[str, Any]:
    """Send a request. Error bodies are not kept, because they can repeat the prompt."""
    try:
        response = client.post(url, headers=headers, json=body, timeout=timeout)
    except httpx.TimeoutException as exc:
        raise ProviderError("timeout") from exc
    except httpx.HTTPError as exc:
        raise ProviderError("network", type(exc).__name__) from exc
    if response.status_code != 200:
        raise ProviderError(
            # Gemini answers an invalid key with 400 instead of 401.
            "auth"
            if '"API_KEY_INVALID"' in response.text
            else _kind_of_status(response.status_code),
            f"HTTP {response.status_code}",
            retry_after=_retry_after(response.headers),
        )
    try:
        data = response.json()
    except ValueError as exc:
        raise ProviderError("server_error", "reply was not JSON") from exc
    return _as_dict(data)


class OpenAiCompatibleProvider:
    """Groq, OpenRouter, and any other API with OpenAI's chat completions format."""

    def __init__(
        self,
        name: str,
        model: str,
        api_key: str,
        base_url: str,
        client: httpx.Client,
        *,
        token_limit_field: str = "max_tokens",
        send_temperature: bool = True,
        max_schema_chars: int | None = None,
        extra: dict[str, Any] | None = None,
    ) -> None:
        self.name = name
        self.model = model
        self._url = f"{base_url.rstrip('/')}/chat/completions"
        self._headers = {"Authorization": f"Bearer {api_key}"}
        self._client = client
        self._token_limit_field = token_limit_field
        self._send_temperature = send_temperature
        self._max_schema_chars = max_schema_chars
        self._extra = extra or {}

    def complete(self, request: ChatRequest, timeout: float) -> Completion:
        system = request.system
        response_format: dict[str, Any] = {
            "response_format": {
                "type": "json_schema",
                "json_schema": {
                    "name": request.schema_name,
                    "strict": True,
                    "schema": request.schema,
                },
            }
        }
        schema_text = json.dumps(request.schema)
        if self._max_schema_chars is not None and len(schema_text) > self._max_schema_chars:
            # The gateway validates the reply in any case.
            system += f"\n\nThe reply must match this JSON Schema:\n{schema_text}"
            response_format = {}
        body = {
            "model": self.model,
            **({"temperature": request.temperature} if self._send_temperature else {}),
            self._token_limit_field: request.max_output_tokens,
            "messages": [
                {"role": "system", "content": system},
                *({"role": m.role, "content": m.content} for m in request.messages),
            ],
            **response_format,
            **self._extra,
        }
        data = _post(self._client, self._url, self._headers, body, timeout)
        choice = _first(data.get("choices"))
        # OpenRouter can report a failed request inside a successful response.
        if error := _as_dict(data.get("error") or choice.get("error")):
            code = error.get("code")
            raise ProviderError(
                _kind_of_status(code) if isinstance(code, int) else "server_error",
                f"error {code} in reply",
            )
        reason = choice.get("finish_reason")
        if reason == "length":
            raise ProviderError("truncated")
        if reason == "content_filter":
            raise ProviderError("blocked")
        text = _as_dict(choice.get("message")).get("content")
        if not isinstance(text, str) or not text.strip():
            raise ProviderError("empty")
        usage = _as_dict(data.get("usage"))
        return Completion(
            text, _count(usage.get("prompt_tokens")), _count(usage.get("completion_tokens"))
        )


class GeminiProvider:
    """Google's Gemini API."""

    name = "gemini"

    def __init__(self, model: str, api_key: str, client: httpx.Client) -> None:
        self.model = model
        self._url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        )
        # Sent as a header, since addresses end up in logs.
        self._headers = {"x-goog-api-key": api_key}
        self._client = client

    def complete(self, request: ChatRequest, timeout: float) -> Completion:
        body = {
            "systemInstruction": {"parts": [{"text": request.system}]},
            "contents": [
                {
                    "role": "model" if m.role == "assistant" else "user",
                    "parts": [{"text": m.content}],
                }
                for m in request.messages
            ],
            "generationConfig": {
                "temperature": request.temperature,
                "maxOutputTokens": request.max_output_tokens,
                "responseMimeType": "application/json",
                "responseJsonSchema": request.schema,
            },
        }
        data = _post(self._client, self._url, self._headers, body, timeout)
        if _as_dict(data.get("promptFeedback")).get("blockReason"):
            raise ProviderError("blocked")
        candidate = _first(data.get("candidates"))
        reason = candidate.get("finishReason", "STOP")
        if reason == "MAX_TOKENS":
            raise ProviderError("truncated")
        if reason != "STOP":
            raise ProviderError("blocked", str(reason))
        parts = _as_dict(candidate.get("content")).get("parts")
        text = "".join(
            str(part.get("text", ""))
            for part in (parts if isinstance(parts, list) else [])
            if isinstance(part, dict) and not part.get("thought")
        )
        if not text.strip():
            raise ProviderError("empty")
        usage = _as_dict(data.get("usageMetadata"))
        output = [_count(usage.get(k)) for k in ("candidatesTokenCount", "thoughtsTokenCount")]
        return Completion(
            text,
            _count(usage.get("promptTokenCount")),
            sum(n or 0 for n in output) if any(n is not None for n in output) else None,
        )


def build_providers(settings: LlmSettings, client: httpx.Client) -> list[Provider]:
    """The providers that have a key, in the configured order."""
    available: dict[str, Provider] = {}
    if key := (settings.gemini_api_key or "").strip():
        available["gemini"] = GeminiProvider(settings.gemini_model, key, client)
    if key := (settings.groq_api_key or "").strip():
        available["groq"] = OpenAiCompatibleProvider(
            "groq",
            settings.groq_model,
            key,
            "https://api.groq.com/openai/v1",
            client,
            token_limit_field="max_completion_tokens",
        )
    if key := (settings.openrouter_api_key or "").strip():
        available["openrouter"] = OpenAiCompatibleProvider(
            "openrouter",
            settings.openrouter_model,
            key,
            "https://openrouter.ai/api/v1",
            client,
            # Newer models do not accept it, and then require_parameters rules out every host.
            send_temperature=False,
            # Claude rejects large schemas, such as the one for resume import (6,500 characters).
            max_schema_chars=3_000,
            # Only hosts that support the schema and do not keep the data.
            extra={"provider": {"require_parameters": True, "data_collection": "deny"}},
        )
    if key := (settings.llm_api_key or "").strip():
        available["custom"] = OpenAiCompatibleProvider(
            "custom", settings.llm_model, key, settings.llm_api_base_url, client
        )
    return [available[name] for name in settings.llm_provider_order]
