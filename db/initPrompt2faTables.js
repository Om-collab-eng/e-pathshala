const db = require('../db');

async function initPrompt2faTables() {
  console.log('[PROMPT 2FA DB] Initializing two_factor_login_requests table...');
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS two_factor_login_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        request_token VARCHAR(64) UNIQUE NOT NULL,
        user_id INTEGER NOT NULL,
        school_code VARCHAR(50) DEFAULT NULL,
        username VARCHAR(255) DEFAULT NULL,
        name VARCHAR(255) DEFAULT NULL,
        role VARCHAR(50) DEFAULT NULL,
        client_ip VARCHAR(45) DEFAULT NULL,
        user_agent TEXT,
        device_info VARCHAR(255) DEFAULT NULL,
        location VARCHAR(255) DEFAULT 'India',
        status VARCHAR(20) DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        expires_at TIMESTAMP NULL DEFAULT NULL
      )
    `);

    // Add indexes safely for both MySQL and SQLite
    try {
      await db.query(`CREATE INDEX idx_2fa_req_user ON two_factor_login_requests(user_id, status)`);
    } catch (e) {
      await db.query(`CREATE INDEX IF NOT EXISTS idx_2fa_req_user ON two_factor_login_requests(user_id, status)`).catch(() => {});
    }
    try {
      await db.query(`CREATE INDEX idx_2fa_req_token ON two_factor_login_requests(request_token)`);
    } catch (e) {
      await db.query(`CREATE INDEX IF NOT EXISTS idx_2fa_req_token ON two_factor_login_requests(request_token)`).catch(() => {});
    }

    console.log('[PROMPT 2FA DB] ✅ two_factor_login_requests table verified/created successfully.');
  } catch (err) {
    console.error('[PROMPT 2FA DB] Error initializing table:', err.message);
  }
}

if (require.main === module) {
  initPrompt2faTables().then(() => process.exit(0)).catch(() => process.exit(1));
}

module.exports = { initPrompt2faTables };
