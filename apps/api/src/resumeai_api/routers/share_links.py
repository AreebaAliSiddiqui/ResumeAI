"""Share links for their owner, and the public endpoints behind them."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Path, Request, Response, status
from fastapi.responses import JSONResponse

from resumeai_api.core.auth import get_current_user
from resumeai_api.core.rate_limit import get_client_ip
from resumeai_api.models.user import User
from resumeai_api.schemas.share_link import (
    CreateShareLinkRequest,
    SharedPdfPending,
    SharedResumeResponse,
    ShareLinkResponse,
    UnlockShareRequest,
    UnlockShareResponse,
)
from resumeai_api.services import share_links
from resumeai_api.services.storage import (
    StorageService,
    attachment_header,
    get_optional_storage_service,
    get_storage_service,
)

router = APIRouter(tags=["share-links"])

CurrentUser = Annotated[User, Depends(get_current_user)]
Slug = Annotated[str, Path(max_length=64)]
ShareToken = Annotated[str | None, Header(alias="X-Share-Token", max_length=200)]

# Shared pages must disappear as soon as the link is revoked.
NO_STORE = {"Cache-Control": "private, no-store", "X-Robots-Tag": "noindex"}


@router.get(
    "/v1/resumes/{resume_id}/share-links",
    response_model=list[ShareLinkResponse],
    summary="List the share links of a resume",
)
def get_share_links(
    resume_id: uuid.UUID, request: Request, user: CurrentUser
) -> list[ShareLinkResponse]:
    with request.app.state.session_factory() as session:
        return share_links.list_share_links(session, user.id, resume_id)


@router.post(
    "/v1/resumes/{resume_id}/share-links",
    response_model=ShareLinkResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a public link to a resume",
)
def post_share_link(
    resume_id: uuid.UUID,
    payload: CreateShareLinkRequest,
    request: Request,
    user: CurrentUser,
    storage: Annotated[StorageService | None, Depends(get_optional_storage_service)],
) -> ShareLinkResponse:
    with request.app.state.session_factory() as session:
        return share_links.create_share_link(session, user.id, resume_id, payload, storage)


@router.delete(
    "/v1/share-links/{link_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Revoke a share link immediately",
)
def delete_share_link(link_id: uuid.UUID, request: Request, user: CurrentUser) -> None:
    with request.app.state.session_factory() as session:
        share_links.revoke_share_link(session, user.id, link_id)


@router.get(
    "/v1/public/shares/{slug}",
    response_model=SharedResumeResponse,
    summary="Read a shared resume without signing in",
)
def get_shared_resume(
    slug: Slug,
    request: Request,
    response: Response,
    token: ShareToken = None,
    count_view: bool = False,
) -> SharedResumeResponse:
    response.headers.update(NO_STORE)
    with request.app.state.session_factory() as session:
        return share_links.read_shared_resume(
            session,
            slug,
            token,
            request.app.state.rate_limit_store,
            get_client_ip(request),
            count_view=count_view,
        )


@router.post(
    "/v1/public/shares/{slug}/unlock",
    response_model=UnlockShareResponse,
    summary="Exchange the password of a share link for a token",
)
def post_unlock(
    slug: Slug, payload: UnlockShareRequest, request: Request, response: Response
) -> UnlockShareResponse:
    response.headers.update(NO_STORE)
    with request.app.state.session_factory() as session:
        return share_links.unlock_shared_resume(
            session,
            slug,
            payload.password,
            request.app.state.rate_limit_store,
            get_client_ip(request),
        )


@router.get(
    "/v1/public/shares/{slug}/pdf",
    response_class=Response,
    responses={
        200: {"content": {"application/pdf": {}}, "description": "The PDF"},
        202: {"model": SharedPdfPending, "description": "The PDF is still being made"},
    },
    summary="Download a shared resume as PDF",
)
def get_shared_pdf(
    slug: Slug,
    request: Request,
    storage: Annotated[StorageService, Depends(get_storage_service)],
    token: ShareToken = None,
) -> Response:
    with request.app.state.session_factory() as session:
        result = share_links.read_shared_pdf(session, slug, token, storage)
    if result is None:
        return JSONResponse(
            {"detail": "The PDF is being prepared."},
            status_code=status.HTTP_202_ACCEPTED,
            headers={**NO_STORE, "Retry-After": "1"},
        )
    filename, body = result
    return Response(
        body,
        media_type="application/pdf",
        headers={**NO_STORE, "Content-Disposition": attachment_header(filename)},
    )
