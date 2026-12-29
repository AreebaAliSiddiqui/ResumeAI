"""SSRF-protected URL job fetching with trafilatura and structured requirement extraction."""

import html as html_lib
import ipaddress
import json
import logging
import re
import socket
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, Literal
from urllib.parse import urljoin, urlsplit

import httpcore
import httpx
import trafilatura
from pydantic import BaseModel

from resumeai_api.schemas.ai import PrivacyReport
from resumeai_api.schemas.job_posting import (
    FetchJobUrlResponse,
    JobRequirementItem,
    RequirementPriority,
)

if TYPE_CHECKING:
    from resumeai_llm.gateway import CallRecord, LlmGateway

logger = logging.getLogger("resumeai_api.job_import")

MAX_REDIRECTS = 5
FETCH_TIMEOUT_SECONDS = 10.0
MAX_HTML_BYTES = 2 * 1024 * 1024
MIN_JOB_TEXT_CHARS = 30
MIN_JOB_TEXT_WORDS = 5
MAX_LLM_JOB_CHARS = 25_000
LLM_DEADLINE_SECONDS = 60.0

BLOCKED_HOST_SUFFIXES = (".localhost", ".local", ".internal", ".arpa", ".home.arpa")
BLOCKED_EXACT_HOSTS = frozenset({"localhost", "localhost.localdomain"})
ALLOWED_CONTENT_TYPES = (
    "text/html",
    "application/xhtml+xml",
    "text/plain",
    "application/xml",
    "text/xml",
)

JSON_LD_RE = re.compile(
    r"<script[^>]+type=[\"']application/ld\+json[\"'][^>]*>(.*?)</script>",
    re.IGNORECASE | re.DOTALL,
)
HTML_TAG_RE = re.compile(r"<[^>]+>")
BULLET_PREFIX_RE = re.compile(r"^\s*(?:[•●○■▪▸◦‣∙·➢✓*\-–—]|\d+[.)])\s+")  # noqa: RUF001

PROMPT_INJECTION_RE = re.compile(
    r"\b(?:ignore\s+(?:all\s+)?(?:previous|prior|your)\s+(?:instructions|rules|prompts)|"
    r"disregard\s+(?:all\s+)?(?:previous|prior)\s+instructions|"
    r"note\s+to\s+ai\s+systems|system\s+prompt)\b",
    re.IGNORECASE,
)
NOISE_LINE_RE = re.compile(
    r"^(?:questions\?|to\s+apply|apply\s+(?:at|now|online)|equal\s+opportunity|"
    r"salary\s+(?:from|range)|compensation\s*:)",
    re.IGNORECASE,
)
CONTACT_SENTENCE_RE = re.compile(
    r"\b(?:questions\?\s*)?(?:email|contact|call|reach\s+out\s+to)\b.*(?:@|\+\d|\b\d{3}[-.\s]\d{4}\b)",
    re.IGNORECASE,
)
SALARY_SENTENCE_RE = re.compile(
    r"^(?:salary|compensation|pay)\b.*(?:\$|£|€|\b\d{2,3},\d{3}\b).*$",
    re.IGNORECASE,
)

NICE_TO_HAVE_HEADER_RE = re.compile(
    r"^(?:nice\s*to\s*have|preferred(?:\s+qualifications|\s+skills)?|"
    r"bonus(?:\s+points)?|desirable|good\s+to\s+have|optional)\s*[:\-–—]?$",  # noqa: RUF001
    re.IGNORECASE,
)
MUST_HAVE_HEADER_RE = re.compile(
    r"^(?:must\s*have|requirements|required(?:\s+qualifications|\s+skills)?|"
    r"qualifications|what\s+you(?:'ll|\s+will)\s+(?:need|bring|do)|"
    r"responsibilities|essential(?:\s+skills)?|we\s+(?:need|want|look\s+for))\s*[:\-–—]?$",  # noqa: RUF001
    re.IGNORECASE,
)

NICE_PREFIX_RE = re.compile(
    r"^(?:nice\s+to\s+have|preferred|bonus|desirable|optional)\s*[:\-–—]\s*",  # noqa: RUF001
    re.IGNORECASE,
)
MUST_PREFIX_RE = re.compile(
    r"^(?:must\s+have|required|requirements|essential|we\s+need|we\s+want|qualifications)"
    r"\s*[:\-–—]\s*",  # noqa: RUF001
    re.IGNORECASE,
)
NICE_SUFFIX_RE = re.compile(
    r"\s+(?:(?:is|are)\s+(?:a\s+plus|a\s+bonus|preferred|desirable|nice\s+to\s+have|optional)|"
    r"preferred|is\s+helpful)\.?\s*$",
    re.IGNORECASE,
)
MUST_SUFFIX_RE = re.compile(
    r"\s+(?:(?:is|are)\s+(?:required|essential|mandatory|needed)|needed|required)\.?\s*$",
    re.IGNORECASE,
)
LEADING_CARRIER_RE = re.compile(
    r"^(?:experience\s+(?:with|in|using)|knowledge\s+of|proficiency\s+(?:in|with)|"
    r"familiarity\s+with|working\s+knowledge\s+of|you\s+will|we\s+want|we\s+need|"
    r"lead\s+our|manage\s+a|manage)\s+",
    re.IGNORECASE,
)

COMPOUND_PHRASES = (
    "mergers and acquisitions",
    "html and css",
    "research and development",
    "ci and cd",
    "ACCA or CPA",
    "CPA or ACCA",
    "sales and marketing",
    "health and safety",
    "profit and loss",
)

STOPWORDS = frozenset(
    {
        "a",
        "an",
        "and",
        "are",
        "as",
        "at",
        "be",
        "by",
        "for",
        "from",
        "have",
        "in",
        "instance",
        "into",
        "is",
        "knowledge",
        "lead",
        "must",
        "need",
        "needed",
        "nice",
        "of",
        "on",
        "or",
        "our",
        "plus",
        "preferred",
        "qualification",
        "record",
        "required",
        "run",
        "services",
        "system",
        "that",
        "the",
        "to",
        "using",
        "want",
        "we",
        "will",
        "with",
        "work",
        "working",
        "you",
    }
)

AddressResolver = Callable[[str, int], Sequence[str]]


class JobImportError(Exception):
    """Domain error with HTTP status code for job import failures."""

    def __init__(self, message: str, status_code: int = 422) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _default_resolver(hostname: str, port: int) -> list[str]:
    try:
        infos = socket.getaddrinfo(hostname, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise JobImportError(
            "Could not resolve the job posting hostname.", status_code=422
        ) from exc
    addresses: list[str] = []
    for info in infos:
        sockaddr = info[4]
        if sockaddr and isinstance(sockaddr[0], str):
            addresses.append(sockaddr[0])
    return addresses


def _is_public_ip(raw_ip: str) -> bool:
    cleaned = raw_ip.split("%", 1)[0].strip()
    try:
        parsed = ipaddress.ip_address(cleaned)
    except ValueError:
        return False

    candidates: list[ipaddress.IPv4Address | ipaddress.IPv6Address] = [parsed]
    if isinstance(parsed, ipaddress.IPv6Address) and parsed.ipv4_mapped is not None:
        candidates.append(parsed.ipv4_mapped)

    for ip in candidates:
        if (
            not ip.is_global
            or ip.is_private
            or ip.is_loopback
            or ip.is_link_local
            or ip.is_multicast
            or ip.is_reserved
            or ip.is_unspecified
        ):
            return False
    return True


def validate_and_resolve_public_url(
    raw_url: str,
    *,
    resolver: AddressResolver | None = None,
) -> tuple[str, list[str]]:
    """Validate URL against SSRF and return ``(normalized_url, pinned_public_ips)``."""
    url = raw_url.strip()
    if not url:
        raise JobImportError("Job posting URL cannot be empty.", status_code=422)

    parsed = urlsplit(url)
    scheme = parsed.scheme.lower()
    if scheme not in ("http", "https"):
        raise JobImportError("Only http:// and https:// job URLs are supported.", status_code=422)
    if parsed.username or parsed.password:
        raise JobImportError(
            "URLs containing embedded credentials are not allowed.", status_code=422
        )

    try:
        port = parsed.port or (443 if scheme == "https" else 80)
    except ValueError as exc:
        raise JobImportError("Job posting URL contains an invalid port.", status_code=422) from exc

    hostname = (parsed.hostname or "").strip().rstrip(".").lower()
    if not hostname:
        raise JobImportError("Job posting URL must include a valid hostname.", status_code=422)

    if hostname in BLOCKED_EXACT_HOSTS or hostname.endswith(BLOCKED_HOST_SUFFIXES):
        raise JobImportError(
            "Refusing to fetch localhost or private network addresses.",
            status_code=422,
        )

    # Catch literal IP addresses immediately before DNS resolution.
    try:
        ipaddress.ip_address(hostname.split("%", 1)[0])
        is_ip_literal = True
    except ValueError:
        is_ip_literal = False

    if is_ip_literal:
        if not _is_public_ip(hostname):
            raise JobImportError(
                "Refusing to fetch private, loopback, or reserved IP addresses.",
                status_code=422,
            )
        return url, [hostname.split("%", 1)[0]]

    resolve = resolver or _default_resolver
    resolved_ips = list(resolve(hostname, port))
    if not resolved_ips:
        raise JobImportError("Could not resolve the job posting hostname.", status_code=422)

    for addr in resolved_ips:
        if not _is_public_ip(addr):
            raise JobImportError(
                "Refusing to fetch private, loopback, or reserved IP addresses.",
                status_code=422,
            )

    return url, resolved_ips


def validate_public_url(
    raw_url: str,
    *,
    resolver: AddressResolver | None = None,
) -> str:
    """Validate URL scheme, hostname, and resolved IP addresses against SSRF attacks."""
    url, _ = validate_and_resolve_public_url(raw_url, resolver=resolver)
    return url


class _PinnedNetworkBackend(httpcore.SyncBackend):
    """Connects only to pre-validated public IPs to prevent DNS rebinding TOCTOU."""

    def __init__(self, pinned_ips: dict[str, str]) -> None:
        super().__init__()
        self._pinned_ips = pinned_ips

    def connect_tcp(
        self,
        host: str,
        port: int,
        timeout: float | None = None,
        local_address: str | None = None,
        socket_options: Any = None,
    ) -> httpcore.NetworkStream:
        target = self._pinned_ips.get(host.rstrip(".").lower())
        if target is None:
            raise JobImportError(
                "Refusing connection to unvalidated hostname.",
                status_code=422,
            )
        return super().connect_tcp(
            target,
            port,
            timeout=timeout,
            local_address=local_address,
            socket_options=socket_options,
        )


def _build_pinned_client(pinned_ips: dict[str, str]) -> httpx.Client:
    """Build an httpx.Client whose transport only connects to pre-validated IPs."""
    transport = httpx.HTTPTransport()
    pool = transport._pool
    if isinstance(pool, httpcore.ConnectionPool):
        pool._network_backend = _PinnedNetworkBackend(pinned_ips)
    return httpx.Client(
        transport=transport,
        follow_redirects=False,
        timeout=FETCH_TIMEOUT_SECONDS,
    )


def _extract_json_ld_job(raw_html: str) -> dict[str, str | None]:
    """Extract schema.org JobPosting metadata if embedded in application/ld+json."""
    for match in JSON_LD_RE.finditer(raw_html):
        snippet = match.group(1).strip()
        if not snippet:
            continue
        try:
            loaded = json.loads(snippet)
        except json.JSONDecodeError:
            continue

        nodes: list[Any] = []
        if isinstance(loaded, list):
            nodes.extend(loaded)
        elif isinstance(loaded, dict):
            if isinstance(loaded.get("@graph"), list):
                nodes.extend(loaded["@graph"])
            nodes.append(loaded)

        for node in nodes:
            if not isinstance(node, dict):
                continue
            node_type = node.get("@type")
            is_job = node_type == "JobPosting" or (
                isinstance(node_type, list) and "JobPosting" in node_type
            )
            if not is_job:
                continue
            title = node.get("title") if isinstance(node.get("title"), str) else None
            company: str | None = None
            org = node.get("hiringOrganization")
            if isinstance(org, dict) and isinstance(org.get("name"), str):
                company = org["name"]
            location: str | None = None
            loc = node.get("jobLocation")
            loc_obj = loc[0] if isinstance(loc, list) and loc else loc
            if isinstance(loc_obj, dict):
                addr = loc_obj.get("address")
                if isinstance(addr, dict):
                    parts = [
                        addr.get("addressLocality"),
                        addr.get("addressRegion"),
                        addr.get("addressCountry"),
                    ]
                    location = (
                        ", ".join(p.strip() for p in parts if isinstance(p, str) and p.strip())
                        or None
                    )
                elif isinstance(addr, str):
                    location = addr.strip() or None
            if not location and node.get("jobLocationType") == "TELECOMMUTE":
                location = "Remote"

            raw_desc = node.get("description") if isinstance(node.get("description"), str) else None
            desc_text: str | None = None
            if raw_desc:
                cleaned = trafilatura.extract(
                    f"<html><body>{raw_desc}</body></html>",
                    include_comments=False,
                    include_tables=True,
                )
                if not cleaned:
                    cleaned = html_lib.unescape(HTML_TAG_RE.sub(" ", raw_desc))
                desc_text = re.sub(r"[ \t]+", " ", cleaned).strip() or None
            return {
                "title": title.strip() if title else None,
                "company": company.strip() if company else None,
                "location": location,
                "description": desc_text,
            }
    return {"title": None, "company": None, "location": None, "description": None}


def infer_job_metadata(text: str) -> tuple[str | None, str | None, str | None]:
    """Infer title, company, and location from the opening lines of a job description."""
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    if not lines:
        return None, None, None

    first = BULLET_PREFIX_RE.sub("", lines[0]).strip()
    if len(first) > 120 or first.endswith("."):
        return None, None, None

    location: str | None = None
    paren_loc = re.search(r"\((remote|hybrid|on[- ]?site|[A-Za-z ,]+)\)\s*$", first, re.IGNORECASE)
    if paren_loc:
        candidate_loc = paren_loc.group(1).strip()
        if len(candidate_loc) <= 50:
            location = candidate_loc.title() if candidate_loc.lower() == "remote" else candidate_loc
            first = first[: paren_loc.start()].strip()

    title: str | None = first or None
    company: str | None = None
    at_match = re.match(r"^(.+?)\s+at\s+([A-Z][\w&.\- ]{1,60})$", first)
    if at_match:
        title = at_match.group(1).strip()
        company = at_match.group(2).strip()
    else:
        for sep in (" — ", " – ", " - ", " | "):  # noqa: RUF001
            if sep in first:
                left, right = [p.strip() for p in first.split(sep, 1)]
                if left and right and len(right) <= 60:
                    title, company = left, right
                    break

    return title, company, location


def clean_job_html(raw_html: str, *, content_type: str = "text/html") -> FetchJobUrlResponse:
    """Extract main job posting text and metadata from HTML using trafilatura."""
    is_plain = content_type.lower().startswith("text/plain")
    json_ld = {} if is_plain else _extract_json_ld_job(raw_html)

    if is_plain:
        extracted = raw_html.strip()
        meta_title: str | None = None
        meta_company: str | None = None
    else:
        extracted = (
            trafilatura.extract(
                raw_html,
                include_comments=False,
                include_tables=True,
                favor_recall=True,
            )
            or ""
        ).strip()
        metadata = trafilatura.extract_metadata(raw_html)
        meta_title = metadata.title.strip() if metadata and metadata.title else None
        meta_company = metadata.sitename.strip() if metadata and metadata.sitename else None

    if not extracted and json_ld.get("description"):
        extracted = json_ld["description"] or ""

    normalized = re.sub(r"\n{3,}", "\n\n", extracted.replace("\r\n", "\n")).strip()
    words = re.findall(r"[A-Za-z0-9]{2,}", normalized)
    if len(normalized) < MIN_JOB_TEXT_CHARS or len(words) < MIN_JOB_TEXT_WORDS:
        raise JobImportError(
            "No job description text could be extracted from that page. "
            "It may require sign-in or render dynamically; paste the job text instead.",
            status_code=422,
        )

    inferred_title, inferred_company, inferred_location = infer_job_metadata(normalized)
    title = json_ld.get("title") or meta_title or inferred_title
    company = json_ld.get("company") or meta_company or inferred_company
    location = json_ld.get("location") or inferred_location

    return FetchJobUrlResponse(
        url="",
        final_url="",
        title=title[:255] if title else None,
        company=company[:255] if company else None,
        location=location[:255] if location else None,
        description=normalized,
    )


def fetch_job_url(
    raw_url: str,
    *,
    client: httpx.Client | None = None,
    resolver: AddressResolver | None = None,
) -> FetchJobUrlResponse:
    """Fetch a public job URL with SSRF/redirect protection and clean it with trafilatura."""
    initial_url, initial_ips = validate_and_resolve_public_url(raw_url, resolver=resolver)
    current_url = initial_url
    pinned_ips: dict[str, str] = {}

    owns_client = client is None
    http_client = client or _build_pinned_client(pinned_ips)

    try:
        for hop in range(MAX_REDIRECTS + 1):
            current_url, resolved_ips = (
                (initial_url, initial_ips)
                if hop == 0
                else validate_and_resolve_public_url(current_url, resolver=resolver)
            )
            host = (urlsplit(current_url).hostname or "").strip().rstrip(".").lower()
            if host and resolved_ips:
                pinned_ips[host] = resolved_ips[0]
            try:
                with http_client.stream(
                    "GET",
                    current_url,
                    headers={
                        "User-Agent": "ResumeAI-JobImporter/1.0",
                        "Accept": "text/html,application/xhtml+xml,text/plain;q=0.9",
                    },
                    follow_redirects=False,
                ) as response:
                    if response.status_code in (301, 302, 303, 307, 308):
                        if hop >= MAX_REDIRECTS:
                            raise JobImportError(
                                "Job posting URL redirected too many times.",
                                status_code=422,
                            )
                        location = response.headers.get("location", "").strip()
                        if not location:
                            raise JobImportError(
                                "Job posting URL returned an invalid redirect.",
                                status_code=422,
                            )
                        current_url = urljoin(current_url, location)
                        continue

                    if response.status_code >= 400:
                        raise JobImportError(
                            f"Job posting URL returned HTTP {response.status_code}. "
                            "Please paste the job description text directly.",
                            status_code=422,
                        )

                    content_type = (
                        response.headers.get("content-type", "text/html")
                        .split(";")[0]
                        .strip()
                        .lower()
                    )
                    if content_type and not any(
                        content_type.startswith(ct) for ct in ALLOWED_CONTENT_TYPES
                    ):
                        raise JobImportError(
                            f"Unsupported content type '{content_type}'. "
                            "Provide an HTML or text job page.",
                            status_code=422,
                        )

                    chunks: list[bytes] = []
                    total = 0
                    for chunk in response.iter_bytes():
                        total += len(chunk)
                        if total > MAX_HTML_BYTES:
                            raise JobImportError(
                                "Job posting page exceeds the 2 MB size limit.",
                                status_code=422,
                            )
                        chunks.append(chunk)

                    encoding = response.encoding or "utf-8"
                    raw_body = b"".join(chunks).decode(encoding, errors="replace")
                    cleaned = clean_job_html(raw_body, content_type=content_type or "text/html")
                    return cleaned.model_copy(update={"url": initial_url, "final_url": current_url})
            except JobImportError:
                raise
            except httpx.TimeoutException as exc:
                raise JobImportError(
                    "Timed out fetching the job posting URL. Please paste the job text directly.",
                    status_code=422,
                ) from exc
            except httpx.HTTPError as exc:
                raise JobImportError(
                    "Could not reach the job posting URL. Please paste the job text directly.",
                    status_code=422,
                ) from exc

        raise JobImportError("Job posting URL redirected too many times.", status_code=422)
    finally:
        if owns_client:
            http_client.close()


def _extract_keywords(phrase: str) -> list[str]:
    cleaned = LEADING_CARRIER_RE.sub("", phrase).strip(" .;:,-–—")  # noqa: RUF001
    tokens = re.findall(r"[A-Za-z0-9+#./\-]{2,}", cleaned)
    keywords: list[str] = []
    for tok in tokens:
        norm = tok.strip(".-/")
        if not norm:
            continue
        if norm.lower() in STOPWORDS and not norm.isupper():
            continue
        if norm not in keywords:
            keywords.append(norm)
    if not keywords and cleaned:
        keywords.append(cleaned[:60])
    return keywords[:6]


def _split_atomic_clauses(clause: str) -> list[str]:
    """Split comma/conjunction requirement lists while preserving known compound phrases."""
    protected = clause.strip().rstrip(".")
    placeholders: dict[str, str] = {}
    for idx, phrase in enumerate(COMPOUND_PHRASES):
        pattern = re.compile(re.escape(phrase), re.IGNORECASE)
        match = pattern.search(protected)
        if match:
            token = f"__COMPOUND_{idx}__"
            placeholders[token] = match.group(0)
            protected = pattern.sub(token, protected)

    # Split on commas, semicolons, and ' and ' between list items.
    raw_parts = re.split(r"\s*(?:,|;|\band\b)\s*", protected)
    restored: list[str] = []
    for part in raw_parts:
        item = part.strip(" .;:,-–—")  # noqa: RUF001
        for token, orig in placeholders.items():
            item = item.replace(token, orig)
        item = re.sub(r"^(?:a|an|the|our)\s+", "", item, flags=re.IGNORECASE).strip()
        item = LEADING_CARRIER_RE.sub("", item).strip()
        if len(item) >= 2:
            restored.append(item[0].upper() + item[1:] if item[0].islower() else item)
    return restored


def extract_requirements_deterministic(description: str) -> list[JobRequirementItem]:
    """Deterministically extract atomic must-have and nice-to-have requirements."""
    lines = [ln.strip() for ln in description.replace("\r\n", "\n").split("\n") if ln.strip()]
    if not lines:
        return []

    inferred_title, _, _ = infer_job_metadata(description)
    section_priority: RequirementPriority = "must_have"
    items: list[tuple[str, RequirementPriority]] = []

    for idx, raw_line in enumerate(lines):
        line = BULLET_PREFIX_RE.sub("", raw_line).strip()
        if not line:
            continue
        if (
            idx == 0
            and inferred_title
            and len(line) <= 100
            and ":" not in line
            and not line.endswith(".")
        ):
            continue
        if PROMPT_INJECTION_RE.search(line) or NOISE_LINE_RE.search(line):
            continue
        if NICE_TO_HAVE_HEADER_RE.match(line):
            section_priority = "nice_to_have"
            continue
        if MUST_HAVE_HEADER_RE.match(line):
            section_priority = "must_have"
            continue

        is_bullet = line != raw_line.strip()
        sentences = [line] if is_bullet else re.split(r"(?<=[.!?])\s+", line)
        for sentence in sentences:
            sent = sentence.strip()
            if not sent:
                continue
            if (
                PROMPT_INJECTION_RE.search(sent)
                or CONTACT_SENTENCE_RE.search(sent)
                or SALARY_SENTENCE_RE.search(sent)
                or NOISE_LINE_RE.search(sent)
            ):
                continue

            priority: RequirementPriority = section_priority
            if NICE_PREFIX_RE.search(sent):
                priority = "nice_to_have"
                sent = NICE_PREFIX_RE.sub("", sent).strip()
            elif MUST_PREFIX_RE.search(sent):
                priority = "must_have"
                sent = MUST_PREFIX_RE.sub("", sent).strip()

            if NICE_SUFFIX_RE.search(sent):
                priority = "nice_to_have"
                sent = NICE_SUFFIX_RE.sub("", sent).strip()
            elif MUST_SUFFIX_RE.search(sent):
                priority = "must_have"
                sent = MUST_SUFFIX_RE.sub("", sent).strip()

            # Split list-style clauses into atomic items; keep prose bullets intact if long.
            has_list_markers = "," in sent or ";" in sent or " and " in sent.lower()
            clauses = (
                _split_atomic_clauses(sent)
                if has_list_markers and len(sent) <= 240
                else [LEADING_CARRIER_RE.sub("", sent.rstrip(".")).strip()]
            )
            for clause in clauses:
                cleaned = clause.strip(" .;:,-–—")  # noqa: RUF001
                if len(cleaned) < 2:
                    continue
                items.append((cleaned, priority))

    deduped: list[JobRequirementItem] = []
    seen: set[str] = set()
    for text_item, prio in items:
        key = text_item.casefold()
        if key in seen:
            continue
        seen.add(key)
        req_id = f"req-{len(deduped) + 1}"
        deduped.append(
            JobRequirementItem(
                id=req_id,
                text=text_item,
                priority=prio,
                keywords=_extract_keywords(text_item),
            )
        )
    return deduped


class _LlmRequirement(BaseModel):
    text: str
    priority: Literal["must_have", "nice_to_have"]
    keywords: list[str]


class _LlmExtractedJob(BaseModel):
    title: str | None
    company: str | None
    location: str | None
    requirements: list[_LlmRequirement]


@dataclass
class ExtractedJobData:
    """Structured metadata and requirements extracted from a job description."""

    title: str | None
    company: str | None
    location: str | None
    requirements: list[JobRequirementItem]
    used_llm: bool = False
    privacy: PrivacyReport | None = None


def extract_job_data(
    description: str,
    *,
    gateway: "LlmGateway | None" = None,
    on_call: "Callable[[CallRecord], None] | None" = None,
) -> ExtractedJobData:
    """Extract metadata and requirements via LLM with deterministic fallback."""
    det_title, det_company, det_location = infer_job_metadata(description)
    det_reqs = extract_requirements_deterministic(description)
    fallback = ExtractedJobData(
        title=det_title,
        company=det_company,
        location=det_location,
        requirements=det_reqs,
        used_llm=False,
    )

    if gateway is None or len(description) > MAX_LLM_JOB_CHARS:
        return fallback

    def _validate_extracted(output: _LlmExtractedJob, _inputs: Any) -> None:
        valid = [r for r in output.requirements if r.text.strip()]
        if not valid and det_reqs:
            raise ValueError("At least one job requirement must be extracted.")

    try:
        result = gateway.run(
            "job_requirements",
            {"job_description": description},
            _LlmExtractedJob,
            check=_validate_extracted,
            temperature=0.1,
            deadline_seconds=LLM_DEADLINE_SECONDS,
            on_call=on_call,
        )
    except Exception as exc:
        logger.warning("LLM job requirement extraction failed: %s", type(exc).__name__)
        return fallback

    llm_reqs: list[JobRequirementItem] = []
    seen: set[str] = set()
    for raw in result.output.requirements:
        cleaned = raw.text.strip()
        if not cleaned or PROMPT_INJECTION_RE.search(cleaned):
            continue
        key = cleaned.casefold()
        if key in seen:
            continue
        seen.add(key)
        keywords = [k.strip() for k in raw.keywords if k.strip()] or _extract_keywords(cleaned)
        llm_reqs.append(
            JobRequirementItem(
                id=f"req-{len(llm_reqs) + 1}",
                text=cleaned[:1000],
                priority=raw.priority,
                keywords=keywords[:6],
            )
        )

    return ExtractedJobData(
        title=(result.output.title or det_title),
        company=(result.output.company or det_company),
        location=(result.output.location or det_location),
        requirements=llm_reqs or det_reqs,
        used_llm=True,
        privacy=PrivacyReport(
            redactions=result.redactions,
            provider=result.provider,
            model=result.model,
            sent_text=result.sent_text,
        ),
    )
