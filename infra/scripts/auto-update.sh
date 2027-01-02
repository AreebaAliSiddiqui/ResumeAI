#!/usr/bin/env bash
# Installs the newest master on this server, and goes back when the site does not work afterwards.
# infra/systemd/resumeai-update.timer runs it. docs/runbooks/deploy-and-restore.md explains it.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/resumeai}"
BRANCH="${BRANCH:-master}"
OWNER="${IMAGE_OWNER:-areebaalisiddiqui}"
KEEP_BACKUPS=10
cd "${APP_DIR}"
exec 9> .update.lock
flock -n 9 || exit 0

# Without carriage returns, as the file may have been written on Windows.
setting() { (set +u; . <(tr -d '\r' < .env); printf '%s' "${!1}"); }
dc() { docker compose --env-file .env -f infra/compose.prod.yml "$@"; }
log() { echo "[update] $*"; }

git fetch --quiet origin "${BRANCH}"
NEW="$(git rev-parse FETCH_HEAD)"
OLD="$(git rev-parse HEAD)"
[[ "${NEW}" != "${OLD}" ]] || exit 0
[[ "${NEW}" != "$(cat .failed_commit 2> /dev/null || true)" ]] || exit 0

OLD_TAG="$(cat .current_image_tag 2> /dev/null || setting IMAGE_TAG)"
NEW_TAG="sha-${NEW:0:7}"
for name in web api worker; do
  if ! docker pull --quiet "ghcr.io/${OWNER}/resumeai-${name}:${NEW_TAG}" > /dev/null 2>&1; then
    log "${NEW_TAG} is not built yet"
    exit 0
  fi
done

start() {
  git checkout --quiet --detach "$1" &&
    IMAGE_TAG="$2" dc up -d --no-build caddy worker &&
    # Caddy only reads its file when it starts, and the file may have changed.
    IMAGE_TAG="$2" dc restart caddy
}

site_works() {
  local url path
  url="https://$(setting APP_DOMAIN)"
  for path in /readyz /sign-in; do
    curl -fsS -o /dev/null --max-time 15 --retry 10 --retry-delay 3 --retry-all-errors \
      "${url}${path}" || return 1
  done
}

install_new() {
  mkdir -p backups && chmod 700 backups || return 1
  local dump
  dump="backups/$(date -u +%Y%m%dT%H%M%SZ)-before-${NEW_TAG}.dump"
  # Neon's pooler (the host with -pooler) refuses pg_dump.
  DB="$(setting DATABASE_URL | sed -E 's#\+psycopg://#://#; s#-pooler\.#.#')" \
    docker run --rm -e DB postgres:18-alpine \
    sh -c 'pg_dump --format=custom --no-owner --no-acl "$DB"' > "${dump}" || return 1
  [[ -s "${dump}" ]] || return 1
  IMAGE_TAG="${NEW_TAG}" dc run --rm --no-deps -T api alembic upgrade head || return 1
  start "${NEW}" "${NEW_TAG}" || return 1
  site_works
}

log "installing ${NEW_TAG}, now ${OLD_TAG}"
if install_new; then
  echo "${NEW_TAG}" > .current_image_tag
  # So that commands typed by hand use the same version.
  sed -i '/^IMAGE_TAG=/d' .env && echo "IMAGE_TAG=${NEW_TAG}" >> .env
  ls -1t backups/*.dump | tail -n "+$((KEEP_BACKUPS + 1))" | xargs -r rm --
  # The version before stays, to go back to.
  docker images --format '{{.Repository}}:{{.Tag}}' "ghcr.io/${OWNER}/resumeai-*" |
    { grep -vE ":(${NEW_TAG}|${OLD_TAG})$" || true; } | xargs -r docker rmi > /dev/null || true
  log "${NEW_TAG} is live"
else
  echo "${NEW}" > .failed_commit
  log "${NEW_TAG} does not work, going back to ${OLD_TAG}"
  start "${OLD}" "${OLD_TAG}"
  site_works && log "${OLD_TAG} is live again" || log "the site is DOWN"
  exit 1
fi
