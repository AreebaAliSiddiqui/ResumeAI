"""Application tracker: board moves, history, contacts, notes and statistics."""

import uuid
from collections import Counter
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from pydantic import BaseModel
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError

from resumeai_api.models.application import Application, Contact, Note
from resumeai_api.models.job_posting import JobPosting
from resumeai_api.models.letter import Letter
from resumeai_api.models.resume import Resume, ResumeVersion
from resumeai_api.models.tailor_run import TailorRun
from resumeai_api.rendering.view import plain_inline
from resumeai_api.repositories.base import UserScopedRepository
from resumeai_api.repositories.entities import (
    ApplicationRepository,
    ContactRepository,
    NoteRepository,
)
from resumeai_api.schemas.application import (
    ApplicationDetail,
    ApplicationLetter,
    ApplicationResume,
    ApplicationStats,
    ApplicationSummary,
    ContactRequest,
    ContactResponse,
    CreateApplicationRequest,
    NoteRequest,
    NoteResponse,
    UpdateApplicationRequest,
    WeekStats,
)
from resumeai_api.services.facts import get_owned_job

MAX_APPLICATIONS = 1000
MAX_CONTACTS = 50
MAX_NOTES = 200
STATS_WEEKS = 12

SENT = frozenset({"applied", "interview", "offer"})
ANSWERED = frozenset({"interview", "offer", "rejected"})
SALARY_FIELDS = ("salary_min", "salary_max", "salary_currency", "salary_period")
CONFLICT = "This application was changed somewhere else. Reload it and try again."


def _invalid(detail: str) -> HTTPException:
    return HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=detail)


def _utc(value: datetime | None) -> datetime | None:
    # SQLite drops the time zone. Everything is stored in UTC.
    return value.replace(tzinfo=UTC) if value is not None and value.tzinfo is None else value


def _get_application(
    session: Session, user_id: uuid.UUID, application_id: uuid.UUID
) -> Application:
    application = ApplicationRepository(session).get(user_id=user_id, record_id=application_id)
    if application is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Application not found.")
    return application


def _get_job(session: Session, application: Application) -> JobPosting | None:
    if application.job_posting_id is None:
        return None
    return session.scalar(
        select(JobPosting).where(
            JobPosting.id == application.job_posting_id, JobPosting.user_id == application.user_id
        )
    )


def _summary(application: Application, job: JobPosting | None) -> ApplicationSummary:
    return ApplicationSummary.model_validate(
        {
            "id": application.id,
            "status": application.status,
            "job_posting_id": application.job_posting_id,
            "job_title": job.title if job else application.job_title,
            "job_company": job.company if job else application.job_company,
            "applied_at": _utc(application.applied_at),
            "responded_at": _utc(application.responded_at),
            "follow_up_on": application.follow_up_on,
            **{field: getattr(application, field) for field in SALARY_FIELDS},
            "revision": application.revision,
            "created_at": _utc(application.created_at),
            "updated_at": _utc(application.updated_at),
        }
    )


def _current_letter(session: Session, application: Application) -> str | None:
    """The saved cover letter as plain text, with one paragraph per line."""
    if application.job_posting_id is None:
        return None
    body = session.scalar(
        select(Letter.body).where(
            Letter.job_posting_id == application.job_posting_id,
            Letter.user_id == application.user_id,
            Letter.kind == "cover_letter",
        )
    )
    lines = (plain_inline(line) for line in (body or "").splitlines())
    return "\n".join(line for line in lines if line) or None


def _letter(session: Session, application: Application) -> ApplicationLetter | None:
    if application.applied_at is not None:
        text = application.letter_snapshot
        return ApplicationLetter(text=text, source="snapshot") if text else None
    text = _current_letter(session, application)
    return ApplicationLetter(text=text, source="current") if text else None


def _resume(session: Session, application: Application) -> ApplicationResume | None:
    if application.resume_title is None or application.resume_version is None:
        return None
    resume_id = session.scalar(
        select(Resume.id)
        .join(ResumeVersion, ResumeVersion.resume_id == Resume.id)
        .where(
            ResumeVersion.id == application.resume_version_id,
            Resume.user_id == application.user_id,
            Resume.deleted_at.is_(None),
        )
    )
    return ApplicationResume(
        resume_id=resume_id,
        version_id=application.resume_version_id if resume_id else None,
        title=application.resume_title,
        version=application.resume_version,
    )


def _contact(contact: Contact) -> ContactResponse:
    return ContactResponse.model_validate(contact, from_attributes=True)


def _note(note: Note) -> NoteResponse:
    return NoteResponse.model_validate(note, from_attributes=True)


def _detail(session: Session, application: Application) -> ApplicationDetail:
    job = _get_job(session, application)
    contacts = session.scalars(
        select(Contact)
        .where(Contact.application_id == application.id, Contact.user_id == application.user_id)
        .order_by(Contact.created_at, Contact.id)
    )
    notes = session.scalars(
        select(Note)
        .where(Note.application_id == application.id, Note.user_id == application.user_id)
        .order_by(Note.created_at.desc(), Note.id)
    )
    return ApplicationDetail(
        **_summary(application, job).model_dump(),
        job_location=job.location if job else None,
        job_url=job.source_url if job else None,
        resume=_resume(session, application),
        letter=_letter(session, application),
        contacts=[_contact(contact) for contact in contacts],
        notes=[_note(note) for note in notes],
    )


def list_applications(session: Session, user_id: uuid.UUID) -> list[ApplicationSummary]:
    rows = session.execute(
        select(Application, JobPosting)
        .outerjoin(
            JobPosting,
            (JobPosting.id == Application.job_posting_id) & (JobPosting.user_id == user_id),
        )
        .where(Application.user_id == user_id)
        .order_by(Application.updated_at.desc(), Application.id)
        .limit(MAX_APPLICATIONS)
    )
    return [_summary(application, job) for application, job in rows]


def get_application(
    session: Session, user_id: uuid.UUID, application_id: uuid.UUID
) -> ApplicationDetail:
    return _detail(session, _get_application(session, user_id, application_id))


def _set_applied(session: Session, application: Application, when: datetime) -> None:
    """Set the date. The first time, also keep the cover letter as it is now."""
    if application.applied_at is None:
        application.letter_snapshot = _current_letter(session, application)
    application.applied_at = when


def _record_status(session: Session, application: Application) -> None:
    """Fill in the dates that the status implies, without replacing earlier ones."""
    now = datetime.now(UTC)
    if application.status in SENT and application.applied_at is None:
        _set_applied(session, application, now)
    applied = _utc(application.applied_at)
    if application.status in ANSWERED and applied is not None and application.responded_at is None:
        # The date can be a little ahead: the clock of the user, or a day without a time.
        application.responded_at = max(now, applied)


def _link_resume(session: Session, application: Application, version_id: uuid.UUID | None) -> None:
    if version_id is None:
        application.resume_version_id = None
        application.resume_title = None
        application.resume_version = None
        return
    version = session.scalar(
        select(ResumeVersion)
        .join(Resume, Resume.id == ResumeVersion.resume_id)
        .where(
            ResumeVersion.id == version_id,
            ResumeVersion.user_id == application.user_id,
            Resume.user_id == application.user_id,
            Resume.deleted_at.is_(None),
        )
    )
    if version is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Resume version not found.")
    application.resume_version_id = version.id
    application.resume_title = version.title
    application.resume_version = version.version


def _tailored_version(session: Session, user_id: uuid.UUID, job_id: uuid.UUID) -> uuid.UUID | None:
    """The newest version of the resume that was last tailored for the job."""
    return session.scalar(
        select(ResumeVersion.id)
        .join(Resume, Resume.id == ResumeVersion.resume_id)
        .join(TailorRun, TailorRun.saved_resume_id == Resume.id)
        .where(
            TailorRun.user_id == user_id,
            TailorRun.job_posting_id == job_id,
            Resume.user_id == user_id,
            Resume.deleted_at.is_(None),
        )
        .order_by(TailorRun.created_at.desc(), ResumeVersion.version.desc())
        .limit(1)
    )


def create_application(
    session: Session, user_id: uuid.UUID, payload: CreateApplicationRequest
) -> ApplicationDetail:
    job = get_owned_job(session, user_id, payload.job_posting_id)
    count = session.scalar(
        select(func.count()).select_from(Application).where(Application.user_id == user_id)
    )
    if (count or 0) >= MAX_APPLICATIONS:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            detail=f"You can track up to {MAX_APPLICATIONS} applications. Delete one first.",
        )
    application = Application(
        user_id=user_id,
        job_posting_id=job.id,
        job_title=job.title,
        job_company=job.company,
        status=payload.status,
    )
    _link_resume(session, application, _tailored_version(session, user_id, job.id))
    _record_status(session, application)
    try:
        ApplicationRepository(session).create(user_id=user_id, record=application)
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT, detail="This job is already in your tracker."
        ) from exc
    session.commit()
    return _detail(session, application)


def _apply_dates(
    session: Session, application: Application, payload: UpdateApplicationRequest
) -> None:
    sent = payload.model_fields_set
    # Allows for clocks that differ, and for a date without a time in any time zone.
    latest = datetime.now(UTC) + timedelta(days=1)
    for field in ("applied_at", "responded_at"):
        value = getattr(payload, field)
        if value is None:
            continue
        if value.tzinfo is None:
            raise _invalid("Dates need a time zone.")
        if value > latest or value.year < 2000:
            raise _invalid("Enter a date that is not in the future.")
    if "applied_at" in sent:
        if payload.applied_at is None:
            application.applied_at = None
            application.responded_at = None
            application.letter_snapshot = None
        else:
            _set_applied(session, application, payload.applied_at.astimezone(UTC))
    if "responded_at" in sent:
        value = payload.responded_at
        application.responded_at = value.astimezone(UTC) if value else None
    if "follow_up_on" in sent and payload.follow_up_on != application.follow_up_on:
        # "Today" may still be yesterday in UTC for the user.
        earliest = datetime.now(UTC).date() - timedelta(days=1)
        if payload.follow_up_on is not None and payload.follow_up_on < earliest:
            raise _invalid("Choose a follow-up date that is not in the past.")
        application.follow_up_on = payload.follow_up_on


def _require_consistent(application: Application) -> None:
    applied, responded = _utc(application.applied_at), _utc(application.responded_at)
    if application.status in SENT and applied is None:
        raise _invalid("Move the application back to Saved to clear the date you applied.")
    if applied is None and responded is not None:
        raise _invalid("Add the date you applied before the date of the response.")
    if application.status in ANSWERED and applied is not None and responded is None:
        raise _invalid("Move the application back to Applied to clear the date of the response.")
    if applied is not None and responded is not None and responded < applied:
        raise _invalid("The response cannot be earlier than the date you applied.")
    low, high = application.salary_min, application.salary_max
    if low is not None and high is not None and low > high:
        raise _invalid("The lowest salary cannot be more than the highest.")


def update_application(
    session: Session,
    user_id: uuid.UUID,
    application_id: uuid.UUID,
    payload: UpdateApplicationRequest,
) -> ApplicationDetail:
    application = _get_application(session, user_id, application_id)
    if application.revision != payload.revision:
        raise HTTPException(status.HTTP_409_CONFLICT, detail=CONFLICT)
    sent = payload.model_fields_set
    with session.no_autoflush:
        if "resume_version_id" in sent and (
            payload.resume_version_id != application.resume_version_id
            or payload.resume_version_id is None
        ):
            _link_resume(session, application, payload.resume_version_id)
        for field in SALARY_FIELDS:
            if field in sent:
                setattr(application, field, getattr(payload, field))
        had_applied = application.applied_at is not None
        _apply_dates(session, application, payload)
        moved = payload.status is not None and payload.status != application.status
        if payload.status is not None:
            application.status = payload.status
        # Rejected without ever being sent has no dates. Adding the first one implies the second.
        added = not had_applied and application.applied_at is not None
        if moved or (added and "responded_at" not in sent):
            _record_status(session, application)
        _require_consistent(application)
    try:
        session.commit()
    except StaleDataError as exc:
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, detail=CONFLICT) from exc
    return _detail(session, application)


def delete_application(session: Session, user_id: uuid.UUID, application_id: uuid.UUID) -> None:
    application = _get_application(session, user_id, application_id)
    try:
        ApplicationRepository(session).delete(user_id=user_id, record_id=application.id)
        session.commit()
    except StaleDataError as exc:
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, detail=CONFLICT) from exc


def keep_job_details(session: Session, job: JobPosting) -> None:
    """Copy the job's name to its application before the job is deleted. The caller commits."""
    session.execute(
        update(Application)
        .where(Application.job_posting_id == job.id, Application.user_id == job.user_id)
        .values(job_title=job.title, job_company=job.company, updated_at=Application.updated_at)
    )


def _add_child[T: (Contact, Note)](
    session: Session,
    repository: UserScopedRepository[T],
    model: type[T],
    record: T,
    limit: int,
) -> T:
    count = session.scalar(
        select(func.count()).select_from(model).where(model.application_id == record.application_id)
    )
    if (count or 0) >= limit:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            detail=f"An application can have up to {limit} {model.__tablename__}.",
        )
    created = repository.create(user_id=record.user_id, record=record)
    session.commit()
    return created


def _update_child[T: (Contact, Note)](
    session: Session,
    repository: UserScopedRepository[T],
    user_id: uuid.UUID,
    record_id: uuid.UUID,
    payload: BaseModel,
    name: str,
) -> T:
    record = repository.update(user_id=user_id, record_id=record_id, values=payload.model_dump())
    if record is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"{name} not found.")
    session.commit()
    return record


def add_contact(
    session: Session, user_id: uuid.UUID, application_id: uuid.UUID, payload: ContactRequest
) -> ContactResponse:
    application = _get_application(session, user_id, application_id)
    record = Contact(user_id=user_id, application_id=application.id, **payload.model_dump())
    return _contact(_add_child(session, ContactRepository(session), Contact, record, MAX_CONTACTS))


def update_contact(
    session: Session, user_id: uuid.UUID, contact_id: uuid.UUID, payload: ContactRequest
) -> ContactResponse:
    repository = ContactRepository(session)
    return _contact(_update_child(session, repository, user_id, contact_id, payload, "Contact"))


def delete_contact(session: Session, user_id: uuid.UUID, contact_id: uuid.UUID) -> None:
    if not ContactRepository(session).delete(user_id=user_id, record_id=contact_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Contact not found.")
    session.commit()


def add_note(
    session: Session, user_id: uuid.UUID, application_id: uuid.UUID, payload: NoteRequest
) -> NoteResponse:
    application = _get_application(session, user_id, application_id)
    record = Note(user_id=user_id, application_id=application.id, body=payload.body)
    return _note(_add_child(session, NoteRepository(session), Note, record, MAX_NOTES))


def update_note(
    session: Session, user_id: uuid.UUID, note_id: uuid.UUID, payload: NoteRequest
) -> NoteResponse:
    return _note(_update_child(session, NoteRepository(session), user_id, note_id, payload, "Note"))


def delete_note(session: Session, user_id: uuid.UUID, note_id: uuid.UUID) -> None:
    if not NoteRepository(session).delete(user_id=user_id, record_id=note_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Note not found.")
    session.commit()


def _week_start(day: date) -> date:
    return day - timedelta(days=day.weekday())


def get_stats(
    session: Session, user_id: uuid.UUID, zone: ZoneInfo, *, now: datetime | None = None
) -> ApplicationStats:
    """Count sent applications by the week they were sent in, in the user's time zone."""
    rows = session.execute(
        select(Application.applied_at, Application.responded_at).where(
            Application.user_id == user_id, Application.applied_at.is_not(None)
        )
    ).all()
    applied: Counter[date] = Counter()
    responded: Counter[date] = Counter()
    for applied_at, responded_at in rows:
        sent_at = _utc(applied_at)
        if sent_at is None:
            continue
        week = _week_start(sent_at.astimezone(zone).date())
        applied[week] += 1
        responded[week] += responded_at is not None
    this_week = _week_start((now or datetime.now(UTC)).astimezone(zone).date())
    weeks = [this_week - timedelta(weeks=age) for age in reversed(range(STATS_WEEKS))]
    total, answered = applied.total(), responded.total()
    return ApplicationStats(
        applied=total,
        responded=answered,
        response_rate=answered / total if total else None,
        weeks=[
            WeekStats(week_start=week, applied=applied[week], responded=responded[week])
            for week in weeks
        ],
    )
