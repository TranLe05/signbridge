#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export BACKUP_DIR="${BACKUP_DIR:-./backups}"

bash ops/backup.sh                                   # tạo file .dump mới
LATEST=$(ls -1t "$BACKUP_DIR"/signbridge_*.dump | head -1)

# mã hóa bằng age (chỉ cần khóa công khai trên máy này)
age -r "$BACKUP_AGE_PUBLIC_KEY" -o "$LATEST.age" "$LATEST"

# đẩy sang bucket backup (khác nhà cung cấp với bucket assets nếu được)
rclone copyto "$LATEST.age" "b2:signbridge-backup/db/$(basename "$LATEST").age"
rm -f "$LATEST.age"

# quá 30 ngày thì xóa bản cũ trên bucket
rclone delete "b2:signbridge-backup/db" --min-age 30d