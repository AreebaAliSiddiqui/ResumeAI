# syntax=docker/dockerfile:1.7
FROM python:3.12.9-slim AS builder

COPY --from=ghcr.io/astral-sh/uv:0.6.6 /uv /usr/local/bin/uv
WORKDIR /app

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY src ./src
RUN uv sync --frozen --no-dev

FROM python:3.12.9-slim AS runtime

RUN groupadd --system appgroup && useradd --system --gid appgroup --create-home appuser
WORKDIR /app

COPY --from=builder --chown=appuser:appgroup /app/.venv /app/.venv
COPY --from=builder --chown=appuser:appgroup /app/src /app/src

ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1
USER appuser

HEALTHCHECK --interval=20s --timeout=5s --start-period=15s --retries=3 \
  CMD python -c "from resumeai_worker.settings import WorkerSettings; from resumeai_worker.health import get_worker_readiness; r = get_worker_readiness(WorkerSettings()); raise SystemExit(0 if r.status == 'ready' else 1)"

CMD ["python", "-m", "resumeai_worker"]
