"""Gateway: request formats, repairs, retries, failover, and fault injection."""

import json
from collections.abc import Callable
from typing import Any

import httpx
import pytest
from pydantic import BaseModel, Field

from resumeai_llm.breaker import CircuitBreaker
from resumeai_llm.errors import (
    LlmFailedError,
    LlmNotConfiguredError,
    ProviderError,
    ProvidersUnavailableError,
)
from resumeai_llm.gateway import CallRecord, GatewayResult, LlmGateway
from resumeai_llm.prompts import Prompt, load_prompt, prompts_dir
from resumeai_llm.providers import (
    ChatRequest,
    GeminiProvider,
    OpenAiCompatibleProvider,
    build_providers,
)
from resumeai_llm.quick_tailor import TailoredResume, tailor_resume
from resumeai_llm.schema import strict_schema
from resumeai_llm.settings import LlmSettings

RESUME = "Jane Doe\njane@doe.org | +1 512 555 0147 | linkedin.com/in/janedoe\nSKILLS\nPython"
JOB = "Python engineer. Contact Sam Carter: sam@corp.com"
GOOD = {
    "resume_text": "[PERSON_1]\n[EMAIL_1] | [PHONE_1] | [URL_1]\nSKILLS\nPython",
    "gaps": ["Go", "Go", " "],
}
HOSTS = {
    "generativelanguage.googleapis.com": "gemini",
    "api.groq.com": "groq",
    "openrouter.ai": "openrouter",
}
Reply = httpx.Response | Exception | dict[str, Any] | str


class Clock:
    def __init__(self) -> None:
        self.now = 0.0
        self.sleeps: list[float] = []

    def __call__(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.sleeps.append(seconds)
        self.now += seconds


class Fakes:
    """Answers HTTP requests in the format of each provider and keeps what was sent."""

    def __init__(self, **replies: list[Reply]) -> None:
        self.replies = replies
        self.requests: list[tuple[str, httpx.Request]] = []

    @property
    def order(self) -> list[str]:
        return [name for name, _request in self.requests]

    def bodies(self) -> str:
        return "\n".join(request.content.decode() for _name, request in self.requests)

    def handle(self, request: httpx.Request) -> httpx.Response:
        name = HOSTS[request.url.host]
        self.requests.append((name, request))
        queue = self.replies[name]
        reply = queue.pop(0) if len(queue) > 1 else queue[0]
        if isinstance(reply, Exception):
            raise reply
        if isinstance(reply, httpx.Response):
            return reply
        text = reply if isinstance(reply, str) else json.dumps(reply)
        if name == "gemini":
            return httpx.Response(
                200,
                json={
                    "candidates": [
                        {"content": {"parts": [{"text": text}]}, "finishReason": "STOP"}
                    ],
                    "usageMetadata": {
                        "promptTokenCount": 10,
                        "candidatesTokenCount": 5,
                        "thoughtsTokenCount": 2,
                    },
                },
            )
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"content": text}, "finish_reason": "stop"}],
                "usage": {"prompt_tokens": 20, "completion_tokens": 7},
            },
        )


Run = Callable[[], GatewayResult[TailoredResume]]


def make(fakes: Fakes, clock: Clock | None = None) -> tuple[LlmGateway, Clock]:
    clock = clock or Clock()
    settings = LlmSettings(
        _env_file=None,
        llm_api_key=None,
        **{f"{name}_api_key": f"{name}-key" for name in fakes.replies},  # type: ignore[arg-type]
    )
    client = httpx.Client(transport=httpx.MockTransport(fakes.handle))
    gateway = LlmGateway(build_providers(settings, client), sleep=clock.sleep, clock=clock)
    return gateway, clock


def limited(retry_after: str | None = None) -> httpx.Response:
    return httpx.Response(429, headers={"retry-after": retry_after} if retry_after else {})


@pytest.mark.parametrize("name", ["gemini", "groq", "openrouter"])
def test_each_provider_sends_no_personal_data_and_restores_the_reply(name: str) -> None:
    replies: dict[str, list[Reply]] = {name: [GOOD]}
    fakes = Fakes(**replies)
    gateway, _clock = make(fakes)
    calls: list[CallRecord] = []
    result = tailor_resume(gateway, RESUME, JOB, on_call=calls.append)

    assert result.output.resume_text == RESUME
    assert result.output.gaps == ["Go"]
    assert result.provider == name
    assert result.redactions == {"person": 2, "email": 2, "phone": 1, "url": 1}
    # The text shown to the user is the text that was sent.
    assert json.dumps(result.sent_text)[1:-1] in json.dumps(
        json.loads(fakes.bodies()), ensure_ascii=True
    )
    request = fakes.requests[0][1]
    assert f"{name}-key" not in str(request.url)
    for personal in ("Jane", "Doe", "janedoe", "doe.org", "0147", "linkedin", "Carter", "corp.com"):
        assert personal not in fakes.bodies()
        assert personal not in result.sent_text
    assert calls == result.calls
    assert (calls[0].status, calls[0].prompt_version) == ("ok", "v1")
    assert (calls[0].input_tokens, calls[0].output_tokens) == (
        (10, 7) if name == "gemini" else (20, 7)
    )


def test_request_formats() -> None:
    schema = strict_schema(TailoredResume)
    fakes = Fakes(gemini=[limited("99")], groq=[limited("99")], openrouter=[GOOD])
    gateway, _clock = make(fakes)
    tailor_resume(gateway, RESUME, JOB)
    gemini, groq, openrouter = (json.loads(request.content) for _n, request in fakes.requests)
    assert fakes.requests[0][1].headers["x-goog-api-key"] == "gemini-key"
    assert gemini["generationConfig"]["responseJsonSchema"] == schema
    assert gemini["generationConfig"]["responseMimeType"] == "application/json"
    assert fakes.requests[1][1].headers["authorization"] == "Bearer groq-key"
    assert groq["response_format"]["json_schema"] == {
        "name": "quick_tailor",
        "strict": True,
        "schema": schema,
    }
    assert "max_completion_tokens" in groq
    assert "temperature" in groq and "temperature" not in openrouter
    assert openrouter["provider"] == {"require_parameters": True, "data_collection": "deny"}


@pytest.mark.parametrize(
    ("bad", "problem"),
    [
        ("{not json", "Invalid JSON"),
        ({"resume_text": "x"}, "gaps"),
        ({"resume_text": " ", "gaps": []}, "resume_text is empty"),
        ({"resume_text": "[PERSON_1]", "gaps": []}, "[EMAIL_1], [PHONE_1]"),
        ({**GOOD, "gaps": ["[PERSON_8]"]}, "do not exist: [PERSON_8]"),
    ],
)
def test_invalid_replies_are_repaired(bad: Reply, problem: str) -> None:
    fakes = Fakes(gemini=[bad, f"```json\n{json.dumps(GOOD)}\n```"])
    gateway, clock = make(fakes)
    result = tailor_resume(gateway, RESUME, JOB)
    assert result.output.resume_text == RESUME
    assert [call.status for call in result.calls] == ["invalid_output", "ok"]
    contents = json.loads(fakes.requests[1][1].content)["contents"]
    assert [content["role"] for content in contents] == ["user", "model", "user"]
    assert problem in contents[2]["parts"][0]["text"]
    assert clock.sleeps == []


def test_fails_over_after_the_repairs_are_used_up() -> None:
    fakes = Fakes(gemini=["nonsense"], groq=[GOOD])
    gateway, _clock = make(fakes)
    assert tailor_resume(gateway, RESUME, JOB).provider == "groq"
    assert fakes.order == ["gemini"] * 3 + ["groq"]


FAULTS: list[tuple[Reply, int]] = [
    (httpx.ReadTimeout("slow"), 1),
    (httpx.ConnectError("down"), 3),
    (limited(), 3),
    (limited("30"), 1),
    (httpx.Response(503), 3),
    (httpx.Response(200, text="<html>"), 3),
    (httpx.Response(200, json={}), 3),
    ("", 3),
    (httpx.Response(401), 1),
    (httpx.Response(400, json={"error": "Jane Doe"}), 1),
]


@pytest.mark.parametrize(("fault", "attempts"), FAULTS)
def test_failover_order(fault: Reply, attempts: int) -> None:
    fakes = Fakes(gemini=[fault], groq=[fault], openrouter=[GOOD])
    gateway, clock = make(fakes)
    assert tailor_resume(gateway, RESUME, JOB).provider == "openrouter"
    assert fakes.order == ["gemini"] * attempts + ["groq"] * attempts + ["openrouter"]
    # The delays grow, with some randomness.
    if len(clock.sleeps) == 4:
        assert 0.5 <= clock.sleeps[0] <= 1.0 <= clock.sleeps[1] <= 2.0


def test_errors_and_cut_off_replies_inside_a_successful_response() -> None:
    def choice(**fields: Any) -> httpx.Response:
        return httpx.Response(200, json={"choices": [fields]})

    for reply, kind in (
        (choice(message={"content": "{"}, finish_reason="length"), "truncated"),
        (choice(message={"content": "{"}, finish_reason="content_filter"), "blocked"),
        (choice(error={"code": 400, "message": "no"}), "bad_request"),
    ):
        gateway, _clock = make(Fakes(openrouter=[reply]))
        with pytest.raises(LlmFailedError) as caught:
            tailor_resume(gateway, RESUME, JOB)
        assert caught.value.kind == kind
    gateway, _clock = make(Fakes(openrouter=[httpx.Response(200, json={"error": {"code": 429}})]))
    with pytest.raises(ProvidersUnavailableError):
        tailor_resume(gateway, RESUME, JOB)
    for body, kind in (
        ({"promptFeedback": {"blockReason": "SAFETY"}}, "blocked"),
        ({"candidates": [{"finishReason": "MAX_TOKENS"}]}, "truncated"),
        ({"candidates": [{"finishReason": "RECITATION"}]}, "blocked"),
    ):
        gateway, _clock = make(Fakes(gemini=[httpx.Response(200, json=body)]))
        with pytest.raises(LlmFailedError) as caught:
            tailor_resume(gateway, RESUME, JOB)
        assert caught.value.kind == kind


def test_all_providers_limited_then_skipped_until_they_recover() -> None:
    fakes = Fakes(gemini=[limited("300"), GOOD], groq=[limited("900"), GOOD])
    gateway, clock = make(fakes)
    with pytest.raises(ProvidersUnavailableError) as caught:
        tailor_resume(gateway, RESUME, JOB)
    assert caught.value.retry_after == 300
    with pytest.raises(ProvidersUnavailableError):
        tailor_resume(gateway, RESUME, JOB)
    assert fakes.order == ["gemini", "groq"]
    clock.now += 301
    assert tailor_resume(gateway, RESUME, JOB).provider == "gemini"


def test_deadline_stops_the_run() -> None:
    fakes = Fakes(gemini=[limited("8")], groq=[GOOD])
    gateway, _clock = make(fakes)
    with pytest.raises(ProvidersUnavailableError):
        tailor_resume(gateway, RESUME, JOB, deadline_seconds=0)
    assert fakes.order == []


def test_circuit_breaker_opens_and_allows_one_trial() -> None:
    clock = Clock()
    breaker = CircuitBreaker(clock=clock)
    for _ in range(3):
        assert breaker.allow()
        breaker.failure()
    assert not breaker.allow()
    assert breaker.seconds_until_allowed() == 60
    clock.now = 60
    assert breaker.allow()
    assert not breaker.allow()
    breaker.failure()
    assert not breaker.allow()
    clock.now = 120
    assert breaker.allow()
    breaker.success()
    assert breaker.allow() and breaker.allow()


def test_provider_configuration() -> None:
    def names(**fields: Any) -> list[str]:
        settings = LlmSettings(_env_file=None, **fields)
        return [provider.name for provider in build_providers(settings, httpx.Client())]

    keys = {"gemini_api_key": "a", "groq_api_key": "b", "llm_api_key": "c"}
    assert names(**keys) == ["gemini", "groq", "custom"]
    assert names(**keys, llm_providers="groq, gemini,groq") == ["groq", "gemini"]
    assert names(gemini_api_key=" ") == []
    with pytest.raises(ValueError, match="gemni"):
        names(**keys, llm_providers="gemni")
    empty = LlmGateway([])
    assert not empty.configured
    with pytest.raises(LlmNotConfiguredError):
        tailor_resume(empty, RESUME, JOB)


def test_strict_schema_requires_every_field_and_inlines_references() -> None:
    class Child(BaseModel):
        score: float = Field(default=0, ge=0, le=1)
        title: str | None = None

    class Parent(BaseModel):
        children: list[Child] = Field(default_factory=list, max_length=3)

    child = {
        "type": "object",
        "properties": {
            "score": {"type": "number"},
            "title": {"anyOf": [{"type": "string"}, {"type": "null"}]},
        },
        "required": ["score", "title"],
        "additionalProperties": False,
    }
    assert strict_schema(Parent) == {
        "type": "object",
        "properties": {"children": {"type": "array", "items": child}},
        "required": ["children"],
        "additionalProperties": False,
    }


def test_prompt_files() -> None:
    manifest = json.loads((prompts_dir() / "manifest.json").read_text(encoding="utf-8"))
    for task in manifest:
        assert load_prompt(task).version == manifest[task]
    prompt = Prompt("t", "v1", "s", "{{a}}-{{b}}")
    assert prompt.render_user({"a": "{{b}}", "b": "x"}) == "{{b}}-x"
    with pytest.raises(ValueError, match="do not match"):
        prompt.render_user({"a": "x"})


def test_invalid_gemini_key_is_an_auth_failure() -> None:
    error = {"error": {"code": 400, "details": [{"reason": "API_KEY_INVALID"}]}}
    transport = httpx.MockTransport(lambda _request: httpx.Response(400, json=error))
    provider = GeminiProvider("m", "wrong", httpx.Client(transport=transport))
    with pytest.raises(ProviderError) as caught:
        provider.complete(ChatRequest("", (), "task", {}, 0.0, 10), 1.0)
    assert caught.value.kind == "auth"


def test_large_schema_is_sent_as_an_instruction() -> None:
    sent: list[dict[str, Any]] = []

    def handle(request: httpx.Request) -> httpx.Response:
        sent.append(json.loads(request.content))
        return httpx.Response(200, json={"choices": [{"message": {"content": "{}"}}]})

    client = httpx.Client(transport=httpx.MockTransport(handle))
    provider = OpenAiCompatibleProvider(
        "openrouter", "m", "key", "https://openrouter.ai", client, max_schema_chars=20
    )
    provider.complete(ChatRequest("Rules", (), "task", {"type": "object"}, 0.0, 10), 1.0)
    large = {"type": "object", "description": "x" * 20}
    provider.complete(ChatRequest("Rules", (), "task", large, 0.0, 10), 1.0)
    assert "response_format" in sent[0] and sent[0]["messages"][0]["content"] == "Rules"
    assert "response_format" not in sent[1]
    assert json.dumps(large) in sent[1]["messages"][0]["content"]
