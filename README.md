# ResumeAI

**ResumeAI** is an AI-powered resume tailoring platform built as a production monorepo.

## Repository Layout

```text
ResumeAI/
├── apps/
│   ├── web/              # TypeScript / Next.js web app workspace
│   ├── api/              # FastAPI, SQLAlchemy 2, Alembic, Pydantic v2
│   └── worker/           # arq background worker service
├── packages/
│   ├── ui/               # Shared design-system components and tokens
│   └── api-client/       # TypeScript client generated from OpenAPI schema
├── infra/                # Compose files, Caddyfile, operational scripts
├── evals/                # Golden sets and LLM evaluation harness
├── docs/                 # Architecture docs and runbooks
└── .github/workflows/    # CI pipelines
```

## Prerequisites

- Python 3.12+ and [uv](https://docs.astral.sh/uv/)
- Node.js 22+ and [pnpm](https://pnpm.io/) (`corepack enable`)
- Optional: [pre-commit](https://pre-commit.com/) and [gitleaks](https://github.com/gitleaks/gitleaks) for local hooks

## Local Setup

### 1. Clone the repository

```bash
git clone https://github.com/AreebaAliSiddiqui/ResumeAI.git
cd ResumeAI
```

### 2. Copy environment templates

```bash
cp apps/api/.env.example apps/api/.env
cp apps/worker/.env.example apps/worker/.env
cp apps/web/.env.example apps/web/.env
```

Never commit `.env` files or secrets.

### 3. Install dependencies

**Python (`apps/api` and `apps/worker`):**

```bash
cd apps/api && uv sync
cd ../worker && uv sync
```

**TypeScript workspaces (`apps/web`, `packages/*`):**

```bash
pnpm install
```

### 4. Run database migrations (`apps/api`)

```bash
cd apps/api
uv run alembic upgrade head
```

### 5. Start the API server (`apps/api`)

```bash
cd apps/api
uv run uvicorn resumeai_api.main:create_app --factory --reload
```

### 6. Export OpenAPI schema & regenerate API client

```bash
cd apps/api
uv run python scripts/export_openapi.py
cd ../..
pnpm generate:api-client
```

### 6. Run checks and tests

**Python (`apps/api` and `apps/worker`):**

```bash
uv run ruff check .
uv run ruff format --check .
uv run mypy .
uv run pytest
```

**TypeScript:**

```bash
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
```

### 7. Resume exports (optional)

PDF exports and thumbnails need [Gotenberg](https://gotenberg.dev) and the worker, plus the object
storage settings in both `.env` files. Previews, plain text and JSON work without them.

```bash
docker run --rm -p 3030:3000 gotenberg/gotenberg:8.17.1
```

To check that previews and PDFs still match after changing a template, run this in `apps/api`:

```bash
uv run python scripts/check_render_parity.py --gotenberg-url http://localhost:3030
```

### 8. Pre-commit hooks

```bash
pre-commit install
pre-commit run --all-files
```

## License

MIT License — Copyright (c) 2026 Areeba Ali Siddiqui.
