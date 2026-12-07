/**
 * db/initAuthV2Tables.js
 * Non-destructive additive schema setup for Auth v2 (Passkeys/WebAuthn, Email Verification, Onboarding).
 * Compatible with SQLite, PostgreSQL, and MariaDB/MySQL.
 */
const { query } = require('../db');

let _authV2InitDone = false;

async function initAuthV2Tables() {
  if (_authV2InitDone) return;
  _authV2InitDone = true;

  const isSqlite = !!require('../db').dbMain;
  const idCol = isSqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
  const intCol = isSqlite ? 'INTEGER' : 'INT';

  await query(`
    CREATE TABLE IF NOT EXISTS user_passkeys (
      id ${idCol},
      user_id VARCHAR(64) NOT NULL,
      credential_id VARCHAR(512) UNIQUE NOT NULL,
      public_key TEXT NOT NULL,
      device_name VARCHAR(120) DEFAULT 'Device Passkey',
      counter ${intCol} DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `).catch(() => {});

  await query(`
    CREATE TABLE IF NOT EXISTS auth_v2_email_verifications (
      id ${idCol},
      email VARCHAR(255) NOT NULL,
      code VARCHAR(16) NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      verified ${intCol} DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `).catch(() => {});

  const additiveUserCols = [
    "ALTER TABLE users ADD COLUMN onboarding_completed INT DEFAULT 0",
    "ALTER TABLE users ADD COLUMN preferred_language VARCHAR(60) NULL",
    "ALTER TABLE users ADD COLUMN reading_interests TEXT NULL",
    "ALTER TABLE users ADD COLUMN favourite_genres TEXT NULL",
    "ALTER TABLE users ADD COLUMN reading_goals TEXT NULL",
    "ALTER TABLE users ADD COLUMN email_verified INT DEFAULT 0",
    "ALTER TABLE users ADD COLUMN google_id VARCHAR(255) NULL"
  ];
  for (const sql of additiveUserCols) {
    await query(sql).catch(() => {});
  }
}

module.exports = { initAuthV2Tables };
