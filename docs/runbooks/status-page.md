# Status page

Uptime Kuma runs next to the app, and Caddy publishes one page of it at `https://<STATUS_DOMAIN>`. Its
dashboard is not public.

**Limit:** it runs on the same server, so it is down when the server is. Add a free monitor from outside
for `https://<APP_DOMAIN>/readyz` that alerts the team, such as Better Stack or UptimeRobot.

## Set it up once

1. Create a DNS record for the domain, set `STATUS_DOMAIN` on the server, and run
   `docker compose -f infra/compose.prod.yml up -d caddy uptime-kuma`.
2. Open the dashboard through SSH: `ssh -L 3001:127.0.0.1:3001 <user>@<server>`, then
   <http://localhost:3001>. Create the admin account right away.
3. Add the monitors listed in `infra/observability/uptime-kuma-monitors.json`, and an alert for the team
   under **Settings > Notifications**.
4. Under **Status Pages**, add a page with the slug `tailor`. Caddy only publishes that address. Add the
   monitors to it under the names **Website**, **API** and **Database and files**.
5. Open `https://<STATUS_DOMAIN>` in a private window. `/dashboard` has to answer 404.

## During an incident

In the dashboard open **Status Pages > tailor > Edit > Create Incident**. Say what does not work, that you
are on it, and when the next update comes. Update it at least every hour, and unpin it at the end.
