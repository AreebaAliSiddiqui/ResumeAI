"""The Quick Tailor task: rewrites a resume for a job without inventing facts."""

import re
from collections.abc import Callable, Iterable, Mapping

from pydantic import BaseModel, Field

from resumeai_llm.gateway import CallRecord, GatewayResult, LlmGateway
from resumeai_llm.languages import describe_language
from resumeai_llm.privacy import TOKEN_RE, header_length

TASK = "quick_tailor"


class TailoredResume(BaseModel):
    """Reply to the ``quick_tailor`` prompt."""

    resume_text: str = Field(description="The full tailored resume as plain text.")
    gaps: list[str] = Field(description="Job requirements that the resume does not show.")


def _check(output: TailoredResume, inputs: Mapping[str, str]) -> None:
    if not output.resume_text.strip():
        raise ValueError("resume_text is empty")
    # Losing the name, email address or phone number would make the resume useless.
    resume = inputs["resume"]
    needed = {
        match[0]
        for match in TOKEN_RE.finditer(resume[: header_length(resume)])
        if match[1] in ("PERSON", "EMAIL", "PHONE")
    }
    kept = {match[0] for match in TOKEN_RE.finditer(output.resume_text)}
    if missing := sorted(needed - kept):
        raise ValueError(f"resume_text must keep these contact details: {', '.join(missing)}")


def tailor_resume(
    gateway: LlmGateway,
    resume: str,
    job_description: str,
    *,
    language: str = "auto",
    known_names: Iterable[str] = (),
    deadline_seconds: float = 300.0,
    on_call: Callable[[CallRecord], None] | None = None,
) -> GatewayResult[TailoredResume]:
    """Tailor a resume. The output is plain text, with personal data restored."""
    result = gateway.run(
        TASK,
        {
            "language": describe_language(language),
            "resume": resume,
            "job_description": job_description,
        },
        TailoredResume,
        resume_input="resume",
        known_names=known_names,
        check=_check,
        deadline_seconds=deadline_seconds,
        on_call=on_call,
    )
    result.output.resume_text = to_plain_text(result.output.resume_text)
    result.output.gaps = list(
        dict.fromkeys(gap.strip() for gap in result.output.gaps if gap.strip())
    )
    return result


def to_plain_text(content: str) -> str:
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
