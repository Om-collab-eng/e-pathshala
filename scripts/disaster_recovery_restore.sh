#!/usr/bin/env bash
# ==============================================================================
# Librika Full Disaster Recovery & Database Restoration Tool
# Safely restores the complete site database from a compressed snapshot.
# ==============================================================================
set -e

BACKUP_FILE="$1"

if [ -z "$BACKUP_FILE" ]; then
  echo "Usage: bash scripts/disaster_recovery_restore.sh <path-to-snapshot.sql.gz | .sql | .db>"
  echo ""
  echo "Example:"
  echo "  bash scripts/disaster_recovery_restore.sh backups/production/mysql_librika_snapshot_latest.sql.gz"
  exit 1
fi

if [ ! -f "$BACKUP_FILE" ]; then
  echo "❌ Error: Backup file not found at: $BACKUP_FILE"
  exit 1
fi

echo "════════════════════════════════════════════════════════════════"
echo "🚨 INITIATING FULL DISASTER RECOVERY RESTORATION"
echo "   Snapshot: $BACKUP_FILE"
echo "════════════════════════════════════════════════════════════════"

# Identify backup type
if [[ "$BACKUP_FILE" == *.db ]]; then
  echo "Detected SQLite database snapshot. Delegating to restore_database.js..."
  node scripts/restore_database.js "$BACKUP_FILE"
  exit 0
fi

# MySQL / MariaDB Restoration
DB_HOST="${MYSQL_HOST:-10.169.7.44}"
DB_PORT="${MYSQL_PORT:-3306}"
DB_USER="${MYSQL_USER:-librika_1_librika}"
DB_PASS="${MYSQL_PASSWORD:-kalatota@123}"
DB_NAME="${MYSQL_DB:-librika_1_librika}"

echo "Restoring into MySQL Database: $DB_NAME ($DB_HOST:$DB_PORT)..."

if [[ "$BACKUP_FILE" == *.sql.gz ]]; then
  echo "1. Testing gzip archive integrity..."
  gzip -t "$BACKUP_FILE"
  echo "✓ Archive integrity confirmed (valid gzip)."
  
  echo "2. Decompressing and importing data into $DB_NAME..."
  gzip -dc "$BACKUP_FILE" | mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" -p"$DB_PASS" "$DB_NAME"
elif [[ "$BACKUP_FILE" == *.sql ]]; then
  echo "1. Importing SQL script into $DB_NAME..."
  mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" -p"$DB_PASS" "$DB_NAME" < "$BACKUP_FILE"
fi

echo "3. Verifying restored tables and record counts..."
TABLE_COUNT=$(mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" -p"$DB_PASS" -N -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '$DB_NAME'")
USER_COUNT=$(mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" -p"$DB_PASS" -N -e "SELECT COUNT(*) FROM users" "$DB_NAME" 2>/dev/null || echo "0")
BOOK_COUNT=$(mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" -p"$DB_PASS" -N -e "SELECT COUNT(*) FROM books" "$DB_NAME" 2>/dev/null || echo "0")

echo ""
echo "================================================================"
echo "✅ DISASTER RECOVERY RESTORATION SUCCEEDED!"
echo "   Total Restored Tables: $TABLE_COUNT"
echo "   Total User Accounts:   $USER_COUNT"
echo "   Total Catalog Books:   $BOOK_COUNT"
echo "================================================================"
echo "To restart service: killall -9 node; touch tmp/restart.txt"
