"""Business logic for structured Tailor Runs, Truth Guard re-validation, and atomic Save."""

from __future__ import annotations

import copy
import uuid
from collections.abc import Callable
from datetime import UTC, date, datetime
from typing import Any

from fastapi import HTTPException, status
from resumeai_llm.gateway import LlmGateway
from resumeai_llm.tailor_run import run_semantic_check
from resumeai_llm.truth_guard import SourceEvidence, TruthFlag, validate_proposal
from sqlalchemy import select
from sqlalchemy.orm import Session

from resumeai_api.models.job_posting import JobPosting
from resumeai_api.models.resume import Resume, ResumeVersion
from resumeai_api.models.tailor_run import TailorRun
from resumeai_api.schemas.tailor_run import (
    CreateTailorRunRequest,
    ProposalDecisionRequest,
    RetrySemanticCheckRequest,
    SaveTailorRunRequest,
    SaveTailorRunResponse,
    TailorProposalSchema,
    TailorRunCounts,
    TailorRunResponse,
)
from resumeai_api.services.ai_usage import (
    add_llm_calls,
    refund_ai_run,
    require_ai_run,
)

HIGHLIGHT_SECTIONS = ("work", "projects", "volunteer")
SUMMARY_TARGET_ID = "basics.summary"


def _ensure_stable_bullet_ids(content: dict[str, object]) -> dict[str, object]:
    """Deep-copy resume content and ensure every entry/highlight has a unique stable ID."""
    snap: dict[str, object] = copy.deepcopy(content)
    used_ids: set[str] = {SUMMARY_TARGET_ID}

    for section in HIGHLIGHT_SECTIONS:
        entries = snap.get(section)
        if not isinstance(entries, list):
            continue
        for entry_idx, entry in enumerate(entries):
            if not isinstance(entry, dict):
                continue
            entry_id = str(entry.get("id") or f"{section}-{entry_idx}")
            if entry_id in used_ids:
                entry_id = f"{entry_id}-{uuid.uuid4().hex[:8]}"
            entry["id"] = entry_id
            used_ids.add(entry_id)

            highlights = entry.get("highlights")
            if not isinstance(highlights, list):
                continue
            normalised: list[dict[str, object]] = []
            for b_idx, item in enumerate(highlights):
                if isinstance(item, str):
                    bullet_id = f"{entry_id}:b{b_idx}"
                    text = item
                    confidence = None
                elif isinstance(item, dict):
                    bullet_id = str(item.get("id") or f"{entry_id}:b{b_idx}")
                    text = str(item.get("text") or "")
                    confidence = item.get("confidence")
                else:
                    continue
                if bullet_id in used_ids:
                    bullet_id = f"{entry_id}:b{b_idx}-{uuid.uuid4().hex[:6]}"
                used_ids.add(bullet_id)
                normalised.append({"id": bullet_id, "text": text, "confidence": confidence})
            entry["highlights"] = normalised
    return snap


def _collect_resume_skills(snapshot: dict[str, object]) -> tuple[str, ...]:
    skills_out: list[str] = []
    raw_skills = snapshot.get("skills")
    if isinstance(raw_skills, list):
        for item in raw_skills:
            if not isinstance(item, dict):
                continue
            name = str(item.get("name") or "").strip()
            if name:
                skills_out.append(name)
            keywords = item.get("keywords")
            if isinstance(keywords, list):
                for kw in keywords:
                    if isinstance(kw, str) and kw.strip():
                        skills_out.append(kw.strip())
    return tuple(dict.fromkeys(skills_out))


def _collect_job_terms(job: JobPosting | None) -> tuple[str, ...]:
    if job is None:
        return ()
    terms: list[str] = []
    for req in job.requirements or []:
        if isinstance(req, dict):
            text = str(req.get("text") or "").strip()
            if text:
                terms.append(text)
    return tuple(terms)


def _find_entry_for_target(
    snapshot: dict[str, object], section: str, entry_id: str | None
) -> dict[str, object] | None:
    if section == "basics" or not entry_id:
        return None
    entries = snapshot.get(section)
    if not isinstance(entries, list):
        return None
    for entry in entries:
        if isinstance(entry, dict) and str(entry.get("id")) == entry_id:
            return entry
    return None


def _build_evidence(
    snapshot: dict[str, object],
    proposal: dict[str, object],
    job: JobPosting | None = None,
) -> SourceEvidence:
    source_ids = set(str(sid) for sid in (proposal.get("source_ids") or []))  # type: ignore[attr-defined]
    source_texts: list[str] = []

    basics = snapshot.get("basics")
    if SUMMARY_TARGET_ID in source_ids and isinstance(basics, dict):
        summary = str(basics.get("summary") or "").strip()
        if summary:
            source_texts.append(summary)

    for section in HIGHLIGHT_SECTIONS:
        entries = snapshot.get(section)
        if not isinstance(entries, list):
            continue
        for entry in entries:
            if not isinstance(entry, dict):
                continue
            for bullet in entry.get("highlights") or []:
                if isinstance(bullet, dict) and str(bullet.get("id")) in source_ids:
                    text = str(bullet.get("text") or "").strip()
                    if text:
                        source_texts.append(text)

    if not source_texts:
        orig = str(proposal.get("original_text") or "").strip()
        if orig:
            source_texts.append(orig)

    entry = _find_entry_for_target(
        snapshot,
        str(proposal.get("section") or ""),
        str(proposal["entry_id"]) if proposal.get("entry_id") else None,
    )
    employer: str | None = None
    title: str | None = None
    start_date: str | None = None
    end_date: str | None = None
    if entry is not None:
        employer = str(entry.get("name") or entry.get("organization") or "") or None
        title = str(entry.get("position") or "") or None
        start_date = str(entry.get("startDate") or "") or None
        end_date = str(entry.get("endDate") or "") or None

    return SourceEvidence(
        source_texts=tuple(source_texts),
        employer=employer,
        title=title,
        start_date=start_date,
        end_date=end_date,
        resume_skills=_collect_resume_skills(snapshot),
        job_terms=_collect_job_terms(job),
    )


def _compute_counts(proposals: list[dict[str, object]]) -> TailorRunCounts:
    pending = 0
    accepted = 0
    edited = 0
    rejected = 0
    flagged_unconfirmed = 0
    unverified = 0
    for prop in proposals:
        decision = prop.get("decision", "pending")
        if decision == "pending":
            pending += 1
        elif decision == "accepted":
            accepted += 1
        elif decision == "edited":
            edited += 1
        elif decision == "rejected":
            rejected += 1
        if decision != "rejected":
            if prop.get("semantic_status", "unverified") == "unverified" or not prop.get(
                "rules_ran", False
            ):
                unverified += 1
            flags = prop.get("flags") or []
            if any(isinstance(f, dict) and not f.get("confirmed", False) for f in flags):  # type: ignore[attr-defined]
                flagged_unconfirmed += 1
    return TailorRunCounts(
        total=len(proposals),
        pending=pending,
        accepted=accepted,
        edited=edited,
        rejected=rejected,
        flagged_unconfirmed=flagged_unconfirmed,
        unverified=unverified,
    )


def _to_response(run: TailorRun) -> TailorRunResponse:
    proposals = [TailorProposalSchema.model_validate(p) for p in (run.proposals or [])]
    return TailorRunResponse(
        id=run.id,
        resume_id=run.resume_id,
        job_posting_id=run.job_posting_id,
        tone=run.tone,
        length=run.length,
        language=run.language,
        status=run.status,
        source_resume_version=run.source_resume_version,
        revision=run.revision,
        saved_resume_id=run.saved_resume_id,
        resume_snapshot=run.resume_snapshot or {},
        proposals=proposals,
        counts=_compute_counts(list(run.proposals or [])),
        error_message=run.error_message,
        provider=run.provider,
        model=run.model,
        privacy_report=run.privacy_report,
        created_at=run.created_at,
        updated_at=run.updated_at,
        can_undo=bool(run.decision_history),
    )


def _get_owned_run(
    session: Session, user_id: uuid.UUID, run_id: uuid.UUID, *, lock: bool = False
) -> TailorRun:
    stmt = select(TailorRun).where(TailorRun.id == run_id, TailorRun.user_id == user_id)
    if lock and session.bind is not None and session.bind.dialect.name == "postgresql":
        stmt = stmt.with_for_update()
    run = session.execute(stmt).scalar_one_or_none()
    if run is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tailor run not found")
    return run


def create_tailor_run(
    session: Session,
    user_id: uuid.UUID,
    payload: CreateTailorRunRequest,
    ai_daily_limit: int,
) -> TailorRunResponse:
    resume = session.execute(
        select(Resume).where(
            Resume.id == payload.resume_id,
            Resume.user_id == user_id,
            Resume.deleted_at.is_(None),
        )
    ).scalar_one_or_none()
    if resume is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found")

    job = session.execute(
        select(JobPosting).where(
            JobPosting.id == payload.job_posting_id,
            JobPosting.user_id == user_id,
        )
    ).scalar_one_or_none()
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job posting not found")

    usage_day: date = require_ai_run(session, user_id, ai_daily_limit)
    try:
        snapshot = _ensure_stable_bullet_ids(dict(resume.content or {}))
        run = TailorRun(
            user_id=user_id,
            resume_id=resume.id,
            job_posting_id=job.id,
            tone=payload.tone,
            length=payload.length,
            language=payload.language,
            status="queued",
            source_resume_version=resume.version,
            resume_snapshot=snapshot,
            proposals=[],
            decision_history=[],
            revision=1,
            run_after=datetime.now(UTC),
        )
        session.add(run)
        session.commit()
        session.refresh(run)
    except Exception:
        session.rollback()
        refund_ai_run(session, user_id, usage_day)
        session.commit()
        raise
    return _to_response(run)


def list_tailor_runs(session: Session, user_id: uuid.UUID) -> list[TailorRunResponse]:
    rows = (
        session.execute(
            select(TailorRun)
            .where(TailorRun.user_id == user_id)
            .order_by(TailorRun.created_at.desc())
        )
        .scalars()
        .all()
    )
    return [_to_response(r) for r in rows]


def get_tailor_run(session: Session, user_id: uuid.UUID, run_id: uuid.UUID) -> TailorRunResponse:
    return _to_response(_get_owned_run(session, user_id, run_id))


def get_tailor_run_privacy(
    session: Session, user_id: uuid.UUID, run_id: uuid.UUID
) -> dict[str, object]:
    run = _get_owned_run(session, user_id, run_id)
    return dict(run.privacy_report or {})


def retry_tailor_run(
    session: Session,
    user_id: uuid.UUID,
    run_id: uuid.UUID,
    ai_daily_limit: int,
) -> TailorRunResponse:
    run = _get_owned_run(session, user_id, run_id, lock=True)
    if run.status != "failed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only failed tailor runs can be retried",
        )
    require_ai_run(session, user_id, ai_daily_limit)
    run.status = "queued"
    run.error_message = None
    run.run_after = datetime.now(UTC)
    run.revision += 1
    session.commit()
    session.refresh(run)
    return _to_response(run)


def _require_completed(run: TailorRun) -> None:
    if run.status != "completed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Tailor run must be completed before this action (status: {run.status}).",
        )


def _snapshot_proposed_checks(target: dict[str, Any]) -> None:
    """Persist the original AI proposal's Truth Guard results before overwriting with an edit."""
    if "proposed_flags" not in target or target.get("proposed_flags") is None:
        target["proposed_rules_ran"] = bool(target.get("rules_ran", False))
        target["proposed_flags"] = copy.deepcopy(target.get("flags") or [])
        target["proposed_semantic_status"] = str(target.get("semantic_status", "unverified"))
        target["proposed_semantic_error"] = target.get("semantic_error")


def _restore_proposed_checks(target: dict[str, Any]) -> None:
    """Restore AI proposal Truth Guard results when switching back from edited to accepted."""
    if target.get("proposed_flags") is not None:
        target["rules_ran"] = bool(target.get("proposed_rules_ran", False))
        target["flags"] = copy.deepcopy(target.get("proposed_flags") or [])
        target["semantic_status"] = str(target.get("proposed_semantic_status", "unverified"))
        target["semantic_error"] = target.get("proposed_semantic_error")


def _check_revision(run: TailorRun, expected: int) -> None:
    if run.revision != expected:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "message": "Tailor run has been modified; reload and try again.",
                "current_revision": run.revision,
            },
        )


def _run_checks_for_text(
    text: str,
    evidence: SourceEvidence,
    gateway: LlmGateway | None,
    *,
    language: str,
    known_names: list[str] | None = None,
) -> tuple[list[dict[str, object]], str, str | None, list[Any]]:
    rule_flags: list[TruthFlag] = validate_proposal(text, evidence, language=language)
    flags_out = [f.to_dict() for f in rule_flags]
    calls: list[Any] = []
    if gateway is None:
        return flags_out, "unverified", "LLM provider is not configured for semantic check.", calls
    sem = run_semantic_check(
        gateway,
        text,
        evidence,
        known_names=known_names or (),
        on_call=calls.append,
    )
    flags_out.extend(f.to_dict() for f in sem.flags)
    return flags_out, sem.status, sem.error, calls


def _compact_undo_entry(
    action: str,
    target_id: str | None,
    before: list[dict[str, Any]],
    after: list[dict[str, Any]],
) -> dict[str, object]:
    """Store only the changed proposal entries for compact undo history."""
    after_by_id = {str(p.get("target_id")): p for p in after}
    deltas: list[dict[str, object]] = []
    for prop in before:
        tid = str(prop.get("target_id"))
        if after_by_id.get(tid) != prop:
            deltas.append({"target_id": tid, "previous": copy.deepcopy(prop)})
    return {
        "action": action,
        "target_id": target_id,
        "at": datetime.now(UTC).isoformat(),
        "deltas": deltas,
    }


def apply_decision(
    session: Session,
    user_id: uuid.UUID,
    run_id: uuid.UUID,
    payload: ProposalDecisionRequest,
    *,
    gateway: LlmGateway | None = None,
    user_name: str | None = None,
    ai_daily_limit: int = 20,
) -> TailorRunResponse:
    # Phase 1: Validate ownership, status, revision, and inputs before releasing any lock.
    run = _get_owned_run(session, user_id, run_id, lock=False)
    _require_completed(run)
    _check_revision(run, payload.revision)

    proposals: list[dict[str, Any]] = copy.deepcopy(list(run.proposals or []))
    history: list[dict[str, object]] = copy.deepcopy(list(run.decision_history or []))

    if payload.action == "undo":
        if not history:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Nothing to undo")
        last = history.pop()
        deltas_raw = last.get("deltas")
        legacy_raw = last.get("proposals")
        if isinstance(deltas_raw, list):
            prev_by_id: dict[str, dict[str, Any]] = {
                str(d["target_id"]): d["previous"]
                for d in deltas_raw
                if isinstance(d, dict) and "target_id" in d and isinstance(d.get("previous"), dict)
            }
            for idx, prop in enumerate(proposals):
                tid = str(prop.get("target_id"))
                if tid in prev_by_id:
                    proposals[idx] = copy.deepcopy(prev_by_id[tid])
        elif isinstance(legacy_raw, list):
            proposals = [p for p in legacy_raw if isinstance(p, dict)]
        run = _get_owned_run(session, user_id, run_id, lock=True)
        _check_revision(run, payload.revision)
        run.proposals = proposals
        run.decision_history = history
        run.revision += 1
        session.commit()
        session.refresh(run)
        return _to_response(run)

    # For edits, sanitize input and run LLM check OUTSIDE the DB row lock.
    edit_check_result: tuple[list[dict[str, object]], str, str | None, list[Any]] | None = None
    usage_day: date | None = None
    new_text: str | None = None
    if payload.action == "edit":
        if not payload.target_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="target_id is required for this action",
            )
        raw_text = payload.edited_text or ""
        if "\x00" in raw_text:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="edited_text cannot contain null characters",
            )
        new_text = raw_text.strip()
        if not new_text:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="edited_text cannot be empty",
            )
        if len(new_text) > 2000:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="edited_text cannot exceed 2000 characters",
            )
        target_snap = next((p for p in proposals if p.get("target_id") == payload.target_id), None)
        if target_snap is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Proposal '{payload.target_id}' not found",
            )
        job = session.get(JobPosting, run.job_posting_id)
        ev = _build_evidence(dict(run.resume_snapshot or {}), target_snap, job)
        known_names = [user_name] if user_name else []
        if gateway is not None:
            usage_day = require_ai_run(session, user_id, ai_daily_limit)
            session.commit()
        edit_check_result = _run_checks_for_text(
            new_text, ev, gateway, language=run.language, known_names=known_names
        )
        flags_out, sem_status, _sem_err, calls = edit_check_result
        if calls:
            add_llm_calls(session, user_id, calls)
        if usage_day is not None and sem_status == "unverified":
            refund_ai_run(session, user_id, usage_day)
        session.commit()

    # Phase 2: Lock row, re-check status and revision, apply atomically.
    run = _get_owned_run(session, user_id, run_id, lock=True)
    _require_completed(run)
    _check_revision(run, payload.revision)

    before_proposals: list[dict[str, Any]] = copy.deepcopy(list(run.proposals or []))
    proposals = copy.deepcopy(before_proposals)
    history = copy.deepcopy(list(run.decision_history or []))

    if payload.action == "accept_all":
        for prop in proposals:
            if prop.get("decision") == "pending":
                _restore_proposed_checks(prop)
                prop["decision"] = "accepted"
        # Accept all NEVER clears any flag.
    elif payload.action == "reject_all":
        for prop in proposals:
            prop["decision"] = "rejected"
    else:
        if not payload.target_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="target_id is required for this action",
            )
        target = next((p for p in proposals if p.get("target_id") == payload.target_id), None)
        if target is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Proposal '{payload.target_id}' not found",
            )

        if payload.action == "accept":
            # Restore original AI proposal checks so Edit -> Accept can never bypass Truth Guard.
            _restore_proposed_checks(target)
            target["decision"] = "accepted"
        elif payload.action == "reject":
            target["decision"] = "rejected"
        elif payload.action == "confirm_flags":
            if target.get("semantic_status") == "unverified":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Unverified proposals cannot be confirmed; retry check or reject.",
                )
            for flag in target.get("flags") or []:
                if isinstance(flag, dict):
                    flag["confirmed"] = True
        elif payload.action == "edit":
            assert new_text is not None and edit_check_result is not None
            _snapshot_proposed_checks(target)
            flags_out, sem_status, sem_err, _calls = edit_check_result
            target["edited_text"] = new_text
            target["decision"] = "edited"
            target["edited_rules_ran"] = True
            target["edited_flags"] = copy.deepcopy(flags_out)
            target["edited_semantic_status"] = sem_status
            target["edited_semantic_error"] = sem_err
            target["rules_ran"] = True
            target["flags"] = flags_out
            target["semantic_status"] = sem_status
            target["semantic_error"] = sem_err

    history.append(
        _compact_undo_entry(payload.action, payload.target_id, before_proposals, proposals)
    )
    run.proposals = proposals
    run.decision_history = history
    run.revision += 1
    session.commit()
    session.refresh(run)
    return _to_response(run)


def retry_semantic_check_for_proposal(
    session: Session,
    user_id: uuid.UUID,
    run_id: uuid.UUID,
    payload: RetrySemanticCheckRequest,
    *,
    gateway: LlmGateway | None = None,
    user_name: str | None = None,
    ai_daily_limit: int = 20,
) -> TailorRunResponse:
    # Phase 1: Validate without holding DB row lock during the LLM call.
    run = _get_owned_run(session, user_id, run_id, lock=False)
    _require_completed(run)
    _check_revision(run, payload.revision)

    proposals_snap: list[dict[str, Any]] = copy.deepcopy(list(run.proposals or []))
    target_snap = next((p for p in proposals_snap if p.get("target_id") == payload.target_id), None)
    if target_snap is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Proposal '{payload.target_id}' not found",
        )

    is_edited = target_snap.get("decision") == "edited" and bool(target_snap.get("edited_text"))
    text_to_check = str(target_snap["edited_text"] if is_edited else target_snap["proposed_text"])
    job = session.get(JobPosting, run.job_posting_id)
    ev = _build_evidence(dict(run.resume_snapshot or {}), target_snap, job)
    known_names = [user_name] if user_name else []

    language = run.language
    usage_day: date | None = None
    if gateway is not None:
        usage_day = require_ai_run(session, user_id, ai_daily_limit)
        session.commit()

    flags_out, sem_status, sem_err, calls = _run_checks_for_text(
        text_to_check, ev, gateway, language=language, known_names=known_names
    )
    if calls:
        add_llm_calls(session, user_id, calls)
    if usage_day is not None and sem_status == "unverified":
        refund_ai_run(session, user_id, usage_day)
    session.commit()

    # Phase 2: Lock row, verify revision, persist check result.
    run = _get_owned_run(session, user_id, run_id, lock=True)
    _require_completed(run)
    _check_revision(run, payload.revision)

    proposals: list[dict[str, Any]] = copy.deepcopy(list(run.proposals or []))
    target = next((p for p in proposals if p.get("target_id") == payload.target_id), None)
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Proposal '{payload.target_id}' not found",
        )

    target["rules_ran"] = True
    target["flags"] = flags_out
    target["semantic_status"] = sem_status
    target["semantic_error"] = sem_err
    if is_edited:
        target["edited_rules_ran"] = True
        target["edited_flags"] = copy.deepcopy(flags_out)
        target["edited_semantic_status"] = sem_status
        target["edited_semantic_error"] = sem_err
    else:
        target["proposed_rules_ran"] = True
        target["proposed_flags"] = copy.deepcopy(flags_out)
        target["proposed_semantic_status"] = sem_status
        target["proposed_semantic_error"] = sem_err

    run.proposals = proposals
    run.revision += 1
    session.commit()
    session.refresh(run)
    return _to_response(run)


def apply_proposals_to_snapshot(
    snapshot: dict[str, object], proposals: list[dict[str, object]]
) -> dict[str, object]:
    """Build the saved resume content from the immutable snapshot and user decisions.

    Rejected proposals leave the original snapshot untouched.
    """
    result = copy.deepcopy(snapshot)
    decisions_by_id: dict[str, dict[str, object]] = {
        str(p["target_id"]): p for p in proposals if p.get("target_id")
    }

    summary_prop = decisions_by_id.get(SUMMARY_TARGET_ID)
    if summary_prop is not None:
        decision = summary_prop.get("decision")
        basics = result.get("basics")
        if isinstance(basics, dict):
            if decision == "accepted":
                basics["summary"] = str(summary_prop["proposed_text"])
            elif decision == "edited" and summary_prop.get("edited_text"):
                basics["summary"] = str(summary_prop["edited_text"])

    for section in HIGHLIGHT_SECTIONS:
        entries = result.get(section)
        if not isinstance(entries, list):
            continue
        for entry in entries:
            if not isinstance(entry, dict):
                continue
            highlights = entry.get("highlights")
            if not isinstance(highlights, list):
                continue
            for bullet in highlights:
                if not isinstance(bullet, dict):
                    continue
                prop = decisions_by_id.get(str(bullet.get("id")))
                if prop is None:
                    continue
                decision = prop.get("decision")
                if decision == "accepted":
                    bullet["text"] = str(prop["proposed_text"])
                elif decision == "edited" and prop.get("edited_text"):
                    bullet["text"] = str(prop["edited_text"])
    return result


def save_tailor_run(
    session: Session,
    user_id: uuid.UUID,
    run_id: uuid.UUID,
    payload: SaveTailorRunRequest,
    *,
    after_resume_insert: Callable[[Session, Resume], None] | None = None,
) -> SaveTailorRunResponse:
    """Atomically save a verified tailor run as a new resume + version in ONE transaction.

    Does NOT call ``services/resumes.create_resume`` because that helper commits internally.
    """
    try:
        run = _get_owned_run(session, user_id, run_id, lock=True)
        _require_completed(run)

        # Idempotent repeated Save returns the already-created resume unless trashed.
        if run.saved_resume_id is not None:
            existing = session.get(Resume, run.saved_resume_id)
            if existing is not None:
                if existing.deleted_at is not None:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=(
                            "The saved resume is currently in the trash. "
                            "Restore it from trash or start a new tailor run."
                        ),
                    )
                return SaveTailorRunResponse(
                    run_id=run.id,
                    saved_resume_id=existing.id,
                    title=existing.title,
                    version=existing.version,
                    already_saved=True,
                )

        _check_revision(run, payload.revision)

        proposals = list(run.proposals or [])
        pending_ids = [str(p.get("target_id")) for p in proposals if p.get("decision") == "pending"]
        if pending_ids:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "message": "Resolve all pending proposals before saving.",
                    "pending_target_ids": pending_ids,
                },
            )

        unverified_ids: list[str] = []
        unconfirmed_flag_ids: list[str] = []
        for prop in proposals:
            if prop.get("decision") not in ("accepted", "edited"):
                continue
            tid = str(prop.get("target_id"))
            if not prop.get("rules_ran", False) or (
                prop.get("semantic_status", "unverified") == "unverified"
            ):
                unverified_ids.append(tid)
            flags = prop.get("flags") or []
            if any(isinstance(f, dict) and not f.get("confirmed", False) for f in flags):  # type: ignore[attr-defined]
                unconfirmed_flag_ids.append(tid)

        if unverified_ids or unconfirmed_flag_ids:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "message": "All accepted or edited proposals must be verified before saving.",
                    "unverified_target_ids": unverified_ids,
                    "unconfirmed_flag_target_ids": unconfirmed_flag_ids,
                },
            )

        content = apply_proposals_to_snapshot(dict(run.resume_snapshot or {}), proposals)
        if run.language != "auto" and any(
            p.get("decision") in ("accepted", "edited") for p in proposals
        ):
            # The section headings follow the text.
            meta = content.get("meta")
            content["meta"] = {**(meta if isinstance(meta, dict) else {}), "locale": run.language}
        source_resume = session.get(Resume, run.resume_id)
        job = session.get(JobPosting, run.job_posting_id)
        default_title = (
            f"{source_resume.title} — {job.title}"
            if source_resume and job
            else (source_resume.title if source_resume else "Tailored Resume")
        )
        title = (payload.title or default_title).strip()[:255]

        new_resume = Resume(
            user_id=user_id,
            title=title,
            template_id=source_resume.template_id if source_resume else None,
            version=1,
            content=content,
            source_type=source_resume.source_type if source_resume else None,
            parent_resume_id=run.resume_id,
            parent_version=run.source_resume_version,
            tailored_for=job.title[:255] if job and job.title else None,
        )
        session.add(new_resume)
        session.flush()

        if after_resume_insert is not None:
            after_resume_insert(session, new_resume)

        first_version = ResumeVersion(
            user_id=user_id,
            resume_id=new_resume.id,
            version=1,
            title=new_resume.title,
            content=copy.deepcopy(content),
            change_summary=f"Saved from tailor run {run.id}",
        )
        session.add(first_version)
        run.saved_resume_id = new_resume.id
        run.revision += 1
        session.commit()
        return SaveTailorRunResponse(
            run_id=run.id,
            saved_resume_id=new_resume.id,
            title=new_resume.title,
            version=new_resume.version,
            already_saved=False,
        )
    except HTTPException:
        session.rollback()
        raise
    except Exception:
        session.rollback()
        raise
