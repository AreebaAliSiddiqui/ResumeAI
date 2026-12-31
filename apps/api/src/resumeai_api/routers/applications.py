"""Application tracker with contacts, notes and statistics."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status

from resumeai_api.core.auth import get_current_user
from resumeai_api.core.time_zone import load_time_zone
from resumeai_api.models.user import User
from resumeai_api.schemas.application import (
    ApplicationDetail,
    ApplicationStats,
    ApplicationSummary,
    ContactRequest,
    ContactResponse,
    CreateApplicationRequest,
    NoteRequest,
    NoteResponse,
    UpdateApplicationRequest,
)
from resumeai_api.services import applications

router = APIRouter(prefix="/v1/applications", tags=["applications"])

CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("", response_model=list[ApplicationSummary], summary="List tracked applications")
def get_applications(request: Request, user: CurrentUser) -> list[ApplicationSummary]:
    with request.app.state.session_factory() as session:
        return applications.list_applications(session, user.id)


@router.post(
    "",
    response_model=ApplicationDetail,
    status_code=status.HTTP_201_CREATED,
    summary="Track an application for a saved job",
)
def post_application(
    payload: CreateApplicationRequest, request: Request, user: CurrentUser
) -> ApplicationDetail:
    with request.app.state.session_factory() as session:
        return applications.create_application(session, user.id, payload)


@router.get(
    "/stats", response_model=ApplicationStats, summary="Applications sent and response rate"
)
def get_application_stats(
    request: Request,
    user: CurrentUser,
    time_zone: Annotated[str, Query(max_length=64, description="IANA name")] = "UTC",
) -> ApplicationStats:
    try:
        zone = load_time_zone(time_zone)
    except ValueError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)) from exc
    with request.app.state.session_factory() as session:
        return applications.get_stats(session, user.id, zone)


@router.put("/contacts/{contact_id}", response_model=ContactResponse, summary="Edit a contact")
def put_contact(
    contact_id: uuid.UUID, payload: ContactRequest, request: Request, user: CurrentUser
) -> ContactResponse:
    with request.app.state.session_factory() as session:
        return applications.update_contact(session, user.id, contact_id, payload)


@router.delete(
    "/contacts/{contact_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete a contact"
)
def remove_contact(contact_id: uuid.UUID, request: Request, user: CurrentUser) -> None:
    with request.app.state.session_factory() as session:
        applications.delete_contact(session, user.id, contact_id)


@router.put("/notes/{note_id}", response_model=NoteResponse, summary="Edit a note")
def put_note(
    note_id: uuid.UUID, payload: NoteRequest, request: Request, user: CurrentUser
) -> NoteResponse:
    with request.app.state.session_factory() as session:
        return applications.update_note(session, user.id, note_id, payload)


@router.delete("/notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete a note")
def remove_note(note_id: uuid.UUID, request: Request, user: CurrentUser) -> None:
    with request.app.state.session_factory() as session:
        applications.delete_note(session, user.id, note_id)


@router.get(
    "/{application_id}",
    response_model=ApplicationDetail,
    summary="An application with its resume, letter, contacts and notes",
)
def get_application(
    application_id: uuid.UUID, request: Request, user: CurrentUser
) -> ApplicationDetail:
    with request.app.state.session_factory() as session:
        return applications.get_application(session, user.id, application_id)


@router.patch(
    "/{application_id}", response_model=ApplicationDetail, summary="Move or edit an application"
)
def patch_application(
    application_id: uuid.UUID,
    payload: UpdateApplicationRequest,
    request: Request,
    user: CurrentUser,
) -> ApplicationDetail:
    with request.app.state.session_factory() as session:
        return applications.update_application(session, user.id, application_id, payload)


@router.delete(
    "/{application_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an application with its contacts and notes",
)
def remove_application(application_id: uuid.UUID, request: Request, user: CurrentUser) -> None:
    with request.app.state.session_factory() as session:
        applications.delete_application(session, user.id, application_id)


@router.post(
    "/{application_id}/contacts",
    response_model=ContactResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a contact",
)
def post_contact(
    application_id: uuid.UUID, payload: ContactRequest, request: Request, user: CurrentUser
) -> ContactResponse:
    with request.app.state.session_factory() as session:
        return applications.add_contact(session, user.id, application_id, payload)


@router.post(
    "/{application_id}/notes",
    response_model=NoteResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a note",
)
def post_note(
    application_id: uuid.UUID, payload: NoteRequest, request: Request, user: CurrentUser
) -> NoteResponse:
    with request.app.state.session_factory() as session:
        return applications.add_note(session, user.id, application_id, payload)
