# Deploy & Restore Runbook (P0.2)

## 1. Environments & Isolation

- **Staging:** Uses an isolated Neon PostgreSQL branch (`STAGING_DATABASE_URL`) and a dedicated Cloudflare R2 bucket (`resumeai-staging`), deployed via `infra/compose.staging.yml` on every merge to `master`.
- **Production:** Uses the primary Neon branch and production R2 bucket, deployed via `infra/compose.prod.yml` when a version tag (`v*`) is pushed.
- **Reverse Proxy:** `infra/caddy/Caddyfile` terminates TLS automatically and enforces `HSTS`, `CSP`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `X-Frame-Options: DENY`.

## 2. Health & Readiness Checks

- **Liveness (`/healthz`):** Confirms the process is responsive.
- **Readiness (`/readyz`):** Verifies PostgreSQL (`SELECT 1`), Valkey (`PING`), and R2 configuration. Returns HTTP `503` if any required dependency is unreachable.

## 3. Automated Deployment & Rollback

1. `.github/workflows/cd.yml` builds multi-stage non-root Docker images (`api`, `worker`, `web`) and pushes them to GHCR.
2. The target host pulls the new `IMAGE_TAG` and runs `docker compose up -d`.
3. A post-deploy smoke test polls `${URL}/readyz` (10 retries, 3s delay).
4. If `/readyz` fails, the deploy script automatically restores `.current_image_tag` and exits non-zero.

## 4. Object Storage Bucket Setup

Do both steps once for each R2 bucket, staging and production. They need a Cloudflare login that can edit R2 buckets. The application's own keys only need to read and write objects.

### Delete raw uploads after 24 hours

The worker deletes uploads 24 hours after they are confirmed, and uploads that were never confirmed after 25 hours. This rule is a safety net for when the worker is down:

```bash
npx wrangler r2 bucket lifecycle add <BUCKET> expire-raw-uploads uploads/ --expire-days 1
npx wrangler r2 bucket lifecycle list <BUCKET>
```

In the dashboard: **R2 > bucket > Settings > Object Lifecycle Rules > Add rule**, with the prefix `uploads/` and deletion after 1 day. Keep the prefix: without it, the rule also deletes tailored resumes (`outputs/`) and data exports. The command adds a rule and keeps the existing ones. R2 can take about another 24 hours to remove an expired object.

Supabase Storage has no lifecycle rules, so there the worker does all of the cleanup.

### Allow uploads from the browser

Browsers upload straight to the bucket, which R2 blocks until the site is allowed under **R2 > bucket > Settings > CORS Policy**:

```json
[
  {
    "AllowedOrigins": ["https://<APP_DOMAIN>"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

## 5. Nightly Backups & Disaster Recovery (Backblaze B2)

### Run a manual backup

```bash
export DATABASE_URL="postgresql://..."
export RESTIC_REPOSITORY="b2:resumeai-backups:/pg"
export RESTIC_PASSWORD="..."
./infra/scripts/backup-db.sh
```

### Restore & verify into a scratch database

```bash
export TARGET_DATABASE_URL="postgresql://.../resumeai_scratch"
export RESTIC_REPOSITORY="b2:resumeai-backups:/pg"
export RESTIC_PASSWORD="..."
./infra/scripts/restore-db.sh latest
```

Compare the printed table row counts (`users`, `files`, `jobs`, `audit_events`, `feature_flags`) against the source database before promoting or switching `DATABASE_URL`.
