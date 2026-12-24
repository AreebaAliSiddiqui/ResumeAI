"""Minimal OpenAI-compatible LLM gateway for Quick Tailor."""

import logging
import re
import time

import httpx

from resumeai_worker.settings import WorkerSettings

logger = logging.getLogger("resumeai_worker.llm")

MAX_RESUME_CHARS = 60_000
# Providers return these when they are briefly overloaded or rate limited.
TRANSIENT_STATUSES = frozenset({429, 500, 502, 503, 504})
RETRY_DELAYS_SECONDS = (2.0, 6.0)


class TailorLlmError(Exception):
    """Raised when the LLM request times out, fails, or returns empty output."""


def tailor_resume_text(
    resume_text: str,
    job_description: str,
    settings: WorkerSettings,
    client: httpx.Client | None = None,
) -> str:
    """Tailor resume text to the target job description via LLM gateway."""
    if len(resume_text) > MAX_RESUME_CHARS:
        raise TailorLlmError("This resume is too long to tailor. Please upload a shorter version.")
    if not settings.llm_api_key:
        if settings.environment == "local":
            return _local_fallback_tailor(resume_text, job_description)
        logger.error("LLM_API_KEY is not set; Quick Tailor cannot run")
        raise TailorLlmError("AI tailoring is temporarily unavailable. Please try again later.")

    endpoint = f"{settings.llm_api_base_url.rstrip('/')}/chat/completions"
    headers = {
        "Authorization": f"Bearer {settings.llm_api_key}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": settings.llm_model,
        "temperature": 0.3,
        "messages": [
            {
                "role": "system",
                "content": (
                    "You are Tailor, an expert resume editor. Rewrite and structure the "
                    "candidate's resume so it aligns clearly with the target job description "
                    "without inventing facts, employers, metrics, or credentials. Reply with the "
                    "resume only, as plain text without Markdown. Put section headings on their "
                    "own line in capital letters and start list items with '• '."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"Target Job Description:\n{job_description.strip()}\n\n"
                    f"Original Resume:\n{resume_text.strip()}"
                ),
            },
        ],
    }

    owns_client = client is None
    http = client if client is not None else httpx.Client(timeout=settings.llm_timeout_seconds)
    try:
        response = http.post(endpoint, headers=headers, json=payload)
        for delay in RETRY_DELAYS_SECONDS:
            if response.status_code not in TRANSIENT_STATUSES:
                break
            logger.warning("LLM returned %s; retrying in %ss", response.status_code, delay)
            time.sleep(delay)
            response = http.post(endpoint, headers=headers, json=payload)
        response.raise_for_status()
        data = response.json()
    except httpx.TimeoutException as exc:
        raise TailorLlmError("AI tailoring timed out. Please retry.") from exc
    except httpx.HTTPStatusError as exc:
        logger.warning("LLM request failed: %s", exc)
        if exc.response.status_code in TRANSIENT_STATUSES:
            raise TailorLlmError("The AI service is busy. Please retry in a minute.") from exc
        raise TailorLlmError("AI tailoring service failed. Please retry.") from exc
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("LLM request failed: %s", exc)
        raise TailorLlmError("AI tailoring service failed. Please retry.") from exc
    finally:
        if owns_client:
            http.close()

    choices = data.get("choices") if isinstance(data, dict) else None
    if not isinstance(choices, list) or not choices:
        raise TailorLlmError("AI returned an empty response. Please retry.")
    first = choices[0] if isinstance(choices[0], dict) else {}
    message = first.get("message") if isinstance(first, dict) else {}
    content = message.get("content") if isinstance(message, dict) else None
    if not isinstance(content, str) or not content.strip():
        raise TailorLlmError("AI returned an empty response. Please retry.")
    if first.get("finish_reason") == "length":
        raise TailorLlmError("The AI response was cut off. Please retry or shorten your resume.")
    return _to_plain_text(content)


def _to_plain_text(content: str) -> str:
    """Remove Markdown that some models add, so symbols do not end up in the resume."""
    lines: list[str] = []
    for raw in content.strip().splitlines():
        line = raw.strip()
        if line.startswith("```") or re.fullmatch(r"[-*_]{3,}", line):
            continue
        line = re.sub(r"\*\*(.+?)\*\*", r"\1", line)
        heading = re.fullmatch(r"#{1,6}\s+(.+)", line)
        if heading:
            line = heading[1].upper()
        lines.append(re.sub(r"^[-*]\s+", "• ", line))
    return "\n".join(lines).strip()


def _local_fallback_tailor(resume_text: str, job_description: str) -> str:
    jd_preview = " ".join(job_description.strip().split())[:220]
    return (
        "LOCAL PREVIEW, NOT TAILORED\n"
        "No AI was used, because LLM_API_KEY is not set for the worker. "
        f"Target role: {jd_preview}\n\n"
        "ORIGINAL RESUME\n"
        f"{resume_text.strip()}"
    )
