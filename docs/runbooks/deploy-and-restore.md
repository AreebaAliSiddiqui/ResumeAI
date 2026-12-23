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

## 4. Nightly Backups & Disaster Recovery (Backblaze B2)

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
