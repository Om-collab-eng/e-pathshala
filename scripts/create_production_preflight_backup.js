/**
 * Librika Production Preflight Backup and Isolated Restore Validation Engine
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');
const sqlite3 = require('sqlite3').verbose();

const BACKUP_DIR = path.join(__dirname, '../backups/production-preflight-20261114-160500');
fs.mkdirSync(BACKUP_DIR, { recursive: true });

const SOURCE_DB = path.join(__dirname, '../library_v3.db');
const BACKUP_DB = path.join(BACKUP_DIR, 'library_v3_production_preflight.db');
const RESTORE_TMP_DIR = '/tmp/test_preflight_restore';
const RESTORE_DB = path.join(RESTORE_TMP_DIR, 'test_restore.db');

async function main() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('🛡️  LIBRIKA PRODUCTION PREFLIGHT BACKUP & RESTORE AUDIT');
  console.log('═══════════════════════════════════════════════════════════════');

  // 1. Atomic VACUUM INTO
  console.log(`[1/5] Creating atomic SQLite snapshot into: ${BACKUP_DB}...`);
  if (fs.existsSync(BACKUP_DB)) fs.unlinkSync(BACKUP_DB);

  await new Promise((resolve, reject) => {
    const src = new sqlite3.Database(SOURCE_DB, sqlite3.OPEN_READONLY, err => {
      if (err) return reject(err);
      src.run(`VACUUM INTO "${BACKUP_DB}"`, vErr => {
        src.close();
        if (vErr) return reject(vErr);
        resolve();
      });
    });
  });

  // 2. Compute SHA-256 Checksum
  console.log('[2/5] Computing SHA-256 checksum...');
  const fileBuffer = fs.readFileSync(BACKUP_DB);
  const hashSum = crypto.createHash('sha256');
  hashSum.update(fileBuffer);
  const sha256Hex = hashSum.digest('hex');
  const fileSize = fs.statSync(BACKUP_DB).size;
  console.log(`  SHA-256: ${sha256Hex}`);
  console.log(`  File Size: ${(fileSize / (1024 * 1024)).toFixed(2)} MB (${fileSize} bytes)`);

  // 3. Verify SQLite Integrity Check
  console.log('[3/5] Running PRAGMA integrity_check on backup...');
  await new Promise((resolve, reject) => {
    const bkp = new sqlite3.Database(BACKUP_DB, sqlite3.OPEN_READONLY, err => {
      if (err) return reject(err);
      bkp.get('PRAGMA integrity_check;', (iErr, row) => {
        bkp.close();
        if (iErr) return reject(iErr);
        if (!row || row.integrity_check !== 'ok') {
          return reject(new Error('Integrity check failed: ' + JSON.stringify(row)));
        }
        console.log('  PRAGMA integrity_check result: ok');
        resolve();
      });
    });
  });

  // 4. Isolated Restore Validation Test
  console.log(`[4/5] Executing isolated restore drill into ${RESTORE_DB}...`);
  if (fs.existsSync(RESTORE_TMP_DIR)) {
    fs.rmSync(RESTORE_TMP_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(RESTORE_TMP_DIR, { recursive: true });
  fs.copyFileSync(BACKUP_DB, RESTORE_DB);

  const restoreStats = await new Promise((resolve, reject) => {
    const resDb = new sqlite3.Database(RESTORE_DB, sqlite3.OPEN_READONLY, err => {
      if (err) return reject(err);
      resDb.get('PRAGMA integrity_check;', (iErr, row) => {
        if (iErr || !row || row.integrity_check !== 'ok') {
          resDb.close();
          return reject(new Error('Restored DB integrity failed'));
        }

        resDb.get(`
          SELECT 
            (SELECT COUNT(*) FROM users) as user_count,
            (SELECT COUNT(*) FROM books) as book_count,
            (SELECT COUNT(*) FROM loans) as active_loan_count
        `, (qErr, counts) => {
          resDb.close();
          if (qErr) return reject(qErr);
          resolve(counts);
        });
      });
    });
  });

  console.log(`  Restore Verified: Users: ${restoreStats.user_count}, Books: ${restoreStats.book_count}, Active Loans: ${restoreStats.active_loan_count}`);

  // 5. Generate Git Working Tree Diff & Manifest
  console.log('[5/5] Generating Manifest and Git Commit metadata...');
  const gitCommit = execSync('git rev-parse HEAD').toString().trim();
  const gitStatus = execSync('git status --short').toString().trim();
  
  // Archive git diff patch
  const patchPath = path.join(BACKUP_DIR, 'release_candidate_v3.patch');
  execSync(`git diff HEAD > "${patchPath}"`);
  const patchSize = fs.statSync(patchPath).size;

  const manifest = `# Librika Production Preflight Backup Manifest
**Timestamp:** ${new Date().toISOString()}  
**Backup Directory:** \`${BACKUP_DIR}\`  
**Source Commit:** \`${gitCommit}\`  
**Patch File:** \`release_candidate_v3.patch\` (${(patchSize / 1024).toFixed(1)} KB)  

---

### Database Integrity & Hash
- **Database File:** \`library_v3_production_preflight.db\`
- **SHA-256 Checksum:** \`${sha256Hex}\`
- **File Size:** ${fileSize} bytes (${(fileSize / (1024 * 1024)).toFixed(2)} MB)
- **PRAGMA integrity_check:** \`ok\`
- **WAL Consistency:** Verified (Atomic online snapshot via \`VACUUM INTO\`)

---

### Isolated Restore Verification Result
- **Restore Target:** \`${RESTORE_DB}\`
- **Integrity Result:** \`ok\`
- **Verified Entity Records:**
  - Users: ${restoreStats.user_count}
  - Books: ${restoreStats.book_count}
  - Active Loans: ${restoreStats.active_loan_count}

---

### Git Working Tree Status
\`\`\`
${gitStatus.slice(0, 1500)}
\`\`\`
`;

  fs.writeFileSync(path.join(BACKUP_DIR, 'BACKUP_MANIFEST.md'), manifest);
  console.log(`✅ Backup Manifest successfully saved to: ${path.join(BACKUP_DIR, 'BACKUP_MANIFEST.md')}`);

  return {
    backupDir: BACKUP_DIR,
    sha256Hex,
    fileSize,
    gitCommit,
    restoreStats
  };
}

main().catch(err => {
  console.error('❌ Backup verification failed:', err);
  process.exit(1);
});
