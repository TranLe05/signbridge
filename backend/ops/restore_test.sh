#!/usr/bin/env bash
# Dùng: ADMIN_URL=postgresql://user:pass@host:5432/postgres ops/restore_test.sh backups/signbridge_X.dump
set -euo pipefail
DUMP="${1:?đường dẫn file .dump}"
: "${DATABASE_URL:?}"
: "${ADMIN_URL:?URL tới DB 'postgres' có quyền CREATEDB (không có query string)}"

SRC="${DATABASE_URL/+psycopg2/}"; SRC="${SRC/+psycopg/}"
TMP_DB="restore_check_$(date -u +%Y%m%d%H%M%S)"
TARGET="${ADMIN_URL%/*}/$TMP_DB"
REPORT="${REPORT:-restore_report_$(date -u +%Y%m%d).txt}"
TABLES="users contributions contribution_media consent_records point_ledger reward_redemptions signs motion_assets learning_progress"

cleanup() { psql "$ADMIN_URL" -qc "DROP DATABASE IF EXISTS \"$TMP_DB\"" >/dev/null 2>&1 || true; }
trap cleanup EXIT

psql "$ADMIN_URL" -qc "CREATE DATABASE \"$TMP_DB\""
start=$(date +%s)
if ! pg_restore --no-owner --no-privileges --exit-on-error --dbname="$TARGET" "$DUMP"; then
  { echo "Restore test $(date -u +%FT%TZ)"; echo "Dump: $DUMP"; echo "RESULT: FAIL (pg_restore báo lỗi)"; } | tee "$REPORT"
  exit 1
fi
secs=$(( $(date +%s) - start ))

status=PASS
{
  echo "Restore test $(date -u +%FT%TZ)"
  echo "Dump: $DUMP ($(du -h "$DUMP" | cut -f1)), thời gian restore: ${secs}s"
  printf "%-22s %10s %10s\n" table source restored
  for t in $TABLES; do
    s=$(psql "$SRC" -Atc "SELECT count(*) FROM $t" 2>/dev/null || echo "n/a")
    r=$(psql "$TARGET" -Atc "SELECT count(*) FROM $t" 2>/dev/null || echo "missing")
    note=""
    if [ "$s" != "$r" ]; then note="  <-- khác (có thể do dữ liệu mới sau lúc backup)"; fi
    if [ "$r" = "missing" ]; then status=FAIL; fi
    printf "%-22s %10s %10s%s\n" "$t" "$s" "$r" "$note"
  done
  echo "RESULT: $status"
} > "$REPORT"          # redirect, không dùng pipe, để $status còn hiệu lực sau khối này
cat "$REPORT"

if [ "$status" = "PASS" ]; then exit 0; else exit 1; fi