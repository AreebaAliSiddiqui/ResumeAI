"""Bullet Strength scores and Truth Guard checked rewrites."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request

from resumeai_api.core.auth import get_current_user
from resumeai_api.core.llm import get_llm_gateway
from resumeai_api.models.user import User
from resumeai_api.schemas.bullet import (
    RewriteBulletRequest,
    RewriteBulletResponse,
    ScoreBulletsRequest,
    ScoreBulletsResponse,
)
from resumeai_api.services.bullet_rewrites import rewrite_resume_bullet, score_bullets

router = APIRouter(prefix="/v1/bullets", tags=["bullets"])

CurrentUser = Annotated[User, Depends(get_current_user)]


@router.post(
    "/score",
    response_model=ScoreBulletsResponse,
    summary="Score resume bullets, optionally against a saved job",
)
def post_score_bullets(
    payload: ScoreBulletsRequest, request: Request, user: CurrentUser
) -> ScoreBulletsResponse:
    with request.app.state.session_factory() as session:
        return score_bullets(session, user.id, payload)


@router.post(
    "/rewrite",
    response_model=RewriteBulletResponse,
    summary="Suggest rewrites of one bullet, checked by Truth Guard",
)
def post_rewrite_bullet(
    payload: RewriteBulletRequest, request: Request, user: CurrentUser
) -> RewriteBulletResponse:
    with request.app.state.session_factory() as session:
        return rewrite_resume_bullet(
            session,
            user,
            payload,
            get_llm_gateway(request.app),
            request.app.state.settings.ai_daily_run_limit,
        )
