# Deploy & Restore Runbook (P0.2)

## 1. Environments & Isolation

- **Staging:** Uses an isolated Neon PostgreSQL branch (`STAGING_DATABASE_URL`) and a dedicated private Supabase Storage bucket (`resumeai-staging`), deployed via `infra/compose.staging.yml` on every merge to `master`.
- **Production:** Uses the primary Neon branch and a separate private Supabase Storage bucket, deployed via `infra/compose.prod.yml` when a version tag (`v*`) is pushed.
- **Reverse Proxy:** `infra/caddy/Caddyfile` terminates TLS automatically and enforces `HSTS`, `CSP`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `X-Frame-Options: DENY`.

## 2. Health & Readiness Checks

- **Liveness (`/healthz`):** Confirms the process is responsive.
- **Readiness (`/readyz`):** Verifies PostgreSQL (`SELECT 1`), Valkey (`PING`), and the object storage configuration. Returns HTTP `503` if any required dependency is unreachable.

## 3. Automated Deployment & Rollback

1. `.github/workflows/cd.yml` builds multi-stage non-root Docker images (`api`, `worker`, `web`) and pushes them to GHCR.
2. The target host pulls the new `IMAGE_TAG` and runs `docker compose up -d`.
3. A post-deploy smoke test polls `${URL}/readyz` (10 retries, 3s delay).
4. If `/readyz` fails, the deploy script automatically restores `.current_image_tag` and exits non-zero.

## 4. Object Storage (Supabase)

Staging and production use Supabase Storage through its S3-compatible API. The settings are named `R2_*` because the code works with any S3-compatible storage.

1. In Supabase, create one **private** bucket per environment. Never share a bucket between environments.
2. Under **Storage > S3**, turn on the S3 connection and create an access key.
3. Set these on the target host. Staging uses the same names with a `STAGING_` prefix:

   ```bash
   R2_ENDPOINT_URL=https://<project-ref>.storage.supabase.co/storage/v1/s3
   R2_REGION=auto
   R2_BUCKET_NAME=<bucket>
   R2_ACCESS_KEY_ID=<access key id>
   R2_SECRET_ACCESS_KEY=<secret access key>
   ```

These keys can read and delete every file in the Supabase project, so keep them on the server only.

### Deletion of raw uploads

Supabase has no lifecycle rules, so the worker does all of the cleanup. Every 15 minutes it deletes uploads that were confirmed more than 24 hours ago, and uploads older than 25 hours that were never confirmed. **Nothing is deleted while the worker is down**, so monitor its `/healthz` endpoint and check its log for `Expired upload cleanup failed`.

### Deleted resumes

Deleting a resume only hides it, so that it can be restored. The worker permanently deletes it, with all of its versions, after 30 days (`DELETED_RESUME_RETENTION_DAYS`). Until then it is still included in the user's data export, with its `deleted_at` date.

### Moving to Cloudflare R2

Supabase accepts browser uploads by default, but R2 blocks them until each bucket has a CORS policy (**R2 > bucket > Settings > CORS Policy**):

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

R2 also supports a lifecycle rule as a safety net for the worker. Keep the `uploads/` prefix: without it, the rule also deletes tailored resumes and data exports.

```bash
npx wrangler r2 bucket lifecycle add <BUCKET> expire-raw-uploads uploads/ --expire-days 1
```

Existing files have to be copied to the new bucket.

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
