const { query } = require('../db');

async function migrateSupportTicketsV2() {
  console.log('[SUPPORT TICKETS MIGRATION] Starting v2 schema migration...');
  
  // 1. Check existing columns in support_tickets (MySQL SHOW COLUMNS first, SQLite PRAGMA fallback)
  let existingColumns = [];
  try {
    const showRes = await query(`SHOW COLUMNS FROM support_tickets`);
    if (showRes.rows && showRes.rows.length > 0) {
      existingColumns = showRes.rows.map(r => (r.Field || r.field || r.COLUMN_NAME || '').toLowerCase());
    }
  } catch (e) {
    try {
      const pragmaRes = await query(`PRAGMA table_info(support_tickets)`);
      if (pragmaRes.rows && pragmaRes.rows.length > 0) {
        existingColumns = pragmaRes.rows.map(r => r.name.toLowerCase());
      }
    } catch (e2) {
      console.warn('[SUPPORT TICKETS MIGRATION] Could not query table info directly:', e2.message);
    }
  }

  const columnsToAdd = [
    { name: 'ticket_type', type: "VARCHAR(20) DEFAULT 'logged'" },
    { name: 'visitor_email', type: "VARCHAR(255)" },
    { name: 'visitor_phone', type: "VARCHAR(50)" },
    { name: 'ai_triage_reply', type: "TEXT" },
    { name: 'ai_status', type: "VARCHAR(50) DEFAULT 'pending'" },
    { name: 'assigned_to', type: "VARCHAR(100) DEFAULT 'super_admin'" },
    { name: 'closed_at', type: "DATETIME" }
  ];

  for (const col of columnsToAdd) {
    if (!existingColumns.includes(col.name.toLowerCase())) {
      try {
        await query(`ALTER TABLE support_tickets ADD COLUMN ${col.name} ${col.type}`);
        console.log(`[SUPPORT TICKETS MIGRATION] ✅ Added column: ${col.name}`);
      } catch (err) {
        // If it already exists or ALTER TABLE behaves differently
        if (!err.message.includes('duplicate column') && !err.message.includes('already exists')) {
          console.warn(`[SUPPORT TICKETS MIGRATION] Note adding ${col.name}: ${err.message}`);
        }
      }
    } else {
      console.log(`[SUPPORT TICKETS MIGRATION] Column ${col.name} already exists.`);
    }
  }

  // Backfill existing rows: if user_id is 0 or user_role is 'visitor', mark ticket_type = 'unlogged'
  try {
    await query(`
      UPDATE support_tickets 
      SET ticket_type = 'unlogged' 
      WHERE (user_id = 0 OR LOWER(user_role) = 'visitor') 
        AND (ticket_type IS NULL OR ticket_type = '' OR ticket_type = 'logged')
    `);
    
    await query(`
      UPDATE support_tickets 
      SET ticket_type = 'logged' 
      WHERE user_id > 0 AND LOWER(user_role) != 'visitor'
        AND (ticket_type IS NULL OR ticket_type = '')
    `);

    // Backfill visitor_email and visitor_phone from message if available
    const unloggedTickets = await query(`
      SELECT id, message FROM support_tickets 
      WHERE ticket_type = 'unlogged' AND (visitor_email IS NULL OR visitor_email = '')
    `);

    if (unloggedTickets.rows && unloggedTickets.rows.length > 0) {
      for (const t of unloggedTickets.rows) {
        const emailMatch = t.message.match(/Email:\s*([^\s\n\r]+@[^\s\n\r]+)/i);
        const phoneMatch = t.message.match(/Phone:\s*([^\n\r]+)/i);
        const visitorEmail = emailMatch ? emailMatch[1].trim() : null;
        const visitorPhone = phoneMatch ? phoneMatch[1].trim() : null;
        if (visitorEmail || visitorPhone) {
          await query(`
            UPDATE support_tickets 
            SET visitor_email = $1, visitor_phone = $2 
            WHERE id = $3
          `, [visitorEmail, visitorPhone, t.id]);
        }
      }
      console.log(`[SUPPORT TICKETS MIGRATION] ✅ Backfilled visitor contact details for ${unloggedTickets.rows.length} tickets.`);
    }

    console.log('[SUPPORT TICKETS MIGRATION] ✅ Schema and data backfill completed successfully.');
  } catch (err) {
    console.error('[SUPPORT TICKETS MIGRATION Error]:', err.message);
  }
}

if (require.main === module) {
  migrateSupportTicketsV2()
    .then(() => process.exit(0))
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { migrateSupportTicketsV2 };
