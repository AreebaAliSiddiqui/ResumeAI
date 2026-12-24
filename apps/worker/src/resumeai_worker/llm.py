"""Minimal OpenAI-compatible LLM gateway for Quick Tailor."""

import httpx

from resumeai_worker.settings import WorkerSettings


class TailorLlmError(Exception):
    """Raised when the LLM request times out, fails, or returns empty output."""


def tailor_resume_text(
    resume_text: str,
    job_description: str,
    settings: WorkerSettings,
    client: httpx.Client | None = None,
) -> str:
    """Tailor resume text to the target job description via LLM gateway."""
    if not settings.llm_api_key:
        if settings.environment == "local":
            return _local_fallback_tailor(resume_text, job_description)
        raise TailorLlmError("LLM API key is not configured.")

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
                    "without inventing facts, employers, metrics, or credentials."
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
        response.raise_for_status()
        data = response.json()
    except httpx.TimeoutException as exc:
        raise TailorLlmError("AI tailoring timed out. Please retry.") from exc
    except (httpx.HTTPError, ValueError) as exc:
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
    return content.strip()


def _local_fallback_tailor(resume_text: str, job_description: str) -> str:
    jd_preview = " ".join(job_description.strip().split())[:220]
    return (
        "TAILORED SUMMARY\n"
        f"Aligned for role focus: {jd_preview}\n\n"
        "EXPERIENCE & QUALIFICATIONS\n"
        f"{resume_text.strip()}"
    )
