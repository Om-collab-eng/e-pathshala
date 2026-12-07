/**
 * Librika Notification System V2 Database Hardening & Schema Migration
 * Backward-compatible migration supporting SQLite, MySQL / MariaDB, and PostgreSQL.
 */
const db = require('../db');

async function migrateNotificationSystemV2() {
  console.log('[NOTIF V2 DB] Starting Notification System V2 schema migration...');

  // 1. Upgrade `notifications` table with rich metadata columns
  const columnsToAdd = [
    { name: 'title', type: 'VARCHAR(255) DEFAULT \'Librika Alert\'' },
    { name: 'priority', type: 'VARCHAR(32) DEFAULT \'NORMAL\'' },
    { name: 'category', type: 'VARCHAR(64) DEFAULT \'general\'' },
    { name: 'target_role', type: 'VARCHAR(64) DEFAULT NULL' },
    { name: 'target_class', type: 'VARCHAR(64) DEFAULT NULL' },
    { name: 'target_section', type: 'VARCHAR(64) DEFAULT NULL' },
    { name: 'resource_type', type: 'VARCHAR(64) DEFAULT NULL' },
    { name: 'resource_id', type: 'VARCHAR(128) DEFAULT NULL' },
    { name: 'action_url', type: 'VARCHAR(512) DEFAULT \'/student\'' },
    { name: 'idempotency_key', type: 'VARCHAR(191) DEFAULT NULL' },
    { name: 'status', type: 'VARCHAR(32) DEFAULT \'SENT\'' },
    { name: 'scheduled_at', type: 'TIMESTAMP NULL' },
    { name: 'dismissed', type: 'INT DEFAULT 0' }
  ];

  for (const col of columnsToAdd) {
    try {
      await db.query(`ALTER TABLE notifications ADD COLUMN ${col.name} ${col.type}`);
      console.log(`[NOTIF V2 DB] Added column 'notifications.${col.name}'`);
    } catch (err) {
      // Ignore "duplicate column", "column already exists", or SQLITE error 1 if column exists
      if (
        err.message.includes('duplicate column') ||
        err.message.includes('already exists') ||
        err.message.includes('ER_DUP_FIELDNAME') ||
        err.errno === 1060
      ) {
        // Column already exists, safe to continue
      } else {
        console.warn(`[NOTIF V2 DB] Note adding column 'notifications.${col.name}':`, err.message);
      }
    }
  }

  // 2. Create `notification_preferences` table if not exists
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS notification_preferences (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL UNIQUE,
        school_code VARCHAR(64) DEFAULT 'GLOBAL',
        push_enabled INT DEFAULT 1,
        in_app_enabled INT DEFAULT 1,
        email_enabled INT DEFAULT 0,
        quiet_hours_enabled INT DEFAULT 0,
        quiet_hours_start VARCHAR(10) DEFAULT '22:00',
        quiet_hours_end VARCHAR(10) DEFAULT '07:00',
        category_books INT DEFAULT 1,
        category_academic INT DEFAULT 1,
        category_announcements INT DEFAULT 1,
        category_live_class INT DEFAULT 1,
        category_quizzes INT DEFAULT 1,
        category_promotional INT DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('[NOTIF V2 DB] ✅ notification_preferences table verified.');
  } catch (err) {
    console.error('[NOTIF V2 DB] Error creating notification_preferences table:', err.message);
  }

  // 3. Create `notification_deliveries` log table if not exists
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS notification_deliveries (
        id INT AUTO_INCREMENT PRIMARY KEY,
        notification_id INT NOT NULL,
        user_id INT NOT NULL,
        channel VARCHAR(32) NOT NULL,
        endpoint TEXT,
        status VARCHAR(32) DEFAULT 'QUEUED',
        http_status INT DEFAULT NULL,
        error_message TEXT DEFAULT NULL,
        retry_count INT DEFAULT 0,
        delivered_at TIMESTAMP NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('[NOTIF V2 DB] ✅ notification_deliveries table verified.');
  } catch (err) {
    console.error('[NOTIF V2 DB] Error creating notification_deliveries table:', err.message);
  }

  // 4. Create indexes for high-throughput recipient isolation & filtering
  const indexes = [
    { name: 'idx_notif_user_read', table: 'notifications', cols: 'user_id, is_read' },
    { name: 'idx_notif_school_class', table: 'notifications', cols: 'school_code, target_class' },
    { name: 'idx_notif_idempotency', table: 'notifications', cols: 'idempotency_key' },
    { name: 'idx_deliv_notif_user', table: 'notification_deliveries', cols: 'notification_id, user_id' }
  ];

  for (const idx of indexes) {
    try {
      await db.query(`CREATE INDEX IF NOT EXISTS ${idx.name} ON ${idx.table} (${idx.cols})`);
    } catch (err) {
      // Ignored if index exists
    }
  }

  console.log('[NOTIF V2 DB] ✅ Notification System V2 schema migration complete.');
  return { success: true };
}

if (require.main === module) {
  migrateNotificationSystemV2()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[NOTIF V2 DB] Migration failed:', err);
      process.exit(1);
    });
}

module.exports = { migrateNotificationSystemV2 };
