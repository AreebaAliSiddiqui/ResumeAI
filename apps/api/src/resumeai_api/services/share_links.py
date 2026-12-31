"""Creates and revokes share links, and serves the shared resume to visitors."""

import hashlib
import logging
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from resumeai_api.core.rate_limit import RateLimitStore
from resumeai_api.models.job import JobRecord
from resumeai_api.models.resume import Resume
from resumeai_api.models.share_link import ShareLink
from resumeai_api.rendering.render import render_shared
from resumeai_api.repositories.entities import ShareLinkRepository
from resumeai_api.schemas.share_link import (
    CreateShareLinkRequest,
    SharedResume,
    SharedResumeResponse,
    ShareLinkResponse,
    UnlockShareResponse,
)
from resumeai_api.services.resume_exports import (
    MAX_ATS_PDF_BYTES,
    RESUME_EXPORT_JOB_TYPE,
    create_export,
    export_key,
    export_prefix,
    get_owned_resume,
    load_design,
)
from resumeai_api.services.share_access import (
    ACCESS_SECONDS,
    create_access_token,
    hash_password,
    is_valid_access_token,
    verify_password,
)
from resumeai_api.services.storage import StorageService

logger = logging.getLogger("resumeai_api.share_links")

MAX_LINKS_PER_RESUME = 20

# Every attempt counts before the password is checked, so parallel guesses gain nothing. A correct
# one is given back, as several people can open the link from the same address.
ATTEMPTS_PER_VISITOR = 5
ATTEMPTS_PER_LINK = 100
ATTEMPT_WINDOW_SECONDS = 15 * 60
# Reloading the page within this time is still the same view.
VIEW_WINDOW_SECONDS = 30 * 60
# A failed PDF is not queued again by every retry of the download.
FAILED_PDF_PAUSE = timedelta(minutes=1)


def _as_utc(value: datetime) -> datetime:
    # SQLite returns naive datetimes.
    return value.replace(tzinfo=value.tzinfo or UTC)


def _is_expired(link: ShareLink) -> bool:
    return link.expires_at is not None and _as_utc(link.expires_at) <= datetime.now(UTC)


def _to_response(link: ShareLink) -> ShareLinkResponse:
    return ShareLinkResponse(
        id=link.id,
        resume_id=link.resume_id,
        slug=link.slug,
        has_password=link.password_hash is not None,
        allow_indexing=link.allow_indexing,
        expires_at=link.expires_at,
        is_expired=_is_expired(link),
        view_count=link.view_count,
        last_viewed_at=link.last_viewed_at,
        created_at=link.created_at,
    )


def list_share_links(
    session: Session, user_id: uuid.UUID, resume_id: uuid.UUID
) -> list[ShareLinkResponse]:
    get_owned_resume(session, user_id, resume_id)
    links = ShareLinkRepository(session).list_for_resume(user_id=user_id, resume_id=resume_id)
    return [_to_response(link) for link in links]


def create_share_link(
    session: Session,
    user_id: uuid.UUID,
    resume_id: uuid.UUID,
    payload: CreateShareLinkRequest,
    storage: StorageService | None,
) -> ShareLinkResponse:
    get_owned_resume(session, user_id, resume_id)
    repository = ShareLinkRepository(session)
    existing = repository.list_for_resume(user_id=user_id, resume_id=resume_id)
    if len(existing) >= MAX_LINKS_PER_RESUME:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"A resume can have {MAX_LINKS_PER_RESUME} links. Revoke one first.",
        )
    link = repository.create(
        user_id=user_id,
        record=ShareLink(
            resume_id=resume_id,
            slug=secrets.token_urlsafe(16),
            password_hash=hash_password(payload.password) if payload.password else None,
            expires_at=payload.expires_at,
            allow_indexing=payload.allow_indexing,
        ),
    )
    session.commit()
    response = _to_response(link)
    if storage is not None:
        # The first visitor who downloads the PDF then does not have to wait for it.
        try:
            create_export(session, user_id, resume_id, "pdf", storage)
        except Exception:
            # The link is public by now, so its owner has to see it. A download retries the PDF.
            logger.exception("Could not prepare the PDF of share link %s", response.id)
            session.rollback()
    return response


def revoke_share_link(session: Session, user_id: uuid.UUID, link_id: uuid.UUID) -> None:
    if not ShareLinkRepository(session).delete(user_id=user_id, record_id=link_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Share link not found.")
    session.commit()


def _find_public(session: Session, slug: str) -> tuple[ShareLink, Resume]:
    """Unknown, revoked and expired links look the same to a visitor."""
    found = ShareLinkRepository(session).find_public(slug=slug)
    if found is None or _is_expired(found[0]):
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="This link is not available.")
    return found


def _is_unlocked(link: ShareLink, token: str | None) -> bool:
    if link.password_hash is None:
        return True
    return token is not None and is_valid_access_token(link.id, link.password_hash, token)


def _visitor_key(kind: str, link: ShareLink, client_ip: str) -> str:
    return f"share:{kind}:{hashlib.sha256(f'{link.id}:{client_ip}'.encode()).hexdigest()}"


def read_shared_resume(
    session: Session,
    slug: str,
    token: str | None,
    store: RateLimitStore,
    client_ip: str,
    *,
    count_view: bool,
) -> SharedResumeResponse:
    link, resume = _find_public(session, slug)
    if not _is_unlocked(link, token):
        return SharedResumeResponse(locked=True)
    _, view, style = load_design(session, resume)
    html, css = render_shared(view, style)
    shared = SharedResume(
        name=view["name"],
        headline=view["headline"],
        locale=view["locale"],
        html=html,
        css=css,
        allow_indexing=link.allow_indexing,
    )
    if count_view:
        views, _ = store.increment(_visitor_key("view", link, client_ip), VIEW_WINDOW_SECONDS)
        if views == 1:
            ShareLinkRepository(session).count_view(link_id=link.id, viewed_at=datetime.now(UTC))
            session.commit()
    return SharedResumeResponse(locked=False, resume=shared)


def unlock_shared_resume(
    session: Session, slug: str, password: str, store: RateLimitStore, client_ip: str
) -> UnlockShareResponse:
    link, _ = _find_public(session, slug)
    if link.password_hash is None:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="This link has no password.")
    limits = {
        _visitor_key("unlock", link, client_ip): ATTEMPTS_PER_VISITOR,
        f"share:unlock:{link.id}": ATTEMPTS_PER_LINK,
    }
    for key, limit in limits.items():
        attempts, retry_after = store.increment(key, ATTEMPT_WINDOW_SECONDS)
        if attempts > limit:
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many attempts. Please try again later.",
                headers={"Retry-After": str(retry_after)},
            )
    if not verify_password(password, link.password_hash):
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="That password is not correct.")
    for key in limits:
        store.give_back(key)
    return UnlockShareResponse(
        token=create_access_token(link.id, link.password_hash), expires_in=ACCESS_SECONDS
    )


def _failed_recently(session: Session, user_id: uuid.UUID, object_key: str) -> bool:
    job = session.scalar(
        select(JobRecord)
        .where(
            JobRecord.user_id == user_id,
            JobRecord.job_type == RESUME_EXPORT_JOB_TYPE,
            JobRecord.payload["object_key"].as_string() == object_key,
        )
        .order_by(JobRecord.created_at.desc())
        .limit(1)
    )
    return (
        job is not None
        and job.status == "failed"
        and _as_utc(job.updated_at) > datetime.now(UTC) - FAILED_PDF_PAUSE
    )


def read_shared_pdf(
    session: Session, slug: str, token: str | None, storage: StorageService
) -> tuple[str, bytes] | None:
    """The filename and the PDF, or None while the worker is making it.

    The file goes through the API, since a storage link would keep working after revoking.
    """
    link, resume = _find_public(session, slug)
    if not _is_unlocked(link, token):
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="This link needs a password.")
    _, view, style = load_design(session, resume)
    object_key = export_key(export_prefix(link.user_id, resume.id), "pdf", view, style)
    if _failed_recently(session, link.user_id, object_key):
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The PDF could not be created. Please try again later.",
        )
    export = create_export(session, link.user_id, resume.id, "pdf", storage)
    if export.status != "done":
        return None
    # The download is slow, so do not hold a database connection meanwhile.
    session.commit()
    name = " ".join(view["name"].split())[:120]
    return f"{name} - Resume.pdf" if name else "Resume.pdf", storage.read_object(
        object_key, MAX_ATS_PDF_BYTES
    )
