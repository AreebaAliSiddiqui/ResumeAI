# Launch tests

The results of the tests for [issue #20](https://github.com/AreebaAliSiddiqui/ResumeAI/issues/20), and how to
repeat them. They ran on 1 January 2027 on a developer's computer (Docker Desktop, 8 CPU cores, 7.6 GB of
memory), not on the production server. **Repeat them there, or on a server of the same size, before the
launch.**

## Start the stack

It is the production stack with a local database and storage, and has no real keys.

```bash
C="docker compose --env-file infra/rehearsal.env -f infra/compose.prod.yml -f infra/compose.rehearsal.yml"
RATE_LIMIT_REQUESTS_PER_MINUTE=1000000 $C up -d --build caddy worker   # https://localhost
$C down -v                                                            # Afterwards. Deletes its data
```

## Load

**The expected peak was never agreed on.** This test assumes 5 requests a second, so 10 times that is 50.
Change `RATE` when the team has a number.

```bash
mkdir -p /tmp/load && bash infra/load/prepare-users.sh /tmp/load   # The tokens are valid for 15 minutes
docker run --rm --network host -v /tmp/load:/data -v "$PWD/infra/load:/scripts:ro" \
  -e INSECURE=1 -e USERS=/data/users.json -e RATE=50 grafana/k6 run /scripts/load.js
```

20 seconds to reach 50 requests a second, then 60 seconds at that rate. Of every 10 requests, 2 open a page,
7 read and 1 creates a resume.

| p95      | Target | 1 API process | 2 API processes |
| -------- | ------ | ------------- | --------------- |
| Pages    | 500 ms | 16 ms         | **12 ms**       |
| Reads    | 500 ms | 2,260 ms      | **29 ms**       |
| Writes   | 800 ms | 2,650 ms      | **32 ms**       |
| Errors   | 0      | 0 of 3,500    | **0 of 3,509**  |
| Not sent | 0      | 9             | **0**           |

One process used a whole CPU core, so `API_PROCESSES` is now 2. The first run also had only 3 users, with
longer lists of resumes, and the second had 6. So not all of the difference comes from the second process.

Not covered: AI calls, imports and PDF exports, and the distance to Neon and Supabase.

## Security scan

OWASP ZAP 2.17.1 scanned the web app (`zap-full-scan.py`) and the signed-in API (`zap-api-scan.py`, from its
OpenAPI file) through a local proxy. The attack part was limited to 4 minutes each, so run it without a limit
before the launch. ZAP cannot open `https://localhost` directly and then reports no findings at all.

No high findings, and no injection or cross-site scripting. Still open:

- **Medium:** the `Content-Security-Policy` in `infra/caddy/Caddyfile` allows `unsafe-inline` for scripts and
  styles. Next.js and the resume previews need it. For scripts, a nonce for each request would replace it, and
  every page would then be rendered on request.
- **Low:** cross-origin headers are missing.

Fixed after the scan, and not scanned again yet: the policy limits images, forms, `<base>` and plugins, and a
value that PostgreSQL refuses, such as text with a null character, is answered with 422 instead of a server
error.

## Recovery

A backup of a 586 MB database (37 tables, 5,000 users, 20,000 resumes) was restored with the scripts in
`infra/scripts`, from a local restic repository.

| Step                                                   | Time  |
| ------------------------------------------------------ | ----- |
| `backup-db.sh`                                         | 68 s  |
| `restore-db.sh latest` into an empty database          | 105 s |
| Delete the accounts again that were deleted since then | 3 s   |

All 37 tables had the same rows and checksums afterwards. Old backups are pruned to 7 daily, 4 weekly and 6
monthly ones.

**The 2-hour target is not proven.** That needs a [fresh server](incidents.md#server-lost), with the real
Backblaze and Neon. Write the times here:

| Step                       | Time |
| -------------------------- | ---- |
| New server with Docker     |      |
| App and secrets            |      |
| Database                   |      |
| DNS, until `/readyz` works |      |
| **Total**                  |      |
