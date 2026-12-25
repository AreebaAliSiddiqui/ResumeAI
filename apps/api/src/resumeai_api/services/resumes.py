"""CRUD service for structured resumes, immutable versions, and optimistic locking."""

import uuid

from fastapi import HTTPException, status
from fastapi.responses import JSONResponse
from sqlalchemy import CursorResult, and_, select, update
from sqlalchemy.orm import Session

from resumeai_api.models.resume import Resume, ResumeVersion
from resumeai_api.models.template import Template
from resumeai_api.schemas.resume import (
    CreateResumeRequest,
    ResumeConflictResponse,
    ResumeDocument,
    ResumeResponse,
    ResumeSummaryResponse,
    ResumeVersionResponse,
    ResumeVersionSummaryResponse,
    TemplateResponse,
    UpdateResumeRequest,
)
from resumeai_api.services.resume_exports import discard_exports


def _to_resume_response(row: Resume) -> ResumeResponse:
    return ResumeResponse(
        id=row.id,
        title=row.title,
        template_id=row.template_id,
        version=row.version,
        content=ResumeDocument.model_validate(row.content or {}),
        source_text=row.source_text,
        source_type=row.source_type,
        confidence=row.confidence,
        is_archived=row.is_archived,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _to_summary(row: Resume) -> ResumeSummaryResponse:
    return ResumeSummaryResponse(
        id=row.id,
        title=row.title,
        template_id=row.template_id,
        version=row.version,
        source_type=row.source_type,
        is_archived=row.is_archived,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _validate_template(session: Session, template_id: uuid.UUID | None) -> uuid.UUID | None:
    if template_id is None:
        return None
    exists = session.scalar(select(Template.id).where(Template.id == template_id))
    if exists is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Template not found.",
        )
    return template_id


def list_templates(session: Session) -> list[TemplateResponse]:
    rows = session.scalars(
        select(Template).order_by(Template.is_default.desc(), Template.name)
    ).all()
    return [
        TemplateResponse(
            id=row.id,
            slug=row.slug,
            name=row.name,
            description=row.description,
            category=row.category,
            is_default=row.is_default,
            layout_config=row.layout_config or {},
            preview_image_url=row.preview_image_url,
        )
        for row in rows
    ]


def list_resumes(session: Session, user_id: uuid.UUID) -> list[ResumeSummaryResponse]:
    rows = session.scalars(
        select(Resume)
        .where(Resume.user_id == user_id)
        .order_by(Resume.updated_at.desc(), Resume.created_at.desc())
    ).all()
    return [_to_summary(row) for row in rows]


def get_resume(session: Session, user_id: uuid.UUID, resume_id: uuid.UUID) -> ResumeResponse:
    row = session.scalar(select(Resume).where(Resume.id == resume_id, Resume.user_id == user_id))
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found.")
    return _to_resume_response(row)


def create_resume(
    session: Session,
    user_id: uuid.UUID,
    payload: CreateResumeRequest,
) -> ResumeResponse:
    template_id = _validate_template(session, payload.template_id)
    if template_id is None:
        default_tpl = session.scalar(
            select(Template.id).where(Template.is_default.is_(True)).limit(1)
        )
        template_id = default_tpl

    doc = ResumeDocument() if payload.start_blank or payload.content is None else payload.content
    content_dict = doc.model_dump(mode="json")
    source_type = "blank" if payload.start_blank else (payload.source_type or "blank")

    resume = Resume(
        user_id=user_id,
        title=payload.title.strip(),
        template_id=template_id,
        version=1,
        content=content_dict,
        source_text=payload.source_text,
        source_type=source_type,
        confidence=payload.confidence,
    )
    session.add(resume)
    session.flush()

    snapshot = ResumeVersion(
        user_id=user_id,
        resume_id=resume.id,
        version=1,
        title=resume.title,
        content=content_dict,
        change_summary=payload.change_summary
        or ("Started blank resume" if payload.start_blank else "Initial import"),
    )
    session.add(snapshot)
    session.commit()
    session.refresh(resume)
    return _to_resume_response(resume)


def update_resume(
    session: Session,
    user_id: uuid.UUID,
    resume_id: uuid.UUID,
    payload: UpdateResumeRequest,
) -> ResumeResponse | JSONResponse:
    existing = session.scalar(
        select(Resume).where(Resume.id == resume_id, Resume.user_id == user_id)
    )
    if existing is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found.")

    template_id = (
        _validate_template(session, payload.template_id)
        if payload.template_id is not None
        else existing.template_id
    )
    new_title = payload.title.strip() if payload.title is not None else existing.title
    new_content = payload.content.model_dump(mode="json")
    new_confidence = payload.confidence if payload.confidence is not None else existing.confidence
    new_archived = payload.is_archived if payload.is_archived is not None else existing.is_archived
    next_version = payload.version + 1

    # Atomic optimistic concurrency check prevents lost updates under concurrent writes.
    result: CursorResult[tuple[object, ...]] = session.execute(  # type: ignore[assignment]
        update(Resume)
        .where(
            and_(
                Resume.id == resume_id,
                Resume.user_id == user_id,
                Resume.version == payload.version,
            )
        )
        .values(
            title=new_title,
            template_id=template_id,
            version=next_version,
            content=new_content,
            confidence=new_confidence,
            is_archived=new_archived,
        )
    )
    if result.rowcount != 1:
        session.rollback()
        latest = session.scalar(
            select(Resume).where(Resume.id == resume_id, Resume.user_id == user_id)
        )
        if latest is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found.")
        conflict = ResumeConflictResponse(
            detail=(
                f"Version conflict: expected v{payload.version}, "
                f"but the resume is now at v{latest.version}."
            ),
            current_version=latest.version,
            expected_version=payload.version,
            current_resume=_to_resume_response(latest),
        )
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content=conflict.model_dump(mode="json"),
        )

    snapshot = ResumeVersion(
        user_id=user_id,
        resume_id=resume_id,
        version=next_version,
        title=new_title,
        content=new_content,
        change_summary=payload.change_summary or f"Saved version {next_version}",
    )
    session.add(snapshot)
    session.commit()

    updated = session.scalar(
        select(Resume).where(Resume.id == resume_id, Resume.user_id == user_id)
    )
    assert updated is not None
    return _to_resume_response(updated)


def delete_resume(session: Session, user_id: uuid.UUID, resume_id: uuid.UUID) -> None:
    row = session.scalar(select(Resume).where(Resume.id == resume_id, Resume.user_id == user_id))
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found.")
    discard_exports(session, user_id, resume_id)
    session.delete(row)
    session.commit()


def list_resume_versions(
    session: Session, user_id: uuid.UUID, resume_id: uuid.UUID
) -> list[ResumeVersionSummaryResponse]:
    exists = session.scalar(
        select(Resume.id).where(Resume.id == resume_id, Resume.user_id == user_id)
    )
    if exists is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found.")
    rows = session.scalars(
        select(ResumeVersion)
        .where(ResumeVersion.resume_id == resume_id, ResumeVersion.user_id == user_id)
        .order_by(ResumeVersion.version.desc())
    ).all()
    return [
        ResumeVersionSummaryResponse(
            id=row.id,
            resume_id=row.resume_id,
            version=row.version,
            title=row.title,
            change_summary=row.change_summary,
            created_at=row.created_at,
        )
        for row in rows
    ]


def get_resume_version(
    session: Session, user_id: uuid.UUID, resume_id: uuid.UUID, version: int
) -> ResumeVersionResponse:
    row = session.scalar(
        select(ResumeVersion).where(
            ResumeVersion.resume_id == resume_id,
            ResumeVersion.user_id == user_id,
            ResumeVersion.version == version,
        )
    )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resume version not found.",
        )
    return ResumeVersionResponse(
        id=row.id,
        resume_id=row.resume_id,
        version=row.version,
        title=row.title,
        change_summary=row.change_summary,
        created_at=row.created_at,
        content=ResumeDocument.model_validate(row.content or {}),
    )
