"""Fact bank CRUD, bullets from facts, and interview prep."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Request, status

from resumeai_api.core.auth import get_current_user
from resumeai_api.core.llm import get_llm_gateway
from resumeai_api.models.user import User
from resumeai_api.schemas.fact import (
    CreateFactRequest,
    DraftAnswerResponse,
    FactBulletsRequest,
    FactBulletsResponse,
    FactResponse,
    InterviewPrepResponse,
    InterviewQuestionResponse,
    RateQuestionRequest,
    UpdateFactRequest,
)
from resumeai_api.services import facts, interview

router = APIRouter(prefix="/v1", tags=["facts"])

CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("/facts", response_model=list[FactResponse], summary="List the fact bank")
def get_facts(request: Request, user: CurrentUser) -> list[FactResponse]:
    with request.app.state.session_factory() as session:
        return [facts.to_fact_response(fact) for fact in facts.list_facts(session, user.id)]


@router.post(
    "/facts",
    response_model=FactResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a fact",
)
def post_fact(payload: CreateFactRequest, request: Request, user: CurrentUser) -> FactResponse:
    with request.app.state.session_factory() as session:
        return facts.create_fact(session, user.id, payload)


@router.patch("/facts/{fact_id}", response_model=FactResponse, summary="Edit a fact")
def patch_fact(
    fact_id: uuid.UUID, payload: UpdateFactRequest, request: Request, user: CurrentUser
) -> FactResponse:
    with request.app.state.session_factory() as session:
        return facts.update_fact(session, user.id, fact_id, payload)


@router.delete("/facts/{fact_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete a fact")
def remove_fact(fact_id: uuid.UUID, request: Request, user: CurrentUser) -> None:
    with request.app.state.session_factory() as session:
        facts.delete_fact(session, user.id, fact_id)


@router.post(
    "/facts/bullets",
    response_model=FactBulletsResponse,
    summary="Write bullets from facts, checked by Truth Guard",
)
def post_fact_bullets(
    payload: FactBulletsRequest, request: Request, user: CurrentUser
) -> FactBulletsResponse:
    with request.app.state.session_factory() as session:
        return facts.write_bullets(
            session,
            user,
            payload,
            get_llm_gateway(request.app),
            request.app.state.settings.ai_daily_run_limit,
        )


@router.get(
    "/jobs/{job_id}/interview",
    response_model=InterviewPrepResponse,
    summary="Interview questions of a saved job, with answers and progress",
)
def get_interview(job_id: uuid.UUID, request: Request, user: CurrentUser) -> InterviewPrepResponse:
    with request.app.state.session_factory() as session:
        return interview.get_prep(session, user.id, job_id)


@router.post(
    "/jobs/{job_id}/interview",
    response_model=InterviewPrepResponse,
    summary="Write questions for requirements that have none yet",
)
def post_interview(job_id: uuid.UUID, request: Request, user: CurrentUser) -> InterviewPrepResponse:
    with request.app.state.session_factory() as session:
        return interview.generate_questions(
            session,
            user,
            job_id,
            get_llm_gateway(request.app),
            request.app.state.settings.ai_daily_run_limit,
        )


@router.post(
    "/interview-questions/{question_id}/draft",
    response_model=DraftAnswerResponse,
    summary="Draft a STAR answer from the fact bank, checked by Truth Guard",
)
def post_draft(question_id: uuid.UUID, request: Request, user: CurrentUser) -> DraftAnswerResponse:
    with request.app.state.session_factory() as session:
        return interview.draft_answer(
            session,
            user,
            question_id,
            get_llm_gateway(request.app),
            request.app.state.settings.ai_daily_run_limit,
        )


@router.post(
    "/interview-questions/{question_id}/rating",
    response_model=InterviewQuestionResponse,
    summary="Save how a practice round went",
)
def post_rating(
    question_id: uuid.UUID, payload: RateQuestionRequest, request: Request, user: CurrentUser
) -> InterviewQuestionResponse:
    with request.app.state.session_factory() as session:
        return interview.rate_question(session, user.id, question_id, payload.rating)


@router.delete(
    "/interview-questions/{question_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an interview question",
)
def remove_question(question_id: uuid.UUID, request: Request, user: CurrentUser) -> None:
    with request.app.state.session_factory() as session:
        interview.delete_question(session, user.id, question_id)
