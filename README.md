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
│   ├── api-client/       # TypeScript client generated from OpenAPI schema
│   └── llm/              # LLM gateway and Privacy Shield (Python), used by the API and worker
├── prompts/              # Versioned LLM prompts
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

**Python (`apps/api`, `apps/worker` and `packages/llm`):**

```bash
cd apps/api && uv sync
cd ../worker && uv sync
cd ../../packages/llm && uv sync
```

**TypeScript workspaces (`apps/web`, `packages/*`):**

```bash
pnpm install
```

### 4. Run database migrations (`apps/api`)

PostgreSQL needs the [pgvector](https://github.com/pgvector/pgvector) extension, which Match Radar
uses. Neon includes it. For a local database, use the image that CI uses:

```bash
docker run -d --name resumeai-db -p 5432:5432 -e POSTGRES_USER=resumeai \
  -e POSTGRES_PASSWORD=resumeai -e POSTGRES_DB=resumeai pgvector/pgvector:pg16
```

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

**Python (`apps/api`, `apps/worker` and `packages/llm`):**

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

### 8. AI features (optional)

Quick Tailor and resume import use the providers that have a key in `apps/worker/.env` and
`apps/api/.env`: Gemini, Groq, OpenRouter, or any other OpenAI-compatible API. If one fails or is
rate limited, the next one is used. Without a key, Quick Tailor returns the original resume in local
runs and imports use the built-in parser.

- **Privacy Shield** replaces names, email addresses, phone numbers, addresses and links with
  placeholders before every request, and puts them back in the reply. Names are found with an English
  language model, so unusual names in running text can be missed. The name at the top of the resume
  and the account's name are always hidden.
- **Daily limit:** `AI_DAILY_RUN_LIMIT` runs per user, reset at midnight UTC. Failed runs are not
  counted.
- **Prompts** are in [`prompts/`](prompts/README.md). Run the [evaluations](evals/README.md) after
  changing one.

### 9. Bullet Strength and ATS Lens

- **Bullet Strength** scores every bullet in the resume editor on its action verb, measurable result,
  relevance to the selected job and length. The rules are in
  [`bullet_strength.py`](apps/api/src/resumeai_api/services/bullet_strength.py) and use no AI, so
  the same text always gets the same score. The word lists are English. One-click rewrites need an AI
  key and count as one AI run. Truth Guard checks each one, and only those that pass can be used.
- **ATS Lens** on the Design & Export page reads the exported PDF back and shows its text order,
  fields and formatting problems. It needs the PDF export set up as in step 7.

### 10. Gap Coach, fact bank and interview prep

- **Gap Coach** starts from a missing requirement in Match Radar. It asks three fixed questions and
  saves every answer to the **fact bank** at once, so nothing is lost by stopping halfway.
- **Bullets from facts** keep the IDs of their facts in `factIds`. Truth Guard checks each bullet
  against the facts it cites, never against the question that was asked.
- **Interview prep** is linked from every saved job. It writes likely questions per requirement and
  drafts STAR answers from the fact bank. Parts that no fact covers stay empty. Flashcards start with
  the questions that went worst.
- Writing bullets, writing questions and drafting one answer each count as one AI run.

### 11. Cover letters and recruiter messages

- Linked from every saved job. There is one cover letter, one LinkedIn note and one email per job, and
  each is linked to the resume it was written from. Resumes tailored for the job are listed first.
- **Truth Guard** checks each text against that resume. The job description is never evidence. A
  cover letter can only be exported, and a message only copied, while its check has passed. Changing
  the text or the content of the resume needs a new check.
- Cover letters are exported as PDF or DOCX in the template and style of the resume. This needs the
  same setup as in step 7.
- Writing counts as one AI run. So does a check after an edit, unless the rules find a problem first.

### 12. Applications, reminders and notifications

- **Applications** tracks saved jobs on a board (saved, applied, interview, offer, rejected) and in a
  sortable list. Cards move by drag and drop, with the keyboard (space, arrows, space) or from a menu.
- The first move past Saved stores the date and a copy of the cover letter, which later moves keep.
  Clearing the date you applied removes the response date and that copy as well.
- **Response rate** is the share of all applications ever sent that reached an interview, an offer or a
  rejection.
- **Follow-up reminders** are sent by the worker at 09:00 in the user's time zone, as an email and under
  the bell. A reminder is never emailed twice for the same date. If it is unclear whether an email went
  out, it is not tried again.
- To send them locally, set the SMTP settings, `APP_URL` and `AUTH_SECRET` in `apps/worker/.env`.
  `AUTH_SECRET` must be the same as in `apps/api/.env`, because it signs the unsubscribe links.
- Worker tests that need a database only run when `TEST_DATABASE_URL` points to a migrated one.

### 13. Version tree and share links

- **Version tree** (from the Resumes page) shows each master resume with the resumes tailored from it.
  A resume that is duplicated or imported is a master of its own.
- **Compare** shows the differences between any two saved versions. A bullet of a tailored resume can be
  promoted to its master, which saves a new version of the master and changes nothing else.
- **Share** creates a public page at `/r/<slug>` that always shows the latest saved version. A link can
  expire, need a password, or allow search engines, which is off by default. Revoking deletes it.
- The page is rendered on the server and works without JavaScript. The web app reads it from
  `API_INTERNAL_URL`, or from `NEXT_PUBLIC_API_URL` when that is empty.
- The PDF needs the same setup as in step 7. It is sent through the API, so it stops with the link.
- Passwords allow 5 wrong attempts per visitor and 100 per link in 15 minutes. Reloading within 30
  minutes does not add a view, and neither do known bots and link previews.
- The links stop working while a resume is deleted. Undoing that makes them work again, and says so.
- `e2e/fixtures/shared-resume.json` is the real page for the browser tests. A test in
  `apps/api/tests/test_share_links.py` fails when it no longer matches the templates.

### 14. Firefox extension

- Saves the job posting in the open tab to the library and opens it in Match Radar. It has the same
  import, AI use and daily limit as the Jobs page. See [its README](apps/extension/README.md).
- It signs in through `/extension/connect`. The token lasts 7 days and can only save jobs. It ends
  early when the user disconnects it, in the extension or under **Settings > Active Sessions**, or
  changes or resets the password.

### 15. Admin console, onboarding and help centre

- **Admin console** (`/app/admin`) shows usage, users, the health and latency of AI providers, the job
  queue, abuse flags, feature flags, the announcement banner, feedback and the audit log. Without the
  `admin` role, every page and every `/v1/admin` route answers with 403.
- **The first admin** is made in the database. That admin can add others under Users:

  ```sql
  UPDATE users SET role = 'admin' WHERE email = 'you@example.com';
  ```

- **Audit log:** every change in the console is saved in `audit_events`, in the same transaction.
  Viewing is not logged. The entries stay when the admin's account is deleted, without their identity.
- **Abuse flags** are raised by the worker every 15 minutes, for accounts that reached the daily AI
  limit on 5 of the last 7 days or started 200 jobs within 24 hours. `AI_DAILY_RUN_LIMIT` must be the
  same for the API and the worker. A flag blocks nothing.
- **Tour and tips:** new accounts see the tour once. It can be skipped, continued later and replayed
  from the help centre. Accounts from before this feature start with it skipped.
- **Help centre:** `/help` is public and `/app/help` is the same inside the workspace. The texts are in
  [`help.ts`](apps/web/src/lib/help.ts). Add a guide there for each new feature.

### 16. Languages, offline mode and accessibility

- **UI text** is in [`en.json`](apps/web/src/messages/en.json), and ESLint reports text that is written
  into the code. [`docs/i18n.md`](docs/i18n.md) explains how to add text or a language.
- **Resumes and letters** can be written in English, German, Spanish, French, Italian, Dutch and
  Portuguese. In other languages than English, Truth Guard checks job titles and employers with the
  semantic check only.
- **Installing and offline mode** need a production build. Without a connection, `/offline` opens the
  resumes saved in the browser, read-only. They are removed on sign-out.
- **Accessibility:** [`docs/accessibility.md`](docs/accessibility.md) has the audit, the keyboard
  walkthrough and what is left to check by hand.

### 17. Operations

- **Runbooks** are in [`docs/runbooks/`](docs/README.md#runbooks): deploying and restoring, incidents, data
  retention, the status page and secrets.
- **Before a launch,** go through the [launch checklist](docs/runbooks/launch-checklist.md).
- **Migrations** are not part of the deployment. Run them by hand, as the checklist says.

### 18. Pre-commit hooks

```bash
pre-commit install
pre-commit run --all-files
```

## License

MIT License — Copyright (c) 2026 Areeba Ali Siddiqui.
