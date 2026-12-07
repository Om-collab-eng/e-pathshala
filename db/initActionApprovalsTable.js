const db = require('../db');

async function initActionApprovalsTable() {
  const isMySQL = !!db.mysqlPool;
  console.log('[APPROVALS DB] Initializing Action Approvals Table...');

  if (isMySQL) {
    await db.query(`
      CREATE TABLE IF NOT EXISTS action_approvals (
        id INT AUTO_INCREMENT PRIMARY KEY,
        action_type VARCHAR(100) NOT NULL,
        target_id VARCHAR(100) NULL,
        target_title VARCHAR(255) NULL,
        requester_id VARCHAR(100) NOT NULL,
        requester_name VARCHAR(255) NOT NULL,
        requester_role VARCHAR(100) NOT NULL,
        payload TEXT NULL,
        reason TEXT NULL,
        status VARCHAR(30) DEFAULT 'pending',
        reviewed_by VARCHAR(255) NULL,
        reviewed_at DATETIME NULL,
        review_notes TEXT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
  } else {
    await db.query(`
      CREATE TABLE IF NOT EXISTS action_approvals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action_type TEXT NOT NULL,
        target_id TEXT NULL,
        target_title TEXT NULL,
        requester_id TEXT NOT NULL,
        requester_name TEXT NOT NULL,
        requester_role TEXT NOT NULL,
        payload TEXT NULL,
        reason TEXT NULL,
        status TEXT DEFAULT 'pending',
        reviewed_by TEXT NULL,
        reviewed_at DATETIME NULL,
        review_notes TEXT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);
  }

  console.log('[APPROVALS DB] ✓ action_approvals table verified/created.');
}

if (require.main === module) {
  initActionApprovalsTable()
    .then(() => {
      console.log('[APPROVALS DB] Done.');
      process.exit(0);
    })
    .catch(err => {
      console.error('[APPROVALS DB] Error:', err);
      process.exit(1);
    });
}

module.exports = { initActionApprovalsTable };
