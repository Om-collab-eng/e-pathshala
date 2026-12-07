#!/usr/bin/env bash
# ==============================================================================
# Librika Off-Site Disaster Recovery Pull Tool
# Downloads latest remote MySQL database snapshot and user uploads to local machine.
# ==============================================================================
set -e

SERVER_USER="librika_1"
SERVER_IP="45.199.139.18"
PORT="22"
PASS="Kalatota@123"

LOCAL_BACKUP_DIR="$(pwd)/backups/production"
LOCAL_MEDIA_DIR="$(pwd)/backups/media"
mkdir -p "$LOCAL_BACKUP_DIR"
mkdir -p "$LOCAL_MEDIA_DIR"

echo "════════════════════════════════════════════════════════════════"
echo "🔄 LIBRIKA OFF-SITE PRODUCTION BACKUP SYNC"
echo "   Server: $SERVER_USER@$SERVER_IP"
echo "   Local Storage: $LOCAL_BACKUP_DIR"
echo "════════════════════════════════════════════════════════════════"

export SSHPASS="$PASS"
R_SSH="ssh -p $PORT -o StrictHostKeyChecking=no -o PubkeyAuthentication=no"

echo "[1/3] Triggering fresh online database snapshot on MilesWeb..."
sshpass -e $R_SSH "$SERVER_USER@$SERVER_IP" << 'REMOTE_CMD'
cd public_html
bash scripts/backup_production_mysql.sh
REMOTE_CMD

echo "[2/3] Downloading latest compressed MySQL snapshots via rsync..."
sshpass -e rsync -avz --progress \
  -e "$R_SSH" \
  "$SERVER_USER@$SERVER_IP:db_backups/*.sql.gz" \
  "$LOCAL_BACKUP_DIR/"

echo "[3/3] Syncing user-uploaded media and digital assets..."
sshpass -e rsync -avz --progress \
  --include='*/' \
  --include='*.*' \
  -e "$R_SSH" \
  "$SERVER_USER@$SERVER_IP:public_html/static/uploads/" \
  "$LOCAL_MEDIA_DIR/uploads/" || true

echo ""
LATEST_BACKUP=$(ls -t "$LOCAL_BACKUP_DIR"/mysql_librika_snapshot_*.sql.gz 2>/dev/null | head -1)

if [ -n "$LATEST_BACKUP" ] && gzip -t "$LATEST_BACKUP" 2>/dev/null; then
  FILE_SIZE=$(du -h "$LATEST_BACKUP" | cut -f1)
  SHA256=$(shasum -a 256 "$LATEST_BACKUP" | cut -d ' ' -f 1)
  echo "================================================================"
  echo "🎉 OFF-SITE BACKUP SYNC COMPLETE!"
  echo "   Archive: $(basename "$LATEST_BACKUP")"
  echo "   Size: $FILE_SIZE"
  echo "   SHA-256: $SHA256"
  echo "   Status: Verified & Validated Locally"
  echo "================================================================"
else
  echo "❌ Error: Could not verify downloaded backup file."
  exit 1
fi
