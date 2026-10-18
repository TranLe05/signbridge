set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
KEEP="${KEEP:-14}"

PG_URL="${DATABASE_URL/+psycopg2/}"
PG_URL="${PG_URL/+psycopg/}"

mkdir -p "$BACKUP_DIR"
FILE="$BACKUP_DIR/signbridge_$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --format=custom --no-owner --no-privileges --file="$FILE" "$PG_URL"
pg_restore --list "$FILE" > /dev/null          # file phải đọc được

ls -1t "$BACKUP_DIR"/signbridge_*.dump | tail -n +$((KEEP + 1)) | xargs -r rm --
echo "OK $FILE ($(du -h "$FILE" | cut -f1))"