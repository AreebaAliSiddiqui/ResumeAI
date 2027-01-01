"""Prometheus metrics endpoint scraped by Grafana Alloy."""

import os
import time
from collections import Counter

from fastapi import APIRouter, Request, Response
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.types import ASGIApp

router = APIRouter(tags=["observability"])


def _escape_label_value(value: str) -> str:
    return value.replace("\\", "\\\\").replace("\n", "\\n").replace("\r", "\\r").replace('"', '\\"')


class MetricsCollector:
    """In-process HTTP request and latency metrics collector.

    Each API process has its own counters, and a scrape reaches any one of them. The `process`
    label keeps them apart.
    """

    def __init__(self) -> None:
        self.process = str(os.getpid())
        self.requests_total: Counter[tuple[str, str, int]] = Counter()
        self.duration_seconds_sum: float = 0.0
        self.duration_seconds_count: int = 0

    def record(self, method: str, path: str, status_code: int, duration: float) -> None:
        self.requests_total[(method, path, status_code)] += 1
        self.duration_seconds_sum += duration
        self.duration_seconds_count += 1

    def render_prometheus(self) -> str:
        process = f'process="{self.process}"'
        lines = [
            "# HELP resumeai_http_requests_total Total HTTP requests processed.",
            "# TYPE resumeai_http_requests_total counter",
        ]
        for (method, path, status), count in sorted(self.requests_total.items()):
            safe_method = _escape_label_value(method)
            safe_path = _escape_label_value(path)
            labels = f'method="{safe_method}",path="{safe_path}",status="{status}",{process}'
            lines.append(f"resumeai_http_requests_total{{{labels}}} {count}")
        lines.extend(
            [
                "# HELP resumeai_http_request_duration_seconds_sum Total HTTP request latency.",
                "# TYPE resumeai_http_request_duration_seconds_sum counter",
                f"resumeai_http_request_duration_seconds_sum{{{process}}} "
                f"{self.duration_seconds_sum:.6f}",
                "# HELP resumeai_http_request_duration_seconds_count Total timed HTTP requests.",
                "# TYPE resumeai_http_request_duration_seconds_count counter",
                f"resumeai_http_request_duration_seconds_count{{{process}}} "
                f"{self.duration_seconds_count}",
                "",
            ]
        )
        return "\n".join(lines)


class MetricsMiddleware(BaseHTTPMiddleware):
    """Records HTTP request count and duration using matched route templates."""

    def __init__(self, app: ASGIApp, collector: MetricsCollector) -> None:
        super().__init__(app)
        self._collector = collector

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        start = time.perf_counter()
        response = await call_next(request)
        duration = max(0.0, time.perf_counter() - start)
        route = request.scope.get("route")
        route_path = getattr(route, "path", None)
        path_label = route_path if isinstance(route_path, str) else "unmatched"
        self._collector.record(request.method, path_label, response.status_code, duration)
        return response


@router.get("/metrics", include_in_schema=False)
def metrics(request: Request) -> Response:
    collector: MetricsCollector = request.app.state.metrics
    return Response(
        content=collector.render_prometheus(),
        media_type="text/plain; version=0.0.4; charset=utf-8",
    )
