"""Connecting the Firefox extension to an account."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response, status

from resumeai_api.core.auth import extract_bearer_token, get_current_user, get_extension_user
from resumeai_api.models.user import User
from resumeai_api.routers.jobs import create_job
from resumeai_api.schemas.extension import (
    CreateExtensionCodeRequest,
    ExchangeExtensionCodeRequest,
    ExtensionCodeResponse,
    ExtensionConnection,
    ExtensionTokenResponse,
)
from resumeai_api.schemas.job_posting import CreateJobPostingRequest, JobPostingResponse
from resumeai_api.services import extension_tokens

router = APIRouter(prefix="/v1/extension", tags=["extension"])

CurrentUser = Annotated[User, Depends(get_current_user)]


@router.post(
    "/codes",
    response_model=ExtensionCodeResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Approve the extension and get a one-time code for it",
)
def post_code(
    payload: CreateExtensionCodeRequest, request: Request, response: Response, user: CurrentUser
) -> ExtensionCodeResponse:
    response.headers["Cache-Control"] = "no-store"
    with request.app.state.session_factory() as session:
        return extension_tokens.create_code(session, user.id, payload.code_challenge)


@router.post(
    "/token",
    response_model=ExtensionTokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Exchange a one-time code for a token that can only save jobs",
)
def post_token(
    payload: ExchangeExtensionCodeRequest, request: Request, response: Response
) -> ExtensionTokenResponse:
    response.headers["Cache-Control"] = "no-store"
    with request.app.state.session_factory() as session:
        return extension_tokens.exchange_code(session, payload.code, payload.code_verifier)


@router.delete(
    "/token",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Revoke the extension token that signs this request",
)
def delete_token(request: Request) -> None:
    with request.app.state.session_factory() as session:
        extension_tokens.revoke_token(session, extract_bearer_token(request))


@router.get(
    "/connections",
    response_model=list[ExtensionConnection],
    summary="List the browsers connected through the extension",
)
def get_connections(request: Request, user: CurrentUser) -> list[ExtensionConnection]:
    with request.app.state.session_factory() as session:
        return extension_tokens.list_connections(session, user.id)


@router.delete(
    "/connections/{connection_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Disconnect a browser",
)
def delete_connection(connection_id: uuid.UUID, request: Request, user: CurrentUser) -> None:
    with request.app.state.session_factory() as session:
        extension_tokens.revoke_connection(session, user.id, connection_id)


@router.post(
    "/jobs",
    response_model=JobPostingResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Save a job from the extension, with the same import as POST /v1/jobs",
)
def post_job(
    payload: CreateJobPostingRequest,
    request: Request,
    user: Annotated[User, Depends(get_extension_user)],
) -> JobPostingResponse:
    return create_job(payload, request, user)
