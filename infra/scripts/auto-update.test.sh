#!/usr/bin/env bash
# Tries auto-update.sh on a throwaway repository, with stand-ins for docker and curl.
set -euo pipefail
SCRIPT="$(cd "$(dirname "$0")" && pwd)/auto-update.sh"
T="$(mktemp -d)"
trap 'rm -rf "${T}"' EXIT
export GIT_CONFIG_GLOBAL=/dev/null GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.com
export GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.com T
mkdir "${T}/bin"
cat > "${T}/bin/docker" <<'D'
#!/usr/bin/env bash
echo "${IMAGE_TAG:-} $*" >> "$T/calls"
case "$*" in
  pull*) [[ ! -e "$T/not-built" ]] ;;
  *pg_dump*) [[ "$DB" == postgresql://db.example.com ]] && echo dump ;;
  *alembic*) [[ ! -e "$T/bad-migration" ]] ;;
  *"up -d"*) echo "${IMAGE_TAG}" > "$T/running" ;;
esac
D
cat > "${T}/bin/curl" <<'D'
#!/usr/bin/env bash
[[ ! -e "$T/broken" || "$(cat "$T/running")" == demo ]]
D
printf '#!/bin/sh\nexit 0\n' > "${T}/bin/flock"
chmod +x "${T}/bin/"*
export PATH="${T}/bin:${PATH}" APP_DIR="${T}/app"

git init -q -b master "${T}/origin"
commit() { git -C "${T}/origin" commit -q --allow-empty -m "$1"; }
commit one
git clone -q "${T}/origin" "${APP_DIR}"
printf "APP_DOMAIN='example.com'\nDATABASE_URL='postgresql+psycopg://db-pooler.example.com'\r\nIMAGE_TAG=demo\r\n" > "${APP_DIR}/.env"
echo demo > "${T}/running"
tag() { echo "sha-$(git -C "${T}/origin" rev-parse HEAD | cut -c1-7)"; }
expect() { [[ "$2" == "$3" ]] && echo "ok: $1" || { echo "FAILED: $1 (got '$2', wanted '$3')"; exit 1; }; }
update() { rm -f "${T}/calls"; bash "${SCRIPT}" > "${T}/log" 2>&1 && echo 0 || echo 1; }

expect 'nothing new: succeeds' "$(update)" 0
expect 'nothing new: docker is not used' "$(cat "${T}/calls" 2> /dev/null)" ''

commit two; touch "${T}/not-built"
expect 'not built yet: waits' "$(update) $(cat "${T}/running")" '0 demo'
rm "${T}/not-built"; touch "${T}/broken"
expect 'broken version: goes back' "$(update) $(cat "${T}/running")" '1 demo'
expect 'broken version: the code goes back' "$(git -C "${APP_DIR}" log -1 --format=%s)" one
expect 'broken version: is not tried again' "$(update) $(cat "${T}/calls" 2> /dev/null)" '0 '
rm "${T}/broken"

commit three; touch "${T}/bad-migration"
expect 'failed migration: the old version stays' "$(update) $(cat "${T}/running")" '1 demo'
rm "${T}/bad-migration"

commit four
expect 'good version: is installed' "$(update) $(cat "${T}/running")" "0 $(tag)"
expect 'good version: is written down' "$(cat "${APP_DIR}/.current_image_tag")" "$(tag)"
expect 'good version: .env follows' "$(grep -c . "${APP_DIR}/.env") $(tail -1 "${APP_DIR}/.env")" "3 IMAGE_TAG=$(tag)"
expect 'a backup comes before the migration' \
  "$(grep -nE 'pg_dump|alembic' "${T}/calls" | sed -E 's/.*(pg_dump|alembic).*/\1/' | xargs)" 'pg_dump alembic'
