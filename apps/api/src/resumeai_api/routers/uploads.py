"""Upload endpoints: signed R2/S3 URL issuance, confirmation, and listing."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request, status

from resumeai_api.core.auth import get_current_user
from resumeai_api.models.user import User
from resumeai_api.services.storage import StorageService, get_storage_service
from resumeai_api.services.uploads import (
    ConfirmUploadRequest,
    PresignUploadRequest,
    PresignUploadResponse,
    UploadedFileSummary,
    confirm_upload,
    create_presigned_upload,
    list_user_uploads,
)

router = APIRouter(prefix="/v1/uploads", tags=["uploads"])


@router.post(
    "/presign",
    response_model=PresignUploadResponse,
    summary="Issue a signed upload URL for a PDF or DOCX resume",
)
def presign_upload(
    payload: PresignUploadRequest,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
) -> PresignUploadResponse:
    return create_presigned_upload(user.id, payload, request.app.state.settings, storage)


@router.post(
    "/confirm",
    response_model=UploadedFileSummary,
    status_code=status.HTTP_201_CREATED,
    summary="Confirm an uploaded resume after validating magic bytes and size",
)
def confirm_uploaded_file(
    payload: ConfirmUploadRequest,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
    storage: Annotated[StorageService, Depends(get_storage_service)],
) -> UploadedFileSummary:
    with request.app.state.session_factory() as session:
        return confirm_upload(session, user.id, payload, request.app.state.settings, storage)


@router.get(
    "",
    response_model=list[UploadedFileSummary],
    summary="List authenticated user's confirmed uploads",
)
def list_uploads(
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> list[UploadedFileSummary]:
    with request.app.state.session_factory() as session:
        return list_user_uploads(session, user.id)
