"""Quick Tailor's use of the shared LLM gateway."""

import logging
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from typing import Any

from resumeai_llm.errors import LlmFailedError, LlmNotConfiguredError, PrivacyError
from resumeai_llm.gateway import CallRecord, LlmGateway
from resumeai_llm.quick_tailor import tailor_resume

from resumeai_worker.extract import strip_control_chars
from resumeai_worker.settings import WorkerSettings

logger = logging.getLogger("resumeai_worker.llm")

MAX_RESUME_CHARS = 60_000
# Well under the time after which another worker takes over a job.
DEADLINE_SECONDS = 300.0


class TailorLlmError(Exception):
    """Tailoring failed for good. The message is shown to the user."""


@dataclass(frozen=True)
class TailoredText:
    text: str
    gaps: list[str] = field(default_factory=list)
    # What was hidden and what was sent instead. None when no AI was used.
    privacy: dict[str, Any] | None = None


def tailor_resume_text(
    resume_text: str,
    job_description: str,
    settings: WorkerSettings,
    gateway: LlmGateway,
    *,
    language: str = "auto",
    known_names: Iterable[str] = (),
    on_call: Callable[[CallRecord], None] | None = None,
) -> TailoredText:
    """Tailor resume text to a job description.

    Raises ProvidersUnavailableError when the job should be tried again later.
    """
    if len(resume_text) > MAX_RESUME_CHARS:
        raise TailorLlmError("This resume is too long to tailor. Please upload a shorter version.")
    if not gateway.configured and settings.environment == "local":
        return _local_preview(resume_text, job_description)
    try:
        result = tailor_resume(
            gateway,
            resume_text,
            job_description,
            language=language,
            known_names=known_names,
            deadline_seconds=DEADLINE_SECONDS,
            on_call=on_call,
        )
    except LlmNotConfiguredError as exc:
        logger.error("No LLM provider has an API key; Quick Tailor cannot run")
        raise TailorLlmError(
            "AI tailoring is temporarily unavailable. Please try again later."
        ) from exc
    except PrivacyError as exc:
        logger.error("Quick Tailor sent nothing: %s", exc)
        raise TailorLlmError(
            "We could not hide your personal details safely, so nothing was sent to the AI."
        ) from exc
    except LlmFailedError as exc:
        if exc.kind == "truncated":
            message = "The AI response was cut off. Please retry or shorten your resume."
        else:
            message = "The AI did not return a usable resume. Please retry."
        raise TailorLlmError(message) from exc
    return TailoredText(
        text=result.output.resume_text,
        gaps=result.output.gaps,
        privacy={
            "redactions": result.redactions,
            "provider": result.provider,
            "model": result.model,
            # PostgreSQL cannot store NUL characters in JSON.
            "sent_text": strip_control_chars(result.sent_text),
        },
    )


def _local_preview(resume_text: str, job_description: str) -> TailoredText:
    jd_preview = " ".join(job_description.strip().split())[:220]
    return TailoredText(
        "LOCAL PREVIEW, NOT TAILORED\n"
        "No AI was used, because the worker has no LLM API key. "
        f"Target role: {jd_preview}\n\n"
        "ORIGINAL RESUME\n"
        f"{resume_text.strip()}"
    )
