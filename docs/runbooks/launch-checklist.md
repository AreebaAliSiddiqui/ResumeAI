# Launch checklist

Everything that has to be true before the public launch
([issue #20](https://github.com/AreebaAliSiddiqui/ResumeAI/issues/20)). Tick an item only after you did its
check on production, and write the date behind it. `dc` is the alias from [incidents.md](incidents.md).

## Load and security

- [ ] **Load test** at 10 times the expected peak: no errors, and the p95 targets are met. Check: the results
      are written down in [launch-tests.md](launch-tests.md).
- [ ] **OWASP ZAP full scan:** every high and medium finding is fixed. Check: the report in
      [launch-tests.md](launch-tests.md).
- [ ] **Dependencies and licences** are clean. Check: the jobs `Dependencies (vulnerabilities, licences)` and
      `Container image` of `ci.yml` pass on the commit of the release. Look whether Pillow has a fix for
      CVE-2026-137940, which the job ignores.
- [ ] **Secrets are rotated.** Check: every one has a line in the [log](secrets.md#log).

## GitHub and the web image

- [ ] **Variables of the repository** are set. `NEXT_PUBLIC_*` values are built into the web image, so the
      ones in `compose.prod.yml` do not reach the browser. Set them for the repository and not for an
      environment, as the build job has none. Check: `gh variable list` shows all of these, and the release
      was built after that.

  | Variable                                                       | When it is missing                                       |
  | -------------------------------------------------------------- | -------------------------------------------------------- |
  | `NEXT_PUBLIC_APP_URL`                                          | Links in the sitemap and previews use a placeholder      |
  | `NEXT_PUBLIC_TURNSTILE_SITE_KEY`                               | The test key is used, and the real secret key refuses it |
  | `NEXT_PUBLIC_SENTRY_DSN`                                       | No errors from the browser                               |
  | `NEXT_PUBLIC_UMAMI_WEBSITE_ID`, `NEXT_PUBLIC_UMAMI_SCRIPT_URL` | No analytics                                             |

- [ ] **Staging and production share one web image,** and so the same variables. Sign-in uses the address of the
      page, but the Turnstile key has to allow both domains. Check: sign in on staging.
- [ ] **Deploy secrets** are set: `PROD_DEPLOY_HOST`, `PROD_DEPLOY_USER`, `PROD_SSH_KEY` and `PROD_URL`, and the
      same for `STAGING_`. Without the host the job is green but **deploys nothing**. Check: its log does not
      say `skipping remote SSH deploy`. [Runbook](deploy-and-restore.md#3-automated-deployment--rollback).
- [ ] **The `production` environment** exists and needs an approval. Check: **Settings > Environments**.

## Release

- [ ] **Migrations have run.** `cd.yml` does not run them, so the person who releases does. Pushing a tag
      deploys at once, so migrate **before** it, with the image that the merge to `master` built from the same
      commit. The old version runs on the new schema until then. Check: the last command ends with `(head)`.

  ```bash
  export IMAGE_TAG=sha-<first 7 characters of the commit>
  dc pull api
  dc run --rm api alembic upgrade head
  dc run --rm api alembic current
  unset IMAGE_TAG
  ```

- [ ] **The files on the server are current.** `cd.yml` only updates the images, not the compose file or the
      Caddyfile. Check: `git -C /opt/resumeai status` is clean and `git log -1` shows the release. After a
      change of the Caddyfile: `dc restart caddy`.
- [ ] **The site is healthy.** Check: `https://<APP_DOMAIN>/readyz` answers 200 and `dc ps` shows no unhealthy
      service.
- [ ] **A rollback works.** Check: release a version on staging that fails `/readyz`, and see the previous
      one return. It does not undo migrations.
- [ ] **Everything works for a new user.** Check in a private window: sign up, verify the email, sign in with
      Google and GitHub, import a resume, run Quick Tailor, export a PDF, delete the account.

## Services

- [ ] **Storage** is private, with one bucket per environment. Check: the address of a file without a signature
      is refused. [Runbook](deploy-and-restore.md#4-object-storage-supabase).
- [ ] **AI:** at least two providers have a key, and the Gemini key is a paid one. Check: **AI providers** in
      the admin console. [Runbook](deploy-and-restore.md#6-ai-providers).
- [ ] **Email:** `EMAIL_FROM` is an address at your own domain, and SPF, DKIM and DMARC pass. Check:
      **Show original** in Gmail. [Runbook](deploy-and-restore.md#7-email-reminders-and-unsubscribe).
- [ ] **Analytics is reachable.** `infra/caddy/Caddyfile` has no site for `ANALYTICS_DOMAIN`, and Umami has no
      open port, so its script cannot load. Add a site, or launch without analytics. Check:
      `https://<ANALYTICS_DOMAIN>/script.js` answers 200, and the first password of Umami is changed.
- [ ] **Errors, logs and metrics** arrive. Check: a test error in Sentry from web, API and worker, and logs and
      `resumeai-api` metrics in Grafana Cloud.

## Data and recovery

- [ ] **Data retention** deletes what is due, and nothing else. Check: the log and the query in
      [data-retention.md](data-retention.md#check-it), a day after the first uploads.
- [ ] **A nightly backup runs.** The repository has the script but no schedule, so add a cron job or timer on
      the server, and an alert when it fails. Check: `restic snapshots` shows one from last night.
      [Runbook](deploy-and-restore.md#5-nightly-backups--disaster-recovery-backblaze-b2).
- [ ] **Disaster recovery drill:** a working copy of production on a fresh server within 2 hours. Check: the
      times are written down in [launch-tests.md](launch-tests.md).
      [Runbook](incidents.md#server-lost).

## Operations

- [ ] **Incident runbooks** are known to the team, for AI providers, database, disk and server. Check: everyone
      on call has opened [incidents.md](incidents.md), and can reach the server and the password manager.
- [ ] **The status page is live.** Check: `https://<STATUS_DOMAIN>` opens, and `/dashboard` answers 404.
      [Runbook](status-page.md).
- [ ] **A monitor from outside** alerts the team. Check: stop staging for a few minutes.
      [Runbook](status-page.md).
- [ ] **There is an admin.** Check: `/app/admin` opens. [How](../../README.md#15-admin-console-onboarding-and-help-centre).

## Legal and content

- [ ] **Privacy policy and terms are final.** Both pages still say "Draft — Pending Owner Review" and list items
      to confirm. Check: `LegalPrivacyContent` and `LegalTermsContent` in `apps/web/src/messages/en.json`, and
      the other texts there with "Draft". They have to name the real providers (now they say Resend and
      Cloudflare R2, but the app uses Brevo and Supabase) and say that backups keep a deleted account for up
      to about 6 months ([why](data-retention.md#deleted-accounts)).
- [ ] **The support address is real.** The footer links to `support@tailor.example.com`. Check:
      `apps/web/src/components/landing-footer.tsx`, then send an email to it.
- [ ] **A person tested with a screen reader.** Check: the result is in
      [accessibility.md](../accessibility.md#walkthrough).

## Exit

- [ ] Every item above is ticked, and issue #20 is closed.
