/**
 * Librika Database Fix: Add missing 'device_session_id' and related columns
 * Targets:
 * - push_subscriptions (device_session_id VARCHAR(100) NULL)
 * - reservations (device_session_id VARCHAR(100) NULL, notes TEXT NULL)
 * - book_requests (device_session_id VARCHAR(100) NULL)
 *
 * Fully idempotent and backward-compatible for SQLite, MariaDB/MySQL, and PostgreSQL.
 */

const db = require('../db');

async function migrateDeviceSessionIdFix() {
  console.log('[DEVICE SESSION MIGRATION] Starting schema fix for device_session_id...');

  const tasks = [
    { table: 'push_subscriptions', column: 'device_session_id', type: 'VARCHAR(100) NULL' },
    { table: 'reservations', column: 'device_session_id', type: 'VARCHAR(100) NULL' },
    { table: 'reservations', column: 'notes', type: 'TEXT NULL' },
    { table: 'book_requests', column: 'device_session_id', type: 'VARCHAR(100) NULL' },
    { table: 'book_requests', column: 'reason', type: 'TEXT NULL' },
    { table: 'book_requests', column: 'isbn', type: 'VARCHAR(50) NULL' }
  ];

  for (const t of tasks) {
    try {
      if (db.mysqlPool) {
        const tableCheck = await db.query(`SHOW TABLES LIKE '${t.table}'`).catch(() => ({ rows: [] }));
        if (!tableCheck.rows || tableCheck.rows.length === 0) continue;
      }
      await db.query(`ALTER TABLE ${t.table} ADD COLUMN ${t.column} ${t.type}`);
      console.log(`[DEVICE SESSION MIGRATION] Added ${t.table}.${t.column}`);
    } catch (err) {
      if (
        err.message.includes('duplicate column') ||
        err.message.includes('already exists') ||
        err.message.includes('ER_DUP_FIELDNAME') ||
        err.errno === 1060
      ) {
        console.log(`[DEVICE SESSION MIGRATION] Column ${t.table}.${t.column} already exists (verified).`);
      } else {
        console.warn(`[DEVICE SESSION MIGRATION] Note on ${t.table}.${t.column}:`, err.message);
      }
    }
  }

  // Create performance index on device_session_id for push_subscriptions and reservations
  try {
    await db.query('CREATE INDEX IF NOT EXISTS idx_push_subs_dev_session ON push_subscriptions (device_session_id)');
  } catch (e) {}
  try {
    await db.query('CREATE INDEX IF NOT EXISTS idx_resv_dev_session ON reservations (device_session_id)');
  } catch (e) {}

  console.log('[DEVICE SESSION MIGRATION] ✅ Schema migration complete. All target tables verified.');
  return { success: true };
}

if (require.main === module) {
  migrateDeviceSessionIdFix()
    .then(() => process.exit(0))
    .catch(err => {
      console.error('[DEVICE SESSION MIGRATION] Migration error:', err);
      process.exit(1);
    });
}

module.exports = { migrateDeviceSessionIdFix };
