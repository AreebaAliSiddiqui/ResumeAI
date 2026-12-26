# syntax=docker/dockerfile:1.7
# Build from the repository root. The image keeps the repository's folders, because the shared
# packages/llm is installed from its path and finds prompts/ next to it.
FROM python:3.12.9-slim AS builder

COPY --from=ghcr.io/astral-sh/uv:0.6.6 /uv /usr/local/bin/uv
WORKDIR /app/apps/worker

COPY packages/llm/pyproject.toml /app/packages/llm/
COPY packages/llm/src /app/packages/llm/src
COPY apps/worker/pyproject.toml apps/worker/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY apps/worker/src ./src
RUN uv sync --frozen --no-dev

FROM python:3.12.9-slim AS runtime

# Unicode font for generated PDF resumes.
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core \
  && rm -rf /var/lib/apt/lists/*

RUN groupadd --system appgroup && useradd --system --gid appgroup --create-home appuser
WORKDIR /app/apps/worker

COPY --from=builder --chown=appuser:appgroup /app/apps/worker/.venv /app/apps/worker/.venv
COPY --from=builder --chown=appuser:appgroup /app/packages /app/packages
COPY --chown=appuser:appgroup prompts /app/prompts
COPY --from=builder --chown=appuser:appgroup /app/apps/worker/src /app/apps/worker/src

ENV PATH="/app/apps/worker/.venv/bin:$PATH" PYTHONUNBUFFERED=1
USER appuser

EXPOSE 8001
HEALTHCHECK --interval=20s --timeout=5s --start-period=15s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8001/readyz')"

CMD ["python", "-m", "resumeai_worker"]
