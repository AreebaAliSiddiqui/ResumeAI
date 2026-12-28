"""The only way to call an LLM: redacts, sends, validates, fails over, and restores."""

import json
import logging
import random
import re
import time
from collections.abc import Callable, Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import Generic, TypeVar

import httpx
from pydantic import BaseModel, ValidationError

from resumeai_llm.breaker import CircuitBreaker
from resumeai_llm.errors import (
    TEMPORARY,
    FailureKind,
    LlmFailedError,
    LlmNotConfiguredError,
    ProviderError,
    ProvidersUnavailableError,
)
from resumeai_llm.privacy import PrivacyShield
from resumeai_llm.prompts import load_prompt
from resumeai_llm.providers import ChatRequest, Message, Provider, build_providers
from resumeai_llm.schema import strict_schema
from resumeai_llm.settings import LlmSettings

logger = logging.getLogger("resumeai_llm.gateway")

OutputT = TypeVar("OutputT", bound=BaseModel)
# Receives the reply and the inputs, both still redacted. A ValueError asks the model to repair it.
Check = Callable[[OutputT, Mapping[str, str]], None]

MAX_RETRIES = 2
MAX_REPAIRS = 2
BACKOFF_SECONDS = 1.0
# A provider that asks for a longer wait is skipped instead.
MAX_WAIT_SECONDS = 10.0
DEFAULT_RETRY_AFTER_SECONDS = 60.0
MAX_OUTPUT_TOKENS = 16_000


@dataclass(frozen=True)
class CallRecord:
    """Metadata of one request, without any of its content."""

    task: str
    prompt_version: str
    provider: str
    model: str
    status: str
    latency_ms: int
    input_tokens: int | None
    output_tokens: int | None


@dataclass(frozen=True)
class GatewayResult(Generic[OutputT]):  # noqa: UP046 - OutputT is shared with Check
    output: OutputT
    provider: str
    model: str
    prompt_version: str
    # How many values of each kind were hidden, and the text that was sent instead.
    redactions: dict[str, int]
    sent_text: str
    calls: list[CallRecord] = field(default_factory=list)


class LlmGateway:
    """Create one per process, because the circuit breakers remember failures between runs."""

    def __init__(
        self,
        providers: Sequence[Provider],
        *,
        timeout: float = 60.0,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
        on_call: Callable[[CallRecord], None] | None = None,
    ) -> None:
        self._providers = list(providers)
        self._breakers = {p.name: CircuitBreaker(clock=clock) for p in self._providers}
        self._timeout = timeout
        self._sleep = sleep
        self._clock = clock
        self._on_call = on_call

    @classmethod
    def from_settings(cls, settings: LlmSettings) -> "LlmGateway":
        return cls(build_providers(settings, httpx.Client()), timeout=settings.llm_timeout_seconds)

    @property
    def configured(self) -> bool:
        return bool(self._providers)

    def run(
        self,
        task: str,
        inputs: Mapping[str, str],
        output_model: type[OutputT],
        *,
        resume_input: str | None = None,
        known_names: Iterable[str] = (),
        check: Check[OutputT] | None = None,
        omit_fields: Collection[str] = (),
        temperature: float = 0.2,
        deadline_seconds: float = 300.0,
        on_call: Callable[[CallRecord], None] | None = None,
    ) -> GatewayResult[OutputT]:
        """Run a prompt and return its validated output, with personal data restored."""
        if not self._providers:
            raise LlmNotConfiguredError("No LLM provider is configured")
        deadline = self._clock() + deadline_seconds
        prompt = load_prompt(task)
        shield = PrivacyShield(known_names)
        redacted = shield.redact(inputs, resume=resume_input)
        sent_text = prompt.render_user(redacted)
        shield.check_clean(sent_text)
        request = ChatRequest(
            system=prompt.system,
            messages=(Message("user", sent_text),),
            schema_name=task,
            schema=strict_schema(output_model, omit_fields),
            temperature=temperature,
            # About four characters per token, with room for the JSON and for reasoning.
            max_output_tokens=min(MAX_OUTPUT_TOKENS, 4_000 + len(sent_text) // 2),
        )

        def validate(text: str) -> OutputT:
            output = output_model.model_validate_json(_strip_fence(text))
            if unknown := shield.unknown_tokens(output.model_dump_json()):
                raise ValueError(f"These placeholders do not exist: {', '.join(unknown)}")
            if check is not None:
                check(output, redacted)
            return output

        calls: list[CallRecord] = []

        def record(call: CallRecord) -> None:
            calls.append(call)
            logger.info(
                "LLM call %s/%s %s/%s: %s in %d ms (%s in, %s out)",
                call.task,
                call.prompt_version,
                call.provider,
                call.model,
                call.status,
                call.latency_ms,
                call.input_tokens,
                call.output_tokens,
            )
            for listener in (self._on_call, on_call):
                if listener is not None:
                    listener(call)

        failures: list[FailureKind] = []
        waits: list[float] = []
        for provider in self._providers:
            breaker = self._breakers[provider.name]
            if self._clock() >= deadline:
                failures.append("timeout")
                break
            if not breaker.allow():
                failures.append("rate_limited")
                waits.append(breaker.seconds_until_allowed())
                continue
            try:
                output = self._run_provider(
                    provider, breaker, request, validate, record, prompt.version, deadline
                )
            except ProviderError as exc:
                logger.warning("LLM provider %s failed: %s", provider.name, exc)
                failures.append(exc.kind)
                if exc.kind in TEMPORARY:
                    waits.append(breaker.seconds_until_allowed())
                continue
            restored = output_model.model_validate(shield.restore(output.model_dump()))
            return GatewayResult(
                output=restored,
                provider=provider.name,
                model=provider.model,
                prompt_version=prompt.version,
                redactions=shield.summary,
                sent_text=sent_text,
                calls=calls,
            )
        if TEMPORARY & set(failures):
            raise ProvidersUnavailableError(
                max(min(waits, default=0.0), DEFAULT_RETRY_AFTER_SECONDS)
            )
        raise LlmFailedError(failures[-1])

    def _run_provider(
        self,
        provider: Provider,
        breaker: CircuitBreaker,
        request: ChatRequest,
        validate: Callable[[str], OutputT],
        record: Callable[[CallRecord], None],
        prompt_version: str,
        deadline: float,
    ) -> OutputT:
        retries = repairs = 0
        original = request
        while True:
            remaining = deadline - self._clock()
            if remaining <= 0:
                raise ProviderError("timeout", "deadline reached")
            started = self._clock()
            status: str = "ok"
            completion = None
            problem = ""
            failure: ProviderError | None = None
            output: OutputT | None = None
            try:
                completion = provider.complete(request, min(self._timeout, remaining))
                output = validate(completion.text)
            except ProviderError as exc:
                failure, status = exc, exc.kind
            except ValueError as exc:
                problem, status = _describe(exc), "invalid_output"
            record(
                CallRecord(
                    task=request.schema_name,
                    prompt_version=prompt_version,
                    provider=provider.name,
                    model=provider.model,
                    status=status,
                    latency_ms=round((self._clock() - started) * 1000),
                    input_tokens=completion.input_tokens if completion else None,
                    output_tokens=completion.output_tokens if completion else None,
                )
            )
            if failure is None:
                breaker.success()
                if output is not None:
                    return output
                repairs += 1
                if repairs > MAX_REPAIRS or completion is None:
                    raise ProviderError("invalid_output")
                # Only the latest attempt is kept, so that the request does not keep growing.
                request = ChatRequest(
                    **{
                        **original.__dict__,
                        "messages": (
                            *original.messages,
                            Message("assistant", completion.text),
                            Message(
                                "user",
                                f"That reply was not valid: {problem}\n"
                                "Reply again with the complete, corrected JSON only.",
                            ),
                        ),
                    }
                )
                continue

            if failure.kind not in TEMPORARY:
                breaker.success()
                if failure.kind == "empty" and retries < MAX_RETRIES:
                    retries += 1
                    continue
                raise failure
            delay = failure.retry_after
            if delay is None:
                # Half to full of the exponential delay, so that clients do not retry in step.
                delay = BACKOFF_SECONDS * 2**retries * random.uniform(0.5, 1.0)
            retries += 1
            # Another provider is quicker than waiting out a second timeout.
            give_up = (
                failure.kind == "timeout"
                or retries > MAX_RETRIES
                or delay > MAX_WAIT_SECONDS
                or self._clock() + delay >= deadline
            )
            if give_up:
                breaker.failure(failure.retry_after)
                raise failure
            self._sleep(delay)


def _strip_fence(text: str) -> str:
    match = re.fullmatch(r"\s*```(?:json)?\s*(.*?)\s*```\s*", text, re.DOTALL)
    return match[1] if match else text


def _describe(error: ValueError) -> str:
    """Explain a validation error to the model."""
    if isinstance(error, ValidationError):
        problems = [
            {"field": ".".join(map(str, item["loc"])), "problem": item["msg"]}
            for item in error.errors(include_url=False, include_input=False)[:10]
        ]
        return json.dumps(problems)
    return str(error)
