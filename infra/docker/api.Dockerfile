# syntax=docker/dockerfile:1.7
# Build from the repository root. The image keeps the repository's folders, because the shared
# packages/llm is installed from its path and finds prompts/ next to it.
FROM python:3.12.9-slim AS builder

COPY --from=ghcr.io/astral-sh/uv:0.6.6 /uv /usr/local/bin/uv
WORKDIR /app/apps/api

COPY packages/llm/pyproject.toml /app/packages/llm/
COPY packages/llm/src /app/packages/llm/src
COPY apps/api/pyproject.toml apps/api/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY apps/api/src ./src
COPY apps/api/alembic ./alembic
COPY apps/api/alembic.ini ./
RUN uv sync --frozen --no-dev && \
  .venv/bin/python -c "from fastembed import TextEmbedding; TextEmbedding('BAAI/bge-small-en-v1.5', cache_dir='.venv/fastembed_cache')"

FROM python:3.12.9-slim AS runtime

# OCR for scanned PDF imports.
RUN apt-get update && apt-get install -y --no-install-recommends ocrmypdf tesseract-ocr \
  && rm -rf /var/lib/apt/lists/*

RUN groupadd --system appgroup && useradd --system --gid appgroup --create-home appuser
WORKDIR /app/apps/api

COPY --from=builder --chown=appuser:appgroup /app/apps/api/.venv /app/apps/api/.venv
COPY --from=builder --chown=appuser:appgroup /app/packages /app/packages
COPY --chown=appuser:appgroup prompts /app/prompts
COPY --from=builder --chown=appuser:appgroup /app/apps/api/src /app/apps/api/src
COPY --from=builder --chown=appuser:appgroup /app/apps/api/alembic /app/apps/api/alembic
COPY --from=builder --chown=appuser:appgroup /app/apps/api/alembic.ini /app/apps/api/alembic.ini

ENV PATH="/app/apps/api/.venv/bin:$PATH" PYTHONUNBUFFERED=1
USER appuser

EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/healthz')"

CMD ["uvicorn", "resumeai_api.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000"]
