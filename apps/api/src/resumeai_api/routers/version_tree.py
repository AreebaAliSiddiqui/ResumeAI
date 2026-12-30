"""Version tree, comparison and promotion endpoints."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import JSONResponse

from resumeai_api.core.auth import get_current_user
from resumeai_api.models.user import User
from resumeai_api.schemas.resume import ResumeConflictResponse
from resumeai_api.schemas.version_tree import (
    CompareResponse,
    PromoteBulletRequest,
    PromoteBulletResponse,
    TreeNode,
)
from resumeai_api.services import version_tree

router = APIRouter(prefix="/v1/version-tree", tags=["version-tree"])

CurrentUser = Annotated[User, Depends(get_current_user)]
Version = Annotated[int, Query(ge=1)]


@router.get("", response_model=list[TreeNode], summary="Resumes with the resume they came from")
def get_version_tree(request: Request, user: CurrentUser) -> list[TreeNode]:
    with request.app.state.session_factory() as session:
        return version_tree.get_tree(session, user.id)


@router.get("/compare", response_model=CompareResponse, summary="Compare any two saved versions")
def compare_versions(
    base_id: uuid.UUID,
    base_version: Version,
    target_id: uuid.UUID,
    target_version: Version,
    request: Request,
    user: CurrentUser,
) -> CompareResponse:
    with request.app.state.session_factory() as session:
        return version_tree.compare_versions(
            session, user.id, (base_id, base_version), (target_id, target_version)
        )


@router.post(
    "/promotions",
    response_model=PromoteBulletResponse,
    responses={409: {"model": ResumeConflictResponse, "description": "The master has changed"}},
    summary="Copy one bullet of a tailored resume to its master",
)
def post_promotion(
    payload: PromoteBulletRequest, request: Request, user: CurrentUser
) -> PromoteBulletResponse | JSONResponse:
    with request.app.state.session_factory() as session:
        return version_tree.promote_bullet(session, user.id, payload)
