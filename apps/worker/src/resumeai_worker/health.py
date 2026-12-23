"""Liveness (/healthz) and readiness (/readyz) checks and HTTP server for Worker."""

import sqlite3
import threading
import urllib.error
import urllib.request
from collections.abc import Callable
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import Literal
from urllib.parse import urlparse

import psycopg
import redis
from pydantic import BaseModel

from resumeai_worker.settings import WorkerSettings


class WorkerHealthStatus(BaseModel):
    status: Literal["ok"]
    environment: str


class WorkerReadinessChecks(BaseModel):
    database: Literal["ok", "skipped", "error"]
    valkey: Literal["ok", "error"]
    r2: Literal["ok", "skipped", "error"]


class WorkerReadinessStatus(BaseModel):
    status: Literal["ready", "not_ready"]
    checks: WorkerReadinessChecks


def check_valkey(redis_url: str) -> bool:
    """Ping Valkey/Redis to verify queue connectivity."""
    try:
        client = redis.Redis.from_url(redis_url, socket_timeout=1.0)
        try:
            return bool(client.ping())
        finally:
            client.close()
    except Exception:
        return False


def check_database(database_url: str | None) -> Literal["ok", "skipped", "error"]:
    """Verify database connectivity when DATABASE_URL is configured."""
    if not database_url or not database_url.strip():
        return "skipped"
    normalized = database_url.strip()
    try:
        if normalized.lower().startswith("sqlite:///"):
            path = normalized[len("sqlite:///") :]
            with sqlite3.connect(path) as conn:
                conn.execute("SELECT 1")
            return "ok"
        pg_dsn = normalized.replace("postgresql+psycopg://", "postgresql://", 1)
        with psycopg.connect(pg_dsn, connect_timeout=2) as pg_conn, pg_conn.cursor() as cur:
            cur.execute("SELECT 1")
        return "ok"
    except Exception:
        return "error"


def check_r2_endpoint(r2_endpoint_url: str | None) -> Literal["ok", "skipped", "error"]:
    """Verify R2 endpoint reachability when configured."""
    if not r2_endpoint_url or not r2_endpoint_url.strip():
        return "skipped"
    parsed = urlparse(r2_endpoint_url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return "error"
    req = urllib.request.Request(r2_endpoint_url.strip(), method="HEAD")
    try:
        with urllib.request.urlopen(req, timeout=2.0) as resp:
            return "ok" if resp.status < 500 else "error"
    except urllib.error.HTTPError as exc:
        return "ok" if exc.code < 500 else "error"
    except Exception:
        return "error"


def get_worker_health(settings: WorkerSettings) -> WorkerHealthStatus:
    return WorkerHealthStatus(status="ok", environment=settings.environment)


def get_worker_readiness(
    settings: WorkerSettings,
    *,
    valkey_check: Callable[[str], bool] = check_valkey,
    db_check: Callable[[str | None], Literal["ok", "skipped", "error"]] = check_database,
    r2_check: Callable[[str | None], Literal["ok", "skipped", "error"]] = check_r2_endpoint,
) -> WorkerReadinessStatus:
    url = settings.redis_url or ""
    valkey_ok = bool(url) and valkey_check(url)
    db_state = db_check(settings.database_url)
    r2_state = r2_check(settings.r2_endpoint_url)

    ready = valkey_ok and db_state != "error" and r2_state != "error"
    return WorkerReadinessStatus(
        status="ready" if ready else "not_ready",
        checks=WorkerReadinessChecks(
            database=db_state,
            valkey="ok" if valkey_ok else "error",
            r2=r2_state,
        ),
    )


def create_health_http_server(
    settings: WorkerSettings,
    *,
    host: str = "0.0.0.0",
    port: int | None = None,
    valkey_check: Callable[[str], bool] = check_valkey,
    db_check: Callable[[str | None], Literal["ok", "skipped", "error"]] = check_database,
    r2_check: Callable[[str | None], Literal["ok", "skipped", "error"]] = check_r2_endpoint,
) -> HTTPServer:
    """Create an HTTPServer exposing /healthz and /readyz for the worker."""
    resolved_port = settings.health_port if port is None else port

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            if self.path == "/healthz":
                body = get_worker_health(settings).model_dump_json().encode("utf-8")
                self._write_json(200, body)
                return
            if self.path == "/readyz":
                readiness = get_worker_readiness(
                    settings,
                    valkey_check=valkey_check,
                    db_check=db_check,
                    r2_check=r2_check,
                )
                code = 200 if readiness.status == "ready" else 503
                self._write_json(code, readiness.model_dump_json().encode("utf-8"))
                return
            self._write_json(404, b'{"detail":"Not Found"}')

        def _write_json(self, status_code: int, payload: bytes) -> None:
            self.send_response(status_code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def log_message(self, _format: str, *_args: object) -> None:
            return

    return HTTPServer((host, resolved_port), Handler)


def start_background_health_server(settings: WorkerSettings) -> HTTPServer:
    """Start the worker /healthz and /readyz HTTP server on a daemon thread."""
    server = create_health_http_server(settings)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server
