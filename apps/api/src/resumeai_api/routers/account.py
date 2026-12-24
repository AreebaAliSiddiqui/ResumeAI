"""Account lifecycle endpoints: profile, sessions, export, and deletion."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from resumeai_api.core.auth import get_current_user
from resumeai_api.models.user import User
from resumeai_api.services.account import (
    AccountProfile,
    DeleteAccountRequest,
    ExportJobResponse,
    SessionSummary,
    UpdateProfileRequest,
    delete_user_account,
    enqueue_data_export,
    get_account_profile,
    list_user_sessions,
    revoke_user_session,
    update_account_profile,
)

router = APIRouter(prefix="/v1/account", tags=["account"])


@router.get("/me", response_model=AccountProfile, summary="Get authenticated user profile")
def read_me(request: Request, user: Annotated[User, Depends(get_current_user)]) -> AccountProfile:
    with request.app.state.session_factory() as session:
        return get_account_profile(session, user)


@router.patch("/me", response_model=AccountProfile, summary="Update profile")
def update_me(
    payload: UpdateProfileRequest,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> AccountProfile:
    with request.app.state.session_factory() as session:
        return update_account_profile(session, user, payload.name)


@router.get("/sessions", response_model=list[SessionSummary], summary="List active sessions")
def get_sessions(
    request: Request, user: Annotated[User, Depends(get_current_user)]
) -> list[SessionSummary]:
    with request.app.state.session_factory() as session:
        return list_user_sessions(session, user.id)


@router.delete(
    "/sessions/{session_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Revoke an active session",
)
def delete_session(
    session_id: uuid.UUID,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> Response:
    with request.app.state.session_factory() as session:
        deleted = revoke_user_session(session, user.id, session_id)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/export",
    response_model=ExportJobResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Request account data export ZIP",
)
def request_export(
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> ExportJobResponse:
    with request.app.state.session_factory() as session:
        return enqueue_data_export(session, user.id)


@router.delete(
    "",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Permanently delete user account and all associated data",
)
def delete_account(
    payload: DeleteAccountRequest,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> Response:
    if payload.confirmation.strip() != "DELETE":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Type DELETE to confirm account deletion.",
        )
    storage_deleter = getattr(request.app.state, "delete_storage_prefix", None)
    with request.app.state.session_factory() as session:
        delete_user_account(session, user.id, delete_storage_prefix=storage_deleter)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
