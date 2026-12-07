const { query } = require('../db');
const { migrateSupportTicketsV2 } = require('./migrateSupportTicketsV2');

async function initSupportTickets() {
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS support_tickets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER DEFAULT 0,
        user_role VARCHAR(50),
        user_name VARCHAR(255),
        ticket_type VARCHAR(20) DEFAULT 'logged',
        visitor_email VARCHAR(255),
        visitor_phone VARCHAR(50),
        category VARCHAR(50) DEFAULT 'general',
        subject VARCHAR(255) NOT NULL,
        message TEXT NOT NULL,
        priority VARCHAR(20) DEFAULT 'normal',
        status VARCHAR(50) DEFAULT 'open',
        ai_triage_reply TEXT,
        ai_status VARCHAR(50) DEFAULT 'pending',
        assigned_to VARCHAR(100) DEFAULT 'super_admin',
        reply TEXT,
        school_code VARCHAR(50),
        closed_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);
    // Run migration helper to ensure existing databases have the new columns before indexing
    await migrateSupportTicketsV2().catch(e => console.warn('[SUPPORT TICKETS DB] Migration v2 warning:', e.message));

    await query(`ALTER TABLE support_tickets MODIFY COLUMN user_id INTEGER DEFAULT 0 NULL;`).catch(() => {});
    await query(`CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON support_tickets(user_id);`).catch(() => {});
    await query(`CREATE INDEX IF NOT EXISTS idx_support_tickets_school ON support_tickets(school_code);`).catch(() => {});
    await query(`CREATE INDEX IF NOT EXISTS idx_support_tickets_type ON support_tickets(ticket_type);`).catch(() => {});
    await query(`CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON support_tickets(status);`).catch(() => {});

    console.log('[SUPPORT TICKETS DB] ✅ support_tickets table initialized successfully.');
  } catch (err) {
    console.warn('[SUPPORT TICKETS DB] Warning initializing support_tickets:', err.message);
  }
}

if (require.main === module) {
  initSupportTickets().then(() => process.exit(0)).catch(() => process.exit(1));
}

module.exports = { initSupportTickets };
