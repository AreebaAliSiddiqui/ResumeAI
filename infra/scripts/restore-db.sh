#!/usr/bin/env bash
set -euo pipefail

: "${TARGET_DATABASE_URL:?TARGET_DATABASE_URL (scratch/target DB) is required}"
: "${RESTIC_REPOSITORY:?RESTIC_REPOSITORY (Backblaze B2) is required}"
: "${RESTIC_PASSWORD:?RESTIC_PASSWORD is required}"

SNAPSHOT_ID="${1:-latest}"
RESTORE_DIR="${RESTORE_DIR:-/tmp/resumeai-restore}"

mkdir -p "${RESTORE_DIR}"
trap 'rm -rf "${RESTORE_DIR}"' EXIT

echo "[restore] Restoring snapshot ${SNAPSHOT_ID} from Backblaze B2..."
restic restore "${SNAPSHOT_ID}" --tag "resumeai" --target "${RESTORE_DIR}"

DUMP_FILE="$(find "${RESTORE_DIR}" -name '*.dump' | head -n 1)"
if [[ -z "${DUMP_FILE}" ]]; then
  echo "[restore] ERROR: No .dump file found in snapshot ${SNAPSHOT_ID}" >&2
  exit 1
fi

echo "[restore] Restoring ${DUMP_FILE} into target database..."
pg_restore --clean --if-exists --no-owner --no-acl --dbname="${TARGET_DATABASE_URL}" "${DUMP_FILE}"

echo "[restore] Verifying row counts..."
psql "${TARGET_DATABASE_URL}" -c "
  SELECT 'users' AS table_name, count(*) FROM users
  UNION ALL SELECT 'sessions', count(*) FROM sessions
  UNION ALL SELECT 'accounts', count(*) FROM accounts
  UNION ALL SELECT 'verifications', count(*) FROM verifications
  UNION ALL SELECT 'files', count(*) FROM files
  UNION ALL SELECT 'jobs', count(*) FROM jobs
  UNION ALL SELECT 'audit_events', count(*) FROM audit_events
  UNION ALL SELECT 'feature_flags', count(*) FROM feature_flags;
"
echo "[restore] Verification completed."
