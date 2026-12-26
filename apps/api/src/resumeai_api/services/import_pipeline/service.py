"""Orchestrator for multi-format resume import."""

from pathlib import Path
from typing import TYPE_CHECKING

from sqlalchemy.orm import Session

from resumeai_api.core.config import Settings
from resumeai_api.models.user import User
from resumeai_api.schemas.resume import (
    CreateResumeRequest,
    ResumeImportResponse,
    ResumeSourceType,
)
from resumeai_api.services.ai_usage import add_llm_calls, refund_ai_run, reserve_ai_run
from resumeai_api.services.import_pipeline.errors import ResumeImportError
from resumeai_api.services.import_pipeline.parsers import (
    parse_docx,
    parse_linkedin_zip,
    parse_pasted_text,
    parse_scanned_pdf,
    parse_text_pdf,
)
from resumeai_api.services.import_pipeline.structurer import (
    MAX_LLM_CHARS,
    StructuringResult,
    structure_from_linkedin,
    structure_from_text,
    structure_with_llm,
)
from resumeai_api.services.resumes import create_resume

if TYPE_CHECKING:
    from resumeai_llm.gateway import CallRecord, LlmGateway

MAX_TITLE_CHARS = 255
SUPPORTED_EXTENSIONS = frozenset({".pdf", ".docx", ".zip", ".txt"})


def _detect_kind(filename: str, content_type: str | None) -> str:
    ext = Path(filename or "").suffix.lower()
    ct = (content_type or "").lower()
    if ext == ".pdf" or ct == "application/pdf":
        return "pdf"
    if ext == ".docx" or "wordprocessingml" in ct:
        return "docx"
    if ext == ".zip" or "zip" in ct:
        return "linkedin_zip"
    if ext == ".txt" or ct == "text/plain":
        return "text"
    raise ResumeImportError(
        f"Unsupported file type '{ext or ct or 'unknown'}'. "
        "Please upload a PDF, DOCX, LinkedIn export ZIP, or paste plain text.",
        code="unsupported_file_type",
        status_code=415,
    )


def _suggest_title(name: str, filename: str | None) -> str:
    if name.strip():
        return f"{name.strip()} — Resume"
    if filename:
        stem = Path(filename).stem.replace("_", " ").replace("-", " ").strip()
        if stem:
            return stem[:200]
    return "Imported Resume"


def _resolve_title(title: str | None, name: str, filename: str | None) -> str:
    resolved = (title or "").strip() or _suggest_title(name, filename)
    return resolved[:MAX_TITLE_CHARS].strip()


def _refine_with_llm(
    text: str,
    parsed: StructuringResult,
    *,
    gateway: "LlmGateway | None",
    settings: Settings,
    session: Session | None,
    user: User | None,
) -> StructuringResult:
    """Improve the parser's result with an LLM, if one is set up and the user has runs left."""
    if gateway is None or session is None or user is None:
        return parsed
    warnings = list(parsed.warnings or [])
    if len(text) > MAX_LLM_CHARS:
        parsed.warnings = [*warnings, "This resume is too long for AI import, so none was used."]
        return parsed
    day = reserve_ai_run(session, user.id, settings.ai_daily_run_limit)
    # Also ends the transaction, so no database connection is held during the LLM calls.
    session.commit()
    if day is None:
        parsed.warnings = [
            *warnings,
            "You have used all AI runs for today, so this resume was imported without AI.",
        ]
        return parsed
    calls: list[CallRecord] = []
    result = structure_with_llm(
        text, gateway, fallback=parsed, known_names=[user.name], on_call=calls.append
    )
    add_llm_calls(session, user.id, calls)
    if not result.used_llm:
        refund_ai_run(session, user.id, day)
    session.commit()
    return result


def import_resume_file(
    *,
    raw_bytes: bytes,
    filename: str,
    content_type: str | None,
    settings: Settings,
    session: Session | None = None,
    user: User | None = None,
    gateway: "LlmGateway | None" = None,
    title: str | None = None,
    create_draft: bool = True,
    use_llm: bool = True,
) -> ResumeImportResponse:
    """Parse an uploaded resume file (PDF, scanned PDF, DOCX, LinkedIn ZIP, TXT)."""
    if len(raw_bytes) > settings.max_upload_bytes:
        raise ResumeImportError(
            "File exceeds the maximum allowed upload size.",
            code="file_too_large",
            status_code=413,
        )

    kind = _detect_kind(filename, content_type)
    warnings: list[str] = []
    source_type: ResumeSourceType

    if kind == "pdf":
        source_text, warnings = parse_text_pdf(raw_bytes)
        source_type = "pdf_text"
        if len(source_text.strip()) < 20:
            ocr_text, ocr_warnings = parse_scanned_pdf(raw_bytes)
            source_text = ocr_text
            warnings.extend(ocr_warnings)
            source_type = "pdf_scanned"
        structured = structure_from_text(source_text)
    elif kind == "docx":
        source_text, warnings = parse_docx(raw_bytes)
        source_type = "docx"
        structured = structure_from_text(source_text)
    elif kind == "linkedin_zip":
        li_data, source_text, warnings = parse_linkedin_zip(raw_bytes)
        source_type = "linkedin_zip"
        structured = structure_from_linkedin(li_data)
    else:
        source_text, warnings = parse_pasted_text(raw_bytes.decode("utf-8", errors="replace"))
        source_type = "text"
        structured = structure_from_text(source_text)

    if use_llm and source_type != "linkedin_zip":
        structured = _refine_with_llm(
            source_text,
            structured,
            gateway=gateway,
            settings=settings,
            session=session,
            user=user,
        )
    if structured.warnings:
        warnings.extend(structured.warnings)

    suggested_title = _resolve_title(title, structured.document.basics.name, filename)

    draft = None
    if create_draft and session is not None and user is not None:
        draft = create_resume(
            session,
            user.id,
            CreateResumeRequest(
                title=suggested_title,
                content=structured.document,
                source_text=source_text,
                source_type=source_type,
                confidence=structured.confidence,
                change_summary=f"Imported from {source_type}",
            ),
        )

    return ResumeImportResponse(
        suggested_title=suggested_title,
        source_type=source_type,
        source_text=source_text,
        content=structured.document,
        confidence=structured.confidence,
        low_confidence_fields=structured.low_confidence_fields,
        warnings=warnings,
        used_llm=structured.used_llm,
        privacy=structured.privacy,
        resume=draft,
    )


def import_resume_text(
    *,
    text: str,
    settings: Settings,
    session: Session | None = None,
    user: User | None = None,
    gateway: "LlmGateway | None" = None,
    title: str | None = None,
    create_draft: bool = True,
    use_llm: bool = True,
) -> ResumeImportResponse:
    """Parse pasted plain text into a structured resume."""
    source_text, warnings = parse_pasted_text(text)
    structured = structure_from_text(source_text)
    if use_llm:
        structured = _refine_with_llm(
            source_text,
            structured,
            gateway=gateway,
            settings=settings,
            session=session,
            user=user,
        )
    if structured.warnings:
        warnings.extend(structured.warnings)

    suggested_title = _resolve_title(title, structured.document.basics.name, None)

    draft = None
    if create_draft and session is not None and user is not None:
        draft = create_resume(
            session,
            user.id,
            CreateResumeRequest(
                title=suggested_title,
                content=structured.document,
                source_text=source_text,
                source_type="text",
                confidence=structured.confidence,
                change_summary="Imported from pasted text",
            ),
        )

    return ResumeImportResponse(
        suggested_title=suggested_title,
        source_type="text",
        source_text=source_text,
        content=structured.document,
        confidence=structured.confidence,
        low_confidence_fields=structured.low_confidence_fields,
        warnings=warnings,
        used_llm=structured.used_llm,
        privacy=structured.privacy,
        resume=draft,
    )
