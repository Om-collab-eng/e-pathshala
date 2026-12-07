/**
 * Database Migration: Upgrade Legacy Plaintext Passwords to Bcrypt Hashes
 */

const db = require('../db');
const bcrypt = require('bcryptjs');

async function migrateLegacyPasswords() {
  console.log('[PASSWORD MIGRATION] Scanning database for unhashed legacy passwords...');
  try {
    const res = await db.query(
      "SELECT id, password FROM users WHERE password NOT LIKE '$2a$%' AND password NOT LIKE '$2b$%' AND password IS NOT NULL AND password != ''"
    );

    if (!res.rows || res.rows.length === 0) {
      console.log('[PASSWORD MIGRATION] ✅ Zero plaintext passwords found. All passwords secured.');
      process.exit(0);
    }

    console.log(`[PASSWORD MIGRATION] Upgrading ${res.rows.length} legacy accounts to bcrypt...`);
    let count = 0;
    for (const u of res.rows) {
      const plaintext = String(u.password).trim();
      if (!plaintext) continue;
      const hash = await bcrypt.hash(plaintext, 10);
      await db.query("UPDATE users SET password = $1 WHERE id = $2", [hash, u.id]);
      count++;
    }
    console.log(`[PASSWORD MIGRATION] ✅ Successfully upgraded ${count} legacy passwords to bcrypt hashes!`);
  } catch (err) {
    console.error('[PASSWORD MIGRATION] Error during migration:', err.message);
  } finally {
    process.exit(0);
  }
}

migrateLegacyPasswords();
