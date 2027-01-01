"""Cover letters and recruiter messages. Truth Guard has to pass them before they are used."""

import hashlib
import json
import uuid
from datetime import UTC, datetime
from typing import TYPE_CHECKING

from fastapi import HTTPException, status
from resumeai_llm.letters import (
    CHARACTER_LIMITS,
    SUBJECT_LIMIT,
    LetterEvidence,
    check_letter,
    count_characters,
    find_rule_flags,
    write_letter,
)
from resumeai_llm.truth_guard import SourceEvidence, TruthFlag
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from resumeai_api.models.job_posting import JobPosting
from resumeai_api.models.letter import Letter
from resumeai_api.models.resume import Resume
from resumeai_api.models.tailor_run import TailorRun
from resumeai_api.models.user import User
from resumeai_api.rendering.render import render_html, render_text
from resumeai_api.rendering.view import ResumeView, build_letter_view, plain_inline
from resumeai_api.schemas.ai import PrivacyReport
from resumeai_api.schemas.job_posting import JobRequirementItem
from resumeai_api.schemas.letter import (
    JobLettersResponse,
    LetterExportRequest,
    LetterResponse,
    LetterResume,
    UpdateLetterRequest,
    WriteLetterRequest,
    WriteLetterResponse,
)
from resumeai_api.schemas.tailor_run import TruthFlagSchema
from resumeai_api.services.ai_usage import charged_ai_run
from resumeai_api.services.facts import get_owned_job, require_gateway
from resumeai_api.services.resume_exports import (
    PreviewResponse,
    ResumeExportResponse,
    discard_exports,
    get_export_job,
    get_owned_resume,
    load_design,
    queue_export,
    to_export_response,
)
from resumeai_api.services.storage import StorageService

if TYPE_CHECKING:
    from resumeai_llm.gateway import LlmGateway

# Raise it when the rules or the prompt of the check change, so that old verdicts expire.
CHECK_VERSION = 1
MAX_JOB_CHARS = 8_000
MAX_LISTED_RESUMES = 100


def _letter_prefix(
    user_id: uuid.UUID, job_id: uuid.UUID, letter_id: uuid.UUID | None = None
) -> str:
    # Account deletion removes everything under "outputs/<user id>/".
    base = f"outputs/{user_id}/letters/{job_id}/"
    return f"{base}{letter_id}/" if letter_id else base


def discard_letter_files(session: Session, user_id: uuid.UUID, job_id: uuid.UUID) -> None:
    """Drop the exports of every letter for a job. The caller commits."""
    discard_exports(session, user_id, _letter_prefix(user_id, job_id))


def build_evidence(view: ResumeView, job: JobPosting) -> LetterEvidence:
    """Everything the resume shows. The job only adds names to look for, never evidence."""
    texts: list[str] = [view["name"], view["headline"]]
    dates: list[str] = []
    for section in view["sections"]:
        texts += section["paragraphs"]
        texts += [f"{line['label']}: {line['text']}" for line in section["lines"]]
        for entry in section["entries"]:
            texts += [entry["title"], entry["subtitle"], *entry["paragraphs"], *entry["bullets"]]
            dates.append(entry["dates"])
    requirements = [JobRequirementItem.model_validate(item) for item in job.requirements or []]
    # Names such as "Terraform". Plain words would flag ordinary sentences.
    names = [k for r in requirements for k in r.keywords if any(c.isupper() for c in k)]
    return LetterEvidence(
        resume_text=render_text(view).strip(),
        rules=SourceEvidence(
            source_texts=tuple(text for text in texts if text),
            start_date="\n".join(date for date in dates if date),
            job_terms=tuple(names),
        ),
        job_title=job.title,
        company=job.company or "",
    )


def _plain_body(kind: str, body: str) -> str:
    if kind != "cover_letter":
        return body.strip()
    lines = (plain_inline(line) for line in body.splitlines())
    return "\n".join(line for line in lines if line)


def _hash(letter: Letter, evidence: LetterEvidence) -> str:
    """Covers the text and what it was checked against, so that no change goes unnoticed."""
    parts: list[object] = [
        CHECK_VERSION,
        letter.subject,
        _plain_body(letter.kind, letter.body),
        evidence.resume_text,
        evidence.target,
        evidence.rules.job_terms,
    ]
    if letter.language != "en":
        parts.append(letter.language)
    return hashlib.sha256(json.dumps(parts).encode()).hexdigest()


def _limit(kind: str) -> int | None:
    return CHARACTER_LIMITS[kind] if kind in ("linkedin", "email") else None  # type: ignore[index]


def _find_resume(session: Session, letter: Letter) -> Resume | None:
    if letter.resume_id is None:
        return None
    return session.scalar(
        select(Resume).where(
            Resume.id == letter.resume_id,
            Resume.user_id == letter.user_id,
            Resume.deleted_at.is_(None),
        )
    )


def _to_response(session: Session, letter: Letter, job: JobPosting) -> LetterResponse:
    resume = _find_resume(session, letter)
    current = False
    if resume is not None:
        _, view, _ = load_design(session, resume)
        current = letter.check_hash == _hash(letter, build_evidence(view, job))
    return LetterResponse.model_validate(
        {
            "id": letter.id,
            "kind": letter.kind,
            "resume_id": resume.id if resume else None,
            "tone": letter.tone,
            "length": letter.length,
            "language": letter.language,
            "subject": letter.subject,
            "body": letter.body,
            "status": letter.check_status if current else "unverified",
            "flags": [TruthFlagSchema.model_validate(f) for f in letter.check_flags]
            if current
            else [],
            "character_limit": _limit(letter.kind),
            "updated_at": letter.updated_at,
        }
    )


def _find_letter(session: Session, job_id: uuid.UUID, kind: str) -> Letter | None:
    return session.scalar(
        select(Letter).where(Letter.job_posting_id == job_id, Letter.kind == kind)
    )


def _get_letter(
    session: Session, user_id: uuid.UUID, letter_id: uuid.UUID
) -> tuple[Letter, JobPosting]:
    letter = session.scalar(select(Letter).where(Letter.id == letter_id, Letter.user_id == user_id))
    if letter is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Letter not found.")
    return letter, get_owned_job(session, user_id, letter.job_posting_id)


def list_letters(session: Session, user_id: uuid.UUID, job_id: uuid.UUID) -> JobLettersResponse:
    job = get_owned_job(session, user_id, job_id)
    letters = session.scalars(select(Letter).where(Letter.job_posting_id == job_id))
    tailored = set(
        session.scalars(
            select(TailorRun.saved_resume_id).where(
                TailorRun.user_id == user_id,
                TailorRun.job_posting_id == job_id,
                TailorRun.saved_resume_id.is_not(None),
            )
        )
    )
    resumes = session.execute(
        select(Resume.id, Resume.title)
        .where(Resume.user_id == user_id, Resume.deleted_at.is_(None))
        .order_by(Resume.id.in_(tailored).desc(), Resume.updated_at.desc())
        .limit(MAX_LISTED_RESUMES)
    )
    return JobLettersResponse(
        job_posting_id=job.id,
        job_title=job.title,
        job_company=job.company,
        letters=[_to_response(session, letter, job) for letter in letters],
        resumes=[
            LetterResume(id=resume_id, title=title, tailored=resume_id in tailored)
            for resume_id, title in resumes
        ],
        subject_limit=SUBJECT_LIMIT,
    )


def _describe_job(job: JobPosting) -> str:
    requirements = [JobRequirementItem.model_validate(item) for item in job.requirements or []]
    lines = [f"- {item.text}" for item in requirements]
    return "\n".join(["Requirements:", *lines, "", "Description:", job.description])[:MAX_JOB_CHARS]


def _store_check(
    letter: Letter, verdict: str, flags: list[TruthFlag], evidence: LetterEvidence
) -> None:
    letter.check_status = verdict
    letter.check_flags = [flag.to_dict() for flag in flags]
    letter.check_hash = _hash(letter, evidence)


def write_job_letter(
    session: Session,
    user: User,
    job_id: uuid.UUID,
    payload: WriteLetterRequest,
    gateway: "LlmGateway | None",
    ai_daily_limit: int,
) -> WriteLetterResponse:
    """Write and save a letter. A blocked one is saved as well, so that the user can correct it."""
    user_id, user_name = user.id, user.name
    job = get_owned_job(session, user_id, job_id)
    resume = get_owned_resume(session, user_id, payload.resume_id)
    _, view, _ = load_design(session, resume)
    if not view["sections"]:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="This resume is empty. Add your experience first, so the letter has a source.",
        )
    evidence, details = build_evidence(view, job), _describe_job(job)
    names = [name for name in (view["name"], user_name) if name]
    llm = require_gateway(gateway)
    with charged_ai_run(
        session, user_id, ai_daily_limit, "The AI service could not write this."
    ) as run:
        result = write_letter(
            llm,
            payload.kind,
            evidence,
            job_details=details,
            tone=payload.tone,
            length=payload.length,
            language=payload.language,
            sender=view["name"] or user_name or "",
            known_names=names,
            on_call=run.calls.append,
        )
        run.refund = result.status == "unverified"

    # The job or the resume may have been deleted during the slow calls.
    job = get_owned_job(session, user_id, job_id)
    get_owned_resume(session, user_id, payload.resume_id)

    def save() -> Letter:
        letter = _find_letter(session, job_id, payload.kind)
        if letter is None:
            letter = Letter(user_id=user_id, job_posting_id=job_id, kind=payload.kind)
            session.add(letter)
        letter.resume_id = payload.resume_id
        letter.tone, letter.length = payload.tone, payload.length
        letter.language = payload.language
        letter.subject, letter.body = result.subject, result.body
        letter.updated_at = datetime.now(UTC)
        _store_check(letter, result.status, result.flags, evidence)
        session.commit()
        return letter

    try:
        letter = save()
    except IntegrityError:
        # Another tab has just created the same letter.
        session.rollback()
        letter = save()
    generation = result.generation
    return WriteLetterResponse(
        letter=_to_response(session, letter, job),
        privacy=PrivacyReport(
            redactions=generation.redactions,
            provider=generation.provider,
            model=generation.model,
            sent_text=generation.sent_text,
        ),
    )


def _require_limits(kind: str, subject: str, body: str) -> None:
    limit = _limit(kind)
    if limit is not None and count_characters(body) > limit:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"This message may have at most {limit} characters.",
        )
    if count_characters(subject) > SUBJECT_LIMIT:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"The subject may have at most {SUBJECT_LIMIT} characters.",
        )


def update_letter(
    session: Session, user_id: uuid.UUID, letter_id: uuid.UUID, payload: UpdateLetterRequest
) -> LetterResponse:
    """Save an edit. A changed text is unverified until it is checked again."""
    letter, job = _get_letter(session, user_id, letter_id)
    subject = " ".join(payload.subject.split()) if letter.kind == "email" else ""
    body = payload.body.strip()
    if not _plain_body(letter.kind, body):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Write something before you save."
        )
    _require_limits(letter.kind, subject, body)
    letter.subject, letter.body = subject, body
    session.commit()
    return _to_response(session, letter, job)


def _load_evidence(
    session: Session, letter: Letter, job: JobPosting
) -> tuple[Resume, str, LetterEvidence]:
    """The resume, the name on it, which Privacy Shield has to hide, and the evidence."""
    resume = _find_resume(session, letter)
    if resume is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="The resume behind this was deleted. Choose another one and write it again.",
        )
    _, view, _ = load_design(session, resume)
    return resume, view["name"], build_evidence(view, job)


def check_saved_letter(
    session: Session,
    user: User,
    letter_id: uuid.UUID,
    gateway: "LlmGateway | None",
    ai_daily_limit: int,
) -> LetterResponse:
    """Check an edited letter. Only costs an AI run when the rules alone find nothing."""
    user_id, user_name = user.id, user.name
    letter, job = _get_letter(session, user_id, letter_id)
    response = _to_response(session, letter, job)
    if response.status != "unverified":
        return response
    _, resume_name, evidence = _load_evidence(session, letter, job)
    subject, body = letter.subject, _plain_body(letter.kind, letter.body)
    checked_hash = _hash(letter, evidence)
    verdict: str = "blocked"
    flags = find_rule_flags(body, evidence, subject, letter.language)
    if not flags:
        llm = require_gateway(gateway)
        with charged_ai_run(
            session, user_id, ai_daily_limit, "The AI service could not check this."
        ) as run:
            verdict, flags = check_letter(
                llm,
                body,
                evidence,
                subject=subject,
                language=letter.language,
                known_names=[name for name in (resume_name, user_name) if name],
                on_call=run.calls.append,
            )
            run.refund = verdict == "unverified"
        letter, job = _get_letter(session, user_id, letter_id)
    letter.check_status = verdict
    letter.check_flags = [flag.to_dict() for flag in flags]
    # Of what was checked. An edit made in the meantime does not match it.
    letter.check_hash = checked_hash
    session.commit()
    return _to_response(session, letter, job)


def delete_letter(session: Session, user_id: uuid.UUID, letter_id: uuid.UUID) -> None:
    letter, job = _get_letter(session, user_id, letter_id)
    discard_exports(session, user_id, _letter_prefix(user_id, job.id, letter.id))
    session.delete(letter)
    session.commit()


def _get_cover_letter(
    session: Session, user_id: uuid.UUID, letter_id: uuid.UUID
) -> tuple[Letter, JobPosting]:
    letter, job = _get_letter(session, user_id, letter_id)
    if letter.kind != "cover_letter":
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Messages can only be copied."
        )
    return letter, job


def preview_letter(session: Session, user_id: uuid.UUID, letter_id: uuid.UUID) -> PreviewResponse:
    """The saved letter in the design of its resume."""
    letter, job = _get_cover_letter(session, user_id, letter_id)
    resume, _, _ = _load_evidence(session, letter, job)
    _, view, style = load_design(session, resume)
    letter_view = build_letter_view(view, letter.body, letter.language)
    html = render_html(letter_view, style, embed_fonts=False)
    return PreviewResponse(
        pages={style.template: html},
        page_width_mm=style.page_width_mm,
        page_height_mm=style.page_height_mm,
        margin_mm=style.margin_mm,
    )


def _export_title(job: JobPosting) -> str:
    return " - ".join(part for part in ("Cover letter", job.title, job.company) if part)


def export_letter(
    session: Session,
    user_id: uuid.UUID,
    letter_id: uuid.UUID,
    payload: LetterExportRequest,
    storage: StorageService,
) -> ResumeExportResponse:
    letter, job = _get_cover_letter(session, user_id, letter_id)
    resume, _, _ = _load_evidence(session, letter, job)
    if _to_response(session, letter, job).status != "passed":
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Truth Guard has to pass this letter before it can be exported.",
        )
    _, view, style = load_design(session, resume)
    return queue_export(
        session,
        user_id,
        {"letter_id": str(letter_id)},
        build_letter_view(view, letter.body, letter.language),
        style,
        payload.format,
        prefix=_letter_prefix(user_id, job.id, letter.id),
        title=_export_title(job),
        storage=storage,
    )


def get_letter_export(
    session: Session,
    user_id: uuid.UUID,
    letter_id: uuid.UUID,
    export_id: uuid.UUID,
    storage: StorageService | None,
) -> ResumeExportResponse:
    _, job = _get_cover_letter(session, user_id, letter_id)
    export = get_export_job(session, user_id, {"letter_id": str(letter_id)}, export_id)
    return to_export_response(export, _export_title(job), storage)
