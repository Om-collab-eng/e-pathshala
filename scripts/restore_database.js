/**
 * Librika Production Database Restoration Utility
 * Safely validates and restores a backup file.
 */

const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

function restoreBackup(backupFilePath, targetDbPath = path.join(__dirname, '../library_v3.db')) {
  if (!backupFilePath || !fs.existsSync(backupFilePath)) {
    console.error(`[RESTORE] Backup file not found: ${backupFilePath}`);
    process.exit(1);
  }

  console.log(`[RESTORE] Verifying integrity of backup file: ${backupFilePath}`);
  const backupDb = new sqlite3.Database(backupFilePath, sqlite3.OPEN_READONLY, (err) => {
    if (err) {
      console.error('[RESTORE] Cannot open backup file:', err.message);
      process.exit(1);
    }
  });

  backupDb.get('PRAGMA integrity_check;', (err, row) => {
    if (err || !row || row.integrity_check !== 'ok') {
      console.error('[RESTORE] Backup integrity check failed:', err || row);
      backupDb.close();
      process.exit(1);
    }

    console.log('[RESTORE] Backup integrity verified (ok). Proceeding with restoration...');
    backupDb.close();

    // Create a safety snapshot of the current active DB before replacing
    if (fs.existsSync(targetDbPath)) {
      const preRestoreSnap = `${targetDbPath}.pre_restore_${Date.now()}`;
      fs.copyFileSync(targetDbPath, preRestoreSnap);
      console.log(`[RESTORE] Active DB backed up to: ${preRestoreSnap}`);
    }

    fs.copyFileSync(backupFilePath, targetDbPath);
    console.log(`[RESTORE] ✅ Database successfully restored to: ${targetDbPath}`);
  });
}

if (require.main === module) {
  const fileArg = process.argv[2];
  if (!fileArg) {
    console.log('Usage: node scripts/restore_database.js <path-to-backup.db>');
    process.exit(1);
  }
  restoreBackup(fileArg);
}

module.exports = { restoreBackup };
