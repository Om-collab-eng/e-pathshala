/**
 * Librika Production Database Backup Utility
 * Performs an atomic, non-blocking online snapshot using SQLite VACUUM INTO.
 * Safe to run concurrently with active read and write operations.
 */

const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

function createBackup(backupDir = path.join(__dirname, '../backups')) {
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFileName = `librika_backup_${timestamp}.db`;
  const backupFilePath = path.join(backupDir, backupFileName);
  const sourceDbPath = path.join(__dirname, '../library_v3.db');

  console.log(`[BACKUP] Initiating online snapshot from: ${sourceDbPath}`);
  console.log(`[BACKUP] Destination: ${backupFilePath}`);

  const db = new sqlite3.Database(sourceDbPath, sqlite3.OPEN_READONLY, (err) => {
    if (err) {
      console.error('[BACKUP] Error opening source database:', err.message);
      process.exit(1);
    }
  });

  db.serialize(() => {
    db.run(`VACUUM INTO "${backupFilePath}"`, (vErr) => {
      if (vErr) {
        console.error('[BACKUP] Snapshot failed:', vErr.message);
        db.close();
        process.exit(1);
      }

      console.log('[BACKUP] Online snapshot complete. Verifying integrity...');
      const verifyDb = new sqlite3.Database(backupFilePath, sqlite3.OPEN_READONLY);
      verifyDb.get('PRAGMA integrity_check;', (iErr, row) => {
        if (iErr || !row || row.integrity_check !== 'ok') {
          console.error('[BACKUP] Integrity check failed on backup file:', iErr || row);
          verifyDb.close();
          db.close();
          process.exit(1);
        }

        const stats = fs.statSync(backupFilePath);
        console.log(`[BACKUP] ✅ Backup verified successfully! Size: ${(stats.size / 1024 / 1024).toFixed(2)} MB`);
        verifyDb.close();
        db.close();
      });
    });
  });
}

if (require.main === module) {
  createBackup();
}

module.exports = { createBackup };
