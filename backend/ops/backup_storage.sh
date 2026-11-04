#!/usr/bin/env bash
set -euo pipefail
: "${SRC_REMOTE:?vd prod:signbridge}" "${DST_REMOTE:?vd backup:signbridge-files}"
DAY="$(date -u +%F)"

# File bị xóa hoặc ghi đè ở nguồn được chuyển vào archive/<ngày>, không bị mất.
# --max-delete chặn trường hợp nguồn bỗng rỗng do cấu hình sai.
rclone sync "$SRC_REMOTE" "$DST_REMOTE/current" \
  --backup-dir "$DST_REMOTE/archive/$DAY" \
  --transfers 8 --checkers 16 --fast-list --max-delete 200

rclone delete "$DST_REMOTE/archive" --min-age "${KEEP_ARCHIVE_DAYS:-30}d" \
  || echo "cảnh báo: không dọn được archive"
[ -n "${HC_URL_FILES:-}" ] && curl -fsS -m 10 "$HC_URL_FILES" >/dev/null || true