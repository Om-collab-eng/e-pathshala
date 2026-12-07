/**
 * Migration: Notifications Schema Fix
 * Harmonizes MariaDB / MySQL and SQLite schemas for notifications and preferences.
 * Adds missing columns to `notifications` and creates `notification_preferences`.
 */

const db = require('../db');

async function migrateNotificationsSchema() {
  console.log('[MIGRATION] Starting notifications schema check & fix...');
  const isMySQL = !!db.mysqlPool;

  try {
    // 1. Ensure `notification_preferences` table exists
    if (isMySQL) {
      await db.query(`
        CREATE TABLE IF NOT EXISTS notification_preferences (
          id INT AUTO_INCREMENT PRIMARY KEY,
          user_id VARCHAR(100) NOT NULL,
          school_code VARCHAR(50) DEFAULT 'GLOBAL',
          push_enabled TINYINT(1) DEFAULT 1,
          in_app_enabled TINYINT(1) DEFAULT 1,
          email_enabled TINYINT(1) DEFAULT 0,
          quiet_hours_enabled TINYINT(1) DEFAULT 0,
          quiet_hours_start VARCHAR(10) DEFAULT '22:00',
          quiet_hours_end VARCHAR(10) DEFAULT '07:00',
          category_books TINYINT(1) DEFAULT 1,
          category_academic TINYINT(1) DEFAULT 1,
          category_announcements TINYINT(1) DEFAULT 1,
          category_live_class TINYINT(1) DEFAULT 1,
          category_quizzes TINYINT(1) DEFAULT 1,
          category_promotional TINYINT(1) DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          UNIQUE KEY uq_notif_pref_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);
      console.log('[MIGRATION] ✓ Table notification_preferences verified/created on MySQL.');
    } else {
      await db.query(`
        CREATE TABLE IF NOT EXISTS notification_preferences (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT NOT NULL UNIQUE,
          school_code TEXT DEFAULT 'GLOBAL',
          push_enabled INTEGER DEFAULT 1,
          in_app_enabled INTEGER DEFAULT 1,
          email_enabled INTEGER DEFAULT 0,
          quiet_hours_enabled INTEGER DEFAULT 0,
          quiet_hours_start TEXT DEFAULT '22:00',
          quiet_hours_end TEXT DEFAULT '07:00',
          category_books INTEGER DEFAULT 1,
          category_academic INTEGER DEFAULT 1,
          category_announcements INTEGER DEFAULT 1,
          category_live_class INTEGER DEFAULT 1,
          category_quizzes INTEGER DEFAULT 1,
          category_promotional INTEGER DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
      `);
      console.log('[MIGRATION] ✓ Table notification_preferences verified/created on SQLite.');
    }

    // 2. Ensure missing columns in `notifications` table
    const requiredCols = [
      { name: 'title', typeMySQL: 'VARCHAR(255) NULL', typeSQLite: 'TEXT' },
      { name: 'priority', typeMySQL: "VARCHAR(20) DEFAULT 'NORMAL'", typeSQLite: "TEXT DEFAULT 'NORMAL'" },
      { name: 'category', typeMySQL: "VARCHAR(50) DEFAULT 'general'", typeSQLite: "TEXT DEFAULT 'general'" },
      { name: 'target_role', typeMySQL: 'VARCHAR(255) NULL', typeSQLite: 'TEXT' },
      { name: 'target_class', typeMySQL: 'VARCHAR(50) NULL', typeSQLite: 'TEXT' },
      { name: 'target_section', typeMySQL: 'VARCHAR(50) NULL', typeSQLite: 'TEXT' },
      { name: 'resource_type', typeMySQL: 'VARCHAR(50) NULL', typeSQLite: 'TEXT' },
      { name: 'resource_id', typeMySQL: 'VARCHAR(100) NULL', typeSQLite: 'TEXT' },
      { name: 'action_url', typeMySQL: 'VARCHAR(500) NULL', typeSQLite: 'TEXT' },
      { name: 'idempotency_key', typeMySQL: 'VARCHAR(255) NULL', typeSQLite: 'TEXT' },
      { name: 'status', typeMySQL: "VARCHAR(50) DEFAULT 'SENT'", typeSQLite: "TEXT DEFAULT 'SENT'" },
      { name: 'dismissed', typeMySQL: 'TINYINT(1) DEFAULT 0', typeSQLite: 'INTEGER DEFAULT 0' },
      { name: 'is_read', typeMySQL: 'TINYINT(1) DEFAULT 0', typeSQLite: 'INTEGER DEFAULT 0' },
      { name: 'school_code', typeMySQL: "VARCHAR(50) DEFAULT 'GLOBAL'", typeSQLite: "TEXT DEFAULT 'GLOBAL'" }
    ];

    let existingCols = [];
    if (isMySQL) {
      const descRes = await db.query('DESCRIBE notifications').catch(() => ({ rows: [] }));
      existingCols = (descRes.rows || []).map(r => (r.Field || '').toLowerCase());
    } else {
      const pragmaRes = await db.query('PRAGMA table_info(notifications)').catch(() => ({ rows: [] }));
      existingCols = (pragmaRes.rows || []).map(r => (r.name || '').toLowerCase());
    }

    for (const col of requiredCols) {
      if (!existingCols.includes(col.name.toLowerCase())) {
        try {
          const colType = isMySQL ? col.typeMySQL : col.typeSQLite;
          await db.query(`ALTER TABLE notifications ADD COLUMN ${col.name} ${colType}`);
          console.log(`[MIGRATION] ✓ Column notifications.${col.name} added.`);
        } catch (addErr) {
          // May already exist in different case
          console.log(`[MIGRATION] Note on notifications.${col.name}: ${addErr.message}`);
        }
      }
    }

    // 3. Ensure `barcode_sequences` exists with proper schema
    if (isMySQL) {
      await db.query(`
        CREATE TABLE IF NOT EXISTS barcode_sequences (
          school_code VARCHAR(50) PRIMARY KEY,
          last_serial INT DEFAULT 0,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `).catch(() => {});
    } else {
      await db.query(`
        CREATE TABLE IF NOT EXISTS barcode_sequences (
          school_code TEXT PRIMARY KEY,
          last_serial INTEGER DEFAULT 0,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
      `).catch(() => {});
    }

    console.log('[MIGRATION] ✅ Notifications schema migration completed successfully.');
  } catch (err) {
    console.error('[MIGRATION ERROR]', err);
    throw err;
  }
}

if (require.main === module) {
  migrateNotificationsSchema()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { migrateNotificationsSchema };
