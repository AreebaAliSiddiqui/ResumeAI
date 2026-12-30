"""Links tailored resumes to their master, compares versions and promotes bullets."""

import uuid
from dataclasses import dataclass

from fastapi import HTTPException, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from resumeai_api.models.resume import Resume, ResumeVersion
from resumeai_api.repositories.entities import ResumeRepository, ResumeVersionRepository
from resumeai_api.schemas.resume import BulletItem, ResumeDocument, UpdateResumeRequest
from resumeai_api.schemas.version_tree import (
    CompareResponse,
    PromoteBulletRequest,
    PromoteBulletResponse,
    Promotion,
    TreeNode,
    VersionRef,
)
from resumeai_api.services.resumes import update_resume
from resumeai_api.services.version_diff import SECTIONS, bullet_text, diff_documents, entry_name

BULLET_SECTIONS = ("work", "projects", "volunteer")


def _live_ancestors(
    resume_id: uuid.UUID, parents: dict[uuid.UUID, uuid.UUID | None], live: set[uuid.UUID]
) -> list[uuid.UUID]:
    """The resumes it was tailored from, closest first, without the ones in the trash."""
    chain: list[uuid.UUID] = []
    current = parents.get(resume_id)
    while current is not None:
        if current in live:
            chain.append(current)
        current = parents.get(current)
    return chain


def get_tree(session: Session, user_id: uuid.UUID) -> list[TreeNode]:
    repository = ResumeRepository(session)
    resumes = repository.list_live(user_id=user_id)
    parents = repository.parents(user_id=user_id)
    live = {resume.id for resume in resumes}
    nodes: list[TreeNode] = []
    for resume in resumes:
        ancestors = _live_ancestors(resume.id, parents, live)
        parent_id = ancestors[0] if ancestors else None
        nodes.append(
            TreeNode(
                id=resume.id,
                title=resume.title,
                version=resume.version,
                updated_at=resume.updated_at,
                parent_id=parent_id,
                # The version belongs to the direct parent only.
                parent_version=(
                    resume.parent_version if parent_id == resume.parent_resume_id else None
                ),
                tailored_for=resume.tailored_for,
            )
        )
    return nodes


def _get_version(
    session: Session, user_id: uuid.UUID, resume_id: uuid.UUID, version: int
) -> ResumeVersion:
    row = ResumeVersionRepository(session).get_version(
        user_id=user_id, resume_id=resume_id, version=version
    )
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Resume version not found.")
    return row


def _find_master(session: Session, user_id: uuid.UUID, resume_id: uuid.UUID) -> Resume | None:
    """The top of the branch, or None when the resume is a master itself."""
    repository = ResumeRepository(session)
    live = {resume.id: resume for resume in repository.list_live(user_id=user_id)}
    ancestors = _live_ancestors(resume_id, repository.parents(user_id=user_id), set(live))
    return live[ancestors[-1]] if ancestors else None


def _version_ref(row: ResumeVersion) -> VersionRef:
    return VersionRef(
        resume_id=row.resume_id, title=row.title, version=row.version, created_at=row.created_at
    )


def _resume_ref(row: Resume) -> VersionRef:
    return VersionRef(
        resume_id=row.id, title=row.title, version=row.version, created_at=row.updated_at
    )


@dataclass(frozen=True)
class _Place:
    """Where a bullet goes in the master. Without an index it is added at the end."""

    section: str
    entry_index: int
    bullets: list[BulletItem]
    index: int | None


def _bullets(doc: ResumeDocument) -> dict[str, tuple[str, str, str, BulletItem]]:
    """Every bullet by ID, with its section and the ID and name of its entry."""
    return {
        bullet.id: (section, entry.id, entry_name(entry, SECTIONS[section]).casefold(), bullet)
        for section in BULLET_SECTIONS
        for entry in getattr(doc, section)
        for bullet in entry.highlights
    }


def _find_place(
    master: ResumeDocument, section: str, entry_id: str, name: str, bullet: BulletItem
) -> _Place | None:
    entries = list(enumerate(getattr(master, section)))
    for entry_index, entry in entries:
        for index, other in enumerate(entry.highlights):
            if other.id == bullet.id:
                return _Place(section, entry_index, entry.highlights, index)
    same_entry = [item for item in entries if item[1].id == entry_id] or [
        item
        for item in entries
        if name and entry_name(item[1], SECTIONS[section]).casefold() == name
    ]
    if not same_entry:
        return None
    entry_index, entry = same_entry[0]
    text = bullet_text(bullet)
    same_text = next((i for i, b in enumerate(entry.highlights) if bullet_text(b) == text), None)
    return _Place(section, entry_index, entry.highlights, same_text)


def _promotion(place: _Place | None, bullet: BulletItem) -> Promotion:
    if place is None:
        return Promotion(state="no_entry")
    if place.index is None:
        return Promotion(state="add")
    current = place.bullets[place.index]
    if current.text.strip() == bullet.text.strip():
        return Promotion(state="same")
    return Promotion(state="replace", master_text=bullet_text(current))


def compare_versions(
    session: Session,
    user_id: uuid.UUID,
    base: tuple[uuid.UUID, int],
    target: tuple[uuid.UUID, int],
) -> CompareResponse:
    base_row = _get_version(session, user_id, *base)
    target_row = _get_version(session, user_id, *target)
    base_doc = ResumeDocument.model_validate(base_row.content or {})
    target_doc = ResumeDocument.model_validate(target_row.content or {})
    sections = diff_documents(base_doc, target_doc)

    master = _find_master(session, user_id, target_row.resume_id)
    if master is not None:
        master_doc = ResumeDocument.model_validate(master.content or {})
        bullets = _bullets(target_doc)
        for section in sections:
            for line in (line for entry in section.entries for line in entry.lines):
                found = bullets.get(line.bullet_id or "")
                if found is None or not line.after:
                    continue
                line.promotion = _promotion(_find_place(master_doc, *found), found[3])
    return CompareResponse(
        base=_version_ref(base_row),
        target=_version_ref(target_row),
        master=_resume_ref(master) if master is not None else None,
        change_count=sum(section.change_count for section in sections),
        sections=sections,
    )


def _without_bullet_score(confidence: dict[str, float] | None, path: str) -> dict[str, float]:
    """The new text did not come from the import, so its old score no longer applies."""
    return {
        key: score
        for key, score in (confidence or {}).items()
        if key != path and not key.startswith(f"{path}.")
    }


def promote_bullet(
    session: Session, user_id: uuid.UUID, payload: PromoteBulletRequest
) -> PromoteBulletResponse | JSONResponse:
    """Save one bullet into the master as a new version. Nothing else changes."""
    source = _get_version(session, user_id, payload.resume_id, payload.version)
    master = _find_master(session, user_id, source.resume_id)
    if master is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="This resume is not a tailored branch."
        )
    found = _bullets(ResumeDocument.model_validate(source.content or {})).get(payload.bullet_id)
    if found is None or not bullet_text(found[3]):
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Bullet not found.")
    bullet = found[3]
    master_doc = ResumeDocument.model_validate(master.content or {})
    place = _find_place(master_doc, *found)
    if place is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="The master resume does not have this entry. Add the entry there first.",
        )
    promoted = bullet.model_copy(update={"confidence": None})
    confidence = master.confidence
    if place.index is None:
        place.bullets.append(promoted)
    else:
        promoted.id = place.bullets[place.index].id
        place.bullets[place.index] = promoted
        path = f"{place.section}.{place.entry_index}.highlights.{place.index}"
        confidence = _without_bullet_score(confidence, path)
    # Checks the version again while saving, so an edit made in the meantime is kept.
    saved = update_resume(
        session,
        user_id,
        master.id,
        UpdateResumeRequest(
            version=payload.master_version,
            content=master_doc,
            confidence=confidence,
            change_summary=f"Promoted a bullet from '{source.title[:180]}'",
        ),
    )
    if isinstance(saved, JSONResponse):
        return saved
    return PromoteBulletResponse(
        master=VersionRef(
            resume_id=saved.id,
            title=saved.title,
            version=saved.version,
            created_at=saved.updated_at,
        )
    )
