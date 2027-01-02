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

### A server that updates itself

Instead of steps 2 to 4, a server can look for a new `master` every 5 minutes. GitHub then needs no SSH key, and SSH does not have to be open to everyone. **Everything that is merged to `master` goes live.**

`infra/scripts/auto-update.sh` waits for the images, saves the database in `/opt/resumeai/backups`, migrates, starts the new version and opens `/readyz` and `/sign-in`. If something fails, it starts the previous version again and leaves the failed one alone until the next merge. It does not undo migrations.

```bash
sudo cp /opt/resumeai/infra/systemd/resumeai-update.* /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now resumeai-update.timer    # Switch on
sudo systemctl disable --now resumeai-update.timer   # Switch off
journalctl -u resumeai-update -n 50                  # What it did
```

The backups are on the same server, so they do not replace the nightly ones.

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

A new repository has to be created once, with `restic init` and the same variables. Without it the first backup
fails.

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

## 6. AI Providers

Set at least one key on the target host. Staging uses the same names with a `STAGING_` prefix. Providers without a key are skipped, and `LLM_PROVIDERS` sets the order.

```bash
LLM_PROVIDERS=gemini,groq,openrouter,custom
GEMINI_API_KEY=<key>
GROQ_API_KEY=<key>
OPENROUTER_API_KEY=<key>
AI_DAILY_RUN_LIMIT=10
```

Google may use content sent with a **free** Gemini key to improve its products. The Privacy Shield hides personal details, but the rest of the resume is still sent, so use a paid key in production.

- **Failures:** `SELECT provider, status, count(*) FROM llm_calls WHERE created_at > now() - interval '1 hour' GROUP BY 1, 2;` The status `auth` means a wrong or missing key. Prompts and replies are never stored in this table or in the logs.
- **All providers busy:** Quick Tailor jobs stay `queued` with a `run_after` time and fail after 6 hours. Failed runs are given back to the user.
- **Memory:** The API and the worker each load a language model on first use, for the Privacy Shield.

## 7. Email: Reminders and Unsubscribe

The worker sends follow-up reminders through Brevo.

### Settings

- `AUTH_SECRET` signs the unsubscribe links. The worker and the API must have the same value, and both compose files pass it to both. Changing it breaks the unsubscribe links in emails that were already sent.
- `APP_URL` is the public address and comes from the domain in the compose files. The links in emails use `https://<APP_DOMAIN>/v1/notifications/unsubscribe`, which Caddy sends to the API.
- In staging and production the worker **refuses to start** when `AUTH_SECRET` is missing or shorter than 32 characters, or when `APP_URL` is not a public `https://` address.

### DNS

Mail providers only trust the emails, and only show their own unsubscribe button, when SPF, DKIM and DMARC pass. For the domain of `EMAIL_FROM`:

1. In Brevo, open **Senders, Domains & Dedicated IPs > Domains**, add the domain, and create the DNS records it shows, including those for DKIM.
2. Add a DMARC record, such as a TXT record for `_dmarc.<domain>` with `v=DMARC1; p=none; rua=mailto:<your address>`. Move to `p=quarantine` once the reports are clean.
3. Set `EMAIL_FROM` to an address at that domain. A free mailbox such as Gmail cannot pass DMARC this way.

After each change, send a reminder to a Gmail address and open **Show original**:

- SPF, DKIM and DMARC all say `PASS`.
- The `h=` list of a passing `DKIM-Signature` contains `list-unsubscribe` and `list-unsubscribe-post`.
- There is one `List-Unsubscribe` header, and it starts with `https://<APP_DOMAIN>/`.

### Reminders that were not sent

Each reminder has one row in `reminder_deliveries`:

| Status    | Meaning                                                                     |
| --------- | --------------------------------------------------------------------------- |
| `pending` | Waiting for its first or next attempt                                       |
| `sending` | Claimed by a worker. After 15 minutes it becomes `unknown`                  |
| `sent`    | Accepted by the mail server                                                 |
| `skipped` | Not wanted any more, address not verified, or over 24 hours late            |
| `failed`  | Refused, or five attempts failed, also when SMTP is not configured          |
| `unknown` | The worker or the connection stopped while sending, so it may have gone out |

Do not set `unknown` rows back to `pending`: that can send an email twice. The reminder is still shown in the app.
