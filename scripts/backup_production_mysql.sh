#!/usr/bin/env bash
# ==============================================================================
# Librika Automated Production MySQL Backup Utility
# Runs online, non-blocking single-transaction snapshot of MariaDB / MySQL.
# ==============================================================================
set -e

BACKUP_DIR="${BACKUP_DIR:-$HOME/db_backups}"
mkdir -p "$BACKUP_DIR"

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="$BACKUP_DIR/mysql_librika_snapshot_${TIMESTAMP}.sql.gz"

DB_HOST="${MYSQL_HOST:-10.169.7.44}"
DB_PORT="${MYSQL_PORT:-3306}"
DB_USER="${MYSQL_USER:-librika_1_librika}"
DB_PASS="${MYSQL_PASSWORD:-kalatota@123}"
DB_NAME="${MYSQL_DB:-librika_1_librika}"

echo "════════════════════════════════════════════════════════════════"
echo "📦 Initiating Production Database Snapshot..."
echo "   Target DB: $DB_NAME on $DB_HOST:$DB_PORT"
echo "   Destination: $BACKUP_FILE"
echo "════════════════════════════════════════════════════════════════"

# Execute non-blocking online mysqldump with single transaction and compression
mysqldump \
  -h "$DB_HOST" \
  -P "$DB_PORT" \
  -u "$DB_USER" \
  -p"$DB_PASS" \
  --single-transaction \
  --quick \
  --routines \
  --triggers \
  --events \
  "$DB_NAME" | gzip -9 > "$BACKUP_FILE"

# Integrity check: verify gzip archive is valid and non-empty
if [ -s "$BACKUP_FILE" ] && gzip -t "$BACKUP_FILE" 2>/dev/null; then
  FILE_SIZE=$(du -h "$BACKUP_FILE" | cut -f1)
  echo "✅ Snapshot created and verified successfully!"
  echo "   File: $BACKUP_FILE"
  echo "   Size: $FILE_SIZE"
  echo "   Timestamp: $TIMESTAMP"
else
  echo "❌ Error: Backup file is empty or corrupted!"
  rm -f "$BACKUP_FILE"
  exit 1
fi

# Retention Policy: Keep last 30 daily snapshots, purge older
find "$BACKUP_DIR" -name "mysql_librika_snapshot_*.sql.gz" -mtime +30 -delete 2>/dev/null || true
echo "✓ Retention policy applied (older than 30 days purged)."
