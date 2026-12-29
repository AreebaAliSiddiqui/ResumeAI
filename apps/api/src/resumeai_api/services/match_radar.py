"""Match Radar: fastembed embeddings in pgvector, evidence retrieval, and LLM confirmation."""

import hashlib
import html as html_lib
import json
import logging
import math
import re
import uuid
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Any, Literal, Protocol

from fastapi import HTTPException, status
from pgvector.sqlalchemy import Vector
from pydantic import BaseModel
from sqlalchemy import delete, select, type_coerce
from sqlalchemy.orm import Session

from resumeai_api.models.job_posting import (
    EMBEDDING_DIM,
    JobPosting,
    JobRequirementEmbedding,
    MatchAnalysis,
    ResumeChunkEmbedding,
)
from resumeai_api.models.resume import Resume
from resumeai_api.schemas.ai import PrivacyReport
from resumeai_api.schemas.job_posting import (
    JobRequirementItem,
    MatchAnalysisResponse,
    MatchCountsSummary,
    MatchEvidenceItem,
    RequirementMatchResult,
    RequirementStatus,
)
from resumeai_api.schemas.resume import ResumeDocument

if TYPE_CHECKING:
    from resumeai_llm.gateway import CallRecord, LlmGateway

logger = logging.getLogger("resumeai_api.match_radar")

DEFAULT_EMBEDDING_MODEL = "BAAI/bge-small-en-v1.5"
TOP_K_CANDIDATES = 4
LLM_DEADLINE_SECONDS = 60.0
HTML_TAG_RE = re.compile(r"<[^>]+>")
TOKEN_RE = re.compile(r"[a-z0-9+#]+")
MIN_SEMANTIC_EVIDENCE = 0.56
STRONG_SEMANTIC_MET = 0.78
PARTIAL_SEMANTIC_THRESHOLD = 0.63


class TextEmbedder(Protocol):
    """Protocol for producing fixed-dimension dense text embeddings."""

    def embed(self, texts: Sequence[str]) -> list[list[float]]: ...


class EmbeddingError(Exception):
    """The embedding model could not be loaded or run."""


class FastEmbedProvider:
    """Lazy wrapper around fastembed TextEmbedding (BAAI/bge-small-en-v1.5, 384 dims)."""

    def __init__(
        self,
        model_name: str = DEFAULT_EMBEDDING_MODEL,
        cache_dir: str | None = None,
    ) -> None:
        self._model_name = model_name
        default_cache = Path(__file__).resolve().parents[3] / ".venv" / "fastembed_cache"
        self._cache_dir = cache_dir or (str(default_cache) if default_cache.exists() else None)
        self._model: Any = None

    def _load(self) -> Any:
        if self._model is None:
            from fastembed import TextEmbedding

            kwargs: dict[str, Any] = {}
            if self._cache_dir:
                kwargs["cache_dir"] = self._cache_dir
            self._model = TextEmbedding(model_name=self._model_name, **kwargs)
        return self._model

    def embed(self, texts: Sequence[str]) -> list[list[float]]:
        if not texts:
            return []
        model = self._load()
        vectors = list(model.embed(list(texts)))
        return [[float(x) for x in vec] for vec in vectors]


_DEFAULT_EMBEDDER: FastEmbedProvider | None = None


def get_default_embedder() -> TextEmbedder:
    """Return process-wide cached fastembed provider."""
    global _DEFAULT_EMBEDDER
    if _DEFAULT_EMBEDDER is None:
        _DEFAULT_EMBEDDER = FastEmbedProvider()
    return _DEFAULT_EMBEDDER


def _strip_html(text: str) -> str:
    without_tags = HTML_TAG_RE.sub(" ", text)
    return re.sub(r"\s+", " ", html_lib.unescape(without_tags)).strip()


def _cosine_similarity(a: Sequence[float], b: Sequence[float]) -> float:
    if len(a) != len(b) or not a:
        return 0.0
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    sim = dot / (norm_a * norm_b)
    return max(0.0, min(1.0, sim))


def _normalize_vector(vec: Sequence[float]) -> list[float]:
    values = [float(x) for x in vec]
    if len(values) != EMBEDDING_DIM:
        raise ValueError(f"Expected {EMBEDDING_DIM}-dim embedding, got {len(values)}.")
    norm = math.sqrt(sum(x * x for x in values))
    if norm == 0.0:
        return values
    return [x / norm for x in values]


def _embed(embedder: TextEmbedder, texts: Sequence[str]) -> list[list[float]]:
    try:
        return [_normalize_vector(v) for v in embedder.embed(texts)]
    except Exception as exc:
        raise EmbeddingError(f"Embedding failed: {type(exc).__name__}") from exc


@dataclass(frozen=True)
class ResumeChunk:
    """Addressable line or bullet extracted from a structured resume."""

    chunk_id: str
    field_path: str
    section: str
    label: str
    snippet: str
    embed_text: str


def extract_resume_chunks(doc: ResumeDocument) -> list[ResumeChunk]:
    """Flatten a ResumeDocument into addressable chunks matching editor data-editor-path keys."""
    chunks: list[ResumeChunk] = []

    def add(field_path: str, section: str, label: str, snippet: str, embed_text: str = "") -> None:
        cleaned = _strip_html(snippet)
        if not cleaned:
            return
        chunks.append(
            ResumeChunk(
                chunk_id=f"c{len(chunks) + 1}",
                field_path=field_path,
                section=section,
                label=label,
                snippet=cleaned,
                embed_text=_strip_html(embed_text) if embed_text else cleaned,
            )
        )

    if doc.basics.label:
        add("basics.label", "basics", "Headline", doc.basics.label)
    if doc.basics.summary:
        add("basics.summary", "basics", "Summary", doc.basics.summary)

    for idx, role in enumerate(doc.work):
        role_title = " at ".join(p for p in (role.position.strip(), role.name.strip()) if p)
        if role_title:
            add(f"work.{idx}.position", "work", f"Role #{idx + 1} title", role_title)
        if role.summary:
            add(
                f"work.{idx}.summary",
                "work",
                f"Role #{idx + 1} summary",
                role.summary,
                f"{role_title}: {role.summary}" if role_title else role.summary,
            )
        for b_idx, bullet in enumerate(role.highlights):
            add(
                f"work.{idx}.highlights.{b_idx}",
                "work",
                f"Role #{idx + 1} · Bullet {b_idx + 1}",
                bullet.text,
                f"{role_title}: {bullet.text}" if role_title else bullet.text,
            )

    for idx, edu in enumerate(doc.education):
        parts = [p for p in (edu.studyType, edu.area, edu.institution) if p and p.strip()]
        if parts:
            edu_text = ", ".join(p.strip() for p in parts)
            if edu.courses:
                edu_text = f"{edu_text} ({', '.join(edu.courses)})"
            add(f"education.{idx}.studyType", "education", f"Education #{idx + 1}", edu_text)

    for idx, skill in enumerate(doc.skills):
        if skill.keywords:
            label = f"Skills · {skill.name.strip()}" if skill.name.strip() else "Skills"
            joined = ", ".join(k.strip() for k in skill.keywords if k.strip())
            if joined:
                add(f"skills.{idx}.keywords", "skills", label, joined, f"{label}: {joined}")

    for idx, proj in enumerate(doc.projects):
        if proj.description:
            text = f"{proj.name}: {proj.description}" if proj.name.strip() else proj.description
            add(f"projects.{idx}.description", "projects", f"Project #{idx + 1}", text)
        for b_idx, bullet in enumerate(proj.highlights):
            add(
                f"projects.{idx}.highlights.{b_idx}",
                "projects",
                f"Project #{idx + 1} · Bullet {b_idx + 1}",
                bullet.text,
                f"{proj.name}: {bullet.text}" if proj.name.strip() else bullet.text,
            )

    for idx, cert in enumerate(doc.certificates):
        parts = [p for p in (cert.name, cert.issuer) if p and p.strip()]
        if parts:
            add(
                f"certificates.{idx}.name",
                "certificates",
                f"Certification #{idx + 1}",
                " — ".join(p.strip() for p in parts),
            )

    for idx, lang in enumerate(doc.languages):
        if lang.language.strip():
            text = (
                f"{lang.language.strip()} ({lang.fluency.strip()})"
                if lang.fluency and lang.fluency.strip()
                else lang.language.strip()
            )
            add(f"languages.{idx}.language", "languages", f"Language #{idx + 1}", text)

    for idx, vol in enumerate(doc.volunteer):
        vol_title = " at ".join(p for p in (vol.position.strip(), vol.organization.strip()) if p)
        if vol_title:
            add(f"volunteer.{idx}.position", "volunteer", f"Volunteer #{idx + 1}", vol_title)
        for b_idx, bullet in enumerate(vol.highlights):
            add(
                f"volunteer.{idx}.highlights.{b_idx}",
                "volunteer",
                f"Volunteer #{idx + 1} · Bullet {b_idx + 1}",
                bullet.text,
                f"{vol_title}: {bullet.text}" if vol_title else bullet.text,
            )

    return chunks


def _chunks_content_hash(chunks: Sequence[ResumeChunk]) -> str:
    payload = [{"p": c.field_path, "t": c.embed_text} for c in chunks]
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def delete_job_requirement_embeddings(session: Session, job_posting: JobPosting) -> None:
    session.execute(
        delete(JobRequirementEmbedding).where(
            JobRequirementEmbedding.job_posting_id == job_posting.id,
            JobRequirementEmbedding.user_id == job_posting.user_id,
        )
    )


def sync_job_requirement_embeddings(
    session: Session,
    job_posting: JobPosting,
    requirements: Sequence[JobRequirementItem],
    embedder: TextEmbedder,
) -> None:
    """Compute fastembed vectors for job requirements and persist them in pgvector."""
    delete_job_requirement_embeddings(session, job_posting)
    if not requirements:
        return

    texts = [f"{r.text} ({', '.join(r.keywords)})" if r.keywords else r.text for r in requirements]
    vectors = _embed(embedder, texts)

    for req, vec in zip(requirements, vectors, strict=True):
        session.add(
            JobRequirementEmbedding(
                user_id=job_posting.user_id,
                job_posting_id=job_posting.id,
                requirement_id=req.id,
                priority=req.priority,
                requirement_text=req.text,
                embedding=vec,
            )
        )


def sync_resume_chunk_embeddings(
    session: Session,
    resume: Resume,
    chunks: Sequence[ResumeChunk],
    embedder: TextEmbedder,
) -> list[ResumeChunkEmbedding]:
    """Ensure pgvector embeddings exist and match the current resume content hash."""
    if not chunks:
        session.execute(
            delete(ResumeChunkEmbedding).where(
                ResumeChunkEmbedding.resume_id == resume.id,
                ResumeChunkEmbedding.user_id == resume.user_id,
            )
        )
        return []

    content_hash = _chunks_content_hash(chunks)
    existing = list(
        session.scalars(
            select(ResumeChunkEmbedding).where(
                ResumeChunkEmbedding.resume_id == resume.id,
                ResumeChunkEmbedding.user_id == resume.user_id,
                ResumeChunkEmbedding.content_hash == content_hash,
            )
        )
    )
    if len(existing) == len(chunks):
        return existing

    session.execute(
        delete(ResumeChunkEmbedding).where(
            ResumeChunkEmbedding.resume_id == resume.id,
            ResumeChunkEmbedding.user_id == resume.user_id,
        )
    )
    vectors = _embed(embedder, [c.embed_text for c in chunks])
    rows: list[ResumeChunkEmbedding] = []
    for chunk, vec in zip(chunks, vectors, strict=True):
        row = ResumeChunkEmbedding(
            user_id=resume.user_id,
            resume_id=resume.id,
            resume_version=resume.version,
            content_hash=content_hash,
            chunk_id=chunk.chunk_id,
            field_path=chunk.field_path,
            section=chunk.section,
            label=chunk.label,
            snippet=chunk.snippet,
            embedding=vec,
        )
        session.add(row)
        rows.append(row)
    session.flush()
    return rows


def _is_postgres(session: Session) -> bool:
    bind = session.get_bind()
    return bind.dialect.name == "postgresql"


def _top_k_for_requirement(
    session: Session,
    user_id: uuid.UUID,
    resume_id: uuid.UUID,
    req_vec: Sequence[float],
    resume_rows: Sequence[ResumeChunkEmbedding],
    *,
    top_k: int = TOP_K_CANDIDATES,
) -> list[tuple[ResumeChunkEmbedding, float]]:
    if not resume_rows:
        return []

    if _is_postgres(session):
        # The column's Python type is JSON (for SQLite), which has no vector operators.
        embedding = type_coerce(ResumeChunkEmbedding.embedding, Vector(EMBEDDING_DIM))
        distance = embedding.cosine_distance(list(req_vec))
        stmt = (
            select(ResumeChunkEmbedding, distance.label("distance"))
            .where(
                ResumeChunkEmbedding.user_id == user_id,
                ResumeChunkEmbedding.resume_id == resume_id,
            )
            .order_by(distance)
            .limit(top_k)
        )
        results = session.execute(stmt).all()
        return [(row, max(0.0, min(1.0, 1.0 - float(dist)))) for row, dist in results]

    scored = [(row, _cosine_similarity(req_vec, row.embedding)) for row in resume_rows]
    scored.sort(key=lambda pair: pair[1], reverse=True)
    return scored[:top_k]


def _keyword_match_ratio(req: JobRequirementItem, text: str) -> float:
    lower = text.casefold()
    terms = [t.casefold() for t in req.keywords if len(t.strip()) >= 2]
    if not terms:
        terms = [t for t in TOKEN_RE.findall(req.text.casefold()) if len(t) >= 3]
    if not terms:
        return 0.0

    matched = 0
    for term in terms:
        if re.search(rf"(?<!\w){re.escape(term)}(?!\w)", lower):
            matched += 1
    return matched / len(terms)


def compute_match_score(results: Sequence[RequirementMatchResult]) -> int:
    """Weighted score 0-100: must-haves weigh 2x nice-to-haves; partial = 0.5x met."""
    if not results:
        return 0
    earned = 0.0
    total = 0.0
    for item in results:
        weight = 2.0 if item.priority == "must_have" else 1.0
        total += weight
        if item.status == "met":
            earned += weight
        elif item.status == "partial":
            earned += weight * 0.5
    return round((earned / total) * 100) if total > 0 else 0


def compute_match_counts(results: Sequence[RequirementMatchResult]) -> MatchCountsSummary:
    counts = MatchCountsSummary()
    for item in results:
        if item.priority == "must_have":
            if item.status == "met":
                counts.must_have_met += 1
            elif item.status == "partial":
                counts.must_have_partial += 1
            else:
                counts.must_have_missing += 1
        else:
            if item.status == "met":
                counts.nice_to_have_met += 1
            elif item.status == "partial":
                counts.nice_to_have_partial += 1
            else:
                counts.nice_to_have_missing += 1
    return counts


def build_default_explanation(
    score: int,
    counts: MatchCountsSummary,
    results: Sequence[RequirementMatchResult],
    job_title: str,
) -> str:
    total_reqs = len(results)
    if total_reqs == 0:
        return f"No requirements were extracted for {job_title}."

    met_total = counts.must_have_met + counts.nice_to_have_met
    partial_total = counts.must_have_partial + counts.nice_to_have_partial
    missing_must = [r.text for r in results if r.priority == "must_have" and r.status == "missing"]
    met_items = [r.text for r in results if r.status == "met"]

    if met_total == 0 and partial_total == 0:
        return (
            f"This resume has no direct overlap with the {total_reqs} extracted requirements "
            f"for {job_title}. Consider targeting roles closer to your experience or adding "
            "relevant projects and skills if you have them."
        )

    parts: list[str] = [
        f"Overall match score is {score}%: {counts.must_have_met} of "
        f"{counts.must_have_met + counts.must_have_partial + counts.must_have_missing} "
        "must-have requirements are met"
    ]
    if counts.must_have_partial:
        parts[0] += f" and {counts.must_have_partial} partially met"
    parts[0] += "."

    if met_items:
        shown = ", ".join(met_items[:3])
        parts.append(f"Strongest evidence: {shown}.")
    if missing_must:
        shown_gaps = ", ".join(missing_must[:3])
        parts.append(f"Key missing must-haves: {shown_gaps}.")
    return " ".join(parts)


def _confirm_deterministic(
    requirements: Sequence[JobRequirementItem],
    candidates_by_req: dict[str, list[tuple[ResumeChunkEmbedding, float]]],
    job_title: str,
) -> tuple[list[RequirementMatchResult], str]:
    results: list[RequirementMatchResult] = []
    for req in requirements:
        candidates = candidates_by_req.get(req.id, [])
        evidence: list[MatchEvidenceItem] = []
        best_kw = 0.0
        best_sim = 0.0

        for row, sim in candidates:
            kw_ratio = _keyword_match_ratio(req, row.snippet)
            best_kw = max(best_kw, kw_ratio)
            best_sim = max(best_sim, sim)
            if kw_ratio > 0.0 or sim >= MIN_SEMANTIC_EVIDENCE:
                evidence.append(
                    MatchEvidenceItem(
                        chunk_id=row.chunk_id,
                        field_path=row.field_path,
                        section=row.section,
                        label=row.label,
                        snippet=row.snippet,
                        similarity=round(sim, 4),
                    )
                )

        if (
            best_kw >= 0.75
            or (best_kw >= 0.45 and best_sim >= 0.52)
            or best_sim >= STRONG_SEMANTIC_MET
        ):
            req_status: RequirementStatus = "met"
            reason = (
                "Supported by matching keyword and semantic evidence in the resume."
                if best_kw >= 0.45
                else "Strong semantic match found in the resume."
            )
        elif best_kw >= 0.35 or best_sim >= PARTIAL_SEMANTIC_THRESHOLD:
            req_status = "partial"
            reason = "Related or partial evidence found in the resume; review snippet to confirm."
        else:
            req_status = "missing"
            evidence = []
            reason = "No supporting evidence for this requirement was found in the resume."

        results.append(
            RequirementMatchResult(
                requirement_id=req.id,
                text=req.text,
                priority=req.priority,
                status=req_status,
                reason=reason,
                best_similarity=round(best_sim, 4),
                evidence=evidence[:3],
            )
        )

    score = compute_match_score(results)
    counts = compute_match_counts(results)
    explanation = build_default_explanation(score, counts, results, job_title)
    return results, explanation


class _LlmRequirementVerdict(BaseModel):
    requirement_id: str
    status: Literal["met", "partial", "missing"]
    reason: str
    evidence_chunk_ids: list[str]


class _LlmMatchRadarOutput(BaseModel):
    explanation: str
    assessments: list[_LlmRequirementVerdict]


def _confirm_with_llm(
    requirements: Sequence[JobRequirementItem],
    candidates_by_req: dict[str, list[tuple[ResumeChunkEmbedding, float]]],
    gateway: "LlmGateway",
    *,
    resume_chunks: Sequence[ResumeChunkEmbedding],
    known_names: Sequence[str] = (),
    on_call: "Callable[[CallRecord], None] | None" = None,
) -> tuple[list[RequirementMatchResult], str, PrivacyReport] | None:
    chunk_by_id = {c.chunk_id: c for c in resume_chunks}
    req_payload = [
        {
            "requirement_id": req.id,
            "priority": req.priority,
            "text": req.text,
            "candidate_chunk_ids": [row.chunk_id for row, _ in candidates_by_req.get(req.id, [])],
        }
        for req in requirements
    ]
    used_chunk_ids = {row.chunk_id for pairs in candidates_by_req.values() for row, _ in pairs}
    chunk_payload = [
        {"chunk_id": row.chunk_id, "label": row.label, "text": row.snippet}
        for row in resume_chunks
        if row.chunk_id in used_chunk_ids
    ]

    valid_req_ids = {r.id for r in requirements}

    def _validate(output: _LlmMatchRadarOutput, _inputs: Any) -> None:
        returned_ids = {a.requirement_id for a in output.assessments}
        if not valid_req_ids.issubset(returned_ids):
            missing = sorted(valid_req_ids - returned_ids)
            raise ValueError(f"Missing assessments for requirement_id(s): {', '.join(missing)}")
        for verdict in output.assessments:
            unknown = [cid for cid in verdict.evidence_chunk_ids if cid not in used_chunk_ids]
            if unknown:
                raise ValueError(f"Unknown evidence_chunk_id(s): {', '.join(unknown)}")
            if verdict.status != "missing" and not verdict.evidence_chunk_ids:
                raise ValueError(
                    f"{verdict.requirement_id} is {verdict.status} without evidence_chunk_ids: "
                    "cite the chunks that show it, or use missing"
                )

    try:
        reply = gateway.run(
            "match_radar",
            {
                "requirements_and_candidates": json.dumps(req_payload, ensure_ascii=False),
                "resume_chunks": json.dumps(chunk_payload, ensure_ascii=False),
            },
            _LlmMatchRadarOutput,
            # No resume_input: that turns on rules for the contact block at the top of a resume,
            # which is not sent here. They would hide "Computer Science, TU Berlin" as an address.
            known_names=known_names,
            check=_validate,
            temperature=0.1,
            deadline_seconds=LLM_DEADLINE_SECONDS,
            on_call=on_call,
        )
    except Exception as exc:
        logger.warning("LLM Match Radar confirmation failed: %s", type(exc).__name__)
        return None

    verdict_by_id = {v.requirement_id: v for v in reply.output.assessments}
    results: list[RequirementMatchResult] = []
    for req in requirements:
        candidates = candidates_by_req.get(req.id, [])
        sim_by_id = {row.chunk_id: sim for row, sim in candidates}
        best_sim = max(sim_by_id.values(), default=0.0)
        verdict = verdict_by_id[req.id]
        evidence: list[MatchEvidenceItem] = []
        for cid in verdict.evidence_chunk_ids:
            row = chunk_by_id.get(cid)
            if row is None:
                continue
            evidence.append(
                MatchEvidenceItem(
                    chunk_id=row.chunk_id,
                    field_path=row.field_path,
                    section=row.section,
                    label=row.label,
                    snippet=row.snippet,
                    similarity=round(sim_by_id.get(cid, 0.0), 4),
                )
            )
        results.append(
            RequirementMatchResult(
                requirement_id=req.id,
                text=req.text,
                priority=req.priority,
                status=verdict.status,
                reason=verdict.reason.strip() or "Evaluated against resume evidence.",
                best_similarity=round(best_sim, 4),
                evidence=evidence if verdict.status != "missing" else [],
            )
        )

    privacy = PrivacyReport(
        redactions=reply.redactions,
        provider=reply.provider,
        model=reply.model,
        sent_text=reply.sent_text,
    )
    return results, reply.output.explanation.strip(), privacy


def run_match_radar(
    session: Session,
    *,
    user_id: uuid.UUID,
    job_posting: JobPosting,
    resume: Resume,
    embedder: TextEmbedder,
    gateway: "LlmGateway | None" = None,
    use_llm: bool = True,
    on_call: "Callable[[CallRecord], None] | None" = None,
) -> MatchAnalysisResponse:
    """Compute embeddings, retrieve pgvector evidence, confirm statuses, and persist analysis."""
    requirements = [JobRequirementItem.model_validate(item) for item in job_posting.requirements]
    doc = ResumeDocument.model_validate(resume.content)
    chunks = extract_resume_chunks(doc)

    # Ensure job requirement vectors exist.
    req_emb_rows = list(
        session.scalars(
            select(JobRequirementEmbedding).where(
                JobRequirementEmbedding.job_posting_id == job_posting.id,
                JobRequirementEmbedding.user_id == user_id,
            )
        )
    )
    if len(req_emb_rows) != len(requirements):
        sync_job_requirement_embeddings(session, job_posting, requirements, embedder)
        session.flush()
        req_emb_rows = list(
            session.scalars(
                select(JobRequirementEmbedding).where(
                    JobRequirementEmbedding.job_posting_id == job_posting.id,
                    JobRequirementEmbedding.user_id == user_id,
                )
            )
        )
    req_vec_by_id = {row.requirement_id: row.embedding for row in req_emb_rows}

    # Ensure resume chunk vectors exist and match current content hash.
    resume_rows = sync_resume_chunk_embeddings(session, resume, chunks, embedder)

    candidates_by_req: dict[str, list[tuple[ResumeChunkEmbedding, float]]] = {}
    for req in requirements:
        req_vec = req_vec_by_id.get(req.id)
        if req_vec is None:
            candidates_by_req[req.id] = []
            continue
        candidates_by_req[req.id] = _top_k_for_requirement(
            session, user_id, resume.id, req_vec, resume_rows
        )

    privacy: PrivacyReport | None = None
    used_llm = False
    if use_llm and gateway is not None and requirements:
        # Release DB transaction state before making slow network calls.
        session.commit()
        llm_result = _confirm_with_llm(
            requirements,
            candidates_by_req,
            gateway,
            resume_chunks=resume_rows,
            known_names=[doc.basics.name],
            on_call=on_call,
        )
        if llm_result is not None:
            results, explanation, privacy = llm_result
            used_llm = True
        else:
            results, explanation = _confirm_deterministic(
                requirements, candidates_by_req, job_posting.title
            )
    else:
        results, explanation = _confirm_deterministic(
            requirements, candidates_by_req, job_posting.title
        )

    score = compute_match_score(results)
    counts = compute_match_counts(results)
    if not explanation:
        explanation = build_default_explanation(score, counts, results, job_posting.title)

    existing = session.scalar(
        select(MatchAnalysis).where(
            MatchAnalysis.user_id == user_id,
            MatchAnalysis.resume_id == resume.id,
            MatchAnalysis.job_posting_id == job_posting.id,
        )
    )
    serialized_results = [r.model_dump(mode="json") for r in results]
    if existing is None:
        analysis = MatchAnalysis(
            user_id=user_id,
            resume_id=resume.id,
            job_posting_id=job_posting.id,
            resume_version=resume.version,
            score=score,
            explanation=explanation,
            must_have_met=counts.must_have_met,
            must_have_partial=counts.must_have_partial,
            must_have_missing=counts.must_have_missing,
            nice_to_have_met=counts.nice_to_have_met,
            nice_to_have_partial=counts.nice_to_have_partial,
            nice_to_have_missing=counts.nice_to_have_missing,
            results=serialized_results,
            used_llm=used_llm,
        )
        session.add(analysis)
    else:
        analysis = existing
        analysis.resume_version = resume.version
        analysis.score = score
        analysis.explanation = explanation
        analysis.must_have_met = counts.must_have_met
        analysis.must_have_partial = counts.must_have_partial
        analysis.must_have_missing = counts.must_have_missing
        analysis.nice_to_have_met = counts.nice_to_have_met
        analysis.nice_to_have_partial = counts.nice_to_have_partial
        analysis.nice_to_have_missing = counts.nice_to_have_missing
        analysis.results = serialized_results
        analysis.used_llm = used_llm

    session.commit()
    session.refresh(analysis)

    return MatchAnalysisResponse(
        id=analysis.id,
        job_posting_id=job_posting.id,
        resume_id=resume.id,
        resume_version=analysis.resume_version,
        job_title=job_posting.title,
        job_company=job_posting.company,
        score=analysis.score,
        explanation=analysis.explanation,
        counts=counts,
        requirements=results,
        used_llm=analysis.used_llm,
        privacy=privacy,
        updated_at=analysis.updated_at,
    )


def get_match_analysis(
    session: Session,
    *,
    user_id: uuid.UUID,
    job_posting_id: uuid.UUID,
    resume_id: uuid.UUID,
) -> MatchAnalysisResponse:
    """Fetch a previously persisted Match Radar result."""
    analysis = session.scalar(
        select(MatchAnalysis).where(
            MatchAnalysis.user_id == user_id,
            MatchAnalysis.job_posting_id == job_posting_id,
            MatchAnalysis.resume_id == resume_id,
        )
    )
    if analysis is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No Match Radar analysis found for this resume and job.",
        )
    job = session.scalar(
        select(JobPosting).where(JobPosting.id == job_posting_id, JobPosting.user_id == user_id)
    )
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job posting not found.")

    results = [RequirementMatchResult.model_validate(item) for item in analysis.results]
    counts = MatchCountsSummary(
        must_have_met=analysis.must_have_met,
        must_have_partial=analysis.must_have_partial,
        must_have_missing=analysis.must_have_missing,
        nice_to_have_met=analysis.nice_to_have_met,
        nice_to_have_partial=analysis.nice_to_have_partial,
        nice_to_have_missing=analysis.nice_to_have_missing,
    )
    return MatchAnalysisResponse(
        id=analysis.id,
        job_posting_id=analysis.job_posting_id,
        resume_id=analysis.resume_id,
        resume_version=analysis.resume_version,
        job_title=job.title,
        job_company=job.company,
        score=analysis.score,
        explanation=analysis.explanation,
        counts=counts,
        requirements=results,
        used_llm=analysis.used_llm,
        updated_at=analysis.updated_at,
    )
