# Incident runbooks

Commands run on the server in `/opt/resumeai`. In them, `dc` stands for:

```bash
alias dc='docker compose -f infra/compose.prod.yml'
```

For every incident: post it on the status page first ([how](status-page.md)), then fix it, then write down
what happened, when, and what will prevent it.

| What you see                                                                 | Runbook                                       |
| ---------------------------------------------------------------------------- | --------------------------------------------- |
| Quick Tailor jobs stay `queued`; letters and imports say that the AI is busy | [AI provider down](#ai-provider-down)         |
| `/readyz` answers 503 with `"database": "error"`                             | [Database unreachable](#database-unreachable) |
| `no space left on device`, or Valkey refuses writes                          | [Disk full](#disk-full)                       |
| The site and SSH do not answer                                               | [Server lost](#server-lost)                   |

## AI provider down

Providers are tried in the order of `LLM_PROVIDERS`, so one that is down only matters when it is the last
one that works. Quick Tailor jobs wait up to 6 hours, and failed runs are given back to the user.

1. Find the cause in the admin console under **AI providers**, or:

   ```sql
   SELECT provider, status, count(*), max(created_at) FROM llm_calls
   WHERE created_at > now() - interval '1 hour' GROUP BY 1, 2 ORDER BY 1, 3 DESC;
   ```

   `auth` is a wrong or expired key, `rate_limited` a used-up quota. Check the status page of the provider.

2. Take a provider that is slow or wrong out of `LLM_PROVIDERS`, or add the key of another one. Then
   `dc up -d api worker`.
3. If all of them are down, leave the jobs queued. Editing, exports and the tracker keep working.
4. **Done when** new calls have the status `ok` and the queue in the admin console gets shorter.

## Database unreachable

1. Confirm it: `curl -s https://<APP_DOMAIN>/readyz`.
2. Check the status page of Neon and the project in its console: suspended, out of compute hours, or too
   many connections?
3. Test the address from the server:

   ```bash
   dc exec api python -c "import os,sqlalchemy as s; s.create_engine(os.environ['DATABASE_URL']).connect(); print('ok')"
   ```

   - `password authentication failed`: the password changed. Update `DATABASE_URL`, then `dc up -d`.
   - `too many connections`: `dc restart api worker web`. If it returns, use the pooled address of Neon.
   - a timeout while Neon is healthy: check DNS and the firewall of the server.

4. If data is damaged or lost, stop the writers with `dc stop web api worker`. First try **Restore** in
   Neon, which goes back to a point in time. Otherwise restore the last backup, as in
   [step 3 of Server lost](#server-lost).
5. **Done when** `/readyz` answers 200. The worker takes up unfinished jobs on its own.

## Disk full

1. Find what is large: `df -h`, `docker system df` and `sudo du -xh --max-depth=2 /var | sort -h | tail`.
2. Free space, safest first:

   ```bash
   docker image prune -a --filter "until=168h"   # Unused images. Keeps the running ones.
   docker builder prune -f
   sudo journalctl --vacuum-size=200M
   rm -rf /tmp/resumeai-backups                   # Dumps of a backup that was interrupted
   ```

   **Never** run `docker volume prune` or `docker system prune --volumes`: the certificates and
   the status page are in volumes.

3. If container logs are the cause, limit them in `/etc/docker/daemon.json` and restart Docker:
   `{"log-driver": "json-file", "log-opts": {"max-size": "20m", "max-file": "5"}}`.
4. `dc up -d`, then `dc ps` to see that everything is healthy.
5. **Done when** the disk is below 70 %.

## Server lost

The target is 2 hours. The database (Neon), the files (Supabase) and the backups (Backblaze) are outside
the server. So this normally needs a new server and not a restore of data. The secrets have to be stored
outside the server as well, in the password manager of the team.

1. **New server** (about 15 min). Ubuntu LTS with at least 4 GB of memory. Install Docker with its compose
   plugin, and add the SSH key of the deployment. Open ports 22, 80 and 443 only.
2. **App** (about 20 min).

   ```bash
   sudo git clone https://github.com/AreebaAliSiddiqui/ResumeAI.git /opt/resumeai && cd /opt/resumeai
   sudo install -m 600 /dev/null .env     # Then paste the settings from the password manager
   docker login ghcr.io
   export IMAGE_TAG=<last version that worked> IMAGE_OWNER=areebaalisiddiqui
   dc pull
   ```

3. **Database, only if it was lost too.** Create an empty one, then:

   ```bash
   export TARGET_DATABASE_URL=... RESTIC_REPOSITORY=... RESTIC_PASSWORD=...
   ./infra/scripts/restore-db.sh latest
   ```

   Point `DATABASE_URL` to it. A backup still has the accounts that were deleted after it was made. **Before
   the worker starts**, delete those again. If the old database can still be read, copy its
   `deleted_accounts` into the new one. The backup already has older rows, so copy through another table:

   ```bash
   psql "$OLD_DATABASE_URL" -c "\copy deleted_accounts TO 'deleted.csv' CSV"
   psql "$TARGET_DATABASE_URL"
   ```

   ```sql
   CREATE TEMP TABLE newer (LIKE deleted_accounts);
   \copy newer FROM 'deleted.csv' CSV
   INSERT INTO deleted_accounts SELECT * FROM newer ON CONFLICT DO NOTHING;
   DELETE FROM users WHERE id IN (SELECT id FROM deleted_accounts);
   ```

4. **Migrate and start** (about 10 min): `dc run --rm api alembic upgrade head`, then `dc up -d`.
5. **DNS:** point `APP_DOMAIN`, `STATUS_DOMAIN` and `ANALYTICS_DOMAIN` to the new address. Caddy gets new
   certificates on its own.
6. Update `PROD_DEPLOY_HOST` in the GitHub secrets, or the next release goes to the old server. Set up the
   nightly backup again ([how](deploy-and-restore.md#5-nightly-backups--disaster-recovery-backblaze-b2)).
7. **Done when** `/readyz` answers 200, you can sign in, and a resume can be opened and exported.
8. Rotate the secrets if somebody else may have had access to the old server.

Valkey holds only rate limits. Losing it does not lose any work.
