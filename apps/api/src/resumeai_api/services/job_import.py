"""SSRF-protected URL job fetching with trafilatura and structured requirement extraction."""

import html as html_lib
import ipaddress
import json
import logging
import re
import socket
import ssl
import time
from collections.abc import Callable, Iterator, Sequence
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
FETCH_DEADLINE_SECONDS = 20.0
MAX_HTML_BYTES = 2 * 1024 * 1024
MIN_JOB_TEXT_CHARS = 30
MIN_JOB_TEXT_WORDS = 5
MAX_LLM_JOB_CHARS = 25_000
MAX_REQUIREMENTS = 50
MAX_REQUIREMENT_CHARS = 1000
MIN_JSON_LD_CHARS = 200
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

# Python's regular expressions hold the GIL, so these must stay fast on hostile pages: "[^<>]"
# cannot run past the next tag, and closing tags are found with str.find().
RAW_ELEMENT_RE = re.compile(r"<(script|style)\b([^<>]*)>", re.IGNORECASE)
# "job-boards.greenhouse.io", but not a brand such as "Booking.com".
HOSTNAME_RE = re.compile(r"(?:[a-z0-9-]+\.)+[a-z]{2,}")
HTML_ELEMENT_RE = re.compile(r"</?[a-z][^<>]*>", re.IGNORECASE)
HTML_LIST_ITEM_RE = re.compile(r"<li\b[^<>]*>", re.IGNORECASE)
HTML_BLOCK_RE = re.compile(
    r"<(?:br|/?(?:p|div|ul|ol|table|tr|h[1-6]|section|article))\b[^<>]*>", re.IGNORECASE
)
# Chinese, Japanese, Thai and similar scripts do not put spaces between words.
UNSPACED_SCRIPT_RE = re.compile(
    r"[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff]"
)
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
CONTACT_WORD_RE = re.compile(r"\b(?:email|contact|call|reach\s+out\s+to)\b", re.IGNORECASE)
CONTACT_DETAIL_RE = re.compile(r"@|\+\d|\b\d{3}[-.\s]\d{4}\b")
SALARY_SENTENCE_RE = re.compile(
    r"^(?:salary|compensation|pay)\b.*(?:\$|£|€|\b\d{2,3},\d{3}\b).*$",
    re.IGNORECASE,
)

HEADER_END = r"\s*[:\-–—]?$"  # noqa: RUF001
NICE_TO_HAVE_HEADER_RE = re.compile(
    r"^(?:nice[\s-]*to[\s-]*haves?|preferred(?:\s+(?:qualifications|skills|experience))?|"
    r"bonus(?:\s+(?:points|skills))?|desirable(?:\s+skills)?|good\s+to\s+have|optional)"
    + HEADER_END,
    re.IGNORECASE,
)
MUST_HAVE_HEADER_RE = re.compile(
    r"^(?:must[\s-]*haves?|"
    r"(?:(?:key|job|core|minimum|basic|essential|required|technical)\s+)?"
    r"(?:requirements|qualifications|skills|responsibilities|duties)|required|essential|"
    r"(?:skills|requirements|qualifications)\s*(?:&|and)\s*(?:experience|skills|qualifications)|"
    r"what\s+you(?:'ll|\s+will)?\s+(?:need|bring|do|be\s+doing)|what\s+we(?:'re|\s+are)\s+looking\s+for|"
    r"who\s+you\s+are|about\s+you|your\s+(?:profile|role|responsibilities|skills)|"
    r"we\s+(?:need|want|look\s+for))" + HEADER_END,
    re.IGNORECASE,
)
# Sections that describe the employer or the offer, not the candidate.
OTHER_HEADER_RE = re.compile(
    r"^(?:about\s+(?:us|(?:the|our)\s+(?:company|team|employer))|who\s+we\s+are|"
    r"our\s+(?:story|mission|values|culture|company|team|benefits|offer)|"
    r"company\s+(?:overview|description|profile|benefits)|"
    r"(?:the\s+|employee\s+)?(?:benefits|perks)(?:\s*(?:&|and)\s*(?:benefits|perks|compensation))?|"
    r"what(?:\s+we(?:'ll)?\s+offer(?:\s+you)?|\s+you(?:'ll|\s+will)?\s+get|'s\s+in\s+it\s+for\s+you)|we\s+offer|"
    r"why\s+(?:join|work|choose|us\b).*|(?:salary|compensation|pay)(?:\s*(?:&|and)\s*benefits)?|"
    r"how\s+to\s+apply|(?:application|interview|hiring|recruitment)\s+process|"
    r"equal\s+(?:employment\s+)?opportunit(?:y|ies).*|diversity.*|"
    r"\u00fcber\s+uns|(?:wir|was\s+wir)\s+bieten|unser\s+angebot|"
    r"(?:qui\s+sommes[\s-]nous|nous\s+offrons|ce\s+que\s+nous\s+offrons|avantages)\s*\??)"
    + HEADER_END,
    re.IGNORECASE,
)
# "About Acme": an employer's name, so only a short capitalized heading counts.
ABOUT_NAME_HEADER_RE = re.compile(r"^(?:About|ABOUT)\s+[A-Z][\w&.\-]*(?:\s+[A-Z][\w&.\-]*){0,3}:?$")
ROLE_HEADER_RE = re.compile(
    r"^(?:about\s+(?:the|this)\s+(?:role|job|position|opportunity)|(?:the|job)\s+role|"
    r"(?:job|role|position)\s+(?:summary|description|overview|purpose)|overview|summary)"
    + HEADER_END,
    re.IGNORECASE,
)
# Words that put a short line in one of the groups, when it stands above a list like a heading.
NICE_WORD_RE = re.compile(
    r"\b(?:nice|preferred|bonus|desir\w*|optional|good\s+to\s+have|a\s+plus|un\s+plus|"
    r"w\u00fcnschenswert|von\s+vorteil|souhait\w*)\b",
    re.IGNORECASE,
)
OTHER_WORD_RE = re.compile(
    r"\b(?:benefits|perks|we\s+offer|you(?:'ll|\s+will)?\s+get|about\s+us|apply|salary|"
    r"compensation)\b",
    re.IGNORECASE,
)
MUST_WORD_RE = re.compile(
    r"\b(?:qualifications?|requirements?|skills|experience|criteria|responsibilities|duties|tasks|"
    r"education|specification|profile|stack|candidate|you(?:'ll|\s+will)?\s+(?:have|bring|need)|"
    r"from\s+you|aufgaben|anforderungen|profil|missions?|comp\u00e9tences)\b",
    re.IGNORECASE,
)
MAX_HEADER_CHARS = 60
MAX_HEADER_WORDS = 8

CANDIDATE_WORD_RE = re.compile(
    r"\b(?:you|your|candidates?|applicants?|someone|experience|degree|licen[cs]e|skills?)\b",
    re.IGNORECASE,
)
COMPANY_SENTENCE_RE = re.compile(
    r"^(?:we(?:'re|\s+are)\s+(?!looking|seeking|hiring|searching|recruiting)|"
    r"we\s+(?:serve|offer|provide|believe|care|help|build|value|have)\b|"
    r"our\s+(?:team|company|mission|customers|clients|vision|culture)\b|"
    r"join\s+(?:us|our)\b|founded\s+in\b|"
    r".{1,60}\s(?:is|are)\s+(?:a|an|the|one\s+of)\s.*"
    r"\b(?:company|start-?up|fintech|agency|firm|provider|leader|organi[sz]ation|charity)\b)",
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

# A sentence that starts with a duty ("Design, build and maintain APIs") is one requirement.
ACTION_VERB_RE = re.compile(
    r"^(?:analy[sz]e|assist|build|collaborate|coordinate|create|deliver|deploy|design|develop|"
    r"drive|ensure|handle|help|implement|improve|lead|maintain|manage|mentor|monitor|operate|"
    r"optimi[sz]e|organi[sz]e|own|participate|perform|plan|prepare|provide|review|run|support|"
    r"teach|test|train|work|write)\b",
    re.IGNORECASE,
)
# These words tie the parts of a sentence together, so it cannot be cut at its commas.
LINKED_CLAUSE_RE = re.compile(
    r"\b(?:or|preferably|ideally|including|especially|such\s+as|e\.g|like)\b", re.IGNORECASE
)
MAX_LIST_ITEM_WORDS = 5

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
    except (socket.gaierror, UnicodeError) as exc:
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


def parse_job_url(raw_url: str) -> tuple[str, str, int]:
    """Check that this is a plain http(s) link and return ``(url, hostname, port)``."""
    url = raw_url.strip()
    if not url:
        raise JobImportError("Job posting URL cannot be empty.", status_code=422)

    try:
        parsed = urlsplit(url)
    except ValueError as exc:
        raise JobImportError("Job posting URL is not valid.", status_code=422) from exc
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
    return url, hostname, port


def validate_and_resolve_public_url(
    raw_url: str,
    *,
    resolver: AddressResolver | None = None,
) -> tuple[str, list[str]]:
    """Validate URL against SSRF and return ``(normalized_url, pinned_public_ips)``."""
    url, hostname, port = parse_job_url(raw_url)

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


class _DeadlineStream(httpcore.NetworkStream):
    """Ends a connection at the deadline, even if the server keeps sending a byte at a time."""

    def __init__(self, stream: httpcore.NetworkStream, deadline: float) -> None:
        self._stream = stream
        self._deadline = deadline

    def _time_left(self, timeout: float | None, error: type[Exception]) -> float:
        left = self._deadline - time.monotonic()
        if left <= 0:
            raise error("Job posting fetch deadline reached")
        return left if timeout is None else min(timeout, left)

    def read(self, max_bytes: int, timeout: float | None = None) -> bytes:
        return self._stream.read(max_bytes, self._time_left(timeout, httpcore.ReadTimeout))

    def write(self, buffer: bytes, timeout: float | None = None) -> None:
        self._stream.write(buffer, self._time_left(timeout, httpcore.WriteTimeout))

    def close(self) -> None:
        self._stream.close()

    def start_tls(
        self,
        ssl_context: ssl.SSLContext,
        server_hostname: str | None = None,
        timeout: float | None = None,
    ) -> httpcore.NetworkStream:
        left = self._time_left(timeout, httpcore.ConnectTimeout)
        stream = self._stream.start_tls(ssl_context, server_hostname, left)
        return _DeadlineStream(stream, self._deadline)

    def get_extra_info(self, info: str) -> Any:
        return self._stream.get_extra_info(info)


class _PinnedNetworkBackend(httpcore.SyncBackend):
    """Connects only to pre-validated public IPs to prevent DNS rebinding TOCTOU."""

    def __init__(self, pinned_ips: dict[str, str], deadline: float | None = None) -> None:
        super().__init__()
        self._pinned_ips = pinned_ips
        self._deadline = time.monotonic() + FETCH_DEADLINE_SECONDS if deadline is None else deadline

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
        left = self._deadline - time.monotonic()
        if left <= 0:
            raise httpcore.ConnectTimeout("Job posting fetch deadline reached")
        stream = super().connect_tcp(
            target,
            port,
            timeout=left if timeout is None else min(timeout, left),
            local_address=local_address,
            socket_options=socket_options,
        )
        return _DeadlineStream(stream, self._deadline)


def _build_pinned_client(pinned_ips: dict[str, str]) -> httpx.Client:
    """Build an httpx.Client whose transport only connects to pre-validated IPs."""
    transport = httpx.HTTPTransport()
    pool = transport._pool
    if not isinstance(pool, httpcore.ConnectionPool):
        # Without the pinned backend the SSRF checks could be bypassed, so refuse to fetch.
        raise RuntimeError("This httpx version does not allow pinned connections")
    pool._network_backend = _PinnedNetworkBackend(pinned_ips)
    return httpx.Client(
        transport=transport,
        follow_redirects=False,
        timeout=FETCH_TIMEOUT_SECONDS,
    )


def _raw_elements(markup: str) -> Iterator[tuple[int, int, str, str]]:
    """The scripts and styles as ``(start, end, attributes, content)``."""
    lower = markup.lower()
    position = 0
    unclosed: set[str] = set()
    for match in RAW_ELEMENT_RE.finditer(markup):
        tag = match[1].lower()
        if match.start() < position or tag in unclosed:
            continue
        close = lower.find(f"</{tag}", match.end())
        if close == -1:
            unclosed.add(tag)
            continue
        end = lower.find(">", close)
        position = len(markup) if end == -1 else end + 1
        yield match.start(), position, match[2], markup[match.end() : close]


def _without_raw_elements(markup: str) -> str:
    parts: list[str] = []
    position = 0
    for start, end, _attributes, _content in _raw_elements(markup):
        parts += [markup[position:start], " "]
        position = end
    return "".join([*parts, markup[position:]])


def _description_to_text(raw: str) -> str:
    """Turn a JSON-LD description (HTML, escaped HTML or plain text) into lines of text."""
    text = raw
    if not HTML_ELEMENT_RE.search(text):
        text = html_lib.unescape(text)
    if HTML_ELEMENT_RE.search(text):
        text = re.sub(r"\s+", " ", _without_raw_elements(text))
        text = HTML_LIST_ITEM_RE.sub("\n- ", text)
        text = HTML_BLOCK_RE.sub("\n", text)
        text = html_lib.unescape(HTML_ELEMENT_RE.sub("", text))
    lines = [re.sub(r"[^\S\n]+", " ", line).strip() for line in text.splitlines()]
    return "\n".join(line for line in lines if line and line != "-")


def _extract_json_ld_job(raw_html: str) -> dict[str, str | None]:
    """Extract schema.org JobPosting metadata if embedded in application/ld+json."""
    for _start, _end, attributes, content in _raw_elements(raw_html):
        snippet = content.strip()
        if "application/ld+json" not in attributes.lower() or not snippet:
            continue
        try:
            loaded = json.loads(snippet)
        except (ValueError, RecursionError):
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
            desc_text = (_description_to_text(raw_desc) or None) if raw_desc else None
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
        if meta_company and HOSTNAME_RE.fullmatch(meta_company):
            meta_company = None  # The job board's address, not the employer.

    # Pages that render with JavaScript often hold only a cookie or "enable JavaScript" notice.
    ld_description = json_ld.get("description") or ""
    if len(ld_description) >= min(MIN_JSON_LD_CHARS, len(extracted) or 1):
        extracted = ld_description

    normalized = re.sub(r"\n{3,}", "\n\n", extracted.replace("\r\n", "\n")).strip()
    words = re.findall(r"[^\W_]{2,}", normalized)
    has_words = (
        len(words) >= MIN_JOB_TEXT_WORDS
        or len(UNSPACED_SCRIPT_RE.findall(normalized)) >= MIN_JOB_TEXT_CHARS
    )
    if len(normalized) < MIN_JOB_TEXT_CHARS or not has_words:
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
    deadline = time.monotonic() + FETCH_DEADLINE_SECONDS

    try:
        for hop in range(MAX_REDIRECTS + 1):
            current_url, resolved_ips = (
                (initial_url, initial_ips)
                if hop == 0
                else validate_and_resolve_public_url(current_url, resolver=resolver)
            )
            try:
                # The name that httpx connects with: "xn--mnchen-3ya.de" for "münchen.de".
                host = httpx.URL(current_url).raw_host.decode("ascii").rstrip(".").lower()
                pinned_ips[host] = resolved_ips[0]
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
                        try:
                            current_url = urljoin(current_url, location)
                        except ValueError as exc:
                            raise JobImportError(
                                "Job posting URL returned an invalid redirect.",
                                status_code=422,
                            ) from exc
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
                        if time.monotonic() > deadline:
                            raise httpx.ReadTimeout("Job posting fetch deadline reached")
                        total += len(chunk)
                        if total > MAX_HTML_BYTES:
                            raise JobImportError(
                                "Job posting page exceeds the 2 MB size limit.",
                                status_code=422,
                            )
                        chunks.append(chunk)

                    body = b"".join(chunks)
                    try:
                        raw_body = body.decode(response.encoding or "utf-8", errors="replace")
                    except (LookupError, ValueError):  # Not a text encoding.
                        raw_body = body.decode("utf-8", errors="replace")
                    cleaned = clean_job_html(raw_body, content_type=content_type or "text/html")
                    return cleaned.model_copy(update={"url": initial_url, "final_url": current_url})
            except JobImportError:
                raise
            except httpx.TimeoutException as exc:
                raise JobImportError(
                    "Timed out fetching the job posting URL. Please paste the job text directly.",
                    status_code=422,
                ) from exc
            except (httpx.HTTPError, httpx.InvalidURL) as exc:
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
    tokens = re.findall(r"[\w+#./\-]{2,}", cleaned)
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


def _split_if_list(sentence: str) -> list[str]:
    """Split "Python, Docker and SQL" into items, but keep an ordinary sentence whole."""
    whole = LEADING_CARRIER_RE.sub("", sentence.rstrip(".")).strip()
    if ACTION_VERB_RE.match(sentence) or LINKED_CLAUSE_RE.search(sentence):
        return [whole]
    parts = _split_atomic_clauses(sentence)
    if len(parts) > 1 and all(len(part.split()) <= MAX_LIST_ITEM_WORDS for part in parts):
        return parts
    return [whole]


def _to_requirements(
    items: Sequence[tuple[str, RequirementPriority, list[str]]],
) -> list[JobRequirementItem]:
    """Drop repeats, keep at most MAX_REQUIREMENTS (must-haves first) and number them."""
    unique: dict[str, tuple[str, RequirementPriority, list[str]]] = {}
    for text, priority, keywords in items:
        unique.setdefault(text.casefold(), (text, priority, keywords))
    kept = list(unique.values())
    if len(kept) > MAX_REQUIREMENTS:
        # Sorting is stable, so each group stays in the order of the posting.
        kept = sorted(kept, key=lambda item: item[1] != "must_have")[:MAX_REQUIREMENTS]
    return [
        JobRequirementItem(
            id=f"req-{number}",
            text=text[:MAX_REQUIREMENT_CHARS],
            priority=priority,
            keywords=(keywords or _extract_keywords(text))[:6],
        )
        for number, (text, priority, keywords) in enumerate(kept, start=1)
    ]


def _is_contact_sentence(text: str) -> bool:
    word = CONTACT_WORD_RE.search(text)
    return bool(word and CONTACT_DETAIL_RE.search(text, word.end()))


Section = Literal["must_have", "nice_to_have", "role", "other"]


def _named_section(header: str) -> Section | None:
    """The section that a well-known heading starts."""
    if NICE_TO_HAVE_HEADER_RE.match(header):
        return "nice_to_have"
    if MUST_HAVE_HEADER_RE.match(header):
        return "must_have"
    if ROLE_HEADER_RE.match(header):
        return "role"
    if OTHER_HEADER_RE.match(header) or ABOUT_NAME_HEADER_RE.match(header):
        return "other"
    return None


def _guess_section(
    lines: Sequence[str], idx: int, header: str, *, skipping: bool
) -> Section | None:
    """The section that a line starts if it only looks like a heading, else None.

    Unknown headings count as must-have: a line too many is better than a lost requirement.
    """
    line = lines[idx]
    is_marked = line.startswith("#") or line.endswith(":")
    if (
        BULLET_PREFIX_RE.match(line)
        or len(header) > MAX_HEADER_CHARS
        or len(header.split()) > MAX_HEADER_WORDS
        or (not is_marked and re.search(r"[.,;!?\d]", header))
        or ": " in header
    ):
        return None
    above_list = idx + 1 < len(lines) and bool(BULLET_PREFIX_RE.match(lines[idx + 1]))
    if not (is_marked or above_list or (skipping and MUST_WORD_RE.search(header))):
        return None
    if NICE_WORD_RE.search(header):
        return "nice_to_have"
    return "other" if OTHER_WORD_RE.search(header) else "must_have"


def extract_requirements_deterministic(description: str) -> list[JobRequirementItem]:
    """Deterministically extract atomic must-have and nice-to-have requirements."""
    # Long runs of spaces would make the patterns below very slow.
    text = re.sub(r"[^\S\n]+", " ", description.replace("\r\n", "\n").replace("\u2019", "'"))
    lines = [ln.strip() for ln in text.replace("**", "").split("\n") if ln.strip()]
    items = _collect_requirements(lines, use_sections=True)
    # Better too much than nothing, if the headings were misunderstood.
    return _to_requirements(items or _collect_requirements(lines, use_sections=False))


def _collect_requirements(
    lines: Sequence[str], *, use_sections: bool
) -> list[tuple[str, RequirementPriority, list[str]]]:
    inferred_title, _, _ = infer_job_metadata("\n".join(lines[:1]))
    headers = [re.sub(r"^\W+", "", line).strip("*_ ") for line in lines]
    named = [_named_section(header) for header in headers]
    has_sections = "must_have" in named or "nice_to_have" in named
    # None means "not about the candidate". When a posting has a requirements section, the text
    # before it is an introduction; without one, any line may be a requirement.
    intro: RequirementPriority | None = None if use_sections and has_sections else "must_have"
    current = intro
    items: list[tuple[str, RequirementPriority, list[str]]] = []

    for idx, raw_line in enumerate(lines):
        line = BULLET_PREFIX_RE.sub("", raw_line).strip()
        if not line:
            continue
        section = named[idx]
        if (
            idx == 0
            and inferred_title
            and section is None
            and line == raw_line
            and len(line) <= 100
            and ":" not in line
            and not line.endswith(".")
        ):
            continue
        if PROMPT_INJECTION_RE.search(line) or NOISE_LINE_RE.search(line):
            continue
        section = section or _guess_section(lines, idx, headers[idx], skipping=current is None)
        if section is not None:
            if section == "role":
                current = intro
            elif section == "other":
                current = None if use_sections else "must_have"
            else:
                current = section
            continue

        is_bullet = line != raw_line
        sentences = [line] if is_bullet else re.split(r"(?<=[.!?])\s+", line)
        for sentence in sentences:
            sent = sentence.strip()
            if not sent:
                continue
            if (
                PROMPT_INJECTION_RE.search(sent)
                or _is_contact_sentence(sent)
                or SALARY_SENTENCE_RE.search(sent)
                or NOISE_LINE_RE.search(sent)
            ):
                continue

            priority: RequirementPriority | None = current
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

            is_about_company = (
                not is_bullet
                and COMPANY_SENTENCE_RE.match(sent)
                and not CANDIDATE_WORD_RE.search(sent)
            )
            if priority is None or is_about_company:
                continue
            for clause in _split_if_list(sent):
                cleaned = clause.strip(" .;:,-–—")  # noqa: RUF001
                if len(cleaned) >= 2:
                    items.append((cleaned, priority, []))

    return items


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

    llm_reqs = _to_requirements(
        [
            (raw.text.strip(), raw.priority, [k.strip() for k in raw.keywords if k.strip()])
            for raw in result.output.requirements
            if raw.text.strip() and not PROMPT_INJECTION_RE.search(raw.text)
        ]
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
