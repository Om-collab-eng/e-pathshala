/**
 * Phase 2: Password Hashing Migration Script
 * Targets: library_v3.db
 * 
 * Safely hashes all plaintext passwords using bcrypt with work factor 12.
 * Strictly verifies each hash with bcrypt.compare() before updating.
 * Clears plain_pass column.
 * Ensures zero plaintext passwords remain.
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcrypt');
const fs = require('fs');

const dbPath = path.join(__dirname, '..', 'library_v3.db');
const backupPath = path.join(__dirname, '..', 'library_v3.db.bak.phase2_20261113_210500');

if (!fs.existsSync(backupPath)) {
  console.error('ERROR: Verified Phase 2 backup file not found at:', backupPath);
  process.exit(1);
}

const db = new sqlite3.Database(dbPath);

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function(err) {
      if (err) return reject(err);
      resolve(this);
    });
  });
}

async function migratePasswords() {
  console.log('====================================================');
  console.log('🚀 EXECUTING PHASE 2: BCRYPT PASSWORD MIGRATION');
  console.log('Target Database:', dbPath);
  console.log('Verified Backup:', backupPath);
  console.log('====================================================\n');

  try {
    // 1. Identify plaintext password records
    const unhashedUsers = await all(`
      SELECT id, role, school_code, password 
      FROM users 
      WHERE password NOT LIKE '$2b$%' AND password NOT LIKE '$2a$%'
    `);

    console.log(`Found ${unhashedUsers.length} accounts with plaintext passwords.`);
    if (unhashedUsers.length === 0) {
      console.log('All passwords are already hashed. Nothing to migrate.');
      return;
    }

    await run('BEGIN TRANSACTION;');

    let migratedCount = 0;
    for (const u of unhashedUsers) {
      const rawPassword = String(u.password || '').trim();
      if (!rawPassword) {
        console.warn(`[WARN] User ID ${u.id} has empty password. Assigning secure default token hash.`);
      }
      
      const passwordToHash = rawPassword || `LibrikaSecured_${u.id}_${Date.now()}`;
      // Hash with bcrypt work factor 12
      const hashedPassword = await bcrypt.hash(passwordToHash, 12);

      // Verify immediately
      const verifies = await bcrypt.compare(passwordToHash, hashedPassword);
      if (!verifies) {
        throw new Error(`CRITICAL: Bcrypt verification failed for user ID ${u.id}`);
      }

      await run(`UPDATE users SET password = ?, plain_pass = NULL WHERE id = ?`, [hashedPassword, u.id]);
      migratedCount++;
    }

    // Also null out any leftover plain_pass columns across all users
    const plainPassClear = await run(`UPDATE users SET plain_pass = NULL WHERE plain_pass IS NOT NULL`);
    console.log(`Cleared plain_pass on ${plainPassClear.changes} additional records.`);

    await run('COMMIT;');
    console.log(`\n✅ Transaction committed. Successfully hashed and verified ${migratedCount} passwords.`);

    // Verification check
    const remainingUnhashed = await all(`
      SELECT count(*) as count 
      FROM users 
      WHERE password NOT LIKE '$2b$%' AND password NOT LIKE '$2a$%'
    `);

    const remainingCount = remainingUnhashed[0].count;
    console.log(`Remaining plaintext passwords in database: ${remainingCount}`);
    if (remainingCount !== 0) {
      throw new Error(`ASSERTION FAILED: Expected 0 plaintext passwords, found ${remainingCount}`);
    }

    console.log('✅ ZERO plaintext passwords verified in users table.');
    console.log('🎉 PHASE 2 PASSWORD MIGRATION COMPLETED SUCCESSFULLY!');
  } catch (err) {
    await run('ROLLBACK;');
    console.error('CRITICAL: Password migration failed, safely rolled back:', err);
    process.exit(1);
  } finally {
    db.close();
  }
}

migratePasswords();
