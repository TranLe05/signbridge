#!/usr/bin/env bash
# pg_dump -> kiểm tra -> mã hóa (age) -> đẩy ra ngoài máy (rclone) -> dọn bản cũ
set -euo pipefail
umask 077

ENV_FILE="${BACKUP_ENV_FILE:-/etc/signbridge/backup.env}"
if [ -f "$ENV_FILE" ]; then set -a; . "$ENV_FILE"; set +a; fi

: "${PGHOST:?}" "${PGUSER:?}" "${PGPASSWORD:?}" "${PGDATABASE:?}"
: "${AGE_RECIPIENT:?khóa công khai age1...}"
: "${RCLONE_REMOTE:?vd backup:signbridge-db}"
export PGPORT="${PGPORT:-5432}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/signbridge}"
KEEP_LOCAL_DAYS="${KEEP_LOCAL_DAYS:-3}"
KEEP_REMOTE_DAYS="${KEEP_REMOTE_DAYS:-35}"
KEEP_MONTHLY_DAYS="${KEEP_MONTHLY_DAYS:-400}"
MIN_BYTES="${MIN_BYTES:-20000}"

mkdir -p "$BACKUP_DIR"
exec 9>"$BACKUP_DIR/.lock"
flock -n 9 || { echo "Một lần backup khác đang chạy"; exit 1; }

BASE="signbridge_$(date -u +%Y%m%dT%H%M%SZ)"
DUMP="$BACKUP_DIR/$BASE.dump"
ENC="$DUMP.age"

on_exit() {
  rc=$?
  rm -f "$DUMP"                                   # không để bản chưa mã hóa nằm lại
  if [ "$rc" -ne 0 ]; then
    rm -f "$ENC" "$ENC.sha256"
    echo "BACKUP FAILED (exit $rc)"
    [ -n "${HC_URL:-}" ] && curl -fsS -m 10 "$HC_URL/fail" >/dev/null 2>&1 || true
  fi
}
trap on_exit EXIT

echo "$(date -u +%FT%TZ) dump $PGDATABASE@$PGHOST"
pg_dump --format=custom --compress=6 --no-owner --no-privileges --file="$DUMP"
[ "$(stat -c%s "$DUMP")" -ge "$MIN_BYTES" ] || { echo "Dump nhỏ bất thường"; exit 1; }
pg_restore --list "$DUMP" >/dev/null              # file phải đọc được

age -r "$AGE_RECIPIENT" -o "$ENC" "$DUMP"
rm -f "$DUMP"
( cd "$BACKUP_DIR" && sha256sum "$BASE.dump.age" > "$BASE.dump.age.sha256" )

rclone copy "$ENC" "$RCLONE_REMOTE/daily/"
rclone copy "$ENC.sha256" "$RCLONE_REMOTE/daily/"
rclone check "$BACKUP_DIR" "$RCLONE_REMOTE/daily" --one-way --size-only --include "$BASE.dump.age"

# Bản hàng tháng (chạy lúc 20:30 UTC ngày mùng 1)
if [ "$(date -u +%d%H)" = "0120" ]; then
  rclone copy "$ENC" "$RCLONE_REMOTE/monthly/"
fi

# Dọn bản cũ: lỗi ở bước này chỉ cảnh báo, không làm hỏng backup
find "$BACKUP_DIR" -maxdepth 1 -name 'signbridge_*.dump.age*' -mtime +"$KEEP_LOCAL_DAYS" -delete || true
rclone delete "$RCLONE_REMOTE/daily" --min-age "${KEEP_REMOTE_DAYS}d" || echo "cảnh báo: không dọn được daily"
rclone delete "$RCLONE_REMOTE/monthly" --min-age "${KEEP_MONTHLY_DAYS}d" || echo "cảnh báo: không dọn được monthly"

echo "OK $BASE ($(du -h "$ENC" | cut -f1))"
[ -n "${HC_URL:-}" ] && curl -fsS -m 10 --retry 3 "$HC_URL" >/dev/null || true