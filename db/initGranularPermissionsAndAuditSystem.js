/**
 * db/initGranularPermissionsAndAuditSystem.js
 * 
 * Comprehensive Migration:
 * 1. Expands Granular Permissions Catalog across all platform modules (ads, community, tickets, slangs, schools, categories, etc.)
 * 2. Adds Audit Attribution columns ('last_edited_by_name', 'last_edited_by_role', 'last_edited_at') across:
 *    - advertisements
 *    - users
 *    - roles
 *    - books
 *    - support_tickets
 * 3. Seeds 'Ad Manager' ('ad_manager') role and maps all ads permissions
 * 4. Ensures 'Moderator' ('moderator') role has its granular permissions mapped
 */

const db = require('../db');

const GRANULAR_PERMISSIONS = [
  // ── 1. Books & Physical Catalog Module ("Very Small Small Permissions") ───
  { module: 'books', feature: 'Catalog', action: 'View', code: 'books.view', name: 'View Books Catalog', description: 'Browse and search physical book catalog and copies' },
  { module: 'books', feature: 'Catalog', action: 'Create', code: 'books.create', name: 'Add Book', description: 'Add new books to physical library catalog' },
  { module: 'books', feature: 'Catalog', action: 'Add', code: 'books.add', name: 'Register Book (Scan/Queue)', description: 'Register book items through AI camera scanner or quick form' },
  { module: 'books', feature: 'Catalog', action: 'Edit', code: 'books.edit', name: 'Edit Book Details', description: 'Update book metadata, classification, author, and rack locations' },
  { module: 'books', feature: 'Catalog', action: 'Delete', code: 'books.delete', name: 'Remove Book', description: 'Remove and decommission book records from catalog' },
  { module: 'books', feature: 'Catalog', action: 'Remove', code: 'books.remove', name: 'Remove Book (Manual)', description: 'Decommission and remove book from physical catalog' },
  { module: 'books', feature: 'Inventory', action: 'Audit', code: 'books.inventory', name: 'Conduct Physical Stock Audit', description: 'Perform full or partial barcode stocktaking and reconciliation' },
  { module: 'books', feature: 'Catalog', action: 'Restore', code: 'books.restore', name: 'Restore Deleted Book', description: 'Recover previously soft-deleted book titles' },
  { module: 'books', feature: 'Barcodes', action: 'Print', code: 'books.barcode', name: 'Print Barcodes', description: 'Generate and print physical barcode stickers for copies' },
  { module: 'books', feature: 'Inventory', action: 'Manage', code: 'books.copies', name: 'Manage Physical Copies', description: 'Add, inspect, or adjust individual copy items and barcode statuses' },
  { module: 'books', feature: 'Data', action: 'Import', code: 'books.import', name: 'Import Books CSV', description: 'Bulk ingest book titles from spreadsheets or CSV callsets' },
  { module: 'books', feature: 'Data', action: 'Export', code: 'books.export', name: 'Export Catalog CSV', description: 'Export complete catalog and barcode stock data' },
  { module: 'books', feature: 'Reviews', action: 'Moderate', code: 'books.reviews', name: 'Moderate Book Reviews', description: 'Approve or remove student book ratings and commentary' },

  // ── 2. Library Circulation & Desk Module ──────────────────────────────────
  { module: 'circulation', feature: 'Desk', action: 'View', code: 'circulation.view', name: 'View Circulation Desk', description: 'Access active checkouts, overdue items, and returns desk' },
  { module: 'circulation', feature: 'Desk', action: 'Issue', code: 'circulation.issue', name: 'Issue Book to Patron', description: 'Check out library books to students, teachers, and staff' },
  { module: 'circulation', feature: 'Desk', action: 'Return', code: 'circulation.return', name: 'Return Book', description: 'Check in returned physical library books' },
  { module: 'circulation', feature: 'Desk', action: 'Renew', code: 'circulation.renew', name: 'Renew Loan', description: 'Extend active book loan due dates for patrons' },
  { module: 'circulation', feature: 'Fines', action: 'Manage', code: 'circulation.fines', name: 'Collect / Waive Fines', description: 'Assess, collect, or waive overdue penalty fees' },
  { module: 'circulation', feature: 'Fines', action: 'Waive', code: 'circulation.waive', name: 'Waive Overdue Fines', description: 'Forgive penalty dues with authorized ledger reason' },
  { module: 'circulation', feature: 'Condition', action: 'Mark', code: 'circulation.lost', name: 'Mark Book Lost / Damaged', description: 'Record lost, damaged, or unreturned book items' },
  { module: 'circulation', feature: 'History', action: 'View', code: 'circulation.history', name: 'View Loan History', description: 'Inspect patron historical circulation records' },

  // ── 3. Members & Patrons Directory Module ─────────────────────────────────
  { module: 'users', feature: 'Directory', action: 'View', code: 'users.view', name: 'View Members Directory', description: 'Browse and search student, teacher, and staff rosters' },
  { module: 'users', feature: 'Members', action: 'Create', code: 'users.create', name: 'Add Member', description: 'Create and onboard student, teacher, or staff library accounts' },
  { module: 'users', feature: 'Members', action: 'Edit', code: 'users.edit', name: 'Edit Member Profile', description: 'Update patron contact, class, section, and enrollment info' },
  { module: 'users', feature: 'Members', action: 'Delete', code: 'users.delete', name: 'Remove Member', description: 'Deactivate, suspend, or delete patron memberships' },
  { module: 'users', feature: 'Cards', action: 'Print', code: 'users.cards', name: 'Print Patron Cards', description: 'Generate patron library ID cards with scan barcodes' },
  { module: 'users', feature: 'Data', action: 'Import', code: 'users.import', name: 'Import Members CSV', description: 'Bulk register school patrons from CSV rosters' },
  { module: 'users', feature: 'Data', action: 'Export', code: 'users.export', name: 'Export Members CSV', description: 'Download complete patron directory and credentials' },

  // ── 4. E-Library & Digital Vault Module ───────────────────────────────────
  { module: 'digital', feature: 'Vault', action: 'View', code: 'digital.view', name: 'View Digital Library', description: 'Browse e-books, research documents, and audiobooks' },
  { module: 'digital', feature: 'Vault', action: 'Upload', code: 'digital.upload', name: 'Upload Digital Resources', description: 'Upload PDF textbooks, EPUBs, and study notes to digital library' },
  { module: 'digital', feature: 'Vault', action: 'Edit', code: 'digital.edit', name: 'Edit Digital Resource', description: 'Update digital book metadata, thumbnail, and visibility scope' },
  { module: 'digital', feature: 'Vault', action: 'Delete', code: 'digital.delete', name: 'Remove Digital Resource', description: 'Permanently remove digital documents from storage' },
  { module: 'digital', feature: 'Reader', action: 'Read', code: 'digital.read', name: 'Read E-Books Online', description: 'Access in-browser interactive PDF & EPUB viewer' },
  { module: 'digital', feature: 'Reader', action: 'Download', code: 'digital.download', name: 'Download E-Books', description: 'Download offline copies of permitted e-books' },

  // ── 5. Acquisitions & Vendor Management Module ───────────────────────────
  { module: 'acquisitions', feature: 'Purchasing', action: 'View', code: 'acquisitions.view', name: 'View Acquisitions', description: 'Inspect procurement orders, budgets, and supplier invoices' },
  { module: 'acquisitions', feature: 'Purchasing', action: 'Create', code: 'acquisitions.create', name: 'Create Purchase Order', description: 'Generate book requisition orders for vendors' },
  { module: 'acquisitions', feature: 'Purchasing', action: 'Receive', code: 'acquisitions.receive', name: 'Receive Invoiced Books', description: 'Check in delivered books and barcode physical arrivals' },
  { module: 'acquisitions', feature: 'Purchasing', action: 'Manage', code: 'acquisitions.vendors', name: 'Manage Book Vendors', description: 'Maintain publisher directory and contact agreements' },

  // ── 6. Advertisements & Banners Module ────────────────────────────────────
  { module: 'ads', feature: 'Display', action: 'View', code: 'ads.view', name: 'View Advertisements', description: 'View active/paused banners, ticker headlines, and placements' },
  { module: 'ads', feature: 'Display', action: 'Create', code: 'ads.create', name: 'Create Advertisement', description: 'Create new display ad banners, ticker items, and promotional campaigns' },
  { module: 'ads', feature: 'Display', action: 'Edit', code: 'ads.edit', name: 'Edit Advertisement', description: 'Update ad creatives, headlines, CTA URLs, priority, and date schedules' },
  { module: 'ads', feature: 'Display', action: 'Toggle', code: 'ads.toggle', name: 'Pause / Resume Ads', description: 'Instantly pause, activate, or resume live advertisements' },
  { module: 'ads', feature: 'Display', action: 'Delete', code: 'ads.delete', name: 'Delete Advertisement', description: 'Permanently remove promotional banners from the platform' },
  { module: 'ads', feature: 'Analytics', action: 'View', code: 'ads.analytics', name: 'View Ad Analytics', description: 'Analyze impression counts, click-through rates, and audience interactions' },

  // ── 7. Community Hub & 5-Tick Moderation Module ───────────────────────────
  { module: 'community', feature: 'Feed', action: 'View', code: 'community.view', name: 'View Community Feed', description: 'Browse peer question papers, past exams, and study notes' },
  { module: 'community', feature: 'Post', action: 'Create', code: 'community.post', name: 'Submit Community Post', description: 'Post educational materials, past exam papers, and question banks' },
  { module: 'community', feature: 'Feed', action: 'Comment', code: 'community.comment', name: 'Comment on Community Posts', description: 'Participate and reply to peer study questions and discussions' },
  { module: 'community', feature: 'Moderation', action: 'Moderate', code: 'community.moderate', name: 'Moderate Posts', description: 'Review 5-tick verification reports, approve, reject, or pin posts' },
  { module: 'community', feature: 'Reports', action: 'Manage', code: 'community.reports', name: 'Review & Action Community Reports', description: 'Inspect student reported posts, dismiss, or resolve violations' },
  { module: 'community', feature: 'Safety', action: 'Ban', code: 'community.ban_user', name: 'Ban Users from Community', description: 'Suspend or restrict abusive accounts from posting or commenting' },
  { module: 'community', feature: 'Moderation', action: 'Delete', code: 'community.delete', name: 'Delete Community Posts', description: 'Remove flagged, non-academic, or abusive submissions' },

  // ── 8. Support Helpdesk Module ────────────────────────────────────────────
  { module: 'tickets', feature: 'Tickets', action: 'View', code: 'tickets.view', name: 'View Support Tickets', description: 'Access two-tier helpdesk tickets (logged users & unlogged visitors)' },
  { module: 'tickets', feature: 'Tickets', action: 'Reply', code: 'tickets.reply', name: 'Reply to Tickets', description: 'Draft responses, trigger AI triage assistance, and dispatch Gmail replies' },
  { module: 'tickets', feature: 'Logged', action: 'Reply', code: 'tickets.reply_logged', name: 'Reply to Logged Member Tickets', description: 'Respond to tickets submitted by authenticated school patrons' },
  { module: 'tickets', feature: 'Unlogged', action: 'Reply', code: 'tickets.reply_unlogged', name: 'Reply to Unlogged Visitor Tickets', description: 'Dispatch replies via automated Gmail integration to public visitors' },
  { module: 'tickets', feature: 'AI', action: 'Triage', code: 'tickets.ai_triage', name: 'Manage AI Assistant Ticket Triage', description: 'Trigger AI draft assistance and triage unassigned incoming tickets' },
  { module: 'tickets', feature: 'Assignment', action: 'Assign', code: 'tickets.assign', name: 'Assign Tickets to Staff', description: 'Reassign open support inquiries to specific moderators or technicians' },
  { module: 'tickets', feature: 'Tickets', action: 'Close', code: 'tickets.close', name: 'Close Tickets', description: 'Resolve and archive support inquiries' },
  { module: 'tickets', feature: 'Tickets', action: 'Delete', code: 'tickets.delete', name: 'Delete Tickets', description: 'Remove spam or duplicate customer support tickets' },

  // ── 9. Slang Dictionary & De-Obfuscation Simulator ────────────────────────
  { module: 'slangs', feature: 'Dictionary', action: 'View', code: 'slangs.view', name: 'View Slang Dictionary', description: 'View prohibited multilingual vocabulary blacklist' },
  { module: 'slangs', feature: 'Dictionary', action: 'Add', code: 'slangs.add', name: 'Add Banned Slang', description: 'Register new profanities or hate speech terms into AI moderation filter' },
  { module: 'slangs', feature: 'Dictionary', action: 'Delete', code: 'slangs.delete', name: 'Remove Banned Slang', description: 'Unban vocabulary terms with instant cache invalidation' },
  { module: 'slangs', feature: 'Simulator', action: 'Test', code: 'slangs.test', name: 'Test Slang Simulator', description: 'Run live de-obfuscation test simulation against any string' },

  // ── 10. Multi-Branch Schools Governance Module ────────────────────────────
  { module: 'schools', feature: 'Schools', action: 'View', code: 'schools.view', name: 'View Schools', description: 'Inspect institutional branches, student counts, and storage allocations' },
  { module: 'schools', feature: 'Schools', action: 'Create', code: 'schools.create', name: 'Create School Branch', description: 'Onboard new schools or colleges with custom branch codes' },
  { module: 'schools', feature: 'Schools', action: 'Edit', code: 'schools.edit', name: 'Edit School Profile', description: 'Update branch branding, address, principal contact, and tier limits' },
  { module: 'schools', feature: 'Schools', action: 'Delete', code: 'schools.delete', name: 'Delete School Branch', description: 'Decommission school tenancies from multi-tenant cloud' },

  // ── 11. Categories & Classifications Module ───────────────────────────────
  { module: 'categories', feature: 'Categories', action: 'View', code: 'categories.view', name: 'View Categories', description: 'Browse Dewey decimal and genre category trees' },
  { module: 'categories', feature: 'Categories', action: 'Manage', code: 'categories.manage', name: 'Manage Categories', description: 'Create, modify, and reorganize library book genres and subject tags' },

  // ── 12. Reading Goals & Challenges Module ─────────────────────────────────
  { module: 'goals', feature: 'Goals', action: 'View', code: 'goals.view', name: 'View Reading Goals', description: 'View institutional and student reading challenge tracks' },
  { module: 'goals', feature: 'Goals', action: 'Create', code: 'goals.create', name: 'Create Reading Goal', description: 'Establish chapter targets, book counts, and semester milestones' },
  { module: 'goals', feature: 'Goals', action: 'Manage', code: 'goals.manage', name: 'Manage Goals', description: 'Assign reading challenges to specific student grades and cohorts' },

  // ── 13. RFID & Hardware Automation Module ─────────────────────────────────
  { module: 'rfid', feature: 'Hardware', action: 'View', code: 'rfid.view', name: 'View RFID Inventory', description: 'Access RFID gate scan records and inventory verification logs' },
  { module: 'rfid', feature: 'Hardware', action: 'Write', code: 'rfid.write', name: 'Program RFID Tags', description: 'Encode physical books with smart tags and scan sequences' },

  // ── 14. Maintenance Mode Governance Module ────────────────────────────────
  { module: 'maintenance', feature: 'Status', action: 'View', code: 'maintenance.view', name: 'View Maintenance Mode', description: 'Inspect system downtime schedules and maintenance banner state' },
  { module: 'maintenance', feature: 'Control', action: 'Toggle', code: 'maintenance.toggle', name: 'Toggle Maintenance', description: 'Enable/disable platform lockdown and manage allowed exceptions list' },
  { module: 'maintenance', feature: 'Whitelist', action: 'Manage', code: 'maintenance.whitelist', name: 'Manage Maintenance Whitelist', description: 'Configure allowed IP addresses and specific user accounts during lockdown' },

  // ── 15. Master Auth & Impersonation Module ────────────────────────────────
  { module: 'masterauth', feature: 'Console', action: 'View', code: 'masterauth.view', name: 'View Master Auth', description: 'Access the master administrative impersonation directory' },
  { module: 'masterauth', feature: 'Console', action: 'Execute', code: 'masterauth.login', name: 'Launch Impersonation', description: 'Authenticate directly as any user for live troubleshooting' },

  // ── 16. Live Studio & Meetings Module ─────────────────────────────────────
  { module: 'sessions', feature: 'Live', action: 'Host', code: 'sessions.host', name: 'Host Live Video Classroom', description: 'Launch collaborative virtual classroom sessions with whiteboard & chat' },

  // ── 17. Settings & Policies Governance Module ─────────────────────────────
  { module: 'settings', feature: 'Settings', action: 'View', code: 'settings.view', name: 'View System Settings', description: 'View institutional and system configurations' },
  { module: 'settings', feature: 'Policies', action: 'Edit', code: 'settings.edit', name: 'Edit Circulation Policies', description: 'Configure loan durations, book limits, grace days, and fine rates' },
  { module: 'settings', feature: 'Branding', action: 'Update', code: 'settings.branding', name: 'Update School Branding', description: 'Customize school crest, colors, and portal subdomains' },
  { module: 'settings', feature: 'AI', action: 'Configure', code: 'settings.ai_config', name: 'Configure AI Models & Search', description: 'Adjust AI model configurations, parameters, and indexing' },
  { module: 'settings', feature: 'Backups', action: 'Manage', code: 'settings.backup', name: 'Manage System Backups', description: 'Trigger on-demand backups and download encrypted snapshots' },

  // ── 18. Action Approvals & Guardrails Module ──────────────────────────────
  { module: 'approvals', feature: 'Catalog', action: 'Request', code: 'approvals.books.create', name: 'Ask Approval: Add Book', description: 'Requires Super Admin authorization before adding a book to the catalog' },
  { module: 'approvals', feature: 'Catalog', action: 'Request', code: 'approvals.books.delete', name: 'Ask Approval: Delete Book', description: 'Requires Super Admin authorization before permanently deleting a book' },
  { module: 'approvals', feature: 'Moderation', action: 'Request', code: 'approvals.slang.add', name: 'Ask Approval: Add Slang', description: 'Requires Super Admin authorization before adding words to banned slang dictionary' },
  { module: 'approvals', feature: 'Moderation', action: 'Request', code: 'approvals.slang.delete', name: 'Ask Approval: Delete Slang', description: 'Requires Super Admin authorization before unbanning words from slang dictionary' },
  { module: 'approvals', feature: 'Users', action: 'Request', code: 'approvals.users.delete', name: 'Ask Approval: Delete User', description: 'Requires Super Admin authorization before deleting or suspending users' },
  { module: 'approvals', feature: 'Community', action: 'Request', code: 'approvals.community.delete', name: 'Ask Approval: Delete Post', description: 'Requires Super Admin authorization before deleting community posts' },
  { module: 'approvals', feature: 'Governance', action: 'Manage', code: 'approvals.manage', name: 'Review & Action Approvals', description: 'Authority to inspect, approve, or reject pending operational action requests' }
];

async function initGranularPermissionsAndAuditSystem() {
  console.log('════════════════════════════════════════════════════════════════');
  console.log('🛡️  Initiating Granular Permissions & Role Attribution Migration');
  console.log('════════════════════════════════════════════════════════════════');

  // Detect MySQL vs SQLite
  let isMysql = false;
  try {
    const res = await db.query('SELECT VERSION()');
    if (res && res.rows && res.rows.length > 0) isMysql = true;
  } catch (e) {
    isMysql = false;
  }

  // ── STEP 1: Add Audit Attribution Columns to Target Tables ────────────────
  const auditColumns = [
    { table: 'advertisements', name: 'last_edited_by_user_id', type: isMysql ? 'INT NULL' : 'INTEGER' },
    { table: 'advertisements', name: 'last_edited_by_name', type: isMysql ? 'VARCHAR(150) NULL' : 'TEXT' },
    { table: 'advertisements', name: 'last_edited_by_role', type: isMysql ? 'VARCHAR(100) NULL' : 'TEXT' },
    { table: 'advertisements', name: 'last_edited_at', type: isMysql ? 'TIMESTAMP NULL' : 'DATETIME' },

    { table: 'users', name: 'last_edited_by_user_id', type: isMysql ? 'INT NULL' : 'INTEGER' },
    { table: 'users', name: 'last_edited_by_name', type: isMysql ? 'VARCHAR(150) NULL' : 'TEXT' },
    { table: 'users', name: 'last_edited_by_role', type: isMysql ? 'VARCHAR(100) NULL' : 'TEXT' },
    { table: 'users', name: 'last_edited_at', type: isMysql ? 'TIMESTAMP NULL' : 'DATETIME' },

    { table: 'roles', name: 'last_edited_by_user_id', type: isMysql ? 'INT NULL' : 'INTEGER' },
    { table: 'roles', name: 'last_edited_by_name', type: isMysql ? 'VARCHAR(150) NULL' : 'TEXT' },
    { table: 'roles', name: 'last_edited_by_role', type: isMysql ? 'VARCHAR(100) NULL' : 'TEXT' },
    { table: 'roles', name: 'last_edited_at', type: isMysql ? 'TIMESTAMP NULL' : 'DATETIME' },

    { table: 'books', name: 'last_edited_by_user_id', type: isMysql ? 'INT NULL' : 'INTEGER' },
    { table: 'books', name: 'last_edited_by_name', type: isMysql ? 'VARCHAR(150) NULL' : 'TEXT' },
    { table: 'books', name: 'last_edited_by_role', type: isMysql ? 'VARCHAR(100) NULL' : 'TEXT' },
    { table: 'books', name: 'last_edited_at', type: isMysql ? 'TIMESTAMP NULL' : 'DATETIME' },

    { table: 'support_tickets', name: 'replied_by_name', type: isMysql ? 'VARCHAR(150) NULL' : 'TEXT' },
    { table: 'support_tickets', name: 'replied_by_role', type: isMysql ? 'VARCHAR(100) NULL' : 'TEXT' },
    { table: 'support_tickets', name: 'last_edited_at', type: isMysql ? 'TIMESTAMP NULL' : 'DATETIME' }
  ];

  console.log('\n[1/4] Ensuring audit attribution columns across tables...');
  for (const item of auditColumns) {
    try {
      await db.query(`ALTER TABLE ${item.table} ADD COLUMN ${item.name} ${item.type}`);
      console.log(`  ✓ Added ${item.name} to ${item.table}`);
    } catch (err) {
      if (err.message && (err.message.includes('duplicate column') || err.message.includes('already exists') || err.message.includes('Duplicate column name'))) {
        // already exists
      } else {
        // ignore or fallback
      }
    }
  }

  // ── STEP 2: Seed Granular Permissions Catalog ──────────────────────────────
  console.log('\n[2/4] Seeding granular permissions catalog...');
  let insertedPerms = 0;
  for (const p of GRANULAR_PERMISSIONS) {
    try {
      const existing = await db.query('SELECT id FROM permissions WHERE code = $1', [p.code]);
      if (!existing.rows || existing.rows.length === 0) {
        if (isMysql) {
          await db.query(
            'INSERT INTO permissions (module, feature, action, code, name, description) VALUES (?, ?, ?, ?, ?, ?)',
            [p.module, p.feature, p.action, p.code, p.name, p.description]
          );
        } else {
          await db.query(
            'INSERT INTO permissions (module, feature, action, code, name, description) VALUES ($1, $2, $3, $4, $5, $6)',
            [p.module, p.feature, p.action, p.code, p.name, p.description]
          );
        }
        insertedPerms++;
      }
    } catch (e) {
      console.warn(`  ! Note on permission ${p.code}:`, e.message);
    }
  }
  console.log(`  ✓ Checked ${GRANULAR_PERMISSIONS.length} granular permissions (${insertedPerms} newly inserted).`);

  // ── STEP 3: Seed / Ensure 'Ad Manager' & 'Moderator' Roles in DB ─────────────
  console.log('\n[3/4] Ensuring system & custom roles in roles table...');
  const rolesToEnsure = [
    { name: 'Ad Manager', slug: 'ad_manager', description: 'Promotional campaigns curator with fine-grained control over advertisements, ticker items, and display targeting.', is_system: 0 },
    { name: 'Moderator', slug: 'moderator', description: 'Trust & safety moderator managing community queue, slang dictionary, and tickets desk.', is_system: 1 }
  ];

  for (const r of rolesToEnsure) {
    try {
      const existing = await db.query('SELECT id FROM roles WHERE slug = $1', [r.slug]);
      if (!existing.rows || existing.rows.length === 0) {
        if (isMysql) {
          await db.query(
            'INSERT INTO roles (name, slug, description, is_system, status) VALUES (?, ?, ?, ?, ?)',
            [r.name, r.slug, r.description, r.is_system, 'active']
          );
        } else {
          await db.query(
            'INSERT INTO roles (name, slug, description, is_system, status) VALUES ($1, $2, $3, $4, $5)',
            [r.name, r.slug, r.description, r.is_system, 'active']
          );
        }
        console.log(`  ✓ Seeded role: ${r.name} (${r.slug})`);
      }
    } catch (e) {
      console.warn(`  ! Note on role ${r.slug}:`, e.message);
    }
  }

  // ── STEP 4: Map Role Permissions for Ad Manager & Moderator ─────────────────
  console.log('\n[4/4] Mapping granular permissions for Ad Manager and Moderator...');
  try {
    // 1. Ad Manager Permissions Mapping (all ads.* permissions only)
    const adRoleRes = await db.query('SELECT id FROM roles WHERE slug = $1', ['ad_manager']);
    if (adRoleRes.rows && adRoleRes.rows.length > 0) {
      const adRoleId = adRoleRes.rows[0].id;
      // Remove dashboard.view if present so Ad Manager is restricted strictly to ads
      if (isMysql) {
        await db.query("DELETE FROM role_permissions WHERE role_id = ? AND permission_id IN (SELECT id FROM permissions WHERE code = 'dashboard.view')", [adRoleId]).catch(() => {});
      } else {
        await db.query("DELETE FROM role_permissions WHERE role_id = $1 AND permission_id IN (SELECT id FROM permissions WHERE code = 'dashboard.view')", [adRoleId]).catch(() => {});
      }
      const adPermsRes = await db.query("SELECT id FROM permissions WHERE module = 'ads'");
      for (const p of adPermsRes.rows || []) {
        if (isMysql) {
          await db.query('INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [adRoleId, p.id]).catch(() => {});
        } else {
          await db.query('INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES ($1, $2)', [adRoleId, p.id]).catch(() => {});
        }
      }
      console.log(`  ✓ Mapped ${adPermsRes.rows.length} ads permissions to Ad Manager role.`);
    }

    // 2. Moderator Permissions Mapping (community, tickets, slangs, digital.view, books.view)
    const modRoleRes = await db.query('SELECT id FROM roles WHERE slug = $1', ['moderator']);
    if (modRoleRes.rows && modRoleRes.rows.length > 0) {
      const modRoleId = modRoleRes.rows[0].id;
      const modPermsRes = await db.query("SELECT id FROM permissions WHERE module IN ('community', 'tickets', 'slangs') OR code IN ('digital.view', 'books.view', 'dashboard.view')");
      for (const p of modPermsRes.rows || []) {
        if (isMysql) {
          await db.query('INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [modRoleId, p.id]).catch(() => {});
        } else {
          await db.query('INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES ($1, $2)', [modRoleId, p.id]).catch(() => {});
        }
      }
      console.log(`  ✓ Mapped ${modPermsRes.rows.length} permissions to Moderator role.`);
    }

    // 3. Super Admin gets all permissions in role_permissions
    const saRoleRes = await db.query('SELECT id FROM roles WHERE slug = $1', ['super_admin']);
    if (saRoleRes.rows && saRoleRes.rows.length > 0) {
      const saRoleId = saRoleRes.rows[0].id;
      const allPermsRes = await db.query('SELECT id FROM permissions');
      for (const p of allPermsRes.rows || []) {
        if (isMysql) {
          await db.query('INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [saRoleId, p.id]).catch(() => {});
        } else {
          await db.query('INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES ($1, $2)', [saRoleId, p.id]).catch(() => {});
        }
      }
      console.log(`  ✓ Mapped ${allPermsRes.rows.length} permissions to Super Admin role.`);
    }
  } catch (err) {
    console.warn('  ! Note on role permissions mapping:', err.message);
  }

  console.log('\n✅ Granular Permissions and Audit Attribution System successfully initialized!');
}

if (require.main === module) {
  initGranularPermissionsAndAuditSystem()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Fatal migration error:', err);
      process.exit(1);
    });
}

module.exports = { initGranularPermissionsAndAuditSystem, GRANULAR_PERMISSIONS };
