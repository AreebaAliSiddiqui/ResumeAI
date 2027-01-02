#!/usr/bin/env bash
# Creates accounts in the rehearsal stack and writes their tokens to users.json for load.js.
# Only for infra/compose.rehearsal.yml: it confirms email addresses directly in the database.
set -euo pipefail

BASE_URL="${BASE_URL:-https://localhost}"
COUNT="${COUNT:-6}"
OUT="${1:?Usage: prepare-users.sh <folder for users.json>}"
DB=(docker compose --env-file infra/rehearsal.env -f infra/compose.prod.yml
  -f infra/compose.rehearsal.yml exec -T db psql -qtA -U postgres -d resumeai)
PASSWORD="rehearsal-$(date +%s)-Aa1"
# Cloudflare's public test token, not a secret.
TURNSTILE=XXXX.DUMMY.TOKEN.XXXX
JAR="$(mktemp)"
trap 'rm -f "${JAR}"' EXIT

post() {
  curl -ksS --fail-with-body -o /dev/null -b "${JAR}" -c "${JAR}" "${BASE_URL}/api/auth/$1" \
    -H "Origin: ${BASE_URL}" -H "x-turnstile-token: ${TURNSTILE}" \
    -H 'Content-Type: application/json' -d "$2"
}

ROWS=()
for i in $(seq 1 "${COUNT}"); do
  email="load-$(date +%s)-${i}@example.com"
  : > "${JAR}"
  post sign-up/email "{\"name\":\"Load ${i}\",\"email\":\"${email}\",\"password\":\"${PASSWORD}\"}"
  "${DB[@]}" -c "UPDATE users SET email_verified = true WHERE email = '${email}'" < /dev/null
  post sign-in/email "{\"email\":\"${email}\",\"password\":\"${PASSWORD}\"}"
  ROWS+=("$(curl -ksS --fail-with-body -b "${JAR}" "${BASE_URL}/api/auth/token")")
  # The app limits sign-ups and sign-ins from one address.
  sleep "${PAUSE:-11}"
done

(IFS=,; echo "[${ROWS[*]}]") > "${OUT}/users.json"
echo "Wrote ${COUNT} users to ${OUT}/users.json"
