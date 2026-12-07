#!/bin/bash
set -e

SERVER_USER="librika_1"
SERVER_IP="45.199.139.18"
PORT="22"
PASS="Kalatota@123"

echo "=================================================="
echo "  ⬆️  Pushing changes to MilesWeb server..."
echo "=================================================="

# Run Triple-Check Pre-Push Validation before touching server
node scripts/pre_push_triple_check.js

export SSHPASS="$PASS"
if command -v sshpass >/dev/null 2>&1; then
  RSYNC_PREFIX="sshpass -e"
else
  echo "(If prompted for password, enter: $PASS)"
  RSYNC_PREFIX=""
fi
R_SSH="ssh -p $PORT -o StrictHostKeyChecking=no -o PubkeyAuthentication=no"

echo "[1/2] Syncing changed files to MilesWeb via rsync..."
$RSYNC_PREFIX rsync -avz --progress \
  --exclude='node_modules' \
  --exclude='.venv' \
  --exclude='book_results*.json' \
  --exclude='.git' \
  --exclude='*.apk' \
  --exclude='*.log' \
  --exclude='*.zip' \
  --exclude='__pycache__' \
  --exclude='.DS_Store' \
  --exclude='tmp/*' \
  --exclude='*.db' \
  --exclude='*.sqlite' \
  --exclude='*.db-shm' \
  --exclude='*.db-wal' \
  --exclude='*.db.bak*' \
  --exclude='backups' \
  --exclude='evidence' \
  --exclude='.env*' \
  --exclude='scratch' \
  --exclude='ocr-scanner-system/library_ocr.db' \
  -e "$R_SSH" \
  ./ "$SERVER_USER@$SERVER_IP:public_html/"

echo "[2/2] Restarting service & running DB migrations on MilesWeb..."
export SSHPASS="$PASS"
if command -v sshpass >/dev/null 2>&1; then
  sshpass -e ssh -p "$PORT" -o StrictHostKeyChecking=no -o PubkeyAuthentication=no "$SERVER_USER@$SERVER_IP" << 'REMOTE_SCRIPT'
cd public_html

# Step A: Remote Database Snapshot before migrations
mkdir -p ../db_backups
bash scripts/backup_production_mysql.sh || true
if [ -f library_v3.db ]; then
  cp library_v3.db "../db_backups/library_v3.db.bak_$(date +%Y%m%d_%H%M%S)"
  echo "✓ Remote production database backed up."
fi

export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"
npm install --omit=dev nodemailer 2>/dev/null || true
node db/initSupportTickets.js || true
node db/migrateLegacyPlaintextPasswords.js || true
node db/initStudentPortalTables.js || true
node db/initAdsMigration.js || true
node db/initMeetingTables.js || true
node db/initQuizTables.js || true
node db/seedComprehensiveQuizzes.js || true
node scripts/fix_quiz_subjects.js || true
node db/initPushSubscriptionsTable.js || true
node db/migrateNotificationsSchemaFix.js || true
node db/initPrompt2faTables.js || true
node db/migrateDeviceSessionIdFix.js || true
node db/initCommunityAndModeratorSystem.js || true
node db/initActionApprovalsTable.js || true
node db/initGranularPermissionsAndAuditSystem.js || true
node scripts/run_production_migrations.js || true
node db/migrateLoadingAndCleanDemo.js || true
node db/migrateLibrikaProductFixes.js || true
node db/migrateBookAdding3Modes.js || true
node db/migrateSuperAdminRbacUserManagement.js || true
node db/migrateParentStudentRelationships.js || true
node db/migrateIsolatedDemoSandbox.js || true
node db/initEduFeaturesV3.js || true
node scripts/make_books_real_and_copies.js || true
node -e "const db=require('./db'); (async()=>{ await db.query('ALTER TABLE transactions ADD COLUMN barcode VARCHAR(100) NULL').catch(()=>{}); process.exit(0); })()" || true
node -e "const db=require('./db'); (async()=>{ await db.query('ALTER TABLE users ADD COLUMN two_factor_enabled INT DEFAULT 0').catch(()=>{}); await db.query('ALTER TABLE users ADD COLUMN two_factor_secret VARCHAR(255) NULL').catch(()=>{}); process.exit(0); })()" || true
node -e "const { ensureSecurityTables } = require('./services/auditLogger'); (async()=>{ await ensureSecurityTables(); process.exit(0); })()" || true

killall -9 node 2>/dev/null || pkill -9 node 2>/dev/null || pkill -9 -f "app.js" 2>/dev/null || true
mkdir -p tmp
touch tmp/restart.txt
echo "MilesWeb server updated & restarted silently (Zero broadcast pings policy)."
REMOTE_SCRIPT
else
  ssh -p "$PORT" -o StrictHostKeyChecking=no -o PubkeyAuthentication=no "$SERVER_USER@$SERVER_IP" << 'REMOTE_SCRIPT'
cd public_html

# Step A: Remote Database Snapshot before migrations
mkdir -p ../db_backups
bash scripts/backup_production_mysql.sh || true
if [ -f library_v3.db ]; then
  cp library_v3.db "../db_backups/library_v3.db.bak_$(date +%Y%m%d_%H%M%S)"
  echo "✓ Remote production database backed up."
fi

export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"
npm install --omit=dev nodemailer 2>/dev/null || true
node db/initSupportTickets.js || true
node db/migrateLegacyPlaintextPasswords.js || true
node db/initStudentPortalTables.js || true
node db/initAdsMigration.js || true
node db/initMeetingTables.js || true
node db/initQuizTables.js || true
node db/seedComprehensiveQuizzes.js || true
node scripts/fix_quiz_subjects.js || true
node db/initPushSubscriptionsTable.js || true
node db/migrateNotificationsSchemaFix.js || true
node db/initPrompt2faTables.js || true
node db/migrateDeviceSessionIdFix.js || true
node db/initCommunityAndModeratorSystem.js || true
node db/initActionApprovalsTable.js || true
node db/initGranularPermissionsAndAuditSystem.js || true
node scripts/run_production_migrations.js || true
node db/migrateLoadingAndCleanDemo.js || true
node db/migrateLibrikaProductFixes.js || true
node db/migrateBookAdding3Modes.js || true
node db/migrateSuperAdminRbacUserManagement.js || true
node db/migrateParentStudentRelationships.js || true
node db/migrateIsolatedDemoSandbox.js || true
node db/initEduFeaturesV3.js || true
node scripts/make_books_real_and_copies.js || true
node -e "const db=require('./db'); (async()=>{ await db.query('ALTER TABLE transactions ADD COLUMN barcode VARCHAR(100) NULL').catch(()=>{}); process.exit(0); })()" || true
node -e "const db=require('./db'); (async()=>{ await db.query('ALTER TABLE users ADD COLUMN two_factor_enabled INT DEFAULT 0').catch(()=>{}); await db.query('ALTER TABLE users ADD COLUMN two_factor_secret VARCHAR(255) NULL').catch(()=>{}); process.exit(0); })()" || true
node -e "const { ensureSecurityTables } = require('./services/auditLogger'); (async()=>{ await ensureSecurityTables(); process.exit(0); })()" || true

killall -9 node 2>/dev/null || pkill -9 node 2>/dev/null || pkill -9 -f "app.js" 2>/dev/null || true
mkdir -p tmp
touch tmp/restart.txt
echo "MilesWeb server updated & restarted silently (Zero broadcast pings policy)."
REMOTE_SCRIPT
fi

echo "=================================================="
echo "  ✅ Push Complete! MilesWeb is live & updated."
echo "     Site: https://librika.in"
echo "=================================================="
