"""Structured Tailor Run worker: claims queued runs, calls LLM, runs Truth Guard."""

from __future__ import annotations

import logging
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from typing import Any

import psycopg
from psycopg.rows import DictRow, dict_row
from psycopg.types.json import Jsonb
from resumeai_llm.errors import ProvidersUnavailableError
from resumeai_llm.gateway import CallRecord, LlmGateway
from resumeai_llm.tailor_run import (
    TailorTargetInput,
    generate_tailor_proposals,
    run_semantic_check,
)
from resumeai_llm.truth_guard import SourceEvidence, validate_proposal

from resumeai_worker.settings import WorkerSettings

logger = logging.getLogger("resumeai_worker.tailor_run")

STALE_RUN_MINUTES = 15
MAX_WAIT_HOURS = 6
MAX_RETRY_MINUTES = 30
SEMANTIC_WORKERS = 4
HIGHLIGHT_SECTIONS = ("work", "projects", "volunteer")
SUMMARY_TARGET_ID = "basics.summary"

PROVIDERS_BUSY_ERROR = "All AI providers have been busy for hours. Please retry later."
UNEXPECTED_ERROR = "Something went wrong while tailoring your resume. Please retry."

CLAIM_RUN_SQL = """
UPDATE tailor_runs SET status = 'processing', updated_at = now()
WHERE id = (
    SELECT id FROM tailor_runs
    WHERE (status = 'queued' AND (run_after IS NULL OR run_after <= now()))
       OR (status = 'processing'
           AND updated_at < now() - make_interval(mins => %(stale)s))
    ORDER BY created_at
    FOR UPDATE SKIP LOCKED
    LIMIT 1
)
RETURNING id, user_id, resume_id, job_posting_id, tone, length, language, resume_snapshot,
    created_at,
    (SELECT name FROM users WHERE users.id = tailor_runs.user_id) AS user_name,
    (SELECT description FROM job_postings WHERE job_postings.id = tailor_runs.job_posting_id)
        AS job_description,
    (SELECT requirements FROM job_postings WHERE job_postings.id = tailor_runs.job_posting_id)
        AS job_requirements
"""

REFUND_AI_SQL = """
UPDATE ai_usage_days
SET runs = GREATEST(0, runs - 1)
WHERE user_id = %s AND day = %s
"""

INSERT_LLM_CALL_SQL = """
INSERT INTO llm_calls (
    id, user_id, task, prompt_version, provider, model, status,
    latency_ms, input_tokens, output_tokens, created_at, updated_at
) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, now(), now())
"""


def _extract_targets(snapshot: dict[str, Any]) -> tuple[list[TailorTargetInput], dict[str, Any]]:
    """Build ordered target list and entry metadata lookup from immutable snapshot."""
    targets: list[TailorTargetInput] = []
    meta: dict[str, dict[str, Any]] = {}

    basics = snapshot.get("basics")
    if isinstance(basics, dict):
        summary = str(basics.get("summary") or "").strip()
        if summary:
            targets.append(
                TailorTargetInput(
                    target_id=SUMMARY_TARGET_ID,
                    section="basics",
                    entry_label="Summary",
                    original_text=summary,
                )
            )
            meta[SUMMARY_TARGET_ID] = {
                "section": "basics",
                "entry_id": None,
                "entry_label": "Summary",
                "original_text": summary,
                "employer": None,
                "title": None,
                "start_date": None,
                "end_date": None,
            }

    for section in HIGHLIGHT_SECTIONS:
        entries = snapshot.get(section)
        if not isinstance(entries, list):
            continue
        for entry in entries:
            if not isinstance(entry, dict):
                continue
            entry_id = str(entry.get("id") or "")
            employer = str(entry.get("name") or entry.get("organization") or "") or None
            title = str(entry.get("position") or "") or None
            start_date = str(entry.get("startDate") or "") or None
            end_date = str(entry.get("endDate") or "") or None
            label = " — ".join(p for p in (employer, title) if p) or section.capitalize()
            for bullet in entry.get("highlights") or []:
                if not isinstance(bullet, dict):
                    continue
                bid = str(bullet.get("id") or "")
                btext = str(bullet.get("text") or "").strip()
                if not bid or not btext:
                    continue
                targets.append(
                    TailorTargetInput(
                        target_id=bid,
                        section=section,
                        entry_label=label,
                        original_text=btext,
                        employer=employer,
                        title=title,
                        start_date=start_date,
                        end_date=end_date,
                    )
                )
                meta[bid] = {
                    "section": section,
                    "entry_id": entry_id or None,
                    "entry_label": label,
                    "original_text": btext,
                    "employer": employer,
                    "title": title,
                    "start_date": start_date,
                    "end_date": end_date,
                }
    return targets, meta


def _collect_skills(snapshot: dict[str, Any]) -> tuple[str, ...]:
    out: list[str] = []
    for item in snapshot.get("skills") or []:
        if not isinstance(item, dict):
            continue
        if name := str(item.get("name") or "").strip():
            out.append(name)
        for kw in item.get("keywords") or []:
            if isinstance(kw, str) and kw.strip():
                out.append(kw.strip())
    return tuple(dict.fromkeys(out))


def execute_tailor_run(
    row: DictRow,
    gateway: LlmGateway,
) -> tuple[list[dict[str, object]], dict[str, object], str | None, str | None, list[CallRecord]]:
    """Generate proposals and run rule + parallel semantic Truth Guard checks."""
    snapshot: dict[str, Any] = dict(row.get("resume_snapshot") or {})
    job_description = str(row.get("job_description") or "")
    job_terms = tuple(
        str(req.get("text") or "").strip()
        for req in (row.get("job_requirements") or [])
        if isinstance(req, dict) and str(req.get("text") or "").strip()
    )
    resume_skills = _collect_skills(snapshot)
    known_names = [str(row["user_name"])] if row.get("user_name") else []

    language = str(row.get("language") or "auto")
    targets, meta = _extract_targets(snapshot)
    calls: list[CallRecord] = []
    calls_lock = threading.Lock()

    def _record_call(call: CallRecord) -> None:
        with calls_lock:
            calls.append(call)

    if not targets:
        return [], {"redactions": {}, "sent_text": ""}, None, None, calls

    gen_result = generate_tailor_proposals(
        gateway,
        targets,
        job_description,
        tone=str(row.get("tone") or "balanced"),
        length=str(row.get("length") or "same"),
        language=language,
        known_names=known_names,
        on_call=_record_call,
    )

    def _check_one(item: Any) -> dict[str, object]:
        info = meta[item.target_id]
        ev = SourceEvidence(
            source_texts=(info["original_text"],),
            employer=info["employer"],
            title=info["title"],
            start_date=info["start_date"],
            end_date=info["end_date"],
            resume_skills=resume_skills,
            job_terms=job_terms,
        )
        rule_flags = validate_proposal(item.proposed_text, ev, language=language)
        sem = run_semantic_check(
            gateway,
            item.proposed_text,
            ev,
            known_names=known_names,
            on_call=_record_call,
        )
        all_flags = [f.to_dict() for f in rule_flags] + [f.to_dict() for f in sem.flags]
        return {
            "target_id": item.target_id,
            "section": info["section"],
            "entry_id": info["entry_id"],
            "entry_label": info["entry_label"],
            "source_ids": [item.target_id],
            "original_text": info["original_text"],
            "proposed_text": item.proposed_text.strip(),
            "edited_text": None,
            "rationale": item.rationale.strip(),
            "decision": "pending",
            "rules_ran": True,
            "flags": all_flags,
            "semantic_status": sem.status,
            "semantic_error": sem.error,
            "proposed_rules_ran": True,
            "proposed_flags": all_flags,
            "proposed_semantic_status": sem.status,
            "proposed_semantic_error": sem.error,
        }

    items = list(gen_result.output.proposals)
    with ThreadPoolExecutor(max_workers=min(SEMANTIC_WORKERS, max(1, len(items)))) as pool:
        proposals_out = list(pool.map(_check_one, items))

    privacy_report: dict[str, object] = {
        "redactions": dict(gen_result.redactions),
        "sent_text": gen_result.sent_text,
    }
    return proposals_out, privacy_report, gen_result.provider, gen_result.model, calls


def _charged_day(row: DictRow) -> Any:
    created = row.get("created_at")
    if isinstance(created, datetime):
        return created.astimezone(UTC).date()
    return datetime.now(UTC).date()


def _record_llm_calls(
    conn: psycopg.Connection[DictRow], user_id: uuid.UUID, calls: list[CallRecord]
) -> None:
    for call in calls:
        conn.execute(
            INSERT_LLM_CALL_SQL,
            (
                uuid.uuid4(),
                user_id,
                call.task,
                call.prompt_version,
                call.provider,
                call.model,
                call.status,
                call.latency_ms,
                call.input_tokens,
                call.output_tokens,
            ),
        )


def process_next_tailor_run(database_url: str, gateway: LlmGateway) -> bool:
    """Claim and process one queued tailor run. Returns False when none are pending."""
    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)
    with psycopg.connect(dsn, autocommit=True, row_factory=dict_row, connect_timeout=5) as conn:
        row = conn.execute(CLAIM_RUN_SQL, {"stale": STALE_RUN_MINUTES}).fetchone()
        if row is None:
            return False
        run_id: uuid.UUID = row["id"]
        user_id: uuid.UUID = row["user_id"]
        refund_day = _charged_day(row)
        created_at = row.get("created_at")
        now = datetime.now(UTC)
        try:
            proposals, privacy_report, provider, model, calls = execute_tailor_run(row, gateway)
            if calls:
                _record_llm_calls(conn, user_id, calls)
            # Only write results if this run is still 'processing' (never overwrite user decisions).
            conn.execute(
                "UPDATE tailor_runs SET status = 'completed', proposals = %s, "
                "privacy_report = %s, provider = %s, model = %s, error_message = NULL, "
                "revision = revision + 1, updated_at = now() "
                "WHERE id = %s AND status = 'processing'",
                (Jsonb(proposals), Jsonb(privacy_report), provider, model, run_id),
            )
        except ProvidersUnavailableError as exc:
            age_hours = (
                (now - created_at.astimezone(UTC)).total_seconds() / 3600.0
                if isinstance(created_at, datetime)
                else 0.0
            )
            if age_hours >= MAX_WAIT_HOURS:
                logger.warning(
                    "Tailor run %s exceeded %dh max wait; failing", run_id, MAX_WAIT_HOURS
                )
                conn.execute(REFUND_AI_SQL, (user_id, refund_day))
                conn.execute(
                    "UPDATE tailor_runs SET status = 'failed', error_message = %s, "
                    "revision = revision + 1, updated_at = now() "
                    "WHERE id = %s AND status = 'processing'",
                    (PROVIDERS_BUSY_ERROR, run_id),
                )
            else:
                wait_seconds = max(60.0, min(exc.retry_after, MAX_RETRY_MINUTES * 60.0))
                retry_at = now + timedelta(seconds=wait_seconds)
                logger.warning(
                    "Tailor run %s deferred until %s: all providers busy", run_id, retry_at
                )
                conn.execute(
                    "UPDATE tailor_runs SET status = 'queued', run_after = %s, "
                    "error_message = %s, updated_at = now() "
                    "WHERE id = %s AND status = 'processing'",
                    (retry_at, "AI providers are temporarily busy. Retrying shortly.", run_id),
                )
        except Exception:
            logger.exception("Tailor run %s failed", run_id)
            conn.execute(REFUND_AI_SQL, (user_id, refund_day))
            conn.execute(
                "UPDATE tailor_runs SET status = 'failed', error_message = %s, "
                "revision = revision + 1, updated_at = now() "
                "WHERE id = %s AND status = 'processing'",
                (UNEXPECTED_ERROR, run_id),
            )
        return True


def run_tailor_run_loop(settings: WorkerSettings, stop_event: threading.Event) -> None:
    """Poll for queued tailor runs until stopped."""
    if not settings.database_url:
        logger.warning("Tailor runs worker disabled; DATABASE_URL is not set")
        return

    import httpx
    from resumeai_llm.providers import build_providers
    from resumeai_llm.settings import LlmSettings

    llm_settings = LlmSettings()
    providers = build_providers(llm_settings, httpx.Client(timeout=60.0))
    if not providers:
        logger.warning("Tailor runs worker disabled; no LLM provider API key configured")
        return

    gateway = LlmGateway(providers)
    while not stop_event.is_set():
        try:
            processed = process_next_tailor_run(settings.database_url, gateway)
        except Exception:
            logger.exception("Tailor run polling failed; retrying")
            processed = False
        if not processed:
            stop_event.wait(2.0)
