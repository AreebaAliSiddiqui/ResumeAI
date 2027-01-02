# Secrets

Where each secret lives, and how to change it. Rotate all of them before launch, when someone with access
leaves, and at once when one may have leaked. In the commands, `dc` is the alias from
[incidents.md](incidents.md).

All of them, except the ones of GitHub and of the backup, are in `/opt/resumeai/.env` on the server. Keep a
copy in the password manager of the team, and never in the repository.

## How to rotate one

1. Make the new value. Where the provider allows two at a time, keep the old one for now.
2. Change it in the password manager, then in `.env`.
3. Run `dc up -d <services>` from the table, with `IMAGE_TAG` set as below. `dc restart` is not enough: it
   keeps the old values.

   ```bash
   cd /opt/resumeai
   export IMAGE_TAG=$(cat .current_image_tag)   # Otherwise compose starts "latest"
   ```

4. Check that it works, then revoke the old value at the provider. Check again.
5. Write it in the [log](#log).

## The secrets

Staging has its own values. Most have the prefix `STAGING_`: see `infra/compose.staging.yml`.

| Secret                                                                | Made in                                             | Services                 | What users notice                                                                                             | Check                                                                                   |
| --------------------------------------------------------------------- | --------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `LLM_API_KEY` | Console of the provider                             | `api worker`             | Nothing, if the old key is revoked last                                                                       | New calls are `ok` under **AI providers** in the admin console, and none is `auth`      |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`                            | Supabase, **Storage > S3**                          | `api worker`             | Links signed with the old key stop: uploads (15 minutes), downloads (1 hour) and emailed data exports (1 day) | Upload a resume and export it as PDF. `/readyz` does not test the key                   |
| `SMTP_USER`, `SMTP_PASSWORD`                                          | Brevo, **SMTP & API**                               | `web worker`             | With a wrong key: no codes, sign-in links, password resets or reminders                                       | Request a sign-in link                                                                  |
| `TURNSTILE_SECRET_KEY`                                                | Cloudflare, **Turnstile > widget > Settings**       | `web`                    | With a wrong key nobody can sign up, sign in with email or reset a password                                   | Sign in with email in a private window                                                  |
| `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_SECRET`                        | Google Cloud **Credentials**, GitHub **OAuth Apps** | `web`                    | Nothing, if the old one is removed last. Sessions stay                                                        | Sign in with each                                                                       |
| `DATABASE_URL`                                                        | Neon, **Roles > Reset password**                    | `web api worker`         | Errors from the reset until the restart, so do both quickly                                                   | `/readyz` answers 200, and you can sign in                                              |
| `AUTH_SECRET`                                                         | `openssl rand -base64 48`                           | `web api worker`         | Everyone is signed out, and more. See [below](#auth_secret)                                                   | See below                                                                               |
| `UMAMI_DATABASE_URL`                                                  | Neon, as above                                      | `umami`                  | Nothing. Visits are not counted for a moment                                                                  | `dc ps umami` is healthy                                                                |
| `UMAMI_APP_SECRET`                                                    | `openssl rand -base64 48`                           | `umami`                  | Nothing. The team signs in to Umami again                                                                     | `dc ps umami` is healthy                                                                |
| `GRAFANA_API_KEY`                                                     | Grafana Cloud, **Access Policies**                  | `alloy`                  | Nothing. Logs and metrics stop with a wrong key                                                               | `dc logs --since 5m alloy` has no 401, and new logs arrive                              |
| `RESTIC_PASSWORD`                                                     | `restic key add`, then `restic key remove`          | None: the nightly backup | Nothing. **Without it the backups cannot be read**                                                            | `restic snapshots` with the new one                                                     |
| Key of the backup storage (`B2_ACCOUNT_ID`, `B2_ACCOUNT_KEY`)         | Backblaze, **Application Keys**                     | None: the nightly backup | Nothing                                                                                                       | Run a [backup](deploy-and-restore.md#5-nightly-backups--disaster-recovery-backblaze-b2) |
| `PROD_SSH_KEY`, `STAGING_SSH_KEY`                                     | `ssh-keygen -t ed25519`                             | None: GitHub             | Nothing. Releases fail with a wrong key                                                                       | The next deployment passes                                                              |

- **GitHub:** set the SSH keys with `gh secret set PROD_SSH_KEY --env production < key`. Add the public key
  to `~/.ssh/authorized_keys` on the server first, and remove the old line last. `evals.yml` has its own
  copies of the Gemini, Groq and OpenRouter keys, as secrets of the repository.
- **Access of people:** also change the passwords of Uptime Kuma and Umami, and the GitHub token that
  `docker login ghcr.io` saved on the server.
- **Not secret:** Sentry DSNs, client ids, the Turnstile site key and the Umami website id.

## AUTH_SECRET

It is `BETTER_AUTH_SECRET` in the web app and `AUTH_SECRET` in the API and the worker. All three need the
same value, with at least 32 characters, or the API and the worker do not start. Changing it has these effects:

| What                                                                 | Effect                                                                                                         |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Sessions                                                             | Everyone is signed out, because the cookies are signed with it                                                 |
| Signing keys in `jwks`                                               | They are encrypted with it. **Until the old rows are deleted, no API call works**, even after signing in again |
| Two-factor                                                           | The saved secrets and backup codes cannot be read, so these users cannot sign in with their password           |
| "Trust this device", email codes and sign-ins that are under way     | Have to be done again                                                                                          |
| Unsubscribe links in emails that were sent                           | Stop working for good                                                                                          |
| Passwords, Google and GitHub accounts, extension tokens, share links | Not affected                                                                                                   |

So do it at a quiet time, and announce it. Before launch it costs nothing.

1. Put the new value in `.env`, then stop the web app. Otherwise it can make a key with the old secret:

   ```bash
   dc stop web
   ```

2. Delete the signing keys. New ones are made on their own:

   ```sql
   DELETE FROM jwks;
   ```

3. `dc up -d web api worker`. The API has to restart too, as it remembers the old keys.
4. Help the users with two-factor. They can sign in with a link by email, then turn two-factor off and on
   again in the settings with their password. Find them, and write to them:

   ```sql
   SELECT email FROM users WHERE two_factor_enabled;
   ```

5. **Done when** you can sign in, your resumes load, and the log of the web app has no
   `Failed to decrypt private key`.

If it goes wrong, put the old value back and repeat steps 1 to 3.

## Order

One at a time, and check each before the next one.

1. Access to the servers and accounts: SSH keys, then the passwords of people.
2. `DATABASE_URL`, `UMAMI_DATABASE_URL` and the storage keys. They open all user data.
3. `AUTH_SECRET`.
4. Email, Turnstile, Google and GitHub.
5. AI providers, Grafana and `UMAMI_APP_SECRET`.
6. The backup. Then run one, and restore it into a scratch database.

After a leak, start with the one that leaked, and revoke the old value first.

## Log

| Secret | Date | By  |
| ------ | ---- | --- |
|        |      |     |
