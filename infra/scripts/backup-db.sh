#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"
: "${RESTIC_REPOSITORY:?RESTIC_REPOSITORY (Backblaze B2) is required}"
: "${RESTIC_PASSWORD:?RESTIC_PASSWORD is required}"

BACKUP_DIR="${BACKUP_DIR:-/tmp/resumeai-backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DUMP_FILE="${BACKUP_DIR}/resumeai-${TIMESTAMP}.dump"

mkdir -p "${BACKUP_DIR}"
trap 'rm -f "${DUMP_FILE}"' EXIT

echo "[backup] Dumping PostgreSQL database..."
pg_dump --format=custom --no-owner --no-acl "${DATABASE_URL}" --file="${DUMP_FILE}"

echo "[backup] Backing up dump to Backblaze B2 via restic..."
restic backup "${DUMP_FILE}" --tag "resumeai" --tag "${TIMESTAMP}"
# Every dump has its own file name and time tag. Without --group-by, restic would put each snapshot in
# a group of its own and never delete one.
restic forget --tag "resumeai" --group-by "" --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune

echo "[backup] Completed successfully: ${TIMESTAMP}"
