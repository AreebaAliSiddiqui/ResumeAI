"""Job import, searchable job library CRUD, and Match Radar endpoints."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from resumeai_llm.gateway import CallRecord
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from resumeai_api.core.auth import get_current_user
from resumeai_api.core.llm import get_llm_gateway
from resumeai_api.models.job_posting import JobPosting
from resumeai_api.models.resume import Resume
from resumeai_api.models.user import User
from resumeai_api.schemas.job_posting import (
    CreateJobPostingRequest,
    FetchJobUrlRequest,
    FetchJobUrlResponse,
    JobPostingResponse,
    JobPostingSummaryResponse,
    JobRequirementItem,
    MatchAnalysisResponse,
    RunMatchRadarRequest,
    UpdateJobPostingRequest,
)
from resumeai_api.services.ai_usage import add_llm_calls, refund_ai_run, reserve_ai_run
from resumeai_api.services.job_import import JobImportError, extract_job_data, fetch_job_url
from resumeai_api.services.match_radar import (
    TextEmbedder,
    get_default_embedder,
    get_match_analysis,
    run_match_radar,
    sync_job_requirement_embeddings,
)

router = APIRouter(prefix="/v1/jobs", tags=["jobs"])


def _get_embedder(request: Request) -> TextEmbedder:
    embedder: TextEmbedder | None = getattr(request.app.state, "embedder", None)
    if embedder is not None:
        return embedder
    return get_default_embedder()


def _to_summary(row: JobPosting) -> JobPostingSummaryResponse:
    reqs = row.requirements or []
    must_count = sum(1 for r in reqs if r.get("priority") == "must_have")
    nice_count = sum(1 for r in reqs if r.get("priority") == "nice_to_have")
    return JobPostingSummaryResponse(
        id=row.id,
        title=row.title,
        company=row.company,
        location=row.location,
        source_url=row.source_url,
        source_type=row.source_type,
        must_have_count=must_count,
        nice_to_have_count=nice_count,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _to_response(row: JobPosting, *, privacy: object = None) -> JobPostingResponse:
    requirements = [JobRequirementItem.model_validate(item) for item in (row.requirements or [])]
    return JobPostingResponse(
        id=row.id,
        title=row.title,
        company=row.company,
        location=row.location,
        source_url=row.source_url,
        source_type=row.source_type,
        description=row.description,
        requirements=requirements,
        privacy=privacy,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _get_user_job(session: Session, user_id: uuid.UUID, job_id: uuid.UUID) -> JobPosting:
    job = session.scalar(
        select(JobPosting).where(JobPosting.id == job_id, JobPosting.user_id == user_id)
    )
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job posting not found.")
    return job


@router.post(
    "/fetch-url",
    response_model=FetchJobUrlResponse,
    summary="Fetch and clean a public job posting URL with SSRF protection and trafilatura",
)
def fetch_job_from_url(
    payload: FetchJobUrlRequest,
    _user: Annotated[User, Depends(get_current_user)],
) -> FetchJobUrlResponse:
    try:
        return fetch_job_url(payload.url)
    except JobImportError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get(
    "",
    response_model=list[JobPostingSummaryResponse],
    summary="List and search saved target job postings",
)
def list_jobs(
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
    q: Annotated[str | None, Query(max_length=200)] = None,
) -> list[JobPostingSummaryResponse]:
    with request.app.state.session_factory() as session:
        stmt = select(JobPosting).where(JobPosting.user_id == user.id)
        if q and q.strip():
            term = f"%{q.strip()}%"
            stmt = stmt.where(
                or_(
                    JobPosting.title.ilike(term),
                    JobPosting.company.ilike(term),
                    JobPosting.location.ilike(term),
                    JobPosting.description.ilike(term),
                )
            )
        rows = session.scalars(stmt.order_by(JobPosting.updated_at.desc(), JobPosting.id.desc()))
        return [_to_summary(row) for row in rows]


@router.post(
    "",
    response_model=JobPostingResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a job posting from pasted text or URL and extract requirements",
)
def create_job(
    payload: CreateJobPostingRequest,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> JobPostingResponse:
    source_type = "text"
    source_url: str | None = None
    fetched_title: str | None = None
    fetched_company: str | None = None
    fetched_location: str | None = None

    if payload.description and payload.description.strip():
        description = payload.description.strip()
        if payload.url and payload.url.strip():
            source_url = payload.url.strip()
    else:
        assert payload.url is not None
        try:
            fetched = fetch_job_url(payload.url)
        except JobImportError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
        description = fetched.description
        source_url = fetched.final_url
        source_type = "url"
        fetched_title = fetched.title
        fetched_company = fetched.company
        fetched_location = fetched.location

    settings = request.app.state.settings
    gateway = get_llm_gateway(request.app) if payload.use_llm else None
    calls: list[CallRecord] = []

    with request.app.state.session_factory() as session:
        reserved_day = None
        if gateway is not None:
            reserved_day = reserve_ai_run(session, user.id, settings.ai_daily_run_limit)
            session.commit()
            if reserved_day is None:
                gateway = None

        extracted = extract_job_data(
            description,
            gateway=gateway,
            on_call=calls.append,
        )
        if calls:
            add_llm_calls(session, user.id, calls)
        if reserved_day is not None and not extracted.used_llm:
            refund_ai_run(session, user.id, reserved_day)

        title = (
            (payload.title.strip() if payload.title and payload.title.strip() else None)
            or fetched_title
            or extracted.title
            or "Untitled Job"
        )[:255]
        company = (
            (payload.company.strip() if payload.company and payload.company.strip() else None)
            or fetched_company
            or extracted.company
        )
        location = (
            (payload.location.strip() if payload.location and payload.location.strip() else None)
            or fetched_location
            or extracted.location
        )

        job = JobPosting(
            user_id=user.id,
            title=title,
            company=company[:255] if company else None,
            location=location[:255] if location else None,
            source_url=source_url,
            source_type=source_type,
            description=description,
            requirements=[r.model_dump(mode="json") for r in extracted.requirements],
        )
        session.add(job)
        session.flush()

        sync_job_requirement_embeddings(
            session, job, extracted.requirements, _get_embedder(request)
        )
        session.commit()
        session.refresh(job)
        return _to_response(job, privacy=extracted.privacy)


@router.get(
    "/{job_id}",
    response_model=JobPostingResponse,
    summary="Fetch a saved job posting and its extracted requirements",
)
def read_job(
    job_id: uuid.UUID,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> JobPostingResponse:
    with request.app.state.session_factory() as session:
        return _to_response(_get_user_job(session, user.id, job_id))


@router.put(
    "/{job_id}",
    response_model=JobPostingResponse,
    summary="Update a saved job posting and refresh requirements/embeddings if description changed",
)
def update_job(
    job_id: uuid.UUID,
    payload: UpdateJobPostingRequest,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> JobPostingResponse:
    settings = request.app.state.settings
    privacy = None
    with request.app.state.session_factory() as session:
        job = _get_user_job(session, user.id, job_id)
        if payload.title is not None and payload.title.strip():
            job.title = payload.title.strip()[:255]
        if payload.company is not None:
            job.company = payload.company.strip()[:255] or None
        if payload.location is not None:
            job.location = payload.location.strip()[:255] or None

        if payload.description is not None and payload.description.strip() != job.description:
            new_desc = payload.description.strip()
            if not new_desc:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Job description cannot be empty.",
                )
            gateway = get_llm_gateway(request.app) if payload.use_llm else None
            calls: list[CallRecord] = []
            reserved_day = None
            if gateway is not None:
                reserved_day = reserve_ai_run(session, user.id, settings.ai_daily_run_limit)
                session.commit()
                if reserved_day is None:
                    gateway = None

            extracted = extract_job_data(
                new_desc,
                gateway=gateway,
                on_call=calls.append,
            )
            if calls:
                add_llm_calls(session, user.id, calls)
            if reserved_day is not None and not extracted.used_llm:
                refund_ai_run(session, user.id, reserved_day)

            job.description = new_desc
            job.requirements = [r.model_dump(mode="json") for r in extracted.requirements]
            privacy = extracted.privacy
            sync_job_requirement_embeddings(
                session, job, extracted.requirements, _get_embedder(request)
            )

        session.commit()
        session.refresh(job)
        return _to_response(job, privacy=privacy)


@router.delete(
    "/{job_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Delete a saved job posting and its embeddings/match analyses",
)
def delete_job(
    job_id: uuid.UUID,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> None:
    with request.app.state.session_factory() as session:
        job = _get_user_job(session, user.id, job_id)
        session.delete(job)
        session.commit()


@router.post(
    "/{job_id}/match",
    response_model=MatchAnalysisResponse,
    summary="Run Match Radar comparing a saved job against a resume",
)
def match_job_to_resume(
    job_id: uuid.UUID,
    payload: RunMatchRadarRequest,
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> MatchAnalysisResponse:
    settings = request.app.state.settings
    gateway = get_llm_gateway(request.app) if payload.use_llm else None
    calls: list[CallRecord] = []

    with request.app.state.session_factory() as session:
        job = _get_user_job(session, user.id, job_id)
        resume = session.scalar(
            select(Resume).where(
                Resume.id == payload.resume_id,
                Resume.user_id == user.id,
                Resume.deleted_at.is_(None),
            )
        )
        if resume is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found.")

        reserved_day = None
        if gateway is not None:
            reserved_day = reserve_ai_run(session, user.id, settings.ai_daily_run_limit)
            session.commit()
            if reserved_day is None:
                gateway = None

        response = run_match_radar(
            session,
            user_id=user.id,
            job_posting=job,
            resume=resume,
            embedder=_get_embedder(request),
            gateway=gateway,
            use_llm=payload.use_llm,
            on_call=calls.append,
        )
        if calls:
            add_llm_calls(session, user.id, calls)
        if reserved_day is not None and not response.used_llm:
            refund_ai_run(session, user.id, reserved_day)
        if calls or reserved_day is not None:
            session.commit()
        return response


@router.get(
    "/{job_id}/match",
    response_model=MatchAnalysisResponse,
    summary="Fetch saved Match Radar analysis for a job and resume pair",
)
def read_job_match(
    job_id: uuid.UUID,
    resume_id: Annotated[uuid.UUID, Query(...)],
    request: Request,
    user: Annotated[User, Depends(get_current_user)],
) -> MatchAnalysisResponse:
    with request.app.state.session_factory() as session:
        return get_match_analysis(
            session,
            user_id=user.id,
            job_posting_id=job_id,
            resume_id=resume_id,
        )
