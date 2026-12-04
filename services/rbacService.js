/**
 * services/rbacService.js
 * Centralized Role-Based Access Control (RBAC) and User Management Service for Librika.
 * Manages roles, permissions, dynamic role building, cloning, and user assignments.
 */

const db = require('../db');
const { logActivity } = require('./auditLogger');

/**
 * Granular Permission Catalog for Role A (School Librarian) vs Role B (School Admin).
 * Ensures all required operation, governance, financial, and security permissions exist.
 */
const GRANULAR_PERMISSION_CATALOG = [
  // Catalog & Inventory (Librarian CRUD; Admin view/audit)
  { module: 'books', feature: 'Catalog', action: 'View', code: 'books.view', name: 'View Books', description: 'Browse and search physical book catalog' },
  { module: 'books', feature: 'Catalog', action: 'Create', code: 'books.create', name: 'Create Book', description: 'Create new book records' },
  { module: 'books', feature: 'Catalog', action: 'Add', code: 'books.add', name: 'Add New Book', description: 'Register new books via 3 input modes' },
  { module: 'books', feature: 'Catalog', action: 'Edit', code: 'books.edit', name: 'Edit Book', description: 'Modify book metadata, copies, and location' },
  { module: 'books', feature: 'Catalog', action: 'Delete', code: 'books.delete', name: 'Delete Book', description: 'Remove books from library catalog' },
  { module: 'books', feature: 'Catalog', action: 'Restore', code: 'books.restore', name: 'Restore Book', description: 'Restore deleted books' },
  { module: 'books', feature: 'Copies', action: 'Manage', code: 'books.copies', name: 'Manage Book Copies', description: 'Add, update, and track physical book copies' },
  { module: 'books', feature: 'Barcodes', action: 'Manage', code: 'books.barcode', name: 'Manage Barcodes', description: 'Generate and print book copy barcodes' },
  { module: 'books', feature: 'Dewey', action: 'Manage', code: 'books.dewey', name: 'Manage Dewey Classification', description: 'Assign and edit Dewey Decimal call numbers' },
  { module: 'books', feature: 'Inventory', action: 'View', code: 'books.inventory', name: 'View Inventory', description: 'Inspect stock and copy condition' },
  { module: 'books', feature: 'Reviews', action: 'Moderate', code: 'books.reviews', name: 'Moderate Book Reviews', description: 'Approve or reject student book reviews' },
  { module: 'books', feature: 'Data', action: 'Export', code: 'books.export', name: 'Export Books', description: 'Export library catalog to CSV' },
  { module: 'books', feature: 'Data', action: 'Import', code: 'books.import', name: 'Import Books', description: 'Bulk import books from CSV' },

  // Circulation & Reservations (Librarian operational; Admin view/audit)
  { module: 'circulation', feature: 'Overview', action: 'View', code: 'circulation.view', name: 'View Circulation', description: 'View active loans and circulation desk' },
  { module: 'circulation', feature: 'History', action: 'View', code: 'circulation.view_tx', name: 'View Transactions', description: 'Access circulation loan history' },
  { module: 'circulation', feature: 'History', action: 'View', code: 'circulation.history', name: 'View Circulation History', description: 'Audit historical circulation records' },
  { module: 'circulation', feature: 'Issue', action: 'Execute', code: 'circulation.issue', name: 'Issue Book', description: 'Checkout books to students and staff' },
  { module: 'circulation', feature: 'Return', action: 'Execute', code: 'circulation.return', name: 'Return Book', description: 'Complete book returns and inspect condition' },
  { module: 'circulation', feature: 'Renew', action: 'Execute', code: 'circulation.renew', name: 'Renew Book', description: 'Extend book loan period' },
  { module: 'circulation', feature: 'Lost', action: 'Manage', code: 'circulation.lost', name: 'Mark Lost/Damaged', description: 'Record lost or damaged book copies' },
  { module: 'circulation', feature: 'Reservations', action: 'View', code: 'reservations.view', name: 'View Reservations', description: 'View book hold and reservation queue' },
  { module: 'circulation', feature: 'Reservations', action: 'Manage', code: 'reservations.manage', name: 'Manage Reservations', description: 'Approve, reject, or fulfil reservations' },
  { module: 'circulation', feature: 'Requests', action: 'View', code: 'requests.view', name: 'View Book Requests', description: 'View patron book acquisition requests' },
  { module: 'circulation', feature: 'Requests', action: 'Manage', code: 'requests.manage', name: 'Manage Book Requests', description: 'Update status on patron book requests' },

  // Fines & Financial Governance
  { module: 'fines', feature: 'Collection', action: 'Execute', code: 'circulation.fines', name: 'Manage Operational Fines', description: 'View and collect library overdue fines' },
  { module: 'fines', feature: 'Collection', action: 'Execute', code: 'fines.collect', name: 'Collect Fines', description: 'Collect overdue and damage fines at desk' },
  { module: 'fines', feature: 'Waiver', action: 'Minor', code: 'fines.waive_minor', name: 'Minor Fine Waiver', description: 'Waive minor fines within admin-configured limit' },
  { module: 'fines', feature: 'Waiver', action: 'High', code: 'fines.waive_high', name: 'High-Value Write-Offs', description: 'Approve high-value fine waivers and financial write-offs' },
  { module: 'fines', feature: 'Waiver', action: 'Execute', code: 'circulation.waive', name: 'Waive Fines', description: 'Waive fines (subject to role limit)' },
  { module: 'fines', feature: 'Policy', action: 'Manage', code: 'fines.policy', name: 'Configure Fine Policy', description: 'Set fine rates, grace periods, and librarian waiver limits' },

  // Users, Profiles & Library Cards
  { module: 'users', feature: 'Directory', action: 'View', code: 'users.view', name: 'View Users', description: 'Browse and search user directory' },
  { module: 'users', feature: 'LibraryProfile', action: 'View', code: 'users.view_library_profile', name: 'View Library Profile', description: 'View limited student/staff library profile & borrowing status' },
  { module: 'users', feature: 'LibraryCard', action: 'Assign', code: 'users.cards', name: 'Assign Library Cards', description: 'Issue and manage library cards/badges' },
  { module: 'users', feature: 'Account', action: 'Create', code: 'users.create', name: 'Create User', description: 'Register new students, teachers, and librarians' },
  { module: 'users', feature: 'Profile', action: 'Edit', code: 'users.edit', name: 'Edit User Profile', description: 'Modify user account details' },
  { module: 'users', feature: 'Status', action: 'Disable', code: 'users.disable', name: 'Disable / Suspend User', description: 'Suspend or reactivate user accounts' },
  { module: 'users', feature: 'Status', action: 'Delete', code: 'users.delete', name: 'Delete User', description: 'Soft-delete user accounts' },
  { module: 'users', feature: 'Status', action: 'Restore', code: 'users.restore', name: 'Restore User', description: 'Restore soft-deleted user accounts' },
  { module: 'users', feature: 'Roles', action: 'Assign', code: 'users.change_role', name: 'Change User Role', description: 'Assign or modify user roles' },
  { module: 'users', feature: 'Permissions', action: 'Manage', code: 'users.manage_perms', name: 'Manage User Permissions', description: 'Grant or revoke custom permissions' },
  { module: 'users', feature: 'Data', action: 'Export', code: 'users.export', name: 'Export Users', description: 'Export user directory to CSV' },
  { module: 'users', feature: 'Data', action: 'Import', code: 'users.import', name: 'Import Users', description: 'Bulk import users from validated CSV' },

  // Reports, Governance, Settings & Security
  { module: 'reports', feature: 'Reports', action: 'View', code: 'reports.view', name: 'View Reports', description: 'Access operational library and inventory reports' },
  { module: 'reports', feature: 'Reports', action: 'Export', code: 'reports.export', name: 'Export Reports', description: 'Download analytics and report summaries' },
  { module: 'reports', feature: 'Financial', action: 'Audit', code: 'reports.financial_audit', name: 'Financial Audit Reports', description: 'Audit fine collections, write-offs, and acquisition spend' },
  { module: 'settings', feature: 'School', action: 'View', code: 'settings.view', name: 'View Library Settings', description: 'View configured lending and fine rules' },
  { module: 'settings', feature: 'School', action: 'Manage', code: 'settings.school', name: 'Manage School Rules', description: 'Configure fine rates, loan days, and limits' },
  { module: 'settings', feature: 'School', action: 'Edit', code: 'settings.edit', name: 'Edit Settings', description: 'Modify school library policy settings' },
  { module: 'settings', feature: 'Backup', action: 'Manage', code: 'settings.backup', name: 'Manage Backups', description: 'Trigger and download school data backups' },
  { module: 'settings', feature: 'Rollover', action: 'Execute', code: 'academic.rollover', name: 'Academic Year Rollover', description: 'Execute end-of-year class promotion and rollover' },
  { module: 'security', feature: 'Audit', action: 'View', code: 'security.audit_logs', name: 'View Audit Logs', description: 'Inspect administrative and security audit logs' },
  { module: 'security', feature: 'Roles', action: 'Manage', code: 'security.roles', name: 'Manage Roles', description: 'Create, clone, edit, and delete school roles' },
  { module: 'security', feature: 'Permissions', action: 'Manage', code: 'security.permissions', name: 'Manage Permissions', description: 'Configure role permission mappings' }
];

// ROLE A: School Librarian — Library Operations Manager
const ROLE_A_LIBRARIAN_PERMS = [
  'dashboard.view', 'dashboard.analytics',
  'books.view', 'books.create', 'books.add', 'books.edit', 'books.delete', 'books.restore',
  'books.copies', 'books.barcode', 'books.dewey', 'books.inventory', 'books.reviews',
  'books.export', 'books.import',
  'categories.view', 'categories.manage',
  'acquisitions.view', 'acquisitions.create', 'acquisitions.receive', 'acquisitions.vendors',
  'circulation.view', 'circulation.view_tx', 'circulation.history',
  'circulation.issue', 'circulation.return', 'circulation.renew', 'circulation.lost',
  'reservations.view', 'reservations.manage', 'requests.view', 'requests.manage',
  'circulation.fines', 'fines.collect', 'fines.waive_minor', 'circulation.waive',
  'users.view', 'users.view_library_profile', 'users.cards', 'members.view',
  'digital.view', 'digital.upload', 'digital.edit', 'digital.read', 'digital.download',
  'quizzes.view', 'quizzes.create', 'quizzes.edit', 'quizzes.results',
  'sessions.view', 'sessions.create', 'sessions.host', 'sessions.manage',
  'reports.view', 'reports.export',
  'tickets.view', 'tickets.reply',
  'rfid.view', 'rfid.write',
  'community.view', 'community.post', 'community.comment',
  'settings.view'
];

// ROLE B: School Admin — System & Governance Owner (view-only/audit on daily catalog/circulation)
const ROLE_B_SCHOOL_ADMIN_PERMS = [
  'dashboard.view', 'dashboard.analytics',
  'users.view', 'users.view_library_profile', 'users.create', 'users.edit',
  'users.disable', 'users.delete', 'users.restore', 'users.change_role',
  'users.manage_perms', 'users.view_activity', 'users.export', 'users.import',
  'users.cards', 'users.manage', 'members.view',
  'security.roles', 'security.permissions', 'security.audit_logs',
  'settings.view', 'settings.school', 'settings.edit', 'settings.branding', 'settings.backup',
  'fines.policy', 'fines.waive_high', 'circulation.fines', 'circulation.waive',
  'academic.rollover',
  'reports.view', 'reports.export', 'reports.financial_audit',
  // View-only / audit on daily catalog & circulation
  'books.view', 'books.export', 'books.inventory', 'categories.view',
  'circulation.view', 'circulation.view_tx', 'circulation.history',
  'reservations.view', 'requests.view', 'acquisitions.view',
  'digital.view', 'quizzes.view', 'quizzes.results', 'sessions.view',
  // Governance, comms & approvals
  'comms.announcements', 'comms.notifications',
  'approvals.manage', 'approvals.books.create', 'approvals.books.delete', 'approvals.users.delete',
  'tickets.view', 'tickets.reply', 'tickets.assign', 'tickets.close',
  'schools.view', 'schools.edit'
];

/**
 * Normalize and validate Indian 10-digit mobile number
 * Returns { valid: boolean, normalized: string, error?: string }
 */
function normalizeIndianMobile(rawInput) {
  if (!rawInput) return { valid: false, normalized: '', error: 'Mobile number is required' };
  let str = String(rawInput).trim();
  // Strip non-digit characters except leading plus
  str = str.replace(/[\s\-\(\)\.]/g, '');
  // Strip +91 or 91 country code prefix if 12 digits
  if (str.startsWith('+91')) {
    str = str.substring(3);
  } else if (str.startsWith('91') && str.length === 12) {
    str = str.substring(2);
  } else if (str.startsWith('0') && str.length === 11) {
    str = str.substring(1);
  }

  // Validate 10 digits starting with 6, 7, 8, or 9
  const indianMobileRegex = /^[6-9]\d{9}$/;
  if (!indianMobileRegex.test(str)) {
    return {
      valid: false,
      normalized: str,
      error: 'Please enter a valid 10-digit Indian mobile number (e.g. 9876543210).'
    };
  }

  return { valid: true, normalized: str };
}

/**
 * Generate a clean URL-friendly unique slug from role name
 */
function generateSlug(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

let _rbacTablesInitialized = false;
async function ensureRbacTables() {
  if (_rbacTablesInitialized) return;
  _rbacTablesInitialized = true;
  try {
    const isSqlite = !!db.dbMain;
    const idCol = isSqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
    const intCol = isSqlite ? 'INTEGER' : 'INT';

    await db.query(`
      CREATE TABLE IF NOT EXISTS roles (
        id ${idCol},
        name VARCHAR(100) NOT NULL,
        slug VARCHAR(100) UNIQUE NOT NULL,
        description TEXT,
        is_system ${intCol} DEFAULT 0,
        status VARCHAR(20) DEFAULT 'active',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await db.query(`
      CREATE TABLE IF NOT EXISTS permissions (
        id ${idCol},
        module VARCHAR(50) NOT NULL,
        feature VARCHAR(50) NOT NULL,
        action VARCHAR(50) NOT NULL,
        code VARCHAR(100) UNIQUE NOT NULL,
        name VARCHAR(100) NOT NULL,
        description TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await db.query(`
      CREATE TABLE IF NOT EXISTS role_permissions (
        role_id ${intCol} NOT NULL,
        permission_id ${intCol} NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (role_id, permission_id)
      )
    `);

    await db.query(`
      CREATE TABLE IF NOT EXISTS user_roles (
        user_id ${intCol} NOT NULL,
        role_id ${intCol} NOT NULL,
        portfolio_type VARCHAR(50) DEFAULT 'school',
        school_code VARCHAR(50) DEFAULT 'GLOBAL',
        assigned_by ${intCol},
        assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, portfolio_type)
      )
    `);

    // Seed standard system roles if roles table is empty
    const rCheck = await db.query('SELECT COUNT(*) as c FROM roles').catch(() => ({ rows: [] }));
    const c = parseInt(rCheck.rows?.[0]?.c || 0, 10);
    if (c === 0) {
      const defaultRoles = [
        ['Super Admin', 'super_admin', 'Root platform administrator', 1],
        ['School Admin', 'admin', 'School branch administrator', 1],
        ['Librarian', 'librarian', 'Library operator', 1],
        ['Teacher', 'teacher', 'Classroom educator', 1],
        ['Student', 'student', 'Student learner', 1],
        ['Parent', 'parent', 'Parent observer', 1],
        ['Quiz Manager', 'quiz_manager', 'Quiz author', 1],
        ['Content Manager', 'content_manager', 'Digital curator', 1],
        ['Personal Reader', 'personal', 'Individual reader', 1]
      ];
      for (const [name, slug, desc, sys] of defaultRoles) {
        await db.query(
          'INSERT INTO roles (name, slug, description, is_system, status) VALUES ($1, $2, $3, $4, $5)',
          [name, slug, desc, sys, 'active']
        ).catch(() => {});
      }
    }

    // Seed permissions catalog if permissions table is empty
    const pCheck = await db.query('SELECT COUNT(*) as c FROM permissions').catch(() => ({ rows: [] }));
    const pc = parseInt(pCheck.rows?.[0]?.c || 0, 10);
    if (pc === 0) {
      try {
        const { migrateSuperAdminRbac } = require('../db/migrateSuperAdminRbacUserManagement');
        await migrateSuperAdminRbac();
      } catch (mErr) {
        console.warn('ensureRbacTables migration note:', mErr.message);
      }
    }

    // Ensure granular Role A (Librarian) vs Role B (School Admin) permissions are seeded & synced once
    await syncGranularRbacPolicies();
  } catch (err) {
    console.warn('ensureRbacTables note:', err.message);
  }
}

let _granularPolicySynced = false;
async function syncGranularRbacPolicies(force = false) {
  if (_granularPolicySynced && !force) return;
  _granularPolicySynced = true;
  try {
    // Check if already synced in DB (unless forced)
    if (!force) {
      const flagRes = await db.query(
        "SELECT setting_value FROM library_settings WHERE school_code = 'GLOBAL' AND setting_key = 'rbac_v2_granular_synced'"
      ).catch(() => ({ rows: [] }));
      if (flagRes.rows && flagRes.rows[0] && flagRes.rows[0].setting_value === '1') {
        return;
      }
    }

    // 1. Seed any missing granular permissions
    for (const p of GRANULAR_PERMISSION_CATALOG) {
      const ex = await db.query('SELECT id FROM permissions WHERE code = $1', [p.code]).catch(() => ({ rows: [] }));
      if (!ex.rows || ex.rows.length === 0) {
        await db.query(
          'INSERT INTO permissions (module, feature, action, code, name, description) VALUES ($1, $2, $3, $4, $5, $6)',
          [p.module, p.feature, p.action, p.code, p.name, p.description]
        ).catch(() => {});
      }
    }

    // 2. Fetch permission ID map
    const permsRes = await db.query('SELECT id, code FROM permissions').catch(() => ({ rows: [] }));
    const permMap = {};
    (permsRes.rows || []).forEach(p => { permMap[p.code] = p.id; });

    // 3. Synchronize Role A (librarian) and Role B (admin) without duplicates
    const roleConfigs = [
      { slug: 'librarian', codes: ROLE_A_LIBRARIAN_PERMS },
      { slug: 'admin', codes: ROLE_B_SCHOOL_ADMIN_PERMS }
    ];

    for (const cfg of roleConfigs) {
      const rRes = await db.query('SELECT id FROM roles WHERE LOWER(slug) = $1', [cfg.slug]).catch(() => ({ rows: [] }));
      const roleId = rRes.rows && rRes.rows[0] && rRes.rows[0].id;
      if (!roleId) continue;

      await db.query('DELETE FROM role_permissions WHERE role_id = $1', [roleId]).catch(() => {});
      const seen = new Set();
      for (const code of cfg.codes) {
        const pId = permMap[code];
        if (pId && !seen.has(pId)) {
          seen.add(pId);
          await db.query(
            'INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2)',
            [roleId, pId]
          ).catch(() => {});
        }
      }
    }

    // 4. Mark synced in library_settings
    await db.query(
      "DELETE FROM library_settings WHERE school_code = 'GLOBAL' AND setting_key = 'rbac_v2_granular_synced'"
    ).catch(() => {});
    await db.query(
      "INSERT INTO library_settings (school_code, setting_key, setting_value) VALUES ('GLOBAL', 'rbac_v2_granular_synced', '1')"
    ).catch(() => {});
  } catch (err) {
    console.warn('syncGranularRbacPolicies note:', err.message);
  }
}

function normalizeRoleSlug(roleStr) {
  const r = String(roleStr || '').toLowerCase().trim();
  if (r === 'school_admin' || r === 'principal' || r === 'management') return 'admin';
  if (r === 'superadmin') return 'super_admin';
  return r;
}

/**
 * Fetch all permissions grouped by module
 */
async function getAllPermissions() {
  await ensureRbacTables();
  const res = await db.query(
    'SELECT id, module, feature, action, code, name, description FROM permissions ORDER BY module ASC, id ASC'
  );
  const perms = res.rows || [];
  const grouped = {};
  const modules = {};

  perms.forEach(p => {
    if (!grouped[p.module]) {
      grouped[p.module] = {
        module: p.module,
        label: p.module.charAt(0).toUpperCase() + p.module.slice(1),
        permissions: []
      };
    }
    grouped[p.module].permissions.push(p);

    if (!modules[p.module]) {
      modules[p.module] = [];
    }
    modules[p.module].push(p);
  });

  return { list: perms, grouped: Object.values(grouped), modules };
}

/**
 * Fetch all roles with assigned user counts and permission counts
 */
async function getAllRoles(onlyActive = false) {
  await ensureRbacTables();
  const where = onlyActive ? "WHERE r.status = 'active'" : "";
  const queryStr = `
    SELECT r.id, r.name, r.slug, r.description, r.is_system, r.status, r.created_at,
           r.last_edited_by_user_id, r.last_edited_by_name, r.last_edited_by_role, r.last_edited_at,
           (SELECT COUNT(DISTINCT ur.user_id) FROM user_roles ur WHERE ur.role_id = r.id) as user_count,
           (SELECT COUNT(rp.permission_id) FROM role_permissions rp WHERE rp.role_id = r.id) as perm_count,
           (SELECT COUNT(rp.permission_id) FROM role_permissions rp WHERE rp.role_id = r.id) as permission_count
    FROM roles r
    ${where}
    ORDER BY (CASE WHEN r.slug = 'super_admin' THEN 1 WHEN r.is_system = 1 THEN 2 ELSE 3 END), r.name ASC
  `;
  const res = await db.query(queryStr);
  return res.rows || [];
}

/**
 * Fetch a single role by ID with all its permission codes and IDs
 */
async function getRoleById(roleId) {
  const roleRes = await db.query(
    'SELECT id, name, slug, description, is_system, status, created_at, last_edited_by_user_id, last_edited_by_name, last_edited_by_role, last_edited_at FROM roles WHERE id = $1',
    [roleId]
  );
  if (!roleRes.rows || roleRes.rows.length === 0) return null;
  const role = roleRes.rows[0];

  const permRes = await db.query(`
    SELECT p.id, p.code, p.module, p.name 
    FROM role_permissions rp
    JOIN permissions p ON rp.permission_id = p.id
    WHERE rp.role_id = $1
  `, [roleId]);

  role.permissions = permRes.rows || [];
  role.permission_ids = role.permissions.map(p => p.id);
  role.permission_codes = role.permissions.map(p => p.code);
  return role;
}

/**
 * Create a new custom role
 */
async function createRole({ name, slug: customSlug, description, permission_ids = [], status = 'active', last_edited_by_user_id = null, last_edited_by_name = null, last_edited_by_role = null }) {
  if (!name || !name.trim()) throw new Error('Role name is required');
  let slug = customSlug ? generateSlug(customSlug) : generateSlug(name);
  if (!slug) slug = 'custom_role_' + Date.now();

  // Check unique slug
  const check = await db.query('SELECT id FROM roles WHERE slug = $1', [slug]);
  if (check.rows && check.rows.length > 0) {
    slug = `${slug}_${Math.floor(1000 + Math.random() * 9000)}`;
  }

  const insRes = await db.query(
    'INSERT INTO roles (name, slug, description, is_system, status, last_edited_by_user_id, last_edited_by_name, last_edited_by_role, last_edited_at) VALUES ($1, $2, $3, 0, $4, $5, $6, $7, CURRENT_TIMESTAMP)',
    [name.trim(), slug, description || '', status || 'active', last_edited_by_user_id, last_edited_by_name, last_edited_by_role]
  ).catch(async () => {
    return await db.query(
      'INSERT INTO roles (name, slug, description, is_system, status) VALUES ($1, $2, $3, 0, $4)',
      [name.trim(), slug, description || '', status || 'active']
    );
  });

  let newRoleId = null;
  if (insRes.rows && insRes.rows[0] && insRes.rows[0].id) {
    newRoleId = insRes.rows[0].id;
  } else {
    const fetchId = await db.query('SELECT id FROM roles WHERE slug = $1', [slug]);
    if (fetchId.rows && fetchId.rows[0]) newRoleId = fetchId.rows[0].id;
  }

  if (newRoleId && Array.isArray(permission_ids) && permission_ids.length > 0) {
    for (const pId of permission_ids) {
      await db.query(
        'INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2)',
        [newRoleId, parseInt(pId, 10)]
      ).catch(() => {});
    }
  }

  return await getRoleById(newRoleId);
}

/**
 * Update an existing role
 */
async function updateRole(roleId, { name, description, permission_ids, status, last_edited_by_user_id = null, last_edited_by_name = null, last_edited_by_role = null }) {
  const role = await getRoleById(roleId);
  if (!role) throw new Error('Role not found');

  if (role.is_system && (status === 'inactive' || status === 'disabled')) {
    throw new Error('System-protected roles cannot be disabled');
  }

  await db.query(
    `UPDATE roles SET 
       name = $1, description = $2, status = $3, 
       last_edited_by_user_id = COALESCE($4, last_edited_by_user_id),
       last_edited_by_name = COALESCE($5, last_edited_by_name),
       last_edited_by_role = COALESCE($6, last_edited_by_role),
       last_edited_at = CURRENT_TIMESTAMP,
       updated_at = CURRENT_TIMESTAMP
     WHERE id = $7`,
    [
      name ? name.trim() : role.name, 
      description !== undefined ? description : role.description, 
      status || role.status,
      last_edited_by_user_id,
      last_edited_by_name,
      last_edited_by_role,
      roleId
    ]
  ).catch(async () => {
    // Fallback SQLite without NOW()
    await db.query(
      `UPDATE roles SET 
         name = $1, description = $2, status = $3,
         last_edited_by_name = COALESCE($4, last_edited_by_name),
         last_edited_by_role = COALESCE($5, last_edited_by_role)
       WHERE id = $6`,
      [name ? name.trim() : role.name, description !== undefined ? description : role.description, status || role.status, last_edited_by_name, last_edited_by_role, roleId]
    ).catch(async () => {
      await db.query(
        'UPDATE roles SET name = $1, description = $2, status = $3 WHERE id = $4',
        [name ? name.trim() : role.name, description !== undefined ? description : role.description, status || role.status, roleId]
      );
    });
  });

  // Update permissions if provided
  if (Array.isArray(permission_ids)) {
    // Super admin permissions are immutable (always has all)
    if (role.slug !== 'super_admin') {
      await db.query('DELETE FROM role_permissions WHERE role_id = $1', [roleId]);
      for (const pId of permission_ids) {
        await db.query(
          'INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2)',
          [roleId, parseInt(pId, 10)]
        ).catch(() => {});
      }
    }
  }

  return await getRoleById(roleId);
}

/**
 * Clone an existing role
 */
async function cloneRole(sourceRoleId, { newName, newDescription, newSlug, last_edited_by_user_id = null, last_edited_by_name = null, last_edited_by_role = null }) {
  const source = await getRoleById(sourceRoleId);
  if (!source) throw new Error('Source role not found');
  const cloneName = newName ? newName.trim() : `${source.name} (Copy)`;
  const cloneDesc = newDescription !== undefined ? newDescription : `Cloned from ${source.name}. ${source.description || ''}`;

  return await createRole({
    name: cloneName,
    slug: newSlug,
    description: cloneDesc,
    permission_ids: source.permission_ids,
    status: 'active',
    last_edited_by_user_id,
    last_edited_by_name,
    last_edited_by_role
  });
}

/**
 * Delete a custom role
 */
async function deleteRole(roleId) {
  const role = await getRoleById(roleId);
  if (!role) throw new Error('Role not found');
  if (role.is_system) throw new Error('System-protected roles cannot be deleted');

  // Verify no users are assigned
  const checkUsers = await db.query('SELECT COUNT(*) as c FROM user_roles WHERE role_id = $1', [roleId]);
  const userCount = parseInt(checkUsers.rows[0]?.c || 0, 10);
  if (userCount > 0) {
    throw new Error(`Cannot delete role '${role.name}'. It is currently assigned to ${userCount} user(s). Reassign them first.`);
  }

  await db.query('DELETE FROM role_permissions WHERE role_id = $1', [roleId]);
  await db.query('DELETE FROM roles WHERE id = $1', [roleId]);
  return { success: true, message: `Role '${role.name}' deleted successfully.` };
}

/**
 * Calculate user effective permissions (union across all assigned roles)
 */
async function getUserEffectivePermissions(userId, roleStringFallback = null) {
  if (!userId) return [];
  await ensureRbacTables();

  // Super admin always has all permissions
  if (roleStringFallback && String(roleStringFallback).toLowerCase().includes('super')) {
    const all = await db.query('SELECT id, code, name, module, description FROM permissions ORDER BY module ASC, id ASC');
    return all.rows || [];
  }

  const permsMap = new Map();

  // 1. Fetch from user_roles junction
  try {
    const res = await db.query(`
      SELECT DISTINCT p.id, p.code, p.name, p.module, p.description
      FROM user_roles ur
      JOIN roles r ON ur.role_id = r.id AND r.status = 'active'
      JOIN role_permissions rp ON r.id = rp.role_id
      JOIN permissions p ON rp.permission_id = p.id
      WHERE ur.user_id = $1
      ORDER BY p.module ASC, p.id ASC
    `, [userId]);
    (res.rows || []).forEach(p => permsMap.set(p.code, p));
  } catch (e) {}

  // 2. Fetch from active role slug (e.g. users.role), normalizing school_admin -> admin
  let activeRole = roleStringFallback;
  if (!activeRole) {
    try {
      const uRes = await db.query('SELECT role FROM users WHERE id = $1', [userId]);
      activeRole = uRes.rows?.[0]?.role;
    } catch (e) {}
  }

  if (activeRole) {
    const cleanRole = normalizeRoleSlug(activeRole);
    if (cleanRole.includes('super')) {
      const all = await db.query('SELECT id, code, name, module, description FROM permissions ORDER BY module ASC, id ASC');
      return all.rows || [];
    }
    try {
      const rRes = await db.query(`
        SELECT DISTINCT p.id, p.code, p.name, p.module, p.description
        FROM roles r
        JOIN role_permissions rp ON r.id = rp.role_id
        JOIN permissions p ON rp.permission_id = p.id
        WHERE LOWER(r.slug) = $1 AND r.status = 'active'
        ORDER BY p.module ASC, p.id ASC
      `, [cleanRole]);
      (rRes.rows || []).forEach(p => {
        if (!permsMap.has(p.code)) permsMap.set(p.code, p);
      });
    } catch (e) {}
  }

  // 3. Fallback/supplement: users.permissions column (legacy JSON array)
  try {
    const uRes = await db.query('SELECT permissions FROM users WHERE id = $1', [userId]);
    const raw = uRes.rows?.[0]?.permissions;
    if (raw) {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (Array.isArray(parsed) && parsed.length > 0) {
        for (const code of parsed) {
          if (!permsMap.has(code)) {
            const pLook = await db.query('SELECT id, code, name, module, description FROM permissions WHERE code = $1', [code]).catch(() => ({ rows: [] }));
            if (pLook.rows && pLook.rows[0]) {
              permsMap.set(code, pLook.rows[0]);
            } else {
              permsMap.set(code, {
                code,
                name: code.replace(/_/g, ' ').replace(/\./g, ': '),
                module: code.includes('.') ? code.split('.')[0] : (code.includes('_') ? code.split('_')[0] : 'general'),
                description: `Permission for ${code}`
              });
            }
          }
        }
      }
    }
  } catch (e) {}

  return Array.from(permsMap.values());
}

/**
 * Assign a role to a user (syncs both user_roles and users.role)
 */
async function assignUserRole(userId, roleIdOrSlug, context = {}) {
  await ensureRbacTables();
  let role = null;
  if (typeof roleIdOrSlug === 'number' || /^\d+$/.test(String(roleIdOrSlug).trim())) {
    role = await getRoleById(parseInt(roleIdOrSlug, 10));
  } else {
    const rRes = await db.query('SELECT id, name, slug FROM roles WHERE LOWER(slug) = $1', [String(roleIdOrSlug).toLowerCase().trim()]);
    if (rRes.rows && rRes.rows[0]) role = rRes.rows[0];
  }

  if (!role) throw new Error('Role does not exist');

  // Super Admin Security Rule: Only an authorized Super Admin can assign the super_admin role
  if (role.slug === 'super_admin' || role.slug === 'superadmin') {
    let isAuthorizedSuperAdmin = false;
    const assignerRoleStr = String(context.assigned_by_role || '').toLowerCase().trim();
    if (context.is_system_bootstrap) {
      isAuthorizedSuperAdmin = true;
    } else if (assignerRoleStr === 'super_admin' || assignerRoleStr === 'superadmin') {
      isAuthorizedSuperAdmin = true;
    } else if (context.assigned_by) {
      const assignerRes = await db.query('SELECT role FROM users WHERE id = $1', [context.assigned_by]);
      const assignerRole = String(assignerRes.rows?.[0]?.role || '').toLowerCase().trim();
      if (assignerRole === 'super_admin' || assignerRole === 'superadmin') {
        isAuthorizedSuperAdmin = true;
      }
    }
    if (!isAuthorizedSuperAdmin) {
      throw new Error('Security Violation: Only an authorized Super Admin can assign the Super Admin role.');
    }
  }

  const portfolioType = context.portfolio_type || (role.slug === 'personal' ? 'personal' : 'school');
  const schoolCode = context.school_code || 'GLOBAL';
  const assignedBy = context.assigned_by || null;

  // Insert or update in user_roles
  await db.query(`
    INSERT INTO user_roles (user_id, role_id, portfolio_type, school_code, assigned_by)
    VALUES ($1, $2, $3, $4, $5)
    ON DUPLICATE KEY UPDATE role_id = VALUES(role_id), assigned_by = VALUES(assigned_by)
  `, [userId, role.id, portfolioType, schoolCode, assignedBy]).catch(async () => {
    // Fallback SQLite / PG
    await db.query('DELETE FROM user_roles WHERE user_id = $1 AND portfolio_type = $2', [userId, portfolioType]).catch(() => {});
    await db.query(`
      INSERT INTO user_roles (user_id, role_id, portfolio_type, school_code, assigned_by)
      VALUES ($1, $2, $3, $4, $5)
    `, [userId, role.id, portfolioType, schoolCode, assignedBy]);
  });

  // Synchronize users.role for complete backward compatibility
  const editorName = context.assigned_by_name || null;
  const editorRole = context.assigned_by_role || null;
  await db.query(`
    UPDATE users SET 
      role = $1,
      last_edited_by_user_id = COALESCE($2, last_edited_by_user_id),
      last_edited_by_name = COALESCE($3, last_edited_by_name),
      last_edited_by_role = COALESCE($4, last_edited_by_role),
      last_edited_at = CURRENT_TIMESTAMP
    WHERE id = $5
  `, [role.slug, assignedBy, editorName, editorRole, userId]).catch(async () => {
    await db.query('UPDATE users SET role = $1 WHERE id = $2', [role.slug, userId]);
  });

  return { success: true, role };
}

let _auditTableEnsured = false;
async function ensureAuditLogsTable() {
  if (_auditTableEnsured) return;
  _auditTableEnsured = true;
  try {
    const isSqlite = !!db.dbMain;
    const idCol = isSqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
    await db.query(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id ${idCol},
        user_id INTEGER,
        action VARCHAR(100) NOT NULL,
        entity_type VARCHAR(100),
        entity_id INTEGER,
        description TEXT,
        ip_address VARCHAR(50),
        school_code VARCHAR(50) DEFAULT 'DEMO01',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `).catch(() => {});
  } catch (e) {}
}

/**
 * Record an immutable audit_logs entry (plus logs table via auditLogger) for sensitive changes.
 */
async function recordAuditLog(req, { action, entityType = 'system', entityId = null, description = '', schoolCode = null, userId = null, module = 'security' }) {
  try {
    await ensureAuditLogsTable();
    const effectiveUserId = userId || (req && req.session && req.session.user_id) || 0;
    const effectiveSchool = schoolCode || (req && req.session && req.session.school_code) || 'GLOBAL';
    const ip = (req && (req.headers['x-forwarded-for'] || req.ip || (req.connection && req.connection.remoteAddress))) || 'unknown';
    const cleanIp = String(ip).split(',')[0].trim().slice(0, 48);
    const parsedEntityId = (entityId !== null && entityId !== undefined && !isNaN(parseInt(entityId, 10))) ? parseInt(entityId, 10) : null;

    await db.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, description, ip_address, school_code, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)`,
      [effectiveUserId, String(action || 'SENSITIVE_ACTION').slice(0, 100), String(entityType || 'system').slice(0, 100), parsedEntityId, String(description || ''), cleanIp, effectiveSchool]
    ).catch(() => {});

    if (typeof logActivity === 'function') {
      await logActivity(req, {
        userId: effectiveUserId,
        action: `${action}: ${description}`.slice(0, 250),
        module,
        schoolCode: effectiveSchool,
        ip: cleanIp,
        details: { entityType, entityId: parsedEntityId, description }
      }).catch(() => {});
    }
  } catch (err) {
    console.warn('[RBAC] recordAuditLog warning:', err.message);
  }
}

/**
 * Get the admin-configured minor fine waiver limit for School Librarians (default: 100).
 */
async function getLibrarianFineWaiverLimit(schoolCode) {
  const sCode = schoolCode || 'DEMO01';
  try {
    const res = await db.query(
      "SELECT setting_value FROM library_settings WHERE LOWER(school_code) = LOWER($1) AND setting_key = 'librarian_fine_waiver_limit' LIMIT 1",
      [sCode]
    );
    if (res.rows && res.rows[0] && res.rows[0].setting_value !== undefined) {
      const val = Number(res.rows[0].setting_value);
      if (!isNaN(val) && val >= 0) return val;
    }
  } catch (e) {}
  return 100;
}

/**
 * Set the admin-configured minor fine waiver limit for School Librarians.
 */
async function setLibrarianFineWaiverLimit(schoolCode, limit) {
  const sCode = schoolCode || 'DEMO01';
  const cleanLimit = Math.max(0, Number(limit) || 0);
  const ex = await db.query(
    "SELECT id FROM library_settings WHERE LOWER(school_code) = LOWER($1) AND setting_key = 'librarian_fine_waiver_limit'",
    [sCode]
  );
  if (ex.rows && ex.rows.length > 0) {
    await db.query('UPDATE library_settings SET setting_value = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [String(cleanLimit), ex.rows[0].id]);
  } else {
    await db.query(
      "INSERT INTO library_settings (school_code, setting_key, setting_value) VALUES ($1, 'librarian_fine_waiver_limit', $2)",
      [sCode, String(cleanLimit)]
    );
  }
  return cleanLimit;
}

module.exports = {
  normalizeIndianMobile,
  generateSlug,
  normalizeRoleSlug,
  GRANULAR_PERMISSION_CATALOG,
  ROLE_A_LIBRARIAN_PERMS,
  ROLE_B_SCHOOL_ADMIN_PERMS,
  syncGranularRbacPolicies,
  getAllPermissions,
  getAllRoles,
  getRoleById,
  createRole,
  updateRole,
  cloneRole,
  deleteRole,
  getUserEffectivePermissions,
  assignUserRole,
  recordAuditLog,
  getLibrarianFineWaiverLimit,
  setLibrarianFineWaiverLimit
};
