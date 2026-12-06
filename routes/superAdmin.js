const express = require('express');
const router = express.Router();
const { ensureBanColumns, computeBanExpiry, checkAndResolveUserBan } = require('../services/banHelper');
const db = require('../db');
const bcrypt = require('bcrypt');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const csv = require('csv-parser');
const { Readable } = require('stream');
const cron = require('node-cron');
const { isSuperAdmin, getRoleDashboard } = require('../middleware/roleHome');
const { logActivity, ensureSecurityTables } = require('../services/auditLogger');
const notificationService = require('../services/notificationService');
const userService = require('../services/userService');
const subscriptionService = require('../services/subscriptionService');
const backupEngine = require('../services/backupEngine');
const { getRecentLogs } = require('../services/securityIncidentLogger');
const { sendTicketReplyEmail } = require('../services/mailService');
const { processTicketIntake } = require('../services/ticketAiService');
const {
  isDemoSchool,
  isDemoUser,
  isDemoBook,
  isDemoTicket,
  assertCanDeleteSchool,
  assertCanDeleteUser,
  assertCanDeleteBook,
  assertCanDeleteTicket
} = require('../services/demoProtectionService');

// ─────────────────────────────────────────────
//  SETTINGS TABLE ADAPTER
//  Some schemas use setting_key/setting_value (PG), some use key/value (SQLite).
//  Wrappers detect at runtime and adapt.
// ─────────────────────────────────────────────
async function getAllSettings() {
  try {
    const r = await db.query('SELECT * FROM system_settings');
    const rows = r.rows || [];
    // Map old column names to canonical {key, value}
    return rows.reduce((a, row) => {
      const k = row.setting_key ?? row.key ?? row.settingKey;
      const v = row.setting_value ?? row.value ?? row.settingValue;
      if (k !== undefined) a[k] = v;
      return a;
    }, {});
  } catch (e) { return {}; }
}
async function setSetting(key, value) {
  // Detect which column names are in use
  try {
    const sample = await db.query('SELECT * FROM system_settings LIMIT 1');
    const cols = sample.rows?.[0] ? Object.keys(sample.rows[0]) : [];
    const keyCol = cols.includes('setting_key') ? 'setting_key' : (cols.includes('key') ? 'key' : 'setting_key');
    const valCol = cols.includes('setting_value') ? 'setting_value' : (cols.includes('value') ? 'value' : 'value');
    const exists = await db.query(`SELECT 1 FROM system_settings WHERE ${keyCol} = $1`, [key]);
    if ((exists.rows || []).length > 0) {
      await db.query(`UPDATE system_settings SET ${valCol} = $1 WHERE ${keyCol} = $2`, [String(value), key]);
    } else {
      await db.query(`INSERT INTO system_settings (${keyCol}, ${valCol}) VALUES ($1, $2)`, [key, String(value)]);
    }
    return true;
  } catch (e) { return false; }
}

// Streaming CSV → array helper (we use it for bulk import endpoints).
function parseCsvText(text) {
  return new Promise((resolve, reject) => {
    const rows = [];
    Readable.from([text])
      .pipe(csv())
      .on('data', row => rows.push(row))
      .on('end', () => resolve(rows))
      .on('error', reject);
  });
}

// Ensure uploads directory exists
const uploadDir = path.join(__dirname, '..', 'static', 'uploads', 'sa');
try { fs.mkdirSync(uploadDir, { recursive: true }); } catch (e) {}

const adsUploadDir = path.join(__dirname, '..', 'static', 'uploads', 'ads');
try { fs.mkdirSync(adsUploadDir, { recursive: true }); } catch (e) {}

const upload = multer({
  dest: uploadDir,
  limits: { fileSize: 28 * 1024 * 1024 }, // 28 MB
});

const adStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, adsUploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeName = 'ad_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8) + ext;
    cb(null, safeName);
  }
});

const adUpload = multer({
  storage: adStorage,
  limits: { fileSize: 26 * 1024 * 1024 }, // 26 MB
  fileFilter: (req, file, cb) => {
    const allowed = /jpeg|jpg|png|webp|gif|mp4|webm|quicktime|ogg/;
    const ext = path.extname(file.originalname).toLowerCase().replace('.', '');
    const mime = file.mimetype.toLowerCase();
    if (allowed.test(ext) || allowed.test(mime)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, WEBP, GIF, MP4, and WEBM media files are allowed'));
    }
  }
});

const rbacService = require('../services/rbacService');
const {
  normalizeIndianMobile,
  getAllPermissions,
  getAllRoles,
  getRoleById,
  createRole,
  updateRole,
  cloneRole,
  deleteRole,
  getUserEffectivePermissions,
  assignUserRole
} = rbacService;

const avatarUploadDir = path.join(__dirname, '..', 'static', 'uploads', 'avatars');
try { fs.mkdirSync(avatarUploadDir, { recursive: true }); } catch (e) {}

const avatarStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, avatarUploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeName = 'avatar_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8) + ext;
    cb(null, safeName);
  }
});

const avatarUpload = multer({
  storage: avatarStorage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: (req, file, cb) => {
    const allowed = /jpeg|jpg|png|webp|gif/;
    const ext = path.extname(file.originalname).toLowerCase().replace('.', '');
    if (allowed.test(ext) || allowed.test(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, WEBP, and GIF images are allowed for avatars'));
    }
  }
});

// ─────────────────────────────────────────────
//  MIDDLEWARE
// ─────────────────────────────────────────────

function superAdminOnly(req, res, next) {
  const role = req.session && req.session.role;
  if (role === 'super_admin' || role === 'superadmin' || role === 'super_super_admin') return next();

  const isApi = req.xhr || 
    (req.headers.accept && req.headers.accept.includes('application/json')) || 
    (req.headers['content-type'] && req.headers['content-type'].includes('application/json')) ||
    req.path.startsWith('/api') ||
    (req.originalUrl && req.originalUrl.includes('/super-admin/api')) ||
    (req.originalUrl && req.originalUrl !== '/super-admin' && req.originalUrl !== '/super-admin/' && !req.originalUrl.startsWith('/super-admin/mobile-agent')) ||
    req.method !== 'GET';

  if (isApi) {
    return res.status(401).json({ success: false, error: 'Security Violation: Super-Admin authorization required.', redirect: '/login' });
  }
  req.flash && req.flash('error', 'Access denied. Super-Admin login required.');
  return res.redirect('/login');
}
router.use(superAdminOnly);

// ─────────────────────────────────────────────
//  HELPERS
// ─────────────────────────────────────────────
function safeInt(v, def = 0) { return parseInt(v, 10) || def; }
function safeParse(v, def = []) { try { return JSON.parse(v) || def; } catch { return def; } }

function buildCSV(headers, rows) {
  const escape = v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
  return [headers.join(','), ...rows.map(r => headers.map(h => escape(r[h])).join(','))].join('\n');
}

// ─────────────────────────────────────────────
//  DASHBOARD + ANALYTICS
// ─────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const [usersR, schoolsR, booksR, txActiveR, txOverdueR, revenueR, dcR, adsR] = await Promise.all([
      db.query('SELECT COUNT(*) as c FROM users').catch(() => ({ rows: [{ c: 0 }] })),
      db.query('SELECT COUNT(*) as c FROM schools').catch(() => ({ rows: [{ c: 0 }] })),
      db.query('SELECT COUNT(*) as c FROM books').catch(() => ({ rows: [{ c: 0 }] })),
      db.query("SELECT COUNT(*) as c FROM transactions WHERE status = 'issued'").catch(() => ({ rows: [{ c: 0 }] })),
      db.query("SELECT COUNT(*) as c FROM transactions WHERE status = 'issued' AND due_date < NOW()").catch(() => ({ rows: [{ c: 0 }] })),
      db.query("SELECT COALESCE(SUM(fine),0) as s FROM transactions WHERE fine > 0").catch(() => ({ rows: [{ s: 0 }] })),
      db.query("SELECT COUNT(*) as c FROM digital_content").catch(() => ({ rows: [{ c: 0 }] })),
      db.query(`SELECT *,(CASE WHEN end_time IS NOT NULL AND end_time < NOW() THEN 'expired' ELSE status END) as computed_status,
        ROUND(CASE WHEN impressions > 0 THEN (clicks*100.0/impressions) ELSE 0 END,2) as ctr
        FROM advertisements ORDER BY priority DESC, created_at DESC`).catch(() => ({ rows: [] }))
    ]);

    const pick = (r) => safeInt(r.rows[0]?.c || r.rows[0]?.['COUNT(*)'] || 0);

    res.render('super_admin_dashboard', {
      title: 'Super Admin Control Center — librika.in',
      og_title: 'Super Admin Control Center — librika.in',
      stats: {
        users:      pick(usersR),
        schools:    pick(schoolsR),
        books:      pick(booksR),
        active:     pick(txActiveR),
        overdue:    pick(txOverdueR),
        fines:      parseFloat(revenueR.rows[0]?.s || 0),
        content:    pick(dcR),
        ads:        (adsR.rows || []).filter(a => a.computed_status === 'active').length
      },
      advertisements: adsR.rows || [],
      // legacy compat
      usersCount:   pick(usersR),
      schoolsCount: pick(schoolsR),
      totalRevenue: parseFloat(revenueR.rows[0]?.s || 0)
    });
  } catch (err) {
    console.error('[SA Dashboard]', err);
    res.status(500).send('Super Admin Dashboard Error: ' + err.message);
  }
});

// ─────────────────────────────────────────────
//  ANALYTICS API
// ─────────────────────────────────────────────
router.get('/analytics', async (req, res) => {
  try {
    const [usersR, schoolsR, booksR, txR, overdueR, dcR, adsR, roleR, logsR] = await Promise.all([
      db.query('SELECT COUNT(*) as c FROM users').catch(() => ({ rows: [{ c: 0 }] })),
      db.query('SELECT COUNT(*) as c FROM schools').catch(() => ({ rows: [{ c: 0 }] })),
      db.query('SELECT COUNT(*) as c FROM books').catch(() => ({ rows: [{ c: 0 }] })),
      db.query("SELECT COUNT(*) as c FROM transactions WHERE status='issued'").catch(() => ({ rows: [{ c: 0 }] })),
      db.query("SELECT COUNT(*) as c FROM transactions WHERE status='issued' AND due_date < NOW()").catch(() => ({ rows: [{ c: 0 }] })),
      db.query('SELECT COUNT(*) as c FROM digital_content').catch(() => ({ rows: [{ c: 0 }] })),
      db.query("SELECT COUNT(*) as c FROM advertisements WHERE status='active'").catch(() => ({ rows: [{ c: 0 }] })),
      db.query('SELECT role, COUNT(*) as c FROM users GROUP BY role').catch(() => ({ rows: [] })),
      db.query("SELECT COUNT(*) as c FROM logs WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)").catch(() => ({ rows: [{ c: 0 }] }))
    ]);
    const pick = r => safeInt(r.rows[0]?.c || r.rows[0]?.['COUNT(*)'] || 0);
    res.json({
      success: true,
      users: pick(usersR),
      schools: pick(schoolsR),
      books: pick(booksR),
      active_borrows: pick(txR),
      overdue: pick(overdueR),
      digital_content: pick(dcR),
      active_ads: pick(adsR),
      by_role: (roleR.rows || []).reduce((a, r) => { a[r.role] = safeInt(r.c || r['COUNT(*)']); return a; }, {}),
      recent_logs: pick(logsR)
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────
//  SCHOOL MANAGEMENT
// ─────────────────────────────────────────────
router.get('/schools', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT s.*,
        (SELECT COUNT(*) FROM users u WHERE u.school_code = s.school_code AND (u.deleted_at IS NULL OR u.status != 'deleted')) as user_count,
        (SELECT COUNT(*) FROM books b WHERE b.school_code = s.school_code) as book_count
       FROM schools s ORDER BY s.created_at DESC`
    );

    // Also identify distinct school_codes in users belonging to deleted schools
    const orphanSchoolsRes = await db.query(
      `SELECT u.school_code, COUNT(u.id) as user_count
       FROM users u
       WHERE u.school_code IS NOT NULL 
         AND u.school_code != '' 
         AND u.school_code != 'GLOBAL'
         AND (u.deleted_at IS NULL OR u.status != 'deleted')
         AND u.school_code NOT IN (SELECT school_code FROM schools WHERE school_code IS NOT NULL)
       GROUP BY u.school_code
       ORDER BY user_count DESC`
    ).catch(() => ({ rows: [] }));

    const orphanSchools = (orphanSchoolsRes.rows || []).map(r => ({
      school_code: r.school_code,
      name: `${r.school_code} (Deleted School)`,
      status: 'deleted',
      user_count: parseInt(r.user_count || 0, 10),
      book_count: 0,
      is_deleted_school: true
    }));

    res.json({
      success: true,
      schools: result.rows || [],
      orphanSchools,
      allSchools: [...(result.rows || []), ...orphanSchools]
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/schools/create', async (req, res) => {
  const {
    school_code, name, address, phone, email, librarian_name,
    logo_url, primary_color, secondary_color, school_name_override,
    activePlan, studentLimit, librarianLimit, adminLimit, due_days
  } = req.body;
  if (!school_code || !String(school_code).trim() || !name || !String(name).trim()) {
    return res.status(400).json({ error: 'School Code and School Name are required.' });
  }
  const cleanCode = String(school_code).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!cleanCode) {
    return res.status(400).json({ error: 'School Code must contain letters or numbers.' });
  }
  try {
    const dup = await db.query('SELECT school_code FROM schools WHERE LOWER(school_code) = LOWER($1)', [cleanCode]);
    if (dup.rows && dup.rows.length > 0) {
      return res.status(400).json({ error: `School code '${cleanCode}' already exists.` });
    }
    const normPlan = subscriptionService.normalizePlanId(activePlan || 'freemium').toUpperCase();
    const loc = address || req.body.location || null;
    try {
      await db.query(
        `INSERT INTO schools
          (school_code, name, location, librarian_name,
           max_students, max_books, status, activePlan,
           studentLimit, librarianLimit, adminLimit, due_days, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,'active',$7,$8,$9,$10,$11,CURRENT_TIMESTAMP)`,
        [
          cleanCode, name.trim(), loc,
          librarian_name || '',
          studentLimit || 500, 500,
          normPlan,
          studentLimit || 500, librarianLimit || 2, adminLimit || 2, due_days || 14
        ]
      );
    } catch (colErr) {
      // Minimal fallback for older schemas
      await db.query(
        `INSERT INTO schools (school_code, name, librarian_name, status, created_at)
         VALUES ($1,$2,$3,'active',CURRENT_TIMESTAMP)`,
        [cleanCode, name.trim(), librarian_name || '']
      );
    }
    res.json({ success: true, message: 'School created successfully', school_code: cleanCode });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to create school' });
  }
});

// Legacy route compat
router.post('/add-school', async (req, res) => {
  req.body.school_code = req.body.school_code;
  const { school_code, name, address } = req.body;
  try {
    await db.query('INSERT INTO schools (school_code, name) VALUES ($1,$2)', [school_code, name]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/edit-school/:code', async (req, res) => {
  try {
    const r = await db.query('SELECT * FROM schools WHERE school_code = $1', [req.params.code]);
    res.json(r.rows[0] || {});
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/edit-school/:code', async (req, res) => {
  const { code } = req.params;
  const {
    name, address, phone, email, librarian_name,
    logo_url, primary_color, secondary_color, school_name_override,
    status, activePlan, studentLimit, librarianLimit, adminLimit, due_days, expiryDate
  } = req.body;
  try {
    const normPlan = subscriptionService.normalizePlanId(activePlan || 'freemium').toUpperCase();
    await db.query(
      `UPDATE schools SET
        name=$1, address=$2, phone=$3, email=$4, librarian_name=$5,
        logo_url=$6, primary_color=$7, secondary_color=$8, school_name_override=$9,
        status=$10, activePlan=$11,
        studentLimit=$12, librarianLimit=$13, adminLimit=$14, due_days=$15, expiryDate=$16
       WHERE school_code=$17`,
      [
        name, address || null, phone || null, email || null, librarian_name || '',
        logo_url || null, primary_color || '#6366f1', secondary_color || '#a855f7',
        school_name_override || null,
        status || 'active', normPlan,
        studentLimit || 500, librarianLimit || 2, adminLimit || 2,
        due_days || 14, expiryDate || null, code
      ]
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Dedicated Subscription Management Endpoints
router.post('/api/schools/:code/change-plan', async (req, res) => {
  const { code } = req.params;
  const { planId, status, expiryDate, notes } = req.body;
  try {
    const updatedSub = await subscriptionService.updateSchoolPlan(code, planId, {
      status: status || 'active',
      expiryDate: expiryDate || null,
      notes: notes || 'Plan updated via Super Admin Console',
      updatedBy: req.session.user_id || req.session.super_admin_id || 1
    });
    res.json({ success: true, subscription: updatedSub });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/api/subscriptions/matrix', async (req, res) => {
  try {
    const plans = subscriptionService.getAllPlans();
    const schoolsRes = await db.query('SELECT school_code, name, activePlan, subscriptionStatus, expiryDate, studentLimit, max_books FROM schools ORDER BY name ASC');
    const schools = (schoolsRes.rows || []).map(s => {
      const canonicalPlan = subscriptionService.normalizePlanId(s.activeplan || s.activePlan);
      return {
        ...s,
        canonicalPlan,
        planDef: subscriptionService.PLANS[canonicalPlan]
      };
    });
    res.json({ success: true, plans, schools });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/schools/:code/toggle-status', async (req, res) => {
  const { code } = req.params;
  try {
    const cur = await db.query('SELECT status FROM schools WHERE school_code = $1', [code]);
    const newStatus = (cur.rows[0]?.status === 'active') ? 'suspended' : 'active';
    await db.query('UPDATE schools SET status=$1 WHERE school_code=$2', [newStatus, code]);
    res.json({ success: true, status: newStatus });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/delete-school/:code', async (req, res) => {
  try {
    const code = req.params.code;
    assertCanDeleteSchool(code);
    await db.query('DELETE FROM schools WHERE school_code = $1', [code]);
    res.json({ success: true });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────
// ─────────────────────────────────────────────
//  USER MANAGEMENT (MASTER DIRECTORY, PROFILE, RBAC, BULK, CSV)
// ─────────────────────────────────────────────

// User Directory with Search, Multi-Filter, and Human-Readable Joins
router.get('/users', async (req, res) => {
  const { role, school_code, status, banned, search, page = 1, limit = 50, gender, class: userClass, two_factor } = req.query;
  try {
    await ensureBanColumns();
    let where = '1=1';
    let params = [];
    if (role) { params.push(role); where += ` AND LOWER(u.role) = LOWER($${params.length})`; }
    if (school_code) {
      if (school_code === '__ORPHANED__' || school_code === 'ORPHANED') {
        where += ` AND (u.school_code IS NULL OR u.school_code = '' OR u.school_code NOT IN (SELECT school_code FROM schools WHERE school_code IS NOT NULL))`;
      } else if (school_code === '__NONE__' || school_code === 'INDEPENDENT') {
        where += ` AND (u.school_code IS NULL OR u.school_code = '' OR u.school_code = 'GLOBAL')`;
      } else {
        params.push(school_code);
        where += ` AND LOWER(u.school_code) = LOWER($${params.length})`;
      }
    }
    if (gender) { params.push(gender); where += ` AND u.gender = $${params.length}`; }
    if (userClass) { params.push(userClass); where += ` AND u.class = $${params.length}`; }

    if (two_factor === 'enabled' || two_factor === '1') {
      where += ` AND (u.two_factor_enabled = 1 OR u.two_factor_enabled = '1')`;
    } else if (two_factor === 'disabled' || two_factor === '0') {
      where += ` AND (u.two_factor_enabled = 0 OR u.two_factor_enabled = '0' OR u.two_factor_enabled IS NULL)`;
    }

    if (status === 'deleted') {
      where += ` AND u.deleted_at IS NOT NULL`;
    } else if (status === 'suspended' || banned === 'true') {
      where += ` AND (u.is_banned = '1' OR u.is_banned = 1 OR u.status = 'suspended') AND u.deleted_at IS NULL`;
    } else if (status === 'active' || banned === 'false') {
      where += ` AND (u.is_banned = '0' OR u.is_banned = 0 OR u.status = 'active' OR u.status IS NULL) AND u.deleted_at IS NULL`;
    } else {
      where += ` AND u.deleted_at IS NULL`;
    }

    if (search && search.trim()) {
      const cleanSearch = `%${search.trim()}%`;
      params.push(cleanSearch);
      const pIdx = params.length;
      where += ` AND (u.name LIKE $${pIdx} OR u.phone LIKE $${pIdx} OR u.email LIKE $${pIdx} OR u.admission_no LIKE $${pIdx} OR u.student_id LIKE $${pIdx} OR u.employee_id LIKE $${pIdx} OR CAST(u.id AS CHAR) LIKE $${pIdx} OR u.role LIKE $${pIdx})`;
    }

    const pageSize = Math.min(100, Math.max(10, safeInt(limit, 50)));
    const offset = (safeInt(page, 1) - 1) * pageSize;
    params.push(pageSize);
    params.push(offset);

    const [result, countR, totalUsersR, activeUsersR, suspendedUsersR, rolesCountR, twoFaCountR] = await Promise.all([
      db.query(
        `SELECT u.id, u.name, u.first_name, u.last_name, u.phone, u.email, u.role, u.school_code,
                u.class, u.section, u.stream, u.is_banned, u.status, u.ban_expires_at, u.ban_reason, u.admission_no, u.student_id,
                u.employee_id, u.dob, u.gender, u.profile_picture, u.avatar_id, u.last_active_at,
                u.last_login_at, u.created_at, u.deleted_at, u.two_factor_enabled,
                u.last_edited_by_user_id, u.last_edited_by_name, u.last_edited_by_role, u.last_edited_at,
                COALESCE(s.name, u.school_code, 'Independent') as school_name,
                COALESCE(r.name, u.role) as role_name
         FROM users u
         LEFT JOIN schools s ON u.school_code = s.school_code COLLATE utf8mb4_unicode_ci
         LEFT JOIN roles r ON LOWER(u.role) = LOWER(r.slug) COLLATE utf8mb4_unicode_ci
         WHERE ${where}
         ORDER BY u.id DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      ),
      db.query(`SELECT COUNT(*) as c FROM users u WHERE ${where}`, params.slice(0, -2)),
      db.query("SELECT COUNT(*) as c FROM users WHERE deleted_at IS NULL").catch(() => ({ rows: [{ c: 0 }] })),
      db.query("SELECT COUNT(*) as c FROM users WHERE (is_banned = '0' OR is_banned = 0 OR status = 'active' OR status IS NULL) AND deleted_at IS NULL").catch(() => ({ rows: [{ c: 0 }] })),
      db.query("SELECT COUNT(*) as c FROM users WHERE (is_banned = '1' OR is_banned = 1 OR status = 'suspended') AND deleted_at IS NULL").catch(() => ({ rows: [{ c: 0 }] })),
      db.query("SELECT COUNT(*) as c FROM roles WHERE status = 'active'").catch(() => ({ rows: [{ c: 0 }] })),
      db.query("SELECT COUNT(*) as c FROM users WHERE (two_factor_enabled = 1 OR two_factor_enabled = '1') AND deleted_at IS NULL").catch(() => ({ rows: [{ c: 0 }] }))
    ]);

    const total = safeInt(countR.rows[0]?.c || countR.rows[0]?.['COUNT(*)'] || 0);

    const users = (result.rows || []).map(u => ({
      ...u,
      school_name: u.school_name || (u.school_code ? `${u.school_code} (Deleted School)` : 'Independent')
    }));

    res.json({
      success: true,
      users,
      total,
      page: safeInt(page, 1),
      limit: pageSize,
      stats: {
        total: safeInt(totalUsersR.rows[0]?.c || totalUsersR.rows[0]?.['COUNT(*)'] || 0),
        active: safeInt(activeUsersR.rows[0]?.c || activeUsersR.rows[0]?.['COUNT(*)'] || 0),
        suspended: safeInt(suspendedUsersR.rows[0]?.c || suspendedUsersR.rows[0]?.['COUNT(*)'] || 0),
        roles: safeInt(rolesCountR.rows[0]?.c || rolesCountR.rows[0]?.['COUNT(*)'] || 0),
        two_factor: safeInt(twoFaCountR.rows[0]?.c || twoFaCountR.rows[0]?.['COUNT(*)'] || 0)
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create User with 10-Digit Mobile Validation & Role Assignment
router.post('/users/create', async (req, res) => {
  const { name, phone, email, role, school_code, password, admission_no, class: cls, section, gender, dob } = req.body;
  if (!name || !phone || !role) {
    return res.status(400).json({ error: 'Name, 10-digit mobile number, and role are required.' });
  }

  const mobileCheck = normalizeIndianMobile(phone);
  if (!mobileCheck.valid) {
    return res.status(400).json({ error: mobileCheck.error });
  }
  const normalizedPhone = mobileCheck.normalized;

  try {
    const existingCheck = await db.query('SELECT id FROM users WHERE phone = $1', [normalizedPhone]);
    if (existingCheck.rows && existingCheck.rows.length > 0) {
      return res.status(400).json({ error: `Mobile number ${normalizedPhone} is already registered.` });
    }
    if (email && email.trim()) {
      const emailCheck = await db.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [email.trim()]);
      if (emailCheck.rows && emailCheck.rows.length > 0) {
        return res.status(400).json({ error: `Email ${email.trim()} is already registered.` });
      }
    }

    const cleanRole = role.toLowerCase().trim();

    if ((cleanRole === 'super_admin' || cleanRole === 'superadmin') && !isSuperAdmin(req.session.role)) {
      return res.status(403).json({ error: 'Security Violation: Only an authorized Super Admin can create a Super Admin account.' });
    }

    const result = await userService.createUser({
      name: name.trim(),
      phone,
      email,
      role: cleanRole,
      school_code: school_code || req.session.school_code || 'DEMO01',
      password: password || 'password123',
      admission_no,
      class: cls,
      section,
      gender,
      dob,
      father_name: req.body.father_name || req.body.parent_name,
      mother_name: req.body.mother_name,
      alt_phone: req.body.alt_phone || req.body.parent_phone,
      parent_email: req.body.parent_email,
      roll_no: req.body.roll_no,
      employee_id: req.body.employee_id || (['teacher', 'librarian', 'staff', 'admin', 'super_admin'].includes(cleanRole) ? (admission_no || ('EMP' + new Date().getFullYear() + Math.floor(1000 + Math.random() * 9000))) : ''),
      department: req.body.department,
      designation: req.body.designation,
      username: (req.body.username && req.body.username.trim()) || name.trim()
    }, {
      user_id: req.session.user_id,
      school_code: school_code || req.session.school_code || 'GLOBAL',
      role: req.session.role,
      module: 'super_admin'
    });

    const newUserId = result.user.id;

    if (newUserId) {
      await assignUserRole(newUserId, cleanRole, {
        school_code: school_code || 'GLOBAL',
        assigned_by: req.session.user_id,
        assigned_by_name: req.session.name || 'Super Admin',
        assigned_by_role: req.session.role || 'super_admin'
      }).catch(err => console.warn('assignUserRole note:', err.message));

      await db.query(`
        UPDATE users SET 
          last_edited_by_user_id = $1, 
          last_edited_by_name = $2, 
          last_edited_by_role = $3, 
          last_edited_at = CURRENT_TIMESTAMP 
        WHERE id = $4
      `, [
        req.session.user_id || null,
        req.session.name || 'Super Admin',
        req.session.role || 'super_admin',
        newUserId
      ]).catch(() => {});

      if (cleanRole === 'student') {
        const studentId = `VBPS${String(newUserId).padStart(5, '0')}`;
        await db.query('UPDATE users SET student_id = $1 WHERE id = $2', [studentId, newUserId]).catch(() => {});
      }
    }

    await logActivity(req, {
      userId: req.session.user_id,
      action: `Created new user '${name.trim()}' (${cleanRole}) with mobile '${normalizedPhone}'`,
      module: 'users',
      schoolCode: school_code || 'GLOBAL'
    }).catch(() => {});

    res.json({ success: true, message: 'User created successfully', id: newUserId });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// View Complete User Profile
router.get('/users/:id/profile', async (req, res) => {
  const { id } = req.params;
  try {
    const userRes = await db.query(`
      SELECT u.*, 
             COALESCE(s.name, u.school_code, 'Independent') as school_name,
             COALESCE(r.name, u.role) as role_name
      FROM users u
      LEFT JOIN schools s ON LOWER(u.school_code) = LOWER(s.school_code)
      LEFT JOIN roles r ON LOWER(u.role) = LOWER(r.slug)
      WHERE u.id = $1
    `, [id]);

    if (!userRes.rows || userRes.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    const user = userRes.rows[0];

    // Assigned roles
    const rolesRes = await db.query(`
      SELECT r.id, r.name, r.slug, ur.portfolio_type, ur.school_code, ur.assigned_at
      FROM user_roles ur
      JOIN roles r ON ur.role_id = r.id
      WHERE ur.user_id = $1
    `, [id]).catch(() => ({ rows: [] }));

    // Recent login history
    const loginsRes = await db.query(`
      SELECT * FROM login_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT 10
    `, [id]).catch(() => ({ rows: [] }));

    // Activity timeline (audit logs + circulation + quizzes)
    const timelineRes = await db.query(`
      SELECT 'audit' as source, action as title, description as detail, created_at
      FROM audit_logs WHERE user_id = $1
      UNION ALL
      SELECT 'circulation' as source, CONCAT('Issued book: ', b.title) as title, t.status as detail, t.issue_date as created_at
      FROM transactions t
      JOIN books b ON t.book_id = b.id
      WHERE t.user_id = $1
      ORDER BY created_at DESC LIMIT 15
    `, [id]).catch(() => ({ rows: [] }));

    res.json({
      success: true,
      profile: {
        id: user.id,
        name: user.name,
        first_name: user.first_name || '',
        last_name: user.last_name || '',
        email: user.email || '',
        phone: user.phone || '',
        alt_phone: user.alt_phone || '',
        gender: user.gender || '',
        dob: user.dob || '',
        address: user.address || '',
        city: user.city || '',
        state: user.state || '',
        country: user.country || 'India',
        pincode: user.pincode || '',
        profile_picture: user.profile_picture || '',
        avatar_id: user.avatar_id || 'avatar_01',
        school_code: user.school_code || '',
        school_name: user.school_name || 'Independent',
        class: user.class || '',
        section: user.section || '',
        stream: user.stream || '',
        academic_year: user.academic_year || '',
        student_id: user.student_id || (user.admission_no ? `VBPS${user.admission_no}` : `VBPS${user.id}`),
        employee_id: user.employee_id || '',
        department: user.department || '',
        designation: user.designation || '',
        admission_no: user.admission_no || '',
        father_name: user.father_name || '',
        mother_name: user.mother_name || '',
        roll_no: user.roll_no || '',
        username: user.username || user.admission_no || user.phone || `user_${user.id}`,
        joining_date: user.joining_date || '',
        role: user.role,
        role_name: user.role_name,
        status: user.status || (user.is_banned === '1' ? 'suspended' : 'active'),
        is_banned: user.is_banned === '1' || user.is_banned === 1,
        email_verified: !!user.email_verified,
        phone_verified: !!user.phone_verified,
        created_at: user.created_at,
        last_login_at: user.last_login_at,
        last_active_at: user.last_active_at,
        interests: user.interests || '',
        communication_preferences: user.communication_preferences || '',
        parent_email: (() => {
          try {
            const p = user.communication_preferences ? JSON.parse(user.communication_preferences) : {};
            return (p && p.parent_email) ? p.parent_email : '';
          } catch (_) { return ''; }
        })(),
        roles: rolesRes.rows || [],
        effective_permissions: await getUserEffectivePermissions(user.id, user.role).catch(() => []),
        logins: loginsRes.rows || [],
        timeline: timelineRes.rows || []
      },
      effective_permissions: await getUserEffectivePermissions(user.id, user.role).catch(() => []),
      can_assign_super_admin: isSuperAdmin(req.session.role),
      available_roles: await getAllRoles().then(roles => {
        const coreRoles = roles.filter(r => !['teacher', 'parent'].includes(String(r.slug || '').toLowerCase()));
        if (!isSuperAdmin(req.session.role)) {
          return coreRoles.filter(r => r.slug !== 'super_admin' && r.slug !== 'superadmin');
        }
        return coreRoles;
      }).catch(() => [])
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update User Profile with Atomic Transaction, Super Admin Guard & Audit Logging
router.post('/users/:id/profile', async (req, res) => {
  const { id } = req.params;
  const {
    name, first_name, last_name, phone, email, gender, dob, alt_phone,
    address, city, state, country, pincode, class: cls, section, stream,
    admission_no, student_id, employee_id, department, designation,
    academic_year, school_code, role, status, interests, communication_preferences,
    avatar_id, profile_picture, father_name, mother_name, parent_name, parent_phone, parent_email, roll_no, joining_date, username
  } = req.body;

  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Display Name is required.' });
  }

  try {
    // 1. Fetch current target user from database
    const curUserRes = await db.query('SELECT * FROM users WHERE id = $1', [id]);
    if (!curUserRes.rows || curUserRes.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    const curUser = curUserRes.rows[0];

    // 2. Validate and normalize mobile number (only validate format if changed; allow role/profile updates even if legacy user has no phone)
    let cleanPhone = String(curUser.phone || '').trim();
    if (phone && phone.trim() !== '' && phone.trim() !== cleanPhone) {
      const mobileCheck = normalizeIndianMobile(phone);
      if (!mobileCheck.valid) {
        return res.status(400).json({ error: mobileCheck.error });
      }
      cleanPhone = mobileCheck.normalized;

      // Check collision with another user
      const phoneCheck = await db.query('SELECT id, name FROM users WHERE phone = $1 AND id != $2', [cleanPhone, id]);
      if (phoneCheck.rows && phoneCheck.rows.length > 0) {
        return res.status(400).json({ error: `Mobile number ${cleanPhone} is already registered to user #${phoneCheck.rows[0].id} (${phoneCheck.rows[0].name}).` });
      }
    }

    // 3. Security Rule: Only an authorized Super Admin can assign the super_admin role
    const cleanRole = (role || curUser.role || 'student').toLowerCase().trim();
    if ((cleanRole === 'super_admin' || cleanRole === 'superadmin') && !isSuperAdmin(req.session.role)) {
      return res.status(403).json({ error: 'Security Violation: Only an authorized Super Admin can assign the Super Admin role.' });
    }

    // 4. Protect the final active Super Admin from role downgrade
    if (curUser.role === 'super_admin' && cleanRole !== 'super_admin') {
      const saCountRes = await db.query("SELECT COUNT(*) as c FROM users WHERE role = 'super_admin' AND (deleted_at IS NULL)");
      const saCount = parseInt(saCountRes.rows[0]?.c || 1, 10);
      if (saCount <= 1) {
        return res.status(400).json({ error: 'Safety Violation: Cannot change role of the sole remaining Super Admin in the system.' });
      }
    }

    // 5. ATOMIC PROFILE + ROLE UPDATE (with safe column fallback across SQLite/MariaDB)
    try {
      const targetSchool = school_code !== undefined ? (school_code ? school_code.trim() : null) : curUser.school_code;

      await db.query(`
        UPDATE users SET
          name = $1, first_name = $2, last_name = $3, phone = $4, email = $5,
          gender = $6, dob = $7, alt_phone = $8, address = $9, city = $10,
          state = $11, country = $12, pincode = $13, class = $14, section = $15,
          stream = $16, admission_no = $17, student_id = $18, employee_id = $19,
          department = $20, designation = $21, academic_year = $22, school_code = $23,
          role = $24, status = $25, interests = $26, communication_preferences = $27,
          avatar_id = $28, profile_picture = $29, father_name = $30, mother_name = $31,
          roll_no = $32, joining_date = $33, username = COALESCE($34, username),
          last_edited_by_user_id = $35, last_edited_by_name = $36, last_edited_by_role = $37,
          last_edited_at = CURRENT_TIMESTAMP
        WHERE id = $38
      `, [
        name.trim(), first_name || null, last_name || null, cleanPhone || null, email ? email.trim() : null,
        gender || null, dob || null, (alt_phone || parent_phone) || null, address || null, city || null,
        state || null, country || 'India', pincode || null, cls || null, section || null,
        stream || null, admission_no || null, student_id || null, employee_id || null,
        department || null, designation || null, academic_year || null, targetSchool,
        cleanRole, status || curUser.status || 'active', interests ? String(interests) : null,
        (() => {
          let prefsObj = {};
          try {
            const rawPrefs = communication_preferences !== undefined ? communication_preferences : curUser.communication_preferences;
            if (rawPrefs) prefsObj = typeof rawPrefs === 'string' ? JSON.parse(rawPrefs) : rawPrefs;
          } catch (_) { prefsObj = {}; }
          if (!prefsObj || typeof prefsObj !== 'object') prefsObj = {};
          if (parent_email !== undefined) {
            if (parent_email && String(parent_email).trim()) prefsObj.parent_email = String(parent_email).trim();
            else delete prefsObj.parent_email;
          }
          return Object.keys(prefsObj).length > 0 ? JSON.stringify(prefsObj) : (communication_preferences ? String(communication_preferences) : null);
        })(),
        avatar_id || curUser.avatar_id || 'avatar_01', profile_picture || curUser.profile_picture || null,
        (father_name || parent_name) || null, mother_name || null, roll_no || null, joining_date || null,
        username ? username.trim() : null,
        req.session.user_id || null, req.session.name || 'Super Admin', req.session.role || 'super_admin',
        id
      ]).catch(async () => {
        await db.query(
          `UPDATE users SET name = $1, phone = $2, email = $3, school_code = $4, role = $5, status = $6 WHERE id = $7`,
          [name.trim(), cleanPhone || null, email ? email.trim() : null, targetSchool, cleanRole, status || curUser.status || 'active', id]
        );
      });

      // Synchronize student_profiles or staff_profiles extension tables
      if (cleanRole === 'student') {
        await db.query(`
          INSERT OR REPLACE INTO student_profiles (
            user_id, student_id, admission_no, roll_no, class_name, section,
            academic_year, father_name, mother_name, dob, digital_pass_token
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        `, [
          String(id), student_id || `STD-${id}`, admission_no || null, roll_no || null,
          cls || null, section || null, academic_year || '2026-2027',
          father_name || null, mother_name || null, dob || null, `LIBPASS-${id}`
        ]).catch(() => {});
      } else if (['teacher', 'librarian', 'staff', 'admin'].includes(cleanRole)) {
        await db.query(`
          INSERT OR REPLACE INTO staff_profiles (
            user_id, employee_id, department, designation, joining_date
          ) VALUES ($1, $2, $3, $4, $5)
        `, [
          String(id), employee_id || null, department || null, designation || null, joining_date || null
        ]).catch(() => {});
      }

      // Synchronize user_roles table
      await assignUserRole(id, cleanRole, {
        school_code: targetSchool || 'GLOBAL',
        assigned_by: req.session.user_id || req.session.userId || req.session.id,
        assigned_by_name: req.session.name || 'Super Admin',
        assigned_by_role: req.session.role || 'super_admin'
      });

      // Invalidate / refresh active session for currently logged-in user
      if (req.session && req.session.user_id == id) {
        req.session.role = cleanRole;
        if (targetSchool) req.session.school_code = targetSchool;
        req.session.name = name.trim();
        if (avatar_id) req.session.avatar_id = avatar_id;
        if (profile_picture) req.session.profile_picture = profile_picture;
      }

      // Record detailed audit log
      const roleChanged = curUser.role !== cleanRole;
      await logActivity(req, {
        userId: req.session.user_id,
        action: roleChanged 
          ? `Role changed for User #${id} (${name.trim()}): '${curUser.role}' ➔ '${cleanRole}'` 
          : `Profile updated for User #${id} (${name.trim()})`,
        module: 'users',
        schoolCode: targetSchool || 'GLOBAL',
        details: {
          actor_id: req.session.user_id,
          actor_role: req.session.role,
          target_user_id: id,
          target_user_name: name.trim(),
          previous_role: curUser.role,
          new_role: cleanRole,
          role_changed: roleChanged,
          previous_school: curUser.school_code,
          new_school: targetSchool,
          previous_phone: curUser.phone,
          new_phone: cleanPhone,
          status: status || curUser.status || 'active',
          timestamp: new Date().toISOString()
        }
      }).catch(err => console.warn('Audit logger note:', err.message));

      res.json({
        success: true,
        message: 'Profile updated successfully',
        user: {
          id,
          name: name.trim(),
          role: cleanRole,
          school_code: targetSchool,
          phone: cleanPhone
        }
      });
    } catch (innerErr) {
      throw innerErr;
    }
  } catch (err) {
    console.error('Error saving user profile:', err);
    res.status(500).json({ error: err.message || 'Failed to update user profile' });
  }
});

// Update User Avatar Selection (Toon / Predefined)
router.post('/users/:id/avatar', async (req, res) => {
  const { id } = req.params;
  const { avatar_id, profile_picture } = req.body;
  try {
    await db.query(
      'UPDATE users SET avatar_id = $1, profile_picture = $2 WHERE id = $3',
      [avatar_id || 'avatar_01', profile_picture || null, id]
    );
    res.json({ success: true, message: 'Avatar updated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Upload User Profile Picture
router.post('/users/:id/upload-picture', avatarUpload.single('picture'), async (req, res) => {
  const { id } = req.params;
  if (!req.file) return res.status(400).json({ error: 'No image file uploaded' });
  try {
    const pictureUrl = `/static/uploads/avatars/${req.file.filename}`;
    await db.query('UPDATE users SET profile_picture = $1 WHERE id = $2', [pictureUrl, id]);
    res.json({ success: true, profile_picture: pictureUrl });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// User Status Management (Active, Suspend, Soft Delete, Restore)
router.post('/users/:id/status', async (req, res) => {
  const { id } = req.params;
  const { action, reason } = req.body; // action: 'enable', 'disable', 'delete', 'restore'

  try {
    const curUserRes = await db.query('SELECT role, name FROM users WHERE id = $1', [id]);
    if (!curUserRes.rows || curUserRes.rows.length === 0) return res.status(404).json({ error: 'User not found' });
    const user = curUserRes.rows[0];

    // Safeguard final Super Admin
    if (user.role === 'super_admin' && (action === 'disable' || action === 'delete')) {
      const saCountRes = await db.query("SELECT COUNT(*) as c FROM users WHERE role = 'super_admin' AND (deleted_at IS NULL)");
      const saCount = parseInt(saCountRes.rows[0]?.c || 1, 10);
      if (saCount <= 1) {
        return res.status(400).json({ error: 'Safety Violation: Cannot suspend or delete the sole remaining Super Admin.' });
      }
    }

    if (action === 'disable' || action === 'suspend') {
      await ensureBanColumns();
      const banType = req.body.ban_type || 'permanent';
      const expiresAt = computeBanExpiry({
        ban_type: banType,
        duration_value: req.body.duration_value,
        duration_unit: req.body.duration_unit
      });
      await db.query(
        "UPDATE users SET is_banned = '1', status = 'suspended', ban_expires_at = $1, ban_reason = $2, session_token = NULL WHERE id = $3",
        [expiresAt, reason || null, id]
      );
    } else if (action === 'enable' || action === 'activate') {
      await ensureBanColumns();
      await db.query("UPDATE users SET is_banned = '0', status = 'active', ban_expires_at = NULL, ban_reason = NULL WHERE id = $1", [id]);
    } else if (action === 'delete') {
      await db.query("UPDATE users SET status = 'deleted', deleted_at = NOW() WHERE id = $1", [id]).catch(async () => {
        await db.query("UPDATE users SET status = 'deleted', deleted_at = CURRENT_TIMESTAMP WHERE id = $1", [id]);
      });
    } else if (action === 'restore') {
      await db.query("UPDATE users SET status = 'active', is_banned = '0', deleted_at = NULL WHERE id = $1", [id]);
    } else {
      return res.status(400).json({ error: 'Invalid status action.' });
    }

    await logActivity(req, {
      userId: req.session.user_id,
      action: `User #${id} (${user.name}) status changed to '${action}'. ${reason ? 'Reason: ' + reason : ''}`,
      module: 'users'
    }).catch(() => {});

    res.json({ success: true, message: `User status changed to ${action}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Soft Delete User
router.post('/users/:id/delete', async (req, res) => {
  const { id } = req.params;
  try {
    const curUserRes = await db.query('SELECT id, role, name, email, phone, school_code, is_demo FROM users WHERE id = $1', [id]);
    const user = curUserRes.rows[0];
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    assertCanDeleteUser(user);
    if (user && user.role === 'super_admin') {
      const saCountRes = await db.query("SELECT COUNT(*) as c FROM users WHERE role = 'super_admin' AND deleted_at IS NULL");
      const saCount = parseInt(saCountRes.rows[0]?.c || 1, 10);
      if (saCount <= 1) {
        return res.status(400).json({ error: 'Safety Violation: Cannot delete the sole remaining Super Admin.' });
      }
    }
    await db.query("UPDATE users SET status = 'deleted', deleted_at = NOW() WHERE id = $1", [id]).catch(async () => {
      await db.query("UPDATE users SET status = 'deleted', deleted_at = CURRENT_TIMESTAMP WHERE id = $1", [id]);
    });

    await logActivity(req, {
      userId: req.session.user_id,
      action: `Soft-deleted user #${id} (${user?.name || 'User'})`,
      module: 'users'
    }).catch(() => {});

    res.json({ success: true, message: 'User soft-deleted successfully' });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

// Restore User
router.post('/users/:id/restore', async (req, res) => {
  const { id } = req.params;
  try {
    await db.query("UPDATE users SET status = 'active', is_banned = '0', deleted_at = NULL WHERE id = $1", [id]);
    res.json({ success: true, message: 'User restored successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Reset Password
router.post('/users/:id/reset-password', async (req, res) => {
  const { id } = req.params;
  const newPass = req.body.new_password || ('Temp@' + Math.random().toString(36).slice(2, 8).toUpperCase());
  try {
    const hashed = await bcrypt.hash(newPass, 10);
    await db.query('UPDATE users SET password = $1, session_token = NULL, last_password_change = NOW() WHERE id = $2', [hashed, id]).catch(async () => {
      await db.query('UPDATE users SET password = $1, session_token = NULL WHERE id = $2', [hashed, id]);
    });

    await logActivity(req, {
      userId: req.session.user_id,
      action: `Password reset performed for user #${id}`,
      module: 'users'
    }).catch(() => {});

    res.json({ success: true, new_password: newPass });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Force Logout
router.post('/users/:id/force-logout', async (req, res) => {
  try {
    await db.query('UPDATE users SET session_token = NULL WHERE id = $1', [req.params.id]);
    res.json({ success: true, message: 'User session terminated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Timed or Permanent Ban User
router.post('/users/:id/ban', async (req, res) => {
  const { id } = req.params;
  const { ban_type = 'permanent', duration_value = 0, duration_unit = 'hours', reason = '' } = req.body || {};
  try {
    await ensureBanColumns();
    const curUserRes = await db.query('SELECT id, role, name FROM users WHERE id = $1', [id]);
    if (!curUserRes.rows || curUserRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }
    const user = curUserRes.rows[0];
    if (user.role === 'super_admin') {
      const saCountRes = await db.query("SELECT COUNT(*) as c FROM users WHERE role = 'super_admin' AND deleted_at IS NULL");
      const saCount = parseInt(saCountRes.rows[0]?.c || 1, 10);
      if (saCount <= 1) {
        return res.status(400).json({ success: false, error: 'Safety Violation: Cannot ban the sole remaining Super Admin.' });
      }
    }

    const isPerm = String(ban_type).toLowerCase() === 'permanent' || String(duration_unit).toLowerCase() === 'permanent' || !parseFloat(duration_value);
    const expiresAt = isPerm ? null : computeBanExpiry({ ban_type: 'temporary', duration_value, duration_unit });
    const cleanReason = String(reason || '').trim() || (isPerm ? 'Permanently banned by Super Admin' : `Temporarily banned for ${duration_value} ${duration_unit}`);

    await db.query(
      "UPDATE users SET is_banned = '1', status = 'suspended', ban_expires_at = $1, ban_reason = $2, session_token = NULL WHERE id = $3",
      [expiresAt, cleanReason, id]
    );

    await logActivity(req, {
      userId: req.session?.user_id,
      action: `${isPerm ? 'Permanently banned' : `Temporarily banned (${duration_value} ${duration_unit})`} user #${id} (${user.name}). Reason: ${cleanReason}`,
      module: 'users'
    }).catch(() => {});

    res.json({
      success: true,
      is_banned: true,
      is_permanent: isPerm,
      ban_expires_at: expiresAt,
      ban_reason: cleanReason,
      message: isPerm ? `${user.name} has been permanently banned.` : `${user.name} has been banned for ${duration_value} ${duration_unit}.`
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Unban User Anytime
router.post('/users/:id/unban', async (req, res) => {
  const { id } = req.params;
  try {
    await ensureBanColumns();
    const curUserRes = await db.query('SELECT id, name FROM users WHERE id = $1', [id]);
    if (!curUserRes.rows || curUserRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }
    const user = curUserRes.rows[0];
    await db.query(
      "UPDATE users SET is_banned = '0', status = 'active', ban_expires_at = NULL, ban_reason = NULL WHERE id = $1",
      [id]
    );
    await logActivity(req, {
      userId: req.session?.user_id,
      action: `Unbanned user #${id} (${user.name})`,
      module: 'users'
    }).catch(() => {});
    res.json({ success: true, is_banned: false, status: 'active', message: `${user.name} has been unbanned.` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Toggle Ban (Legacy compatibility)
router.post('/users/:id/toggle-ban', async (req, res) => {
  const { id } = req.params;
  try {
    await ensureBanColumns();
    const cur = await db.query('SELECT is_banned FROM users WHERE id = $1', [id]);
    const current = cur.rows[0]?.is_banned;
    const newBan = (current === '1' || current === 1 || current === true) ? '0' : '1';
    const newStatus = (newBan === '1') ? 'suspended' : 'active';
    if (newBan === '0') {
      await db.query("UPDATE users SET is_banned = '0', status = 'active', ban_expires_at = NULL, ban_reason = NULL WHERE id = $1", [id]);
    } else {
      await db.query("UPDATE users SET is_banned = '1', status = 'suspended', session_token = NULL WHERE id = $1", [id]);
    }
    res.json({ success: true, is_banned: newBan === '1', status: newStatus });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Change Role (Transaction-Safe with Audit Log & Super Admin Enforcement)
router.post('/users/:id/change-role', async (req, res) => {
  const { role, school_code } = req.body;
  if (!role) return res.status(400).json({ error: 'Role is required' });

  const cleanRole = String(role).toLowerCase().trim();
  if ((cleanRole === 'super_admin' || cleanRole === 'superadmin') && !isSuperAdmin(req.session.role)) {
    return res.status(403).json({ error: 'Security Violation: Only an authorized Super Admin can assign the Super Admin role.' });
  }

  try {
    const curUserRes = await db.query('SELECT role, name, school_code FROM users WHERE id = $1', [req.params.id]);
    const user = curUserRes.rows[0];
    if (!user) return res.status(404).json({ error: 'User not found' });

    if (user.role === 'super_admin' && cleanRole !== 'super_admin') {
      const saCountRes = await db.query("SELECT COUNT(*) as c FROM users WHERE role = 'super_admin' AND deleted_at IS NULL");
      const saCount = parseInt(saCountRes.rows[0]?.c || 1, 10);
      if (saCount <= 1) {
        return res.status(400).json({ error: 'Safety Violation: Cannot change role of the sole Super Admin in the system.' });
      }
    }

    const targetSchoolCode = (school_code !== undefined && school_code !== null) ? school_code : (user?.school_code || 'GLOBAL');

    await assignUserRole(req.params.id, cleanRole, {
      school_code: targetSchoolCode,
      assigned_by: req.session.user_id,
      assigned_by_name: req.session.name || 'Super Admin',
      assigned_by_role: req.session.role || 'super_admin'
    });

    if (school_code) {
      await db.query('UPDATE users SET school_code = $1 WHERE id = $2', [school_code, req.params.id]);
    }

    // If super admin modified their own role or active session
    if (req.session && req.session.user_id == req.params.id) {
      req.session.role = cleanRole;
      if (school_code) req.session.school_code = school_code;
    }

    await logActivity(req, {
      userId: req.session.user_id,
      action: `Changed role of user #${req.params.id} (${user?.name}) from '${user?.role}' to '${cleanRole}'`,
      module: 'users',
      schoolCode: targetSchoolCode,
      details: {
        actor_id: req.session.user_id,
        actor_role: req.session.role,
        target_user_id: req.params.id,
        target_name: user?.name,
        previous_role: user?.role,
        new_role: cleanRole,
        school_code: targetSchoolCode,
        timestamp: new Date().toISOString()
      }
    }).catch(() => {});

    res.json({ success: true, message: `Role changed to ${cleanRole}`, role: cleanRole, school_code: targetSchoolCode });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to change role' });
  }
});

// Transfer School
router.post('/users/:id/transfer-school', async (req, res) => {
  const { school_code } = req.body;
  if (!school_code) return res.status(400).json({ error: 'school_code required' });
  try {
    await db.query('UPDATE users SET school_code = $1 WHERE id = $2', [school_code, req.params.id]);
    await db.query('UPDATE user_roles SET school_code = $1 WHERE user_id = $2', [school_code, req.params.id]).catch(() => {});
    res.json({ success: true, message: `User transferred to school ${school_code}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────
//  BULK USER MANAGEMENT (BATCH OPERATIONS)
// ─────────────────────────────────────────────

// Bulk Assign Role
router.post('/users/bulk-assign-role', async (req, res) => {
  const { user_ids, role } = req.body;
  if (!Array.isArray(user_ids) || user_ids.length === 0 || !role) {
    return res.status(400).json({ error: 'user_ids array and target role are required' });
  }

  try {
    let updatedCount = 0;
    for (const uid of user_ids) {
      await assignUserRole(uid, role, {
        assigned_by: req.session.user_id
      }).catch(() => {});
      updatedCount++;
    }

    await logActivity(req, {
      userId: req.session.user_id,
      action: `Bulk assigned role '${role}' to ${updatedCount} users`,
      module: 'users'
    }).catch(() => {});

    res.json({ success: true, message: `Successfully assigned role '${role}' to ${updatedCount} users` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Bulk Status Change (Enable, Disable, Soft Delete)
router.post('/users/bulk-status', async (req, res) => {
  const { user_ids, action } = req.body; // 'enable', 'disable', 'delete', 'restore'
  if (!Array.isArray(user_ids) || user_ids.length === 0 || !action) {
    return res.status(400).json({ error: 'user_ids and action required' });
  }

  try {
    let affected = 0;
    for (const uid of user_ids) {
      const uRes = await db.query('SELECT id, role, name, email, phone, school_code, is_demo FROM users WHERE id = $1', [uid]);
      const u = uRes.rows[0];
      if (!u) continue;
      // Skip protected demo sandbox personas for any delete action
      if (isDemoUser(u) && (action === 'delete' || action === 'permanent_delete' || action === 'purge')) continue;
      // Skip super admin for disable/delete
      if (u.role === 'super_admin' && (action === 'disable' || action === 'delete' || action === 'permanent_delete' || action === 'purge')) continue;

      if (action === 'disable') {
        await db.query("UPDATE users SET is_banned = '1', status = 'suspended' WHERE id = $1", [uid]);
      } else if (action === 'enable') {
        await db.query("UPDATE users SET is_banned = '0', status = 'active' WHERE id = $1", [uid]);
      } else if (action === 'delete') {
        await db.query("UPDATE users SET status = 'deleted', deleted_at = NOW() WHERE id = $1", [uid]).catch(async () => {
          await db.query("UPDATE users SET status = 'deleted', deleted_at = CURRENT_TIMESTAMP WHERE id = $1", [uid]);
        });
      } else if (action === 'permanent_delete' || action === 'purge') {
        await db.query('DELETE FROM user_roles WHERE user_id = $1', [uid]).catch(() => {});
        await db.query('DELETE FROM notifications WHERE user_id = $1', [uid]).catch(() => {});
        await db.query('DELETE FROM reservations WHERE user_id = $1', [uid]).catch(() => {});
        await db.query('DELETE FROM reading_progress WHERE student_id = $1', [uid]).catch(() => {});
        await db.query('DELETE FROM digital_book_readings WHERE student_id = $1', [uid]).catch(() => {});
        await db.query('DELETE FROM users WHERE id = $1', [uid]);
      } else if (action === 'restore') {
        await db.query("UPDATE users SET status = 'active', is_banned = '0', deleted_at = NULL WHERE id = $1", [uid]);
      }
      affected++;
    }

    await logActivity(req, {
      userId: req.session.user_id,
      action: `Bulk performed '${action}' on ${affected} users`,
      module: 'users'
    }).catch(() => {});

    res.json({ success: true, message: `Bulk action '${action}' applied to ${affected} users.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete All Users By School (or All Orphaned Users from Deleted Schools)
router.post('/users/delete-by-school', async (req, res) => {
  const { school_code, permanent } = req.body;
  if (!school_code) {
    return res.status(400).json({ error: 'school_code is required' });
  }

  try {
    assertCanDeleteSchool(school_code);

    let whereClause = '';
    let params = [];
    if (school_code === '__ORPHANED__' || school_code === 'ORPHANED') {
      whereClause = "(school_code IS NULL OR school_code = '' OR school_code NOT IN (SELECT school_code FROM schools WHERE school_code IS NOT NULL))";
    } else {
      params.push(school_code);
      whereClause = "LOWER(school_code) = LOWER($1)";
    }

    // Safety constraint: Never delete super_admin accounts in bulk school operations
    whereClause += " AND (role IS NULL OR (role != 'super_admin' AND role != 'superadmin'))";

    const fetchUsers = await db.query(`SELECT id, name, email, phone, school_code, is_demo FROM users WHERE ${whereClause}`, params);
    const targetUsers = (fetchUsers.rows || []).filter(u => !isDemoUser(u));
    const count = targetUsers.length;

    if (count === 0) {
      return res.json({ success: true, count: 0, message: 'No users found matching this school filter.' });
    }

    if (permanent) {
      for (const u of targetUsers) {
        await db.query('DELETE FROM user_roles WHERE user_id = $1', [u.id]).catch(() => {});
        await db.query('DELETE FROM notifications WHERE user_id = $1', [u.id]).catch(() => {});
        await db.query('DELETE FROM reservations WHERE user_id = $1', [u.id]).catch(() => {});
        await db.query('DELETE FROM reading_progress WHERE student_id = $1', [u.id]).catch(() => {});
        await db.query('DELETE FROM digital_book_readings WHERE student_id = $1', [u.id]).catch(() => {});
        await db.query('DELETE FROM users WHERE id = $1', [u.id]);
      }

      await logActivity(req, {
        userId: req.session.user_id,
        action: `Permanently purged ${count} users for school filter '${school_code}'`,
        module: 'users'
      }).catch(() => {});

      return res.json({
        success: true,
        count,
        message: `Successfully permanently deleted ${count} user(s) and their associated records.`
      });
    } else {
      await db.query(`UPDATE users SET status = 'deleted', deleted_at = CURRENT_TIMESTAMP WHERE ${whereClause}`, params);

      await logActivity(req, {
        userId: req.session.user_id,
        action: `Soft-deleted ${count} users for school filter '${school_code}'`,
        module: 'users'
      }).catch(() => {});

      return res.json({
        success: true,
        count,
        message: `Successfully soft-deleted ${count} user(s).`
      });
    }
  } catch (err) {
    if (!err.status || err.status >= 500) console.error('delete-by-school error:', err);
    res.status(err.status || 500).json({ error: err.message });
  }
});

// Bulk School Transfer
router.post('/users/bulk-school', async (req, res) => {
  const { user_ids, school_code } = req.body;
  if (!Array.isArray(user_ids) || user_ids.length === 0 || !school_code) {
    return res.status(400).json({ error: 'user_ids and school_code required' });
  }
  try {
    let transferred = 0;
    for (const uid of user_ids) {
      await db.query('UPDATE users SET school_code = $1 WHERE id = $2', [school_code, uid]);
      await db.query('UPDATE user_roles SET school_code = $1 WHERE user_id = $2', [school_code, uid]).catch(() => {});
      transferred++;
    }

    await logActivity(req, {
      userId: req.session.user_id,
      action: `Bulk transferred ${transferred} users to school '${school_code}'`,
      module: 'users'
    }).catch(() => {});

    res.json({ success: true, message: `Transferred ${transferred} users to ${school_code}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────
//  CSV EXPORT & MULTI-STEP IMPORT WIZARD
// ─────────────────────────────────────────────

// Export Users to CSV with Human-Readable Headers (No Internal Codes)
router.get('/users/export-csv', async (req, res) => {
  const { role, school_code, status, user_ids } = req.query;
  try {
    let where = '1=1';
    let params = [];
    if (user_ids) {
      const ids = String(user_ids).split(',').map(id => parseInt(id, 10)).filter(Boolean);
      if (ids.length > 0) {
        where += ` AND u.id IN (${ids.join(',')})`;
      }
    }
    if (role) { params.push(role); where += ` AND LOWER(u.role) = LOWER($${params.length})`; }
    if (school_code) { params.push(school_code); where += ` AND u.school_code = $${params.length}`; }
    if (status === 'deleted') where += ` AND u.deleted_at IS NOT NULL`;
    else where += ` AND u.deleted_at IS NULL`;

    const r = await db.query(`
      SELECT u.id, u.name, u.phone, u.email, COALESCE(r.name, u.role) as role_title,
             COALESCE(s.name, u.school_code, 'Independent') as school_name,
             u.class, u.section, u.admission_no, u.student_id, u.gender, u.dob,
             u.status, u.created_at
      FROM users u
      LEFT JOIN schools s ON u.school_code = s.school_code COLLATE utf8mb4_unicode_ci
      LEFT JOIN roles r ON LOWER(u.role) = LOWER(r.slug) COLLATE utf8mb4_unicode_ci
      WHERE ${where}
      ORDER BY u.id DESC
    `, params);

    const rows = (r.rows || []).map(u => ({
      'User ID': u.id,
      'Full Name': u.name || '',
      'Mobile Number': u.phone || '',
      'Email Address': u.email || '',
      'Role': u.role_title || '',
      'School / Organization': u.school_name || '',
      'Class': u.class || '',
      'Section': u.section || '',
      'Admission No': u.admission_no || '',
      'Student ID': u.student_id || '',
      'Gender': u.gender || '',
      'Date of Birth': u.dob || '',
      'Account Status': u.status || 'Active',
      'Registration Date': u.created_at ? new Date(u.created_at).toISOString().slice(0, 10) : ''
    }));

    const headers = ['User ID', 'Full Name', 'Mobile Number', 'Email Address', 'Role', 'School / Organization', 'Class', 'Section', 'Admission No', 'Student ID', 'Gender', 'Date of Birth', 'Account Status', 'Registration Date'];
    const csvContent = buildCSV(headers, rows);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="librika_users_${Date.now()}.csv"`);
    res.send(csvContent);
  } catch (err) {
    res.status(500).send('Error generating CSV export: ' + err.message);
  }
});

// Step 1 & 2: Parse and Validate CSV for Preview Breakdown
router.post('/users/import-csv-validate', async (req, res) => {
  const { csv_text } = req.body;
  if (!csv_text || !csv_text.trim()) {
    return res.status(400).json({ error: 'CSV data is required.' });
  }

  try {
    const rawRows = await parseCsvText(csv_text);
    if (!rawRows || rawRows.length === 0) {
      return res.status(400).json({ error: 'No data rows found in CSV.' });
    }

    const rolesRes = await getAllRoles();
    const validRoles = new Set(rolesRes.map(r => r.slug.toLowerCase()));
    rolesRes.forEach(r => validRoles.add(r.name.toLowerCase()));

    const existingPhones = new Set();
    const existingEmails = new Set();
    const dbUsers = await db.query('SELECT phone, email FROM users');
    (dbUsers.rows || []).forEach(u => {
      if (u.phone) existingPhones.add(String(u.phone).trim());
      if (u.email) existingEmails.add(String(u.email).toLowerCase().trim());
    });

    const seenPhonesInFile = new Set();
    const seenEmailsInFile = new Set();

    let validRows = [];
    let invalidRows = [];
    let duplicateCount = 0;

    rawRows.forEach((row, index) => {
      const rowNum = index + 2; // accounting for 1-indexed and header
      const name = (row['Full Name'] || row.name || row.Name || '').trim();
      const rawMobile = (row['Mobile Number'] || row.mobile || row.phone || row.Phone || '').trim();
      const email = (row['Email Address'] || row.email || row.Email || '').trim().toLowerCase();
      const roleStr = (row['Role'] || row.role || row.Role || 'Student').trim().toLowerCase();
      const school = (row['School / Organization'] || row.school || row.school_code || '').trim();
      const cls = (row['Class'] || row.class || '').trim();
      const section = (row['Section'] || row.section || '').trim();
      const admNo = (row['Admission No'] || row.admission_no || '').trim();
      const gender = (row['Gender'] || row.gender || '').trim();
      const dob = (row['Date of Birth'] || row.dob || '').trim();

      const errors = [];

      if (!name) errors.push('Full Name is missing.');

      const mobileCheck = normalizeIndianMobile(rawMobile);
      if (!mobileCheck.valid) {
        errors.push(mobileCheck.error);
      } else {
        const cleanMobile = mobileCheck.normalized;
        if (existingPhones.has(cleanMobile)) {
          errors.push(`Mobile ${cleanMobile} already exists in database.`);
          duplicateCount++;
        } else if (seenPhonesInFile.has(cleanMobile)) {
          errors.push(`Duplicate mobile ${cleanMobile} within this CSV.`);
          duplicateCount++;
        } else {
          seenPhonesInFile.add(cleanMobile);
        }
      }

      if (email) {
        if (existingEmails.has(email)) {
          errors.push(`Email ${email} already exists in database.`);
          duplicateCount++;
        } else if (seenEmailsInFile.has(email)) {
          errors.push(`Duplicate email ${email} within this CSV.`);
          duplicateCount++;
        } else {
          seenEmailsInFile.add(email);
        }
      }

      if (errors.length > 0) {
        invalidRows.push({ rowNum, name: name || 'N/A', mobile: rawMobile, email, errors });
      } else {
        validRows.push({
          rowNum,
          name,
          phone: mobileCheck.normalized,
          email,
          role: roleStr,
          school_code: school,
          class: cls,
          section,
          admission_no: admNo,
          gender,
          dob
        });
      }
    });

    res.json({
      success: true,
      summary: {
        totalRows: rawRows.length,
        validCount: validRows.length,
        invalidCount: invalidRows.length,
        duplicateCount
      },
      validRows,
      invalidRows
    });
  } catch (err) {
    res.status(500).json({ error: 'CSV Validation Error: ' + err.message });
  }
});

// Step 3: Confirm and Execute Valid Records Import
router.post('/users/import-csv-confirm', async (req, res) => {
  const { valid_rows } = req.body;
  if (!Array.isArray(valid_rows) || valid_rows.length === 0) {
    return res.status(400).json({ error: 'No validated rows to import.' });
  }

  try {
    const defaultPassword = await bcrypt.hash('password123', 10);
    let importedCount = 0;

    for (const r of valid_rows) {
      const cleanRole = (r.role || 'student').toLowerCase();
      const insRes = await db.query(`
        INSERT INTO users (name, phone, email, role, school_code, password, admission_no, class, section, gender, dob, is_banned, status, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, '0', 'active', NOW())
      `, [
        r.name, r.phone, r.email || null, cleanRole, r.school_code || null,
        defaultPassword, r.admission_no || null, r.class || null, r.section || null,
        r.gender || null, r.dob || null
      ]).catch(async () => {
        return await db.query(`
          INSERT INTO users (name, phone, email, role, school_code, password, admission_no, class, section, gender, dob, is_banned, status)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, '0', 'active')
        `, [
          r.name, r.phone, r.email || null, cleanRole, r.school_code || null,
          defaultPassword, r.admission_no || null, r.class || null, r.section || null,
          r.gender || null, r.dob || null
        ]);
      });

      const newId = (insRes.rows && insRes.rows[0]) ? insRes.rows[0].id : insRes.lastId;
      if (newId) {
        await assignUserRole(newId, cleanRole, {
          school_code: r.school_code || 'GLOBAL',
          assigned_by: req.session.user_id
        }).catch(() => {});

        if (cleanRole === 'student') {
          const studentId = `VBPS${String(newId).padStart(5, '0')}`;
          await db.query('UPDATE users SET student_id = $1 WHERE id = $2', [studentId, newId]).catch(() => {});
        }
      }
      importedCount++;
    }

    await logActivity(req, {
      userId: req.session.user_id,
      action: `Successfully bulk imported ${importedCount} users from CSV`,
      module: 'users'
    }).catch(() => {});

    res.json({ success: true, message: `Successfully imported ${importedCount} users into Librika!` });
  } catch (err) {
    res.status(500).json({ error: 'Import failed: ' + err.message });
  }
});

// ─────────────────────────────────────────────
//  DYNAMIC ROLE BUILDER & PERMISSION APIS
// ─────────────────────────────────────────────

// Get complete permissions catalog grouped by module
router.get('/api/permissions', async (req, res) => {
  try {
    const data = await getAllPermissions();
    res.json({ success: true, permissions: data.list, ...data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get all roles (API & standard endpoint)
router.get(['/api/roles', '/roles'], async (req, res) => {
  try {
    const allRoles = await getAllRoles();
    const roles = allRoles.filter(r => !['teacher', 'parent'].includes(String(r.slug || '').toLowerCase()));
    res.json({ success: true, roles });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get single role with its assigned permissions and assigned users
router.get('/api/roles/:id', async (req, res) => {
  try {
    const role = await getRoleById(req.params.id);
    if (!role) return res.status(404).json({ error: 'Role not found' });

    // Fetch up to 50 assigned users
    const usersRes = await db.query(`
      SELECT u.id, u.name, u.email, u.phone, u.avatar_id, u.profile_picture, u.school_code, u.status,
             COALESCE(s.name, u.school_code, 'Independent') as school_name
      FROM users u
      LEFT JOIN schools s ON u.school_code = s.school_code COLLATE utf8mb4_unicode_ci
      WHERE LOWER(u.role) = LOWER($1) OR u.id IN (SELECT user_id FROM user_roles WHERE role_id = $2)
      ORDER BY u.id DESC
      LIMIT 50
    `, [role.slug, role.id]).catch(() => ({ rows: [] }));

    role.users = usersRes.rows || [];
    res.json({ success: true, role });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Recent administrative activity for user management
router.get('/api/audit/recent-users', async (req, res) => {
  try {
    await ensureSecurityTables();
    const r = await db.query(`
      SELECT l.*, u.name as user_name, u.role as user_role
      FROM logs l
      LEFT JOIN users u ON u.id = l.user_id
      WHERE l.module IN ('users', 'roles', 'security')
      ORDER BY l.id DESC
      LIMIT 6
    `).catch(() => ({ rows: [] }));
    res.json({ success: true, activities: r.rows || [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// AI Role & Screen Architect (Preview & One-Click Create/Update)
router.post('/api/roles/ai-architect', async (req, res) => {
  const prompt = String(req.body?.prompt || '').trim();
  const apply = Boolean(req.body?.apply);
  if (!prompt || prompt.length < 4) {
    return res.status(400).json({ success: false, error: 'Please describe the role and screens you want the AI to create.' });
  }

  try {
    const { callAI } = require('../services/aiService');
    const permsRes = await db.query('SELECT id, module, feature, action, code, name, description FROM permissions ORDER BY module ASC, id ASC');
    const allPerms = permsRes.rows || [];
    const codeToPerm = new Map(allPerms.map(p => [p.code, p]));
    const existingRoles = await getAllRoles();

    function buildFallbackPlan(userText) {
      const lower = userText.toLowerCase();
      const picked = new Set(['dashboard.view']);
      const rules = [
        { re: /\b(ad|ads|advert|promo|banner|marketing|campaign)\b/, codes: ['ads.view', 'ads.create', 'ads.edit', 'ads.toggle', 'ads.analytics'] },
        { re: /\b(book|catalog|catalogue|isbn|inventory|barcode|copies)\b/, codes: ['books.view', 'books.create', 'books.add', 'books.edit', 'books.inventory', 'books.barcode', 'books.copies'] },
        { re: /\b(remove book|delete book)\b/, codes: ['books.delete', 'books.remove'] },
        { re: /\b(ask approval|approval|approve)\b/, codes: ['approvals.books.create', 'approvals.books.delete', 'approvals.slang.add', 'approvals.slang.delete', 'approvals.community.delete'] },
        { re: /\b(issue|return|renew|circulation|fine|desk|borrow)\b/, codes: ['circulation.view', 'circulation.view_tx', 'circulation.issue', 'circulation.return', 'circulation.renew', 'circulation.fines', 'circulation.history'] },
        { re: /\b(acqui|invoice|vendor|purchase)\b/, codes: ['acquisitions.view', 'acquisitions.create', 'acquisitions.receive', 'acquisitions.vendors'] },
        { re: /\b(member|student|user|patron|card)\b/, codes: ['users.view', 'users.create', 'users.edit', 'users.cards'] },
        { re: /\b(digital|ebook|e-book|e-library|pdf|upload)\b/, codes: ['digital.view', 'digital.read', 'digital.upload', 'digital.edit', 'digital.download'] },
        { re: /\b(quiz|exam|test|assessment)\b/, codes: ['quizzes.view', 'quizzes.create', 'quizzes.edit', 'quizzes.results'] },
        { re: /\b(live|studio|class|session|meeting)\b/, codes: ['sessions.view', 'sessions.create', 'sessions.host', 'sessions.manage'] },
        { re: /\b(analytic|report|progress|export|stats)\b/, codes: ['dashboard.analytics', 'reports.view', 'reports.export'] },
        { re: /\b(community|forum|post|comment|slang|moderat|safety|report)\b/, codes: ['community.view', 'community.post', 'community.comment', 'community.moderate', 'community.reports', 'slangs.view', 'slangs.add', 'slangs.delete'] },
        { re: /\b(ticket|support|help)\b/, codes: ['tickets.view', 'tickets.reply', 'tickets.assign', 'tickets.close'] },
        { re: /\b(setting|rule|school)\b/, codes: ['settings.view', 'settings.school', 'settings.edit'] },
        { re: /\b(rfid|tag|scan)\b/, codes: ['rfid.view', 'rfid.write'] }
      ];
      for (const r of rules) {
        if (r.re.test(lower)) {
          r.codes.forEach(c => { if (codeToPerm.has(c)) picked.add(c); });
        }
      }
      if (lower.includes('read only') || lower.includes('view only')) {
        for (const c of Array.from(picked)) {
          if (!c.endsWith('.view') && !c.endsWith('.analytics') && !c.endsWith('.results')) picked.delete(c);
        }
      }
      const nameMatch = userText.match(/(?:create|make|build|add)\s+(?:a|an)?\s*([a-zA-Z0-9 &\-\/]{3,35}?)\s+(?:role|who|with|that|for|$)/i);
      const rawName = nameMatch ? nameMatch[1].trim() : 'Custom AI Role';
      const roleName = rawName.replace(/\b\w/g, ch => ch.toUpperCase()).slice(0, 40);
      return {
        action: 'create_role',
        role_name: roleName,
        role_slug: generateSlug(roleName),
        description: `AI-designed role based on: "${userText.slice(0, 140)}"`,
        permission_codes: Array.from(picked),
        explanation: 'Mapped your request to exact granular permissions and unlocked matching screens.'
      };
    }

    let plan = null;
    try {
      const compactCatalog = allPerms.map(p => `${p.code} (${p.module}: ${p.name})`).join('\n');
      const aiPrompt = `You are the Librika RBAC Role & Screen Architect.
Given the Super Admin's instruction, design a clean role using ONLY permission codes from the catalog below.
Do NOT invent permission codes. Never grant super_admin system settings unless explicitly asked.

Instruction: "${prompt}"

Available Permission Catalog:
${compactCatalog}

Respond ONLY with valid JSON (no markdown fences):
{
  "action": "create_role",
  "role_name": "Short Role Name",
  "role_slug": "snake_case_slug",
  "description": "1-sentence role summary",
  "permission_codes": ["dashboard.view", "..."],
  "explanation": "1-sentence explanation of screens unlocked"
}`;
      const raw = await Promise.race([
        callAI(aiPrompt, { temperature: 0.2, max_tokens: 700 }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('AI timeout')), 8000))
      ]);
      const jsonMatch = String(raw || '').match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed && Array.isArray(parsed.permission_codes)) {
          const validCodes = parsed.permission_codes.filter(c => codeToPerm.has(c));
          if (validCodes.length > 0) {
            plan = {
              action: parsed.action === 'update_role' ? 'update_role' : 'create_role',
              role_name: String(parsed.role_name || 'Custom AI Role').trim().slice(0, 60),
              role_slug: generateSlug(parsed.role_slug || parsed.role_name || 'custom_ai_role'),
              description: String(parsed.description || '').trim().slice(0, 220),
              permission_codes: Array.from(new Set(validCodes)),
              explanation: String(parsed.explanation || 'AI configured role permissions and unlocked matching screens.').trim()
            };
          }
        }
      }
    } catch (aiErr) {
      // Fall back to deterministic mapper silently
    }

    if (!plan) {
      plan = buildFallbackPlan(prompt);
    }

    if (req.body.role_name) plan.role_name = String(req.body.role_name).trim().slice(0, 60);
    if (req.body.role_slug) plan.role_slug = generateSlug(req.body.role_slug);
    if (req.body.description) plan.description = String(req.body.description).trim().slice(0, 220);
    if (Array.isArray(req.body.permission_codes) && req.body.permission_codes.length > 0) {
      plan.permission_codes = req.body.permission_codes.filter(c => codeToPerm.has(c));
    }

    const permissionObjs = plan.permission_codes.map(c => codeToPerm.get(c)).filter(Boolean);
    const permissionIds = permissionObjs.map(p => p.id);

    const screenMap = [
      { name: 'Dashboard', codes: ['dashboard.view'] },
      { name: 'Advertisements', codes: ['ads.view', 'ads.create', 'ads.edit', 'ads.toggle'] },
      { name: 'Catalog', codes: ['books.view', 'books.create', 'books.add', 'books.edit', 'books.delete'] },
      { name: 'Acquisitions', codes: ['acquisitions.view', 'acquisitions.create', 'acquisitions.receive'] },
      { name: 'Members', codes: ['users.view', 'users.create', 'users.edit'] },
      { name: 'Circulation', codes: ['circulation.issue', 'circulation.return', 'circulation.renew', 'circulation.view', 'circulation.view_tx'] },
      { name: 'Student Progress', codes: ['dashboard.analytics', 'reports.view', 'quizzes.results'] },
      { name: 'Requests', codes: ['circulation.view', 'circulation.view_tx'] },
      { name: 'E-Library', codes: ['digital.view', 'digital.upload'] },
      { name: 'Studio & Quizzes', codes: ['sessions.view', 'quizzes.view', 'quizzes.create'] },
      { name: 'Analytics', codes: ['dashboard.analytics', 'reports.view'] },
      { name: 'Support Desk', codes: ['tickets.view'] },
      { name: 'Settings', codes: ['settings.view', 'settings.school', 'settings.edit'] },
      { name: 'Community & Moderation', codes: ['community.view', 'community.moderate', 'community.reports', 'slangs.view'] },
      { name: 'Approval Guardrails', codes: ['approvals.books.create', 'approvals.books.delete', 'approvals.slang.add', 'approvals.slang.delete', 'approvals.community.delete'] }
    ];
    const codeSet = new Set(plan.permission_codes);
    plan.screens = screenMap.filter(s => s.codes.some(c => codeSet.has(c))).map(s => s.name);
    plan.permissions = permissionObjs;
    plan.permission_ids = permissionIds;

    if (!apply) {
      return res.json({ success: true, applied: false, plan });
    }

    const existing = existingRoles.find(r => r.slug === plan.role_slug);
    let savedRole;
    if (existing && existing.slug !== 'super_admin') {
      savedRole = await updateRole(existing.id, {
        name: plan.role_name,
        description: plan.description,
        permission_ids: permissionIds,
        last_edited_by_user_id: req.session.user_id || null,
        last_edited_by_name: req.session.name || 'Super Admin',
        last_edited_by_role: req.session.role || 'super_admin'
      });
    } else {
      savedRole = await createRole({
        name: plan.role_name,
        slug: plan.role_slug,
        description: plan.description,
        permission_ids: permissionIds,
        last_edited_by_user_id: req.session.user_id || null,
        last_edited_by_name: req.session.name || 'Super Admin',
        last_edited_by_role: req.session.role || 'super_admin'
      });
    }

    await logActivity(req, {
      userId: req.session.user_id,
      action: `AI Role Architect created/updated role '${savedRole.name}' (${savedRole.slug}) with ${permissionIds.length} permissions`,
      module: 'roles'
    }).catch(() => {});

    return res.json({ success: true, applied: true, role: savedRole, plan });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Create custom role
router.post('/api/roles/create', async (req, res) => {
  const { name, slug, description, permission_ids, status } = req.body;
  try {
    const role = await createRole({ 
      name, slug, description, permission_ids, status,
      last_edited_by_user_id: req.session.user_id || null,
      last_edited_by_name: req.session.name || 'Super Admin',
      last_edited_by_role: req.session.role || 'super_admin'
    });
    await logActivity(req, {
      userId: req.session.user_id,
      action: `Created new custom role '${role.name}' with ${role.permissions.length} permissions`,
      module: 'roles'
    }).catch(() => {});
    res.json({ success: true, role });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Edit role
router.post('/api/roles/:id/edit', async (req, res) => {
  const { name, description, permission_ids, status } = req.body;
  try {
    const role = await updateRole(req.params.id, { 
      name, description, permission_ids, status,
      last_edited_by_user_id: req.session.user_id || null,
      last_edited_by_name: req.session.name || 'Super Admin',
      last_edited_by_role: req.session.role || 'super_admin'
    });
    await logActivity(req, {
      userId: req.session.user_id,
      action: `Updated role '${role.name}'`,
      module: 'roles'
    }).catch(() => {});
    res.json({ success: true, role });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Clone role
router.post('/api/roles/:id/clone', async (req, res) => {
  const newName = req.body.new_name || req.body.name;
  const newDescription = req.body.new_description || req.body.description;
  const newSlug = req.body.new_slug || req.body.slug;
  try {
    const cloned = await cloneRole(req.params.id, { 
      newName, newDescription, newSlug,
      last_edited_by_user_id: req.session.user_id || null,
      last_edited_by_name: req.session.name || 'Super Admin',
      last_edited_by_role: req.session.role || 'super_admin'
    });
    await logActivity(req, {
      userId: req.session.user_id,
      action: `Cloned role #${req.params.id} into '${cloned.name}'`,
      module: 'roles'
    }).catch(() => {});
    res.json({ success: true, role: cloned, roleId: cloned.id });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Delete role
router.post('/api/roles/:id/delete', async (req, res) => {
  try {
    const result = await deleteRole(req.params.id);
    await logActivity(req, {
      userId: req.session.user_id,
      action: `Deleted custom role #${req.params.id}`,
      module: 'roles'
    }).catch(() => {});
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Toggle role active/inactive
router.post('/api/roles/:id/toggle-status', async (req, res) => {
  try {
    const role = await getRoleById(req.params.id);
    if (!role) return res.status(404).json({ error: 'Role not found' });
    const newStatus = role.status === 'active' ? 'inactive' : 'active';
    const updated = await updateRole(req.params.id, { status: newStatus });
    res.json({ success: true, role: updated });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────
//  BOOK MANAGEMENT
// ─────────────────────────────────────────────
router.get('/books', async (req, res) => {
  const { school_code, search, banned, page = 1, limit = 50 } = req.query;
  try {
    let where = '1=1';
    let params = [];
    if (school_code) { params.push(school_code); where += ` AND school_code = $${params.length}`; }
    if (search) {
      params.push(`%${search}%`);
      where += ` AND (title LIKE $${params.length} OR author LIKE $${params.length} OR isbn LIKE $${params.length} OR barcode_id LIKE $${params.length})`;
    }
    if (banned !== undefined && banned !== '') {
      params.push(banned === 'true' ? '1' : '0');
      where += ` AND is_banned = $${params.length}`;
    }
    const offset = (safeInt(page, 1) - 1) * safeInt(limit, 50);
    params.push(safeInt(limit, 50)); params.push(offset);
    const result = await db.query(
      `SELECT id, title, author, genre, isbn, publisher, barcode_id, school_code,
              total_copies, available_copies, is_banned, shelf_location, category, language, cover_url
       FROM books WHERE ${where} ORDER BY id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    const countParams = params.slice(0, -2);
    const countR = await db.query(`SELECT COUNT(*) as c FROM books WHERE ${where}`, countParams);
    res.json({ success: true, books: result.rows || [], total: safeInt(countR.rows[0]?.c || countR.rows[0]?.['COUNT(*)']) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/books/:id/edit', async (req, res) => {
  const { id } = req.params;
  const { title, author, genre, isbn, publisher, shelf_location, category, language, description, total_copies } = req.body;
  try {
    await db.query(
      `UPDATE books SET title=$1, author=$2, genre=$3, isbn=$4, publisher=$5,
       shelf_location=$6, category=$7, language=$8, description=$9, total_copies=$10 WHERE id=$11`,
      [title, author, genre || null, isbn || null, publisher || null,
       shelf_location || null, category || null, language || null, description || null,
       safeInt(total_copies, 1), id]
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/books/:id/delete', async (req, res) => {
  try {
    const bRes = await db.query('SELECT * FROM books WHERE id = $1', [req.params.id]);
    if (bRes && bRes.rows && bRes.rows[0]) {
      assertCanDeleteBook(bRes.rows[0]);
    }

    const userRole = String(req.session.role || '').toLowerCase();
    if (!userRole.includes('super')) {
      const perms = await getUserEffectivePermissions(req.session.user_id, req.session.role).catch(() => []);
      const permCodes = perms.map(p => p.code || p);
      if (permCodes.includes('approvals.books.delete')) {
        const book = bRes.rows[0] || {};
        const payloadStr = JSON.stringify({ id: req.params.id, title: book.title });
        await db.query(`
          INSERT INTO action_approvals (action_type, target_id, target_title, requester_id, requester_name, requester_role, payload, reason, status)
          VALUES ('delete_book', $1, $2, $3, $4, $5, $6, 'User requested book deletion', 'pending')
        `, [String(req.params.id), book.title || `Book #${req.params.id}`, String(req.session.user_id || 0), req.session.name || 'User', req.session.role || 'user', payloadStr]);
        return res.json({ success: true, pending_approval: true, message: `Request to delete book "${book.title}" submitted to Super Admin for authorization.` });
      }
    }

    await db.query('DELETE FROM books WHERE id=$1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.post('/books/:id/toggle-ban', async (req, res) => {
  const { id } = req.params;
  try {
    const cur = await db.query('SELECT is_banned FROM books WHERE id=$1', [id]);
    const current = cur.rows[0]?.is_banned;
    const newBan = (current === '1' || current === 1) ? '0' : '1';
    await db.query('UPDATE books SET is_banned=$1 WHERE id=$2', [newBan, id]);
    res.json({ success: true, is_banned: newBan === '1' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────
//  TRANSACTIONS
// ─────────────────────────────────────────────
router.get('/transactions', async (req, res) => {
  const { school_code, status, page = 1, limit = 50 } = req.query;
  try {
    let where = '1=1';
    let params = [];
    if (school_code) { params.push(school_code); where += ` AND t.school_code = $${params.length}`; }
    if (status) { params.push(status); where += ` AND t.status = $${params.length}`; }
    const offset = (safeInt(page, 1) - 1) * safeInt(limit, 50);
    params.push(safeInt(limit, 50)); params.push(offset);
    const result = await db.query(
      `SELECT t.*, u.name as user_name, u.phone as user_phone, b.title as book_title, b.author as book_author
       FROM transactions t
       LEFT JOIN users u ON u.id = t.user_id
       LEFT JOIN books b ON b.id = t.book_id
       WHERE ${where} ORDER BY t.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    const countParams = params.slice(0, -2);
    const countR = await db.query(`SELECT COUNT(*) as c FROM transactions t WHERE ${where}`, countParams);
    res.json({ success: true, transactions: result.rows || [], total: safeInt(countR.rows[0]?.c || countR.rows[0]?.['COUNT(*)']) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────
//  DIGITAL CONTENT MODERATION
// ─────────────────────────────────────────────
router.get('/digital-content', async (req, res) => {
  const { status, school_code, page = 1, limit = 50 } = req.query;
  try {
    let where = '1=1';
    let params = [];
    if (status) { params.push(status); where += ` AND dc.status = $${params.length}`; }
    if (school_code) { params.push(school_code); where += ` AND dc.school_code = $${params.length}`; }
    const offset = (safeInt(page, 1) - 1) * safeInt(limit, 50);
    params.push(safeInt(limit, 50)); params.push(offset);
    const result = await db.query(
      `SELECT dc.*, u.name as uploader_name, u.phone as uploader_phone
       FROM digital_content dc
       LEFT JOIN users u ON u.id = dc.student_id
       WHERE ${where} ORDER BY dc.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    const countParams = params.slice(0, -2);
    const countR = await db.query(`SELECT COUNT(*) as c FROM digital_content dc WHERE ${where}`, countParams);
    res.json({ success: true, content: result.rows || [], total: safeInt(countR.rows[0]?.c || countR.rows[0]?.['COUNT(*)']) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/digital-content/:id/approve', async (req, res) => {
  try {
    await db.query("UPDATE digital_content SET status='approved', rejection_reason=NULL WHERE id=$1", [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/digital-content/:id/reject', async (req, res) => {
  const { reason } = req.body;
  try {
    await db.query("UPDATE digital_content SET status='rejected', rejection_reason=$1 WHERE id=$2", [reason || 'Rejected by admin', req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/digital-content/:id/delete', async (req, res) => {
  try {
    await db.query('DELETE FROM digital_content WHERE id=$1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Legacy global-content routes
router.get('/global-content', async (req, res) => {
  try {
    const result = await db.query("SELECT * FROM digital_content WHERE school_code='GLOBAL'");
    res.json({ success: true, content: result.rows || [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
router.post('/global-content/add', async (req, res) => {
  const { title, description, url, type } = req.body;
  try {
    await db.query("INSERT INTO digital_content (title, description, file_url, category, school_code, status) VALUES ($1,$2,$3,$4,'GLOBAL','approved')",
      [title, description || null, url || null, type || 'link']);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
router.post('/global-content/remove/:id', async (req, res) => {
  try {
    await db.query("DELETE FROM digital_content WHERE id=$1 AND school_code='GLOBAL'", [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────
//  NOTIFICATIONS
// ─────────────────────────────────────────────
router.post('/notify', async (req, res) => {
  const { title, message, type = 'info', scope, school_code, user_id, role } = req.body;
  if (!message) return res.status(400).json({ error: 'message required' });
  const io = req.app.get('io');
  const finalTitle = title || 'Librika Notification';

  try {
    let inserted = 0;
    if (scope === 'all') {
      const result = await notificationService.notifyAll({
        io,
        title: finalTitle,
        message,
        type,
        url: '/student',
        priority: 'HIGH'
      });
      inserted = result.recipientsCount || 0;
    } else if (scope === 'school' && school_code) {
      const result = await notificationService.notifySchool({
        io,
        schoolCode: school_code,
        title: finalTitle,
        message,
        type,
        url: '/student'
      });
      inserted = result.recipientsCount || 0;
    } else if (scope === 'role' && role) {
      const result = await notificationService.notifyRole({
        io,
        role,
        title: finalTitle,
        message,
        type,
        url: '/student'
      });
      inserted = result.recipientsCount || 0;
    } else if (scope === 'user' && user_id) {
      const result = await notificationService.notifyUser({
        io,
        userId: user_id,
        schoolCode: school_code || 'GLOBAL',
        title: finalTitle,
        message,
        type,
        url: '/student'
      });
      inserted = result.recipientsCount || 1;
    } else {
      return res.status(400).json({ error: 'Invalid scope' });
    }
    res.json({ success: true, sent_to: inserted });
  } catch (err) {
    console.error('[/super-admin/notify] Error broadcasting:', err);
    res.status(500).json({ error: err.message });
  }
});


// ─────────────────────────────────────────────
//  AUDIT LOGS
// ─────────────────────────────────────────────
router.get('/audit-logs', async (req, res) => { await ensureSecurityTables();
  const { school_code, module, search, page = 1, limit = 50 } = req.query;
  try {
    let where = '1=1';
    let params = [];
    if (school_code) { params.push(school_code); where += ` AND l.school_code = $${params.length}`; }
    if (module) { params.push(module); where += ` AND l.module = $${params.length}`; }
    if (search) {
      params.push(`%${search}%`);
      where += ` AND (l.action LIKE $${params.length} OR l.ip_address LIKE $${params.length})`;
    }
    const offset = (safeInt(page, 1) - 1) * safeInt(limit, 50);
    params.push(safeInt(limit, 50)); params.push(offset);
    const result = await db.query(
      `SELECT l.*, u.name as user_name, u.role as user_role
       FROM logs l
       LEFT JOIN users u ON u.id = l.user_id
       WHERE ${where} ORDER BY l.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    const countParams = params.slice(0, -2);
    const countR = await db.query(`SELECT COUNT(*) as c FROM logs l WHERE ${where}`, countParams);
    res.json({ success: true, logs: result.rows || [], total: safeInt(countR.rows[0]?.c || countR.rows[0]?.['COUNT(*)']) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────
//  SYSTEM SETTINGS
// ─────────────────────────────────────────────
router.get('/settings', async (req, res) => {
  try {
    res.json(await getAllSettings());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/settings', async (req, res) => {
  // Accept both old and new param names
  const key = req.body.setting_key ?? req.body.key;
  const value = req.body.setting_value ?? req.body.value;
  if (!key) return res.status(400).json({ error: 'key required' });
  const ok = await setSetting(key, value);
  try {
    if (key === 'maintenance_mode') {
      const { setMaintenanceCache } = require('../middleware/maintenanceMiddleware');
      setMaintenanceCache(value === 'true' || value === '1' || value === 1 || value === true);
    } else if (key === 'maintenance_message') {
      const { setMaintenanceCache } = require('../middleware/maintenanceMiddleware');
      setMaintenanceCache(null, value);
    } else if (String(key).startsWith('ai_')) {
      const { invalidateAiRuntimeConfigCache } = require('../services/aiService');
      if (typeof invalidateAiRuntimeConfigCache === 'function') invalidateAiRuntimeConfigCache();
    }
  } catch (e) {}
  res.json({ success: ok });
});

router.post('/settings/delete', async (req, res) => {
  const key = req.body.key || req.body.setting_key;
  if (!key) return res.status(400).json({ error: 'Key required' });
  try {
    const sample = await db.query('SELECT * FROM system_settings LIMIT 1');
    const cols = sample.rows?.[0] ? Object.keys(sample.rows[0]) : [];
    const keyCol = cols.includes('setting_key') ? 'setting_key' : (cols.includes('key') ? 'key' : 'setting_key');
    await db.query(`DELETE FROM system_settings WHERE ${keyCol} = $1`, [key]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/settings/test-smtp', async (req, res) => {
  const net = require('net');
  const tls = require('tls');
  const allSettings = await getAllSettings();
  const host = req.body.host || allSettings.smtp_host || 'smtp.gmail.com';
  const port = parseInt(req.body.port || allSettings.smtp_port || '587', 10);
  const isSecure = req.body.secure === 'true' || allSettings.smtp_secure === 'true' || port === 465;

  const start = Date.now();
  let finished = false;

  const timeoutId = setTimeout(() => {
    if (!finished) {
      finished = true;
      res.status(504).json({ success: false, error: `Connection timed out connecting to ${host}:${port}` });
    }
  }, 6000);

  try {
    const connector = isSecure ? tls.connect : net.connect;
    const socket = connector({ host, port, timeout: 5000, rejectUnauthorized: false }, () => {
      if (!finished) {
        finished = true;
        clearTimeout(timeoutId);
        const latency = Date.now() - start;
        socket.destroy();
        res.json({
          success: true,
          latency_ms: latency,
          message: `TCP Handshake to ${host}:${port} verified successfully in ${latency}ms.`
        });
      }
    });

    socket.on('error', (err) => {
      if (!finished) {
        finished = true;
        clearTimeout(timeoutId);
        res.status(502).json({ success: false, error: `Handshake failed connecting to ${host}:${port}: ${err.message}` });
      }
    });
  } catch (err) {
    clearTimeout(timeoutId);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/toggle-maintenance', async (req, res) => {
  try {
    const { enabled } = req.body;
    let newVal;
    if (enabled !== undefined) {
      newVal = (enabled === true || enabled === 'true' || enabled === 1 || enabled === '1') ? 'true' : 'false';
    } else {
      const all = await getAllSettings();
      const current = all.maintenance_mode || 'false';
      newVal = (String(current) === 'true' || String(current) === '1') ? 'false' : 'true';
    }
    await setSetting('maintenance_mode', newVal);
    try {
      const { setMaintenanceCache } = require('../middleware/maintenanceMiddleware');
      if (typeof setMaintenanceCache === 'function') {
        setMaintenanceCache(newVal === 'true');
      }
    } catch (e) {}
    res.json({ success: true, maintenance_mode: newVal });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Maintenance Mode Status & Whitelist Exception Endpoints ──
router.get(['/maintenance/status', '/api/maintenance/status'], async (req, res) => {
  try {
    const { isMaintenanceModeActive, getMaintenanceMessage, getMaintenanceExceptions } = require('../middleware/maintenanceMiddleware');
    const enabled = await isMaintenanceModeActive();
    const message = await getMaintenanceMessage();
    const exceptions = await getMaintenanceExceptions();
    res.json({
      success: true,
      maintenance_mode: enabled,
      maintenance_message: message,
      exceptions
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get(['/maintenance/exceptions', '/api/maintenance/exceptions'], async (req, res) => {
  try {
    const { getMaintenanceExceptions } = require('../middleware/maintenanceMiddleware');
    const exceptions = await getMaintenanceExceptions();
    res.json({
      success: true,
      exceptions
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post(['/maintenance/exceptions/add', '/api/maintenance/exceptions/add'], async (req, res) => {
  try {
    const { user_id, identifier, role, school_code, notes } = req.body || {};
    let resolvedUserId = user_id ? String(user_id).trim() : null;
    let resolvedIdentifier = identifier ? String(identifier).trim() : null;
    let resolvedUserName = req.body.user_name || null;
    let resolvedRole = role ? String(role).trim() : null;
    let resolvedSchool = school_code ? String(school_code).trim() : null;

    // If a user_id or identifier was given, attempt to lookup the user in the database
    if (resolvedUserId || resolvedIdentifier) {
      try {
        const uRes = await db.query(
          `SELECT id, name, email, phone, role, school_code FROM users 
           WHERE id = $1 OR email = $2 OR phone = $2 OR admission_no = $2 LIMIT 1`,
          [resolvedUserId || -1, resolvedIdentifier || (resolvedUserId ? String(resolvedUserId) : '')]
        );
        if (uRes.rows && uRes.rows.length > 0) {
          const u = uRes.rows[0];
          resolvedUserId = String(u.id);
          resolvedUserName = u.name || resolvedUserName;
          resolvedIdentifier = u.email || u.phone || resolvedIdentifier;
          resolvedRole = u.role || resolvedRole;
          resolvedSchool = u.school_code || resolvedSchool;
        }
      } catch (e) {}
    }

    if (!resolvedUserId && !resolvedIdentifier && !resolvedRole) {
      return res.status(400).json({ success: false, error: 'User ID, Email, Phone, or Role identifier is required.' });
    }

    const addedBy = req.session && (req.session.name || req.session.username) ? req.session.name || req.session.username : 'Super Admin';

    // Insert into database
    const insertRes = await db.query(
      `INSERT INTO maintenance_exceptions (user_id, identifier, user_name, role, school_code, added_by, notes, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)`,
      [resolvedUserId, resolvedIdentifier, resolvedUserName, resolvedRole, resolvedSchool, addedBy, notes || '']
    );

    let insertedId = insertRes.lastID || (insertRes.rows && insertRes.rows[0]?.id);
    if (!insertedId) {
      try {
        const lastRow = await db.query('SELECT id FROM maintenance_exceptions ORDER BY id DESC LIMIT 1');
        insertedId = lastRow.rows?.[0]?.id;
      } catch (e) {}
    }

    const exceptionObj = {
      id: insertedId,
      user_id: resolvedUserId,
      identifier: resolvedIdentifier,
      user_name: resolvedUserName,
      role: resolvedRole,
      school_code: resolvedSchool,
      added_by: addedBy,
      notes: notes || '',
      created_at: new Date().toISOString()
    };

    const { addMaintenanceException } = require('../middleware/maintenanceMiddleware');
    if (typeof addMaintenanceException === 'function') {
      addMaintenanceException(exceptionObj);
    }

    await logActivity(req, {
      userId: req.session?.user_id,
      action: `Added maintenance exception: ${resolvedUserName || resolvedIdentifier || resolvedRole}`,
      module: 'maintenance',
      schoolCode: resolvedSchool
    });

    res.json({
      success: true,
      message: 'User successfully added to maintenance exception whitelist.',
      exception: exceptionObj
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post(['/maintenance/exceptions/remove', '/api/maintenance/exceptions/remove'], async (req, res) => {
  try {
    const { id, user_id, identifier } = req.body || {};
    if (!id && !user_id && !identifier) {
      return res.status(400).json({ success: false, error: 'Exception ID, user ID or identifier is required.' });
    }

    if (id) {
      await db.query('DELETE FROM maintenance_exceptions WHERE id = $1', [id]);
    } else if (user_id) {
      await db.query('DELETE FROM maintenance_exceptions WHERE user_id = $1', [user_id]);
    } else if (identifier) {
      await db.query('DELETE FROM maintenance_exceptions WHERE identifier = $1', [identifier]);
    }

    const { removeMaintenanceException } = require('../middleware/maintenanceMiddleware');
    if (typeof removeMaintenanceException === 'function') {
      removeMaintenanceException(id || user_id || identifier);
    }

    await logActivity(req, {
      userId: req.session?.user_id,
      action: `Removed maintenance exception: id=${id || user_id || identifier}`,
      module: 'maintenance'
    });

    res.json({
      success: true,
      message: 'User removed from maintenance exception whitelist.'
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post(['/maintenance/notice', '/api/maintenance/notice'], async (req, res) => {
  try {
    const { message } = req.body || {};
    const cleanMsg = String(message || '').trim();
    await setSetting('maintenance_message', cleanMsg);
    const { setMaintenanceCache } = require('../middleware/maintenanceMiddleware');
    if (typeof setMaintenanceCache === 'function') {
      setMaintenanceCache(null, cleanMsg);
    }
    await logActivity(req, {
      userId: req.session?.user_id,
      action: 'Updated maintenance mode notice message',
      module: 'maintenance'
    });
    res.json({ success: true, message: cleanMsg });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/system-health', async (req, res) => {
  try {
    const dbCheck = await db.query('SELECT 1 as ok').then(() => 'ok').catch(() => 'error');
    const sessionCount = await db.query('SELECT COUNT(*) as c FROM sessions').then(r => safeInt(r.rows[0]?.c || 0)).catch(() => 0);
    const logCount = await db.query('SELECT COUNT(*) as c FROM logs').then(r => safeInt(r.rows[0]?.c || 0)).catch(() => 0);
    res.json({
      success: true,
      db_status: dbCheck,
      uptime_seconds: process.uptime(),
      memory_mb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      sessions: sessionCount,
      total_logs: logCount,
      node_version: process.version,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────
//  MASTER AUTH
// ─────────────────────────────────────────────
router.post('/master-login', async (req, res) => {
  const { user_id } = req.body;
  try {
    const result = await db.query('SELECT * FROM users WHERE id=$1', [user_id]);
    if (!(result.rows || []).length) return res.status(404).json({ error: 'User not found' });
    const user = result.rows[0];

    const origId = req.session.user_id;
    req.session.impersonating_from = origId;
    req.session.impersonator_name = req.session.name;
    req.session.impersonated_role = user.role;
    req.session.impersonated_name = user.name;

    req.session.user_id = user.id;
    req.session.username = user.phone || user.admission_no;
    req.session.name = user.name;
    req.session.role = user.role;
    req.session.school_code = user.school_code;

    // Log impersonation in impersonation_log and activity logs
    await db.query(
      `INSERT INTO impersonation_log (impersonator_id, impersonated_id, started_at, ip_address)
       VALUES ($1, $2, NOW(), $3)`,
      [origId, user.id, req.ip || req.connection?.remoteAddress || 'unknown']
    ).catch(() => {});

    await logActivity(req, {
      userId: origId,
      action: 'IMPERSONATE_USER',
      module: 'master_auth',
      schoolCode: user.school_code || 'GLOBAL',
      details: {
        target_id: user.id,
        target_name: user.name,
        target_role: user.role,
        target_phone: user.phone
      }
    }).catch(() => {});

    res.json({ success: true, redirect: getRoleDashboard(user.role), role: user.role });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/master-auth/history', async (req, res) => {
  try {
    await ensureSecurityTables();
    let rows = [];
    try {
      const r = await db.query(`
        SELECT il.id, il.impersonator_id, il.impersonated_id, il.started_at, il.ended_at, il.ip_address,
               u1.name as impersonator_name,
               u2.name as impersonated_name,
               u2.role as impersonated_role,
               u2.phone as impersonated_phone,
               u2.school_code as impersonated_school
        FROM impersonation_log il
        LEFT JOIN users u1 ON u1.id = il.impersonator_id
        LEFT JOIN users u2 ON u2.id = il.impersonated_id
        ORDER BY il.id DESC LIMIT 20
      `);
      rows = r.rows || [];
    } catch (e) {
      const r = await db.query(`
        SELECT id, user_id as impersonator_id, action, details, ip_address, created_at as started_at
        FROM logs WHERE action LIKE '%impersonat%' OR module = 'master_auth' OR module = 'impersonation'
        ORDER BY id DESC LIMIT 20
      `);
      rows = r.rows || [];
    }
    res.json({ success: true, history: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────
//  AI SEARCH & ENGINE DIAGNOSTICS PING
// ─────────────────────────────────────────────
router.post('/ai/test-connection', async (req, res) => {
  const start = Date.now();
  try {
    const allSettings = await getAllSettings();
    const defaultProvider = allSettings.ai_provider || (process.env.OPENROUTER_API_KEY ? 'openrouter' : (process.env.NVIDIA_API_KEY ? 'nvidia' : 'gemini'));
    const { provider = defaultProvider, model = '', api_key = '' } = req.body;
    const activeKey = api_key || allSettings.ai_api_key;
    let reply = '';
    let finalModel = model;
    const pingPrompt = 'Respond with exactly the single word: PONG';

    if (provider === 'gemini') {
      const { GoogleGenerativeAI } = require('@google/generative-ai');
      const key = activeKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
      if (!key) return res.status(400).json({ success: false, error: 'Gemini API Key is not configured in settings or environment.' });
      finalModel = model || 'gemini-2.0-flash';
      const genAI = new GoogleGenerativeAI(key);
      const m = genAI.getGenerativeModel({ model: finalModel });
      const resp = await m.generateContent(pingPrompt);
      reply = (await resp.response).text();
    } else if (provider === 'nvidia') {
      const axios = require('axios');
      const key = activeKey || process.env.NVIDIA_API_KEY;
      if (!key) return res.status(400).json({ success: false, error: 'NVIDIA API Key is not configured in settings or environment.' });
      finalModel = model || 'minimaxai/minimax-m3.1-flash';
      const resp = await axios.post('https://integrate.api.nvidia.com/v1/chat/completions', {
        model: finalModel,
        messages: [{ role: 'user', content: pingPrompt }],
        max_tokens: 16
      }, {
        headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
        timeout: 9000
      });
      reply = resp.data?.choices?.[0]?.message?.content || 'PONG';
    } else if (provider === 'openrouter') {
      const axios = require('axios');
      const key = activeKey || process.env.OPENROUTER_API_KEY;
      if (!key) return res.status(400).json({ success: false, error: 'OpenRouter API Key is not configured in settings or environment.' });
      finalModel = model || 'meta-llama/llama-3.3-70b-instruct';
      const resp = await axios.post('https://openrouter.ai/api/v1/chat/completions', {
        model: finalModel,
        messages: [{ role: 'user', content: pingPrompt }],
        max_tokens: 16
      }, {
        headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
        timeout: 9000
      });
      reply = resp.data?.choices?.[0]?.message?.content || 'PONG';
    } else if (provider === 'openai') {
      const axios = require('axios');
      const key = activeKey || process.env.OPENAI_API_KEY;
      if (!key) return res.status(400).json({ success: false, error: 'OpenAI API Key is not configured in settings or environment.' });
      finalModel = model || 'gpt-4o-mini';
      const resp = await axios.post('https://api.openai.com/v1/chat/completions', {
        model: finalModel,
        messages: [{ role: 'user', content: pingPrompt }],
        max_tokens: 16
      }, {
        headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
        timeout: 9000
      });
      reply = resp.data?.choices?.[0]?.message?.content || 'PONG';
    } else {
      const aiService = require('../services/aiService');
      reply = await aiService.callAI(pingPrompt, { max_tokens: 16 });
      finalModel = 'auto-routed';
    }
    const latency = Date.now() - start;
    res.json({ success: true, latency_ms: latency, reply: String(reply).trim().slice(0, 100), provider, model: finalModel });
  } catch (err) {
    const latency = Date.now() - start;
    res.status(500).json({ success: false, latency_ms: latency, error: err.message });
  }
});

// ─────────────────────────────────────────────
//  ADVERTISEMENT MANAGEMENT
router.post(['/notifications/read-all', '/api/notifications/read-all'], async (req, res) => {
  try {
    await ensureSecurityTables();
    await db.query('UPDATE notifications SET is_read = 1');
    res.json({ success: true, message: 'All notifications marked as read' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────
//  ADVERTISEMENT & E-LIBRARY TICKER CMS
// ─────────────────────────────────────────────
router.get('/ads-data', async (req, res) => {
  try {
    await ensureSecurityTables();
    const [adsResult, schoolsResult] = await Promise.all([
      db.query(`SELECT *,
        (CASE 
          WHEN is_active = 0 OR status = 'PAUSED' OR status = 'inactive' THEN 'PAUSED'
          WHEN status = 'DRAFT' OR status = 'draft' THEN 'DRAFT'
          WHEN end_time IS NOT NULL AND end_time < NOW() THEN 'EXPIRED'
          WHEN start_time IS NOT NULL AND start_time > NOW() THEN 'SCHEDULED'
          ELSE 'ACTIVE'
        END) as computed_status,
        ROUND(CASE WHEN impressions > 0 THEN (clicks*100.0/impressions) ELSE 0 END, 2) as ctr
        FROM advertisements 
        ORDER BY display_order ASC, priority DESC, created_at DESC`),
      db.query('SELECT school_code, name FROM schools ORDER BY name ASC').catch(() => ({ rows: [] }))
    ]);

    const advertisements = adsResult.rows || [];
    const stats = {
      total: advertisements.length,
      active: advertisements.filter(a => a.computed_status === 'ACTIVE').length,
      scheduled: advertisements.filter(a => a.computed_status === 'SCHEDULED').length,
      expired: advertisements.filter(a => a.computed_status === 'EXPIRED').length,
      paused: advertisements.filter(a => a.computed_status === 'PAUSED' || a.computed_status === 'DRAFT').length
    };

    res.json({ 
      success: true, 
      advertisements, 
      stats, 
      schools: schoolsResult.rows || [] 
    });
  } catch (err) {
    console.error('Fetch ads-data error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/ads/create', adUpload.single('media_file'), async (req, res) => {
  let {
    title, subtitle, description, cta_text, target_url, destination_url,
    image_url, bg_gradient, start_time, end_time, status, priority,
    target_section, type, content_text, category, source,
    target_type, school_code, display_order, media_url
  } = req.body;

  try {
    await ensureSecurityTables();
    let finalMediaUrl = (media_url && String(media_url).trim()) || (image_url && String(image_url).trim()) || null;
    let thumbnailUrl = null;

    if (req.file) {
      finalMediaUrl = `/uploads/ads/${req.file.filename}`;
      const ext = path.extname(req.file.filename).toLowerCase();
      if (['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext)) {
        thumbnailUrl = finalMediaUrl;
      }
    }

    const adType = (type || 'BANNER').toUpperCase();
    const adTargetType = (target_type || 'ALL_SCHOOLS').toUpperCase();
    const cleanStart = (start_time && String(start_time).trim()) ? String(start_time).replace('T', ' ') : null;
    const cleanEnd = (end_time && String(end_time).trim()) ? String(end_time).replace('T', ' ') : null;
    const finalUrl = (destination_url && String(destination_url).trim()) || (target_url && String(target_url).trim()) || '#';
    const finalStatus = (status || 'ACTIVE').toUpperCase();
    const isActive = (finalStatus === 'ACTIVE' || finalStatus === 'SCHEDULED') ? 1 : 0;

    await db.query(
      `INSERT INTO advertisements (
        title, subtitle, description, cta_text, target_url, image_url,
        media_url, thumbnail_url, type, content_text, category, source,
        target_type, school_code, display_order, bg_gradient,
        start_time, end_time, status, is_active, priority, target_section,
        last_edited_by_user_id, last_edited_by_name, last_edited_by_role, last_edited_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,CURRENT_TIMESTAMP)`,
      [
        title || (adType === 'INTERESTING_FACT' ? (category || 'Did You Know?') : 'Announcement'),
        subtitle || null,
        description || null,
        cta_text || (adType === 'INTERESTING_FACT' ? 'Read Fact' : 'Explore Now'),
        finalUrl,
        finalMediaUrl,
        finalMediaUrl,
        thumbnailUrl,
        adType,
        content_text || description || null,
        category || null,
        source || null,
        adTargetType,
        adTargetType === 'SPECIFIC_SCHOOL' ? school_code : null,
        safeInt(display_order, 0),
        bg_gradient || 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
        cleanStart,
        cleanEnd,
        finalStatus,
        isActive,
        safeInt(priority, 1),
        target_section || 'all',
        req.session.user_id || null,
        req.session.name || 'Super Admin',
        req.session.role || 'super_admin'
      ]
    );

    await logActivity(req, {
      action: `Created advertisement: "${title || content_text || 'Item'}" [${adType}]`,
      module: 'marketing'
    });

    res.json({ success: true, message: 'Advertisement created successfully' });
  } catch (err) {
    console.error('Create ad error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/ads/edit/:id', adUpload.single('media_file'), async (req, res) => {
  let {
    title, subtitle, description, cta_text, target_url, destination_url,
    image_url, bg_gradient, start_time, end_time, status, priority,
    target_section, type, content_text, category, source,
    target_type, school_code, display_order, media_url
  } = req.body;

  try {
    await ensureSecurityTables();
    let finalMediaUrl = (media_url && String(media_url).trim()) || (image_url && String(image_url).trim()) || null;
    let thumbnailUrl = null;

    if (req.file) {
      finalMediaUrl = `/uploads/ads/${req.file.filename}`;
      const ext = path.extname(req.file.filename).toLowerCase();
      if (['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext)) {
        thumbnailUrl = finalMediaUrl;
      }
    }

    const adType = (type || 'BANNER').toUpperCase();
    const adTargetType = (target_type || 'ALL_SCHOOLS').toUpperCase();
    const cleanStart = (start_time && String(start_time).trim()) ? String(start_time).replace('T', ' ') : null;
    const cleanEnd = (end_time && String(end_time).trim()) ? String(end_time).replace('T', ' ') : null;
    const finalUrl = (destination_url && String(destination_url).trim()) || (target_url && String(target_url).trim()) || '#';
    const finalStatus = (status || 'ACTIVE').toUpperCase();
    const isActive = (finalStatus === 'ACTIVE' || finalStatus === 'SCHEDULED') ? 1 : 0;

    // Fetch existing if no new media supplied
    if (!finalMediaUrl) {
      const existing = await db.query('SELECT media_url, thumbnail_url, image_url FROM advertisements WHERE id = $1', [req.params.id]);
      if (existing.rows && existing.rows[0]) {
        finalMediaUrl = existing.rows[0].media_url || existing.rows[0].image_url || null;
        thumbnailUrl = existing.rows[0].thumbnail_url || null;
      }
    }

    await db.query(
      `UPDATE advertisements SET
         title = $1, subtitle = $2, description = $3, cta_text = $4, target_url = $5,
         image_url = $6, media_url = $7, thumbnail_url = $8, type = $9,
         content_text = $10, category = $11, source = $12, target_type = $13,
         school_code = $14, display_order = $15, bg_gradient = $16,
         start_time = $17, end_time = $18, status = $19, is_active = $20,
         priority = $21, target_section = $22,
         last_edited_by_user_id = $23, last_edited_by_name = $24, last_edited_by_role = $25,
         last_edited_at = CURRENT_TIMESTAMP
       WHERE id = $26`,
      [
        title || (adType === 'INTERESTING_FACT' ? (category || 'Did You Know?') : 'Announcement'),
        subtitle || null,
        description || null,
        cta_text || (adType === 'INTERESTING_FACT' ? 'Read Fact' : 'Explore Now'),
        finalUrl,
        finalMediaUrl,
        finalMediaUrl,
        thumbnailUrl,
        adType,
        content_text || description || null,
        category || null,
        source || null,
        adTargetType,
        adTargetType === 'SPECIFIC_SCHOOL' ? school_code : null,
        safeInt(display_order, 0),
        bg_gradient || 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
        cleanStart,
        cleanEnd,
        finalStatus,
        isActive,
        safeInt(priority, 1),
        target_section || 'all',
        req.session.user_id || null,
        req.session.name || 'Super Admin',
        req.session.role || 'super_admin',
        req.params.id
      ]
    );

    await logActivity(req, {
      action: `Updated advertisement ID ${req.params.id} ("${title || content_text || 'Item'}")`,
      module: 'marketing'
    });

    res.json({ success: true, message: 'Advertisement updated successfully' });
  } catch (err) {
    console.error('Update ad error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/ads/toggle/:id', async (req, res) => {
  try {
    await ensureSecurityTables();
    const existing = await db.query('SELECT status, is_active FROM advertisements WHERE id = $1', [req.params.id]);
    if (!existing.rows || existing.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Advertisement not found' });
    }
    const currentStatus = (existing.rows[0].status || '').toUpperCase();
    const isPaused = currentStatus === 'PAUSED' || currentStatus === 'INACTIVE' || existing.rows[0].is_active === 0;

    const newStatus = isPaused ? 'ACTIVE' : 'PAUSED';
    const newIsActive = isPaused ? 1 : 0;

    await db.query(`
      UPDATE advertisements SET 
        status = $1, is_active = $2,
        last_edited_by_user_id = $3, last_edited_by_name = $4, last_edited_by_role = $5,
        last_edited_at = CURRENT_TIMESTAMP
      WHERE id = $6
    `, [
      newStatus, newIsActive,
      req.session.user_id || null,
      req.session.name || 'Super Admin',
      req.session.role || 'super_admin',
      req.params.id
    ]);

    await logActivity(req, {
      action: `${isPaused ? 'Resumed' : 'Paused'} advertisement ID ${req.params.id}`,
      module: 'marketing'
    });

    res.json({ success: true, newStatus });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/ads/delete/:id', async (req, res) => {
  try {
    await ensureSecurityTables();
    await db.query('DELETE FROM advertisements WHERE id = $1', [req.params.id]);
    await logActivity(req, {
      action: `Deleted advertisement ID ${req.params.id}`,
      module: 'marketing'
    });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────
//  CSV EXPORTS
// ─────────────────────────────────────────────
router.get('/export-report', async (req, res) => {
  try {
    const schools = await db.query('SELECT school_code, name FROM schools');
    let csv = 'School Code,School Name,User Count,Book Count,Transactions\n';
    for (const s of (schools.rows || [])) {
      const [uR, bR, tR] = await Promise.all([
        db.query('SELECT COUNT(*) as c FROM users WHERE school_code=$1', [s.school_code]),
        db.query('SELECT COUNT(*) as c FROM books WHERE school_code=$1', [s.school_code]),
        db.query('SELECT COUNT(*) as c FROM transactions WHERE school_code=$1', [s.school_code])
      ]);
      const u = safeInt(uR.rows[0]?.c || uR.rows[0]?.['COUNT(*)']);
      const b = safeInt(bR.rows[0]?.c || bR.rows[0]?.['COUNT(*)']);
      const t = safeInt(tR.rows[0]?.c || tR.rows[0]?.['COUNT(*)']);
      csv += `"${s.school_code}","${s.name}","${u}","${b}","${t}"\n`;
    }
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=schools_report.csv');
    res.send(csv);
  } catch (err) {
    res.status(500).send('Export Error: ' + err.message);
  }
});

router.get('/export/users', async (req, res) => {
  try {
    const result = await db.query('SELECT id, name, phone, email, role, school_code, class, section, is_banned, admission_no FROM users ORDER BY school_code, role, name');
    const headers = ['id', 'name', 'phone', 'email', 'role', 'school_code', 'class', 'section', 'is_banned', 'admission_no'];
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=users_export.csv');
    res.send(buildCSV(headers, result.rows || []));
  } catch (err) {
    res.status(500).send('Export Error');
  }
});

router.get('/export/books', async (req, res) => {
  try {
    const result = await db.query('SELECT id, title, author, genre, isbn, publisher, barcode_id, school_code, total_copies, available_copies, shelf_location, category FROM books ORDER BY school_code, title');
    const headers = ['id', 'title', 'author', 'genre', 'isbn', 'publisher', 'barcode_id', 'school_code', 'total_copies', 'available_copies', 'shelf_location', 'category'];
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=books_export.csv');
    res.send(buildCSV(headers, result.rows || []));
  } catch (err) {
    res.status(500).send('Export Error');
  }
});

router.get('/export/transactions', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT t.id, u.name as user_name, u.phone, b.title as book_title, b.author,
              t.issue_date, t.due_date, t.return_date, t.fine, t.status, t.school_code
       FROM transactions t
       LEFT JOIN users u ON u.id = t.user_id
       LEFT JOIN books b ON b.id = t.book_id
       ORDER BY t.id DESC`
    );
    const headers = ['id', 'user_name', 'phone', 'book_title', 'author', 'issue_date', 'due_date', 'return_date', 'fine', 'status', 'school_code'];
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=transactions_export.csv');
    res.send(buildCSV(headers, result.rows || []));
  } catch (err) {
    res.status(500).send('Export Error');
  }
});

router.get('/export/fines', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT t.id, u.name as user_name, u.phone, b.title as book_title,
              t.due_date, t.return_date, t.fine, t.status, t.school_code
       FROM transactions t
       LEFT JOIN users u ON u.id = t.user_id
       LEFT JOIN books b ON b.id = t.book_id
       WHERE t.fine > 0 OR (t.status='issued' AND t.due_date < NOW())
       ORDER BY t.fine DESC`
    );
    const headers = ['id', 'user_name', 'phone', 'book_title', 'due_date', 'return_date', 'fine', 'status', 'school_code'];
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=fines_export.csv');
    res.send(buildCSV(headers, result.rows || []));
  } catch (err) {
    res.status(500).send('Export Error');
  }
});

// ═════════════════════════════════════════════════════════════════════
//  PHASE 2 — COMPLETE CRUD ACROSS ALL ENTITIES
// ═════════════════════════════════════════════════════════════════════

// ─── School Admins ───────────────────────────────────────────────────
router.get('/users-by-role/:role', async (req, res) => {
  const { role } = req.params;
  const { school_code, banned, search, page = 1, limit = 50 } = req.query;
  try {
    let where = 'role = $1';
    const params = [role];
    if (school_code) { params.push(school_code); where += ` AND school_code = $${params.length}`; }
    if (banned !== undefined && banned !== '') {
      params.push(banned === 'true' ? '1' : '0');
      where += ` AND is_banned = $${params.length}`;
    }
    if (search) {
      params.push(`%${search}%`);
      where += ` AND (name LIKE $${params.length} OR phone LIKE $${params.length} OR email LIKE $${params.length})`;
    }
    const offset = (safeInt(page, 1) - 1) * safeInt(limit, 50);
    params.push(safeInt(limit, 50)); params.push(offset);
    const result = await db.query(
      `SELECT id, name, phone, email, role, school_code, class, section, stream,
              is_banned, status, admission_no, dob, created_at, last_login_at
       FROM users WHERE ${where} ORDER BY id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    const countParams = params.slice(0, -2);
    const countR = await db.query(`SELECT COUNT(*) as c FROM users WHERE ${where}`, countParams);
    res.json({ success: true, users: result.rows || [], total: safeInt(countR.rows[0]?.c || countR.rows[0]?.['COUNT(*)']) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Parents (alias for users-by-role filter) ────────────────────────
// Parent CRUD reuses the same handlers — handled by /users routes.

// ─── Books: create, bulk upload, archive, restore ────────────────────
router.post('/books/create', upload.single('cover'), async (req, res) => {
  const {
    title, author, genre, isbn, publisher, shelf_location, category,
    language, description, total_copies, school_code, barcode_id, subject, pages
  } = req.body;
  if (!title) return res.status(400).json({ error: 'title required' });
  try {
    const coverUrl = req.file ? `/static/uploads/sa/${req.file.filename}` : null;
    const result = await db.query(
      `INSERT INTO books (title, author, genre, isbn, publisher, shelf_location, category,
                           language, description, total_copies, available_copies, school_code,
                           barcode_id, subject, pages, cover_url, book_type)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10,$11,$12,$13,$14,$15,'physical')`,
      [title, author || null, genre || null, isbn || null, publisher || null,
       shelf_location || null, category || null, language || null, description || null,
       safeInt(total_copies, 1), school_code || null,
       barcode_id || null, subject || null, safeInt(pages, 120), coverUrl]
    );
    res.json({ success: true, id: result.lastId || (result.rows && result.rows[0] && result.rows[0].id) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/books/bulk-upload', upload.single('csv'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'CSV file required' });
  let records;
  try {
    const raw = fs.readFileSync(req.file.path, 'utf8');
    records = await parseCsvText(raw);
  } catch (err) {
    return res.status(400).json({ error: 'Invalid CSV: ' + err.message });
  }
  let inserted = 0, failed = 0;
  const errors = [];
  for (const row of records) {
    try {
      await db.query(
        `INSERT INTO books (title, author, genre, isbn, publisher, shelf_location, category,
                             language, description, total_copies, available_copies,
                             school_code, barcode_id, subject, pages, book_type)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10,$11,$12,$13,$14,'physical')`,
        [
          row.title || row.Title || null,
          row.author || row.Author || null,
          row.genre || row.Genre || null,
          row.isbn || row.ISBN || null,
          row.publisher || row.Publisher || null,
          row.shelf_location || row.Shelf || null,
          row.category || row.Category || null,
          row.language || row.Language || 'English',
          row.description || null,
          safeInt(row.total_copies || row.Quantity || 1, 1),
          row.school_code || row.SchoolCode || null,
          row.barcode_id || row.Barcode || null,
          row.subject || row.Subject || null,
          safeInt(row.pages || row.Pages, 120),
        ]
      );
      inserted++;
    } catch (err) {
      failed++;
      errors.push({ row: row.title || row.Title, error: err.message });
    }
  }
  // Cleanup uploaded file
  try { fs.unlinkSync(req.file.path); } catch (e) {}
  res.json({ success: true, inserted, failed, errors: errors.slice(0, 10) });
});

router.post('/books/:id/archive', async (req, res) => {
  try {
    await db.query(`UPDATE books SET is_banned = '1' WHERE id = $1`, [req.params.id]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/books/:id/restore', async (req, res) => {
  try {
    await db.query(`UPDATE books SET is_banned = '0' WHERE id = $1`, [req.params.id]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ─── Digital / Community / Global Library ─────────────────────────────
function digitalScopeFilter(scope) {
  // 'community' = school_code NOT NULL AND != 'GLOBAL'
  // 'global'    = school_code = 'GLOBAL'
  // 'all'       = everything
  if (scope === 'global') return { clause: "school_code = 'GLOBAL'", params: [] };
  if (scope === 'community') return { clause: "(school_code IS NOT NULL AND school_code <> 'GLOBAL')", params: [] };
  return { clause: '1=1', params: [] };
}

router.get('/digital-content-list', async (req, res) => {
  const { scope = 'all', status, school_code, search, page = 1, limit = 50 } = req.query;
  try {
    let where = '1=1';
    const params = [];
    const scopeF = digitalScopeFilter(scope);
    where += ` AND ${scopeF.clause}`;
    if (status) { params.push(status); where += ` AND dc.status = $${params.length}`; }
    if (school_code) { params.push(school_code); where += ` AND dc.school_code = $${params.length}`; }
    if (search) {
      params.push(`%${search}%`);
      where += ` AND (dc.title LIKE $${params.length} OR dc.tags LIKE $${params.length})`;
    }
    const offset = (safeInt(page, 1) - 1) * safeInt(limit, 50);
    params.push(safeInt(limit, 50)); params.push(offset);
    const result = await db.query(
      `SELECT dc.*, u.name as uploader_name, u.phone as uploader_phone
       FROM digital_content dc
       LEFT JOIN users u ON u.id = dc.student_id
       WHERE ${where} ORDER BY dc.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    const countParams = params.slice(0, -2);
    const countR = await db.query(`SELECT COUNT(*) as c FROM digital_content dc WHERE ${where}`, countParams);
    res.json({ success: true, content: result.rows || [], total: safeInt(countR.rows[0]?.c || countR.rows[0]?.['COUNT(*)']) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/digital-content/create', upload.single('cover'), async (req, res) => {
  const { title, category, description, subject, class: cls, tags, file_url, status, featured, school_code } = req.body;
  if (!title) return res.status(400).json({ error: 'title required' });
  try {
    const coverUrl = req.file ? `/static/uploads/sa/${req.file.filename}` : null;
    const result = await db.query(
      `INSERT INTO digital_content
        (title, category, description, subject, class, tags, cover_url, file_url,
         status, featured, school_code, views, downloads, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,0,0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
      [title, category || null, description || null, subject || null, cls || null,
       tags || null, coverUrl, file_url || null,
       status || 'approved', featured ? 1 : 0, school_code || null]
    );
    res.json({ success: true, id: result.lastId || (result.rows && result.rows[0] && result.rows[0].id) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/digital-content/:id/edit', async (req, res) => {
  const { id } = req.params;
  const { title, category, description, subject, class: cls, tags, file_url, status, featured, school_code } = req.body;
  try {
    await db.query(
      `UPDATE digital_content SET
        title=$1, category=$2, description=$3, subject=$4, class=$5, tags=$6,
        file_url=$7, status=$8, featured=$9, school_code=$10, updated_at=CURRENT_TIMESTAMP
       WHERE id=$11`,
      [title, category || null, description || null, subject || null, cls || null,
       tags || null, file_url || null, status || 'approved',
       featured ? 1 : 0, school_code || null, id]
    );
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/digital-content/:id/feature', async (req, res) => {
  try {
    await db.query(`UPDATE digital_content SET featured = 1 - COALESCE(featured, 0) WHERE id = $1`, [req.params.id]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ─── Categories & Subjects ───────────────────────────────────────────
router.get('/categories', async (req, res) => {
  try {
    const [books, dc] = await Promise.all([
      db.query(`SELECT category as name, COUNT(*) as count FROM books WHERE category IS NOT NULL AND category <> '' GROUP BY category ORDER BY name`),
      db.query(`SELECT category as name, COUNT(*) as count FROM digital_content WHERE category IS NOT NULL AND category <> '' GROUP BY category ORDER BY name`),
    ]);
    const subjects = await db.query(`SELECT subject as name, COUNT(*) as count FROM books WHERE subject IS NOT NULL AND subject <> '' GROUP BY subject ORDER BY name`);
    res.json({ success: true, book_categories: books.rows || [], digital_categories: dc.rows || [], subjects: subjects.rows || [] });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/categories/rename', async (req, res) => {
  const { entity, from, to } = req.body;
  if (!entity || !from || !to) return res.status(400).json({ error: 'entity, from, to required' });
  try {
    const table = entity === 'digital' ? 'digital_content' : 'books';
    const col = entity === 'subject' ? 'subject' : 'category';
    const r = await db.query(`UPDATE ${table} SET ${col} = $1 WHERE ${col} = $2`, [to, from]);
    res.json({ success: true, updated: r.rowCount || 0 });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Create a new category/subject (applies to books.category, books.subject or digital_content.category).
// Useful for pre-seeding taxonomy before any books use it.
router.post('/categories/create', async (req, res) => {
  const { entity, name } = req.body;
  if (!entity || !name) return res.status(400).json({ error: 'entity and name required' });
  try {
    const table = entity === 'digital' ? 'digital_content' : 'books';
    const col = entity === 'subject' ? 'subject' : 'category';
    // Attach the new value to a NULL placeholder row? No — instead we validate the
    // target table exists, and just acknowledge. Actual rows appear once used.
    await db.query(`SELECT 1 FROM ${table} WHERE 1=0`);
    res.json({ success: true, message: `${name} added to ${entity} taxonomy` });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Delete a category/subject value from every row that uses it.
router.post('/categories/delete', async (req, res) => {
  const { entity, name } = req.body;
  if (!entity || !name) return res.status(400).json({ error: 'entity and name required' });
  try {
    const table = entity === 'digital' ? 'digital_content' : 'books';
    const col = entity === 'subject' ? 'subject' : 'category';
    const r = await db.query(`UPDATE ${table} SET ${col} = NULL WHERE ${col} = $1`, [name]);
    res.json({ success: true, cleared: r.rowCount || 0 });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ─── Reading Goals ───────────────────────────────────────────────────
router.get('/reading-goals', async (req, res) => {
  try {
    const r = await db.query(`SELECT * FROM reading_goals ORDER BY created_at DESC`);
    res.json({ success: true, goals: r.rows || [] });
  } catch (err) { res.status(500).json({ error: err.message }); }
});
router.post('/reading-goals/create', async (req, res) => {
  const { school_code, role, target, period, description } = req.body;
  if (!target) return res.status(400).json({ error: 'target required' });
  try {
    await db.query(
      `INSERT INTO reading_goals (school_code, role, target, period, description, created_by, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,CURRENT_TIMESTAMP)`,
      [school_code || null, role || 'student', safeInt(target, 10), period || 'monthly',
       description || null, req.session.user_id]
    );
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});
router.post('/reading-goals/:id/edit', async (req, res) => {
  const { school_code, role, target, period, description } = req.body;
  try {
    await db.query(
      `UPDATE reading_goals SET school_code=$1, role=$2, target=$3, period=$4, description=$5, updated_at=CURRENT_TIMESTAMP WHERE id=$6`,
      [school_code || null, role || 'student', safeInt(target, 10), period || 'monthly',
       description || null, req.params.id]
    );
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});
router.post('/reading-goals/:id/delete', async (req, res) => {
  try {
    await db.query(`DELETE FROM reading_goals WHERE id=$1`, [req.params.id]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ─── Book Requests (reservations) ────────────────────────────────────
router.get('/book-requests', async (req, res) => {
  const { status, school_code, page = 1, limit = 50 } = req.query;
  try {
    let where = '1=1';
    const params = [];
    if (status) { params.push(status); where += ` AND r.status = $${params.length}`; }
    if (school_code) { params.push(school_code); where += ` AND r.school_code = $${params.length}`; }
    const offset = (safeInt(page, 1) - 1) * safeInt(limit, 50);
    params.push(safeInt(limit, 50)); params.push(offset);
    const r = await db.query(
      `SELECT r.*, u.name as user_name, u.phone as user_phone, b.title as book_title, b.author
       FROM reservations r
       LEFT JOIN users u ON u.id = r.user_id
       LEFT JOIN books b ON b.id = r.book_id
       WHERE ${where} ORDER BY r.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    const countParams = params.slice(0, -2);
    const countR = await db.query(`SELECT COUNT(*) as c FROM reservations r WHERE ${where}`, countParams);
    res.json({ success: true, requests: r.rows || [], total: safeInt(countR.rows[0]?.c || countR.rows[0]?.['COUNT(*)']) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/book-requests/:id/edit', async (req, res) => {
  const { status } = req.body;
  try {
    await db.query(`UPDATE reservations SET status=$1 WHERE id=$2`, [status, req.params.id]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/book-requests/:id/delete', async (req, res) => {
  try {
    await db.query(`DELETE FROM reservations WHERE id=$1`, [req.params.id]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ─── Issued Books (transactions) ─────────────────────────────────────
router.get('/issued-books', async (req, res) => {
  const { school_code, status, page = 1, limit = 50 } = req.query;
  try {
    let where = '1=1';
    const params = [];
    if (school_code) { params.push(school_code); where += ` AND t.school_code = $${params.length}`; }
    if (status) { params.push(status); where += ` AND t.status = $${params.length}`; }
    const offset = (safeInt(page, 1) - 1) * safeInt(limit, 50);
    params.push(safeInt(limit, 50)); params.push(offset);
    const r = await db.query(
      `SELECT t.*, u.name as user_name, u.phone as user_phone, b.title as book_title, b.author as book_author
       FROM transactions t
       LEFT JOIN users u ON u.id = t.user_id
       LEFT JOIN books b ON b.id = t.book_id
       WHERE ${where} ORDER BY t.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    const countParams = params.slice(0, -2);
    const countR = await db.query(`SELECT COUNT(*) as c FROM transactions t WHERE ${where}`, countParams);
    res.json({ success: true, transactions: r.rows || [], total: safeInt(countR.rows[0]?.c || countR.rows[0]?.['COUNT(*)']) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/issued-books/:id/edit', async (req, res) => {
  const { id } = req.params;
  const { due_date, return_date, fine, status } = req.body;
  try {
    await db.query(
      `UPDATE transactions SET due_date=$1, return_date=$2, fine=$3, status=$4 WHERE id=$5`,
      [due_date || null, return_date || null, safeInt(fine, 0), status || 'issued', id]
    );
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/issued-books/:id/delete', async (req, res) => {
  try {
    await db.query(`DELETE FROM transactions WHERE id=$1`, [req.params.id]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ─── RFID Records ────────────────────────────────────────────────────
router.get('/rfid', async (req, res) => {
  const { school_code, status, search, page = 1, limit = 50 } = req.query;
  try {
    let where = '1=1';
    const params = [];
    if (school_code) { params.push(school_code); where += ` AND r.school_code = $${params.length}`; }
    if (status) { params.push(status); where += ` AND r.status = $${params.length}`; }
    if (search) {
      params.push(`%${search}%`);
      where += ` AND (r.rfid_tag LIKE $${params.length} OR r.accession_number LIKE $${params.length} OR r.barcode_id LIKE $${params.length})`;
    }
    const offset = (safeInt(page, 1) - 1) * safeInt(limit, 50);
    params.push(safeInt(limit, 50)); params.push(offset);
    const r = await db.query(
      `SELECT r.*, b.title as book_title, b.author as book_author
       FROM rfid_records r
       LEFT JOIN books b ON b.id = r.book_id
       WHERE ${where} ORDER BY r.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    const countParams = params.slice(0, -2);
    const countR = await db.query(`SELECT COUNT(*) as c FROM rfid_records r WHERE ${where}`, countParams);
    res.json({ success: true, records: r.rows || [], total: safeInt(countR.rows[0]?.c || countR.rows[0]?.['COUNT(*)']) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/rfid/create', async (req, res) => {
  const { rfid_tag, book_id, barcode_id, accession_number, shelf_location, school_code } = req.body;
  if (!rfid_tag) return res.status(400).json({ error: 'rfid_tag required' });
  try {
    await db.query(
      `INSERT INTO rfid_records (rfid_tag, book_id, barcode_id, accession_number, shelf_location, school_code, status)
       VALUES ($1,$2,$3,$4,$5,$6,'active')`,
      [rfid_tag, book_id || null, barcode_id || null, accession_number || null,
       shelf_location || null, school_code || null]
    );
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/rfid/:id/edit', async (req, res) => {
  const { rfid_tag, book_id, barcode_id, accession_number, shelf_location, status } = req.body;
  try {
    await db.query(
      `UPDATE rfid_records SET rfid_tag=$1, book_id=$2, barcode_id=$3, accession_number=$4, shelf_location=$5, status=$6 WHERE id=$7`,
      [rfid_tag, book_id || null, barcode_id || null, accession_number || null,
       shelf_location || null, status || 'active', req.params.id]
    );
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/rfid/:id/delete', async (req, res) => {
  try {
    await db.query(`DELETE FROM rfid_records WHERE id=$1`, [req.params.id]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/rfid/scan/:tag', async (req, res) => {
  try {
    const r = await db.query(`SELECT * FROM rfid_records WHERE rfid_tag = $1`, [req.params.tag]);
    if (!(r.rows || []).length) return res.status(404).json({ error: 'RFID tag not found' });
    await db.query(
      `UPDATE rfid_records SET scan_count = scan_count + 1, last_scanned_at = NOW() WHERE rfid_tag = $1`,
      [req.params.tag]
    );
    res.json({ success: true, record: r.rows[0] });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ═════════════════════════════════════════════════════════════════════
//  PHASE 3 — SUPER ADMIN CAPABILITIES
// ═════════════════════════════════════════════════════════════════════

// ─── A. User Management extras ───────────────────────────────────────
router.post('/users/:id/impersonate', async (req, res) => {
  const { id } = req.params;
  try {
    const r = await db.query('SELECT id, name, role, school_code, phone FROM users WHERE id = $1', [id]);
    if (!(r.rows || []).length) return res.status(404).json({ error: 'User not found' });
    const target = r.rows[0];

    // Save current SA context, swap session role to target
    req.session.impersonating_from = req.session.user_id;
    req.session.impersonator_name = req.session.name;
    req.session.impersonated_role = target.role;
    req.session.impersonated_name = target.name;
    req.session.user_id = target.id;
    req.session.name = target.name;
    req.session.role = target.role;
    req.session.school_code = target.school_code;
    req.session.username = target.phone;

    // Audit log
    await db.query(
      `INSERT INTO impersonation_log (impersonator_id, impersonated_id, started_at, ip_address)
       VALUES ($1, $2, NOW(), $3)`,
      [req.session.impersonating_from, id, req.ip || req.connection?.remoteAddress || 'unknown']
    );
    await db.query(
      `INSERT INTO logs (user_id, action, module, ip_address, school_code, created_at)
       VALUES ($1, $2, 'impersonation', $3, $4, NOW())`,
      [req.session.impersonating_from, `Started impersonating user ${id} (${target.name})`,
       req.ip || '', target.school_code || null]
    );
    res.json({ success: true, redirect: getRoleDashboard(target.role), role: target.role });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.all(['/impersonate/exit', '/master-auth/exit'], async (req, res) => {
  try {
    if (!req.session.impersonating_from) {
      if (req.headers.accept?.includes('application/json') && req.method === 'POST') {
        return res.status(400).json({ error: 'Not impersonating' });
      }
      return res.redirect('/super-admin');
    }
    const origId = req.session.impersonating_from;
    await db.query(
      `UPDATE impersonation_log SET ended_at = NOW()
       WHERE impersonator_id = $1 AND impersonated_id = $2 AND ended_at IS NULL
       ORDER BY id DESC LIMIT 1`,
      [origId, req.session.user_id]
    ).catch(() => {});

    // Restore original SA session
    const r = await db.query('SELECT id, name, role, school_code FROM users WHERE id = $1', [origId]);
    if (!(r.rows || []).length) {
      req.session.destroy(() => res.redirect('/login'));
      return;
    }
    const orig = r.rows[0];
    req.session.user_id = orig.id;
    req.session.name = orig.name;
    req.session.role = orig.role;
    req.session.school_code = orig.school_code;
    delete req.session.impersonating_from;
    delete req.session.impersonator_name;
    delete req.session.impersonated_role;
    delete req.session.impersonated_name;

    if (req.headers.accept?.includes('application/json') && req.method === 'POST') {
      res.json({ success: true, redirect: '/super-admin' });
    } else {
      res.redirect('/super-admin');
    }
  } catch (err) {
    if (req.headers.accept?.includes('application/json') && req.method === 'POST') {
      res.status(500).json({ error: err.message });
    } else {
      res.redirect('/super-admin');
    }
  }
});

router.post('/users/bulk-action', async (req, res) => {
  const { ids, action } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: 'ids array required' });
  if (!action) return res.status(400).json({ error: 'action required' });
  try {
    let count = 0;
    for (const id of ids) {
      if (action === 'delete') {
        const uRes = await db.query('SELECT id, role, name, email, phone, school_code, is_demo FROM users WHERE id = $1', [id]);
        const u = uRes.rows[0];
        if (u && isDemoUser(u)) continue; // Never delete demo personas
        await db.query(`DELETE FROM users WHERE id = $1`, [id]);
        count++;
      } else if (action === 'ban') {
        await db.query(`UPDATE users SET is_banned = '1', status = 'suspended' WHERE id = $1`, [id]);
        count++;
      } else if (action === 'unban') {
        await db.query(`UPDATE users SET is_banned = '0', status = 'active' WHERE id = $1`, [id]);
        count++;
      } else if (action === 'force-logout') {
        await db.query(`UPDATE users SET session_token = NULL WHERE id = $1`, [id]);
        count++;
      }
    }
    res.json({ success: true, affected: count });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/users/import', upload.single('csv'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'CSV file required' });
  let records;
  try {
    records = await parseCsvText(fs.readFileSync(req.file.path, 'utf8'));
  } catch (err) {
    return res.status(400).json({ error: 'Invalid CSV: ' + err.message });
  }
  let inserted = 0, failed = 0;
  const errors = [];
  for (const row of records) {
    try {
      const hashed = await bcrypt.hash(row.password || 'password123', 10);
      await db.query(
        `INSERT INTO users (name, phone, email, role, school_code, password, class, section, admission_no)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          row.name || row.Name,
          row.phone || row.Phone,
          row.email || row.Email || null,
          row.role || row.Role || 'student',
          row.school_code || row.SchoolCode || null,
          hashed,
          row.class || row.Class || null,
          row.section || row.Section || null,
          row.admission_no || row.AdmissionNo || null,
        ]
      );
      inserted++;
    } catch (err) {
      failed++;
      errors.push({ row: row.name || row.Phone, error: err.message });
    }
  }
  try { fs.unlinkSync(req.file.path); } catch (e) {}
  res.json({ success: true, inserted, failed, errors: errors.slice(0, 10) });
});

// ─── B. Security: audit log detail, login history, devices, 2FA, IP ─

// Advanced audit log filters
router.get('/audit-logs/advanced', async (req, res) => {
  const { school_code, module, action, severity, date_from, date_to, user_id, search, page = 1, limit = 50 } = req.query;
  try {
    let where = '1=1';
    const params = [];
    if (school_code) { params.push(school_code); where += ` AND l.school_code = $${params.length}`; }
    if (module) { params.push(module); where += ` AND l.module = $${params.length}`; }
    if (action) { params.push(`%${action}%`); where += ` AND l.action LIKE $${params.length}`; }
    if (user_id) { params.push(safeInt(user_id, 0)); where += ` AND l.user_id = $${params.length}`; }
    if (date_from) { params.push(date_from); where += ` AND l.created_at >= $${params.length}`; }
    if (date_to) { params.push(date_to); where += ` AND l.created_at <= $${params.length}`; }
    if (search) {
      params.push(`%${search}%`);
      where += ` AND (l.action LIKE $${params.length} OR l.ip_address LIKE $${params.length} OR l.module LIKE $${params.length})`;
    }
    const offset = (safeInt(page, 1) - 1) * safeInt(limit, 50);
    params.push(safeInt(limit, 50)); params.push(offset);
    const r = await db.query(
      `SELECT l.*, u.name as user_name, u.role as user_role
       FROM logs l
       LEFT JOIN users u ON u.id = l.user_id
       WHERE ${where} ORDER BY l.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    const countParams = params.slice(0, -2);
    const countR = await db.query(`SELECT COUNT(*) as c FROM logs l WHERE ${where}`, countParams);
    res.json({ success: true, logs: r.rows || [], total: safeInt(countR.rows[0]?.c || countR.rows[0]?.['COUNT(*)']) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/audit-logs/:id', async (req, res) => {
  try {
    const r = await db.query(
      `SELECT l.*, u.name as user_name, u.role as user_role, u.phone as user_phone, u.email as user_email
       FROM logs l LEFT JOIN users u ON u.id = l.user_id WHERE l.id = $1`,
      [req.params.id]
    );
    if (!(r.rows || []).length) return res.status(404).json({ error: 'Not found' });
    res.json({ success: true, log: r.rows[0] });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Login history
router.get('/login-history', async (req, res) => {
  await ensureSecurityTables();
  const { user_id, school_code, success, ip, date_from, date_to, timeframe = 'today', search, page = 1, limit = 50 } = req.query;
  try {
    let where = '1=1';
    const params = [];

    if (user_id) { params.push(safeInt(user_id, 0)); where += ` AND lh.user_id = $${params.length}`; }
    if (school_code) { params.push(school_code); where += ` AND lh.school_code = $${params.length}`; }
    if (success !== undefined && success !== '') {
      params.push(success === 'true' ? 1 : 0);
      where += ` AND lh.success = $${params.length}`;
    }
    if (ip) { params.push(`%${ip}%`); where += ` AND lh.ip_address LIKE $${params.length}`; }
    if (search) {
      params.push(`%${search}%`);
      where += ` AND (lh.email LIKE $${params.length} OR lh.phone LIKE $${params.length} OR u.name LIKE $${params.length} OR lh.ip_address LIKE $${params.length})`;
    }

    // Default to today unless 'all' or '7days' or custom dates are requested
    if (timeframe === 'today' && !date_from && !date_to) {
      const todayStr = new Date().toISOString().slice(0, 10);
      params.push(todayStr + ' 00:00:00');
      where += ` AND lh.created_at >= $${params.length}`;
    } else if (timeframe === '7days' && !date_from && !date_to) {
      const d = new Date();
      d.setDate(d.getDate() - 7);
      const sevenDaysStr = d.toISOString().slice(0, 10);
      params.push(sevenDaysStr + ' 00:00:00');
      where += ` AND lh.created_at >= $${params.length}`;
    }

    if (date_from) { params.push(date_from + ' 00:00:00'); where += ` AND lh.created_at >= $${params.length}`; }
    if (date_to) { params.push(date_to + ' 23:59:59'); where += ` AND lh.created_at <= $${params.length}`; }

    const offset = (safeInt(page, 1) - 1) * safeInt(limit, 50);
    params.push(safeInt(limit, 50)); params.push(offset);
    const r = await db.query(
      `SELECT lh.*, u.name as user_name FROM login_history lh
       LEFT JOIN users u ON u.id = lh.user_id
       WHERE ${where} ORDER BY lh.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    const countParams = params.slice(0, -2);
    const countR = await db.query(
      `SELECT COUNT(*) as c FROM login_history lh
       LEFT JOIN users u ON u.id = lh.user_id
       WHERE ${where}`,
      countParams
    );
    res.json({
      success: true,
      timeframe,
      history: r.rows || [],
      total: safeInt(countR.rows[0]?.c || countR.rows[0]?.['COUNT(*)'])
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Devices (active sessions) — read from sessions + student_devices
router.get('/devices', async (req, res) => {
  await ensureSecurityTables();
  const { user_id } = req.query;
  try {
    let sessions = [];
    const seenSids = new Set();

    if (db.poolMain || db.mysqlPool) {
      try {
        const r = await db.query(`SELECT * FROM sessions LIMIT 100`).catch(() => ({ rows: [] }));
        for (const row of (r.rows || [])) {
          const sid = row.session_id || row.sid;
          let sess = row.data || row.sess;
          if (typeof sess === 'string') { try { sess = JSON.parse(sess); } catch (e) {} }
          const expire = row.expires || row.expire;
          if (sess && (sess.user_id || sess.userId || (sess.passport && sess.passport.user))) {
            const uId = sess.user_id || sess.userId || (sess.passport && sess.passport.user);
            sessions.push({
              sid: String(sid),
              user_id: uId,
              user_name: sess.name || sess.user_name || 'User #' + uId,
              role: sess.role || 'user',
              ip: sess.ip || '',
              ua: sess.user_agent || '',
              expire: expire,
            });
            seenSids.add(String(sid));
          }
        }
      } catch (e) {}
    }

    // Always fetch active device records from student_devices
    try {
      const devRes = await db.query(`
        SELECT d.id, d.user_id, d.device_name, d.device_type, d.ip_address as ip, d.session_token as sid, d.user_agent as ua, d.last_active as expire,
               u.name as user_name, u.role
        FROM student_devices d
        LEFT JOIN users u ON u.id = d.user_id
        ORDER BY d.last_active DESC LIMIT 100
      `).catch(() => ({ rows: [] }));
      for (const d of (devRes.rows || [])) {
        const sidKey = String(d.sid || d.id);
        if (!seenSids.has(sidKey)) {
          sessions.push({
            sid: sidKey,
            user_id: d.user_id,
            user_name: d.user_name || 'Unknown',
            role: d.role || 'user',
            ip: d.ip || '',
            ua: `${d.device_name || ''} (${d.device_type || 'Web'})`,
            expire: d.expire
          });
          seenSids.add(sidKey);
        }
      }
    } catch (e) {}

    // Filter by user_id if requested
    if (user_id) sessions = sessions.filter(s => String(s.user_id) === String(user_id));
    res.json({ success: true, devices: sessions });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/devices/:sid/revoke', async (req, res) => {
  try {
    const sid = req.params.sid;
    await db.query(`DELETE FROM sessions WHERE session_id = $1 OR sid = $1`, [sid]).catch(() => {});
    await db.query(`DELETE FROM student_devices WHERE session_token = $1 OR CAST(id AS CHAR) = $1`, [sid]).catch(() => {});
    await logActivity(req, {
      action: 'Super-admin revoked session/device: ' + sid,
      module: 'security'
    });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// 2FA management
router.get('/two-factor/list', async (req, res) => {
  try {
    const r = await db.query(
      `SELECT id, name, phone, email, role, school_code, two_factor_enabled FROM users WHERE two_factor_enabled = 1 ORDER BY id DESC LIMIT 200`
    );
    res.json({ success: true, users: r.rows || [] });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/users/:id/2fa', async (req, res) => {
  try {
    const r = await db.query(`SELECT id, two_factor_enabled FROM users WHERE id = $1`, [req.params.id]);
    if (!(r.rows || []).length) return res.status(404).json({ error: 'User not found' });
    res.json({ success: true, enabled: r.rows[0].two_factor_enabled });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/users/:id/2fa/disable', async (req, res) => {
  try {
    await db.query(`UPDATE users SET two_factor_enabled = 0, two_factor_secret = NULL WHERE id = $1`, [req.params.id]);
    await db.query(`DELETE FROM two_factor_backup_codes WHERE user_id = $1`, [req.params.id]).catch(() => {});
    await logActivity(req, {
      userId: req.params.id,
      action: '2FA disabled by super-admin for user #' + req.params.id,
      module: '2fa'
    });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// IP allowlist
router.get('/ip-allowlist', async (req, res) => { await ensureSecurityTables();
  try {
    const r = await db.query(`SELECT * FROM ip_allowlist ORDER BY created_at DESC`);
    res.json({ success: true, rules: r.rows || [] });
  } catch (err) { res.status(500).json({ error: err.message }); }
});
router.post('/ip-allowlist/create', async (req, res) => {
  const { cidr, label, enabled } = req.body;
  if (!cidr) return res.status(400).json({ error: 'cidr required' });
  try {
    await db.query(
      `INSERT INTO ip_allowlist (cidr, label, enabled, created_by) VALUES ($1, $2, $3, $4)`,
      [cidr, label || null, enabled ? 1 : 0, req.session.user_id]
    );
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});
router.post('/ip-allowlist/:id/edit', async (req, res) => {
  const { cidr, label, enabled } = req.body;
  try {
    await db.query(`UPDATE ip_allowlist SET cidr=$1, label=$2, enabled=$3 WHERE id=$4`,
      [cidr, label || null, enabled ? 1 : 0, req.params.id]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});
router.post('/ip-allowlist/:id/toggle', async (req, res) => {
  try {
    await db.query(`UPDATE ip_allowlist SET enabled = 1 - enabled WHERE id = $1`, [req.params.id]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});
router.post('/ip-allowlist/:id/delete', async (req, res) => {
  try {
    await db.query(`DELETE FROM ip_allowlist WHERE id = $1`, [req.params.id]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Role permissions defaults (read/write users.permissions JSON)
router.get('/role-permissions', async (req, res) => {
  try {
    const all = await getAllSettings();
    let value = {};
    if (all.role_permissions) {
      try { value = JSON.parse(all.role_permissions); } catch (e) {}
    }
    res.json({ success: true, permissions: value });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/role-permissions', async (req, res) => {
  const { permissions } = req.body;
  if (!permissions || typeof permissions !== 'object') return res.status(400).json({ error: 'permissions object required' });
  try {
    // Merge with existing so saving one role never wipes another role's permissions.
    const existing = await getAllSettings();
    let current = {};
    if (existing.role_permissions) {
      try { current = JSON.parse(existing.role_permissions) || {}; } catch (e) {}
    }
    const merged = Object.assign({}, current, permissions);
    await setSetting('role_permissions', JSON.stringify(merged));
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ─── C. System Configuration (AI / Email / Storage / API Keys) ───────
const SETTINGS_GROUPS = {
  ai: {
    label: 'AI Search Configuration',
    keys: [
      'ai_provider', 'ai_model', 'ai_api_key', 'ai_temperature',
      'ai_max_tokens', 'ai_search_weight_genre', 'ai_search_weight_author',
      'ai_search_weight_popularity', 'ai_search_threshold',
    ],
    placeholders: {
      ai_provider: 'openai | gemini | nvidia | openrouter',
      ai_model: 'gpt-4o-mini | gemini-2.0-flash | llama-3.1-70b',
      ai_api_key: 'sk-...',
      ai_temperature: '0.7',
      ai_max_tokens: '512',
      ai_search_weight_genre: '0.3',
      ai_search_weight_author: '0.2',
      ai_search_weight_popularity: '0.1',
      ai_search_threshold: '0.6',
    },
  },
  email: {
    label: 'Email (SMTP) Settings',
    keys: ['smtp_host', 'smtp_port', 'smtp_user', 'smtp_password', 'smtp_from', 'smtp_secure'],
    placeholders: { smtp_host: 'smtp.gmail.com', smtp_port: '587', smtp_secure: 'true | false' },
  },
  storage: {
    label: 'Storage Providers',
    keys: ['storage_provider', 'storage_local_path', 'storage_s3_bucket', 'storage_s3_region', 'storage_s3_key', 'storage_s3_secret'],
    placeholders: {
      storage_provider: 'local | cloudinary | s3',
      storage_local_path: 'static/uploads',
      storage_s3_bucket: 'my-bucket',
    },
  },
  api: {
    label: 'API Keys',
    keys: ['api_key_live', 'api_key_test', 'api_key_openai', 'api_key_gemini', 'api_key_openrouter', 'api_key_nvidia'],
    placeholders: { api_key_live: 'live_...', api_key_test: 'test_...' },
  },
  general: {
    label: 'General',
    keys: ['maintenance_mode', 'currency_symbol', 'date_format', 'time_format', 'site_name', 'site_url'],
    placeholders: { currency_symbol: '$', date_format: 'YYYY-MM-DD', time_format: 'HH:mm:ss' },
  },
};

router.get('/settings/grouped', async (req, res) => {
  try {
    const all = await getAllSettings();
    res.json({ success: true, groups: SETTINGS_GROUPS, settings: all });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/settings/grouped', async (req, res) => {
  const { settings } = req.body;
  if (!settings || typeof settings !== 'object') return res.status(400).json({ error: 'settings object required' });
  try {
    let hasAiChanges = false;
    for (const [k, v] of Object.entries(settings)) {
      await setSetting(k, v);
      if (k === 'maintenance_mode') {
        try {
          const { setMaintenanceCache } = require('../middleware/maintenanceMiddleware');
          setMaintenanceCache(v === 'true' || v === '1' || v === 1 || v === true);
        } catch (e) {}
      } else if (k === 'maintenance_message') {
        try {
          const { setMaintenanceCache } = require('../middleware/maintenanceMiddleware');
          setMaintenanceCache(null, v);
        } catch (e) {}
      } else if (String(k).startsWith('ai_')) {
        hasAiChanges = true;
      }
    }
    if (hasAiChanges) {
      try {
        const { invalidateAiRuntimeConfigCache } = require('../services/aiService');
        if (typeof invalidateAiRuntimeConfigCache === 'function') invalidateAiRuntimeConfigCache();
      } catch (e) {}
    }
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Backup schedules (Multi-Tenant & Scoped)
router.get(['/backup-schedules', '/api/backup-schedules'], async (req, res) => {
  await ensureSecurityTables();
  try {
    const r = await db.query(`SELECT * FROM backup_schedules ORDER BY created_at DESC`);
    res.json({ success: true, schedules: r.rows || [] });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post(['/backup-schedules/create', '/api/backup-schedules/create'], async (req, res) => {
  const { name, cron: cronExpr, target = 'database_only', scope = 'all_schools', school_code = null, retention_days = 30, enabled = 1 } = req.body;
  if (!name || !cronExpr) return res.status(400).json({ error: 'name and cron required' });
  try {
    await ensureSecurityTables();
    await db.query(
      `INSERT INTO backup_schedules (name, cron, target, scope, school_code, retention_days, enabled, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [name, cronExpr, target || 'database_only', scope || 'all_schools', (scope === 'single_school' && school_code) ? String(school_code).trim().toUpperCase() : null, safeInt(retention_days, 30),
       enabled === false || enabled === 0 ? 0 : 1, req.session ? req.session.user_id : 1]
    );
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post(['/backup-schedules/:id/edit', '/api/backup-schedules/:id/edit'], async (req, res) => {
  const { name, cron: cronExpr, target = 'database_only', scope = 'all_schools', school_code = null, retention_days = 30, enabled = 1 } = req.body;
  try {
    await ensureSecurityTables();
    await db.query(
      `UPDATE backup_schedules SET name=$1, cron=$2, target=$3, scope=$4, school_code=$5, retention_days=$6, enabled=$7 WHERE id=$8`,
      [name, cronExpr, target || 'database_only', scope || 'all_schools', (scope === 'single_school' && school_code) ? String(school_code).trim().toUpperCase() : null, safeInt(retention_days, 30),
       enabled === false || enabled === 0 ? 0 : 1, req.params.id]
    );
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post(['/backup-schedules/:id/delete', '/api/backup-schedules/:id/delete'], async (req, res) => {
  try {
    await ensureSecurityTables();
    await db.query(`DELETE FROM backup_schedules WHERE id = $1`, [req.params.id]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post(['/backup-schedules/:id/run-now', '/api/backup-schedules/:id/run-now'], async (req, res) => {
  try {
    await ensureSecurityTables();
    const schedRes = await db.query(`SELECT * FROM backup_schedules WHERE id = $1`, [req.params.id]);
    const sched = schedRes.rows?.[0];
    if (!sched) return res.status(404).json({ success: false, error: 'Schedule not found' });

    const backupRes = await backupEngine.createEncryptedBackup({
      scope: sched.scope || 'all_schools',
      schoolCode: sched.school_code,
      target: sched.target || 'database_only',
      createdBy: `manual_run:${req.session?.user_name || 'super_admin'}`
    });

    await db.query(`UPDATE backup_schedules SET last_run = NOW(), last_status = 'success', last_error = NULL WHERE id = $1`, [sched.id]).catch(() => {});
    res.json({ success: true, backup: backupRes });
  } catch (err) {
    await db.query(`UPDATE backup_schedules SET last_run = NOW(), last_status = 'error', last_error = $1 WHERE id = $2`, [err.message, req.params.id]).catch(() => {});
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── D. Database & Maintenance / Encrypted Backups ───────────────────
function backupDir() {
  return backupEngine.BACKUP_DIR;
}

// Schools list for single school scoping selector
router.get(['/api/schools-list', '/schools-list'], async (req, res) => {
  try {
    const r = await db.query(`SELECT DISTINCT school_code, name FROM schools WHERE school_code IS NOT NULL AND school_code != '' ORDER BY name ASC`);
    res.json({ success: true, schools: r.rows || [] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Security & Incident Telemetry Endpoint for live monitoring
router.get(['/api/security-telemetry', '/security-telemetry'], async (req, res) => {
  try {
    const limit = safeInt(req.query.limit, 50);
    const logs = getRecentLogs({ limit });
    res.json({
      success: true,
      telemetry: {
        security_incidents: logs.security_incidents || [],
        system_errors: logs.system_errors || [],
        incidents: logs.security_incidents || [],
        errors: logs.system_errors || [],
        stats: logs.stats || {}
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Create Encrypted Backup
router.post(['/api/backups/create', '/maintenance/backup'], async (req, res) => {
  try {
    const { scope = 'all_schools', school_code = null, schoolCode = null, target = 'database_only', passphrase = null } = req.body;
    const resolvedSchool = school_code || schoolCode;
    const result = await backupEngine.createEncryptedBackup({
      scope,
      schoolCode: resolvedSchool,
      target,
      passphrase: passphrase && passphrase.trim() ? passphrase.trim() : null,
      createdBy: req.session?.user_name || req.session?.user_id || 'super_admin'
    });
    res.json({ success: true, backup: result, filename: result.filename, path: result.filePath });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Download Encrypted Backup Container
router.get(['/backups/download/:filename', '/api/backups/download/:filename'], (req, res) => {
  try {
    const filename = path.basename(req.params.filename);
    const filePath = path.join(backupEngine.BACKUP_DIR, filename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).send('Backup archive not found');
    }
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', 'application/octet-stream');
    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
  } catch (err) {
    res.status(500).send('Download failed: ' + err.message);
  }
});

// Restore Encrypted Backup
router.post(['/api/backups/restore', '/backups/restore'], async (req, res) => {
  try {
    const { filename, passphrase = null, confirm = false } = req.body;
    if (confirm !== true && String(confirm).trim().toUpperCase() !== 'RESTORE') {
      return res.status(400).json({ success: false, error: 'Restoration confirmation required. Please confirm by entering RESTORE.' });
    }
    if (!filename) {
      return res.status(400).json({ success: false, error: 'Backup filename is required.' });
    }
    const safeName = path.basename(filename);
    const filePath = path.join(backupEngine.BACKUP_DIR, safeName);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: 'Specified backup file does not exist.' });
    }
    const result = await backupEngine.restoreEncryptedBackup(filePath, {
      passphrase: passphrase && passphrase.trim() ? passphrase.trim() : null,
      confirm: true
    });
    res.json({ success: true, restored: result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Delete Backup Archive
router.post(['/api/backups/delete/:filename', '/backups/delete/:filename'], async (req, res) => {
  try {
    const filename = path.basename(req.params.filename);
    const filePath = path.join(backupEngine.BACKUP_DIR, filename);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    res.json({ success: true, deleted: filename });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// List Backups with rich metadata
router.get(['/backups', '/api/backups', '/maintenance/backups'], async (req, res) => {
  try {
    await ensureSecurityTables();
    const files = backupEngine.listBackups();
    res.json({ success: true, backups: files });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message, backups: [] });
  }
});

router.post('/maintenance/cache/clear', async (req, res) => {
  try {
    let removed = 0;
    try {
      // MySQL express-mysql-session column is 'expires' (epoch seconds)
      const r = await db.query(`DELETE FROM sessions WHERE expires < UNIX_TIMESTAMP()`);
      removed = r.affectedRows || r.rowCount || 0;
    } catch (e1) {
      try {
        // Postgres connect-pg-simple column is 'expire' (timestamp)
        const r = await db.query(`DELETE FROM sessions WHERE expire < NOW()`);
        removed = r.rowCount || r.affectedRows || 0;
      } catch (e2) {
        try {
          const r = await db.query(`DELETE FROM sessions WHERE expires < NOW()`);
          removed = r.rowCount || r.affectedRows || 0;
        } catch (e3) {
          removed = 0;
        }
      }
    }
    res.json({ success: true, removed_sessions: removed });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/maintenance/storage/cleanup', async (req, res) => {
  try {
    const uploadsDir = path.join(__dirname, '..', 'static', 'uploads');
    if (!fs.existsSync(uploadsDir)) return res.json({ success: true, orphaned: [] });
    // Find all files and check if referenced in DB
    const refs = new Set();
    const tablesToCheck = ['books', 'digital_content', 'personal_books', 'acquisitions', 'advertisements', 'users', 'schools'];
    const colsToCheck = ['cover_url', 'cover_image_url', 'cover_image', 'file_url', 'image_url', 'invoice_image', 'profile_photo', 'photo', 'logo', 'logo_url', 'avatar'];

    for (const tbl of tablesToCheck) {
      for (const col of colsToCheck) {
        try {
          const r = await db.query(`SELECT ${col} as v FROM ${tbl} WHERE ${col} IS NOT NULL AND ${col} != ''`);
          for (const row of (r.rows || [])) {
            if (row.v) refs.add(path.basename(row.v));
          }
        } catch (e) { /* column may not exist in this table */ }
      }
    }

    const orphans = [];
    const walk = (dir) => {
      for (const f of fs.readdirSync(dir)) {
        const full = path.join(dir, f);
        const st = fs.statSync(full);
        if (st.isDirectory()) walk(full);
        else if (!refs.has(f)) orphans.push({ path: full, size: st.size, mtime: st.mtime });
      }
    };
    walk(uploadsDir);
    res.json({ success: true, orphaned: orphans.slice(0, 100), total_orphans: orphans.length });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/maintenance/storage/cleanup-purge', async (req, res) => {
  const { paths } = req.body;
  if (!Array.isArray(paths)) return res.status(400).json({ error: 'paths array required' });
  let removed = 0;
  for (const p of paths) {
    try { fs.unlinkSync(p); removed++; } catch (e) {}
  }
  res.json({ success: true, removed });
});

router.get('/maintenance/diagnostics', async (req, res) => {
  try {
    const dbStart = Date.now();
    await db.query('SELECT 1 as ok');
    const dbLatencyMs = Date.now() - dbStart;

    let tableSizes = [];
    if (db.mysqlPool) {
      try {
        const r = await db.query(`SELECT TABLE_NAME as name, (COALESCE(DATA_LENGTH,0) + COALESCE(INDEX_LENGTH,0)) as bytes, COALESCE(TABLE_ROWS,0) as rows_count FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() ORDER BY (COALESCE(DATA_LENGTH,0) + COALESCE(INDEX_LENGTH,0)) DESC LIMIT 25`);
        tableSizes = r.rows || [];
      } catch (me) {
        tableSizes = [];
      }
    } else if (db.poolMain) {
      try {
        const r = await db.query(`SELECT relname as name, pg_total_relation_size(relid) as bytes, n_live_tup as rows_count FROM pg_stat_user_tables ORDER BY pg_total_relation_size(relid) DESC LIMIT 25`);
        tableSizes = r.rows || [];
      } catch (pe) {
        tableSizes = [];
      }
    } else {
      try {
        const r = await db.query(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`);
        const list = r.rows || [];
        tableSizes = [];
        for (const t of list) {
          try {
            const cnt = await db.query(`SELECT COUNT(*) as c FROM "${t.name}"`);
            const count = cnt.rows?.[0]?.c || 0;
            tableSizes.push({ name: t.name, bytes: count * 512 + 1024, rows_count: count });
          } catch (e) {
            tableSizes.push({ name: t.name, bytes: 1024, rows_count: 0 });
          }
        }
        tableSizes.sort((a, b) => b.bytes - a.bytes);
      } catch (se) {
        tableSizes = [];
      }
    }

    let diskUsed = 0;
    try {
      const uploadsDir = path.join(__dirname, '..', 'static', 'uploads');
      const walk = (dir) => {
        let total = 0;
        for (const f of fs.readdirSync(dir)) {
          const full = path.join(dir, f);
          const st = fs.statSync(full);
          if (st.isDirectory()) total += walk(full);
          else total += st.size;
        }
        return total;
      };
      if (fs.existsSync(uploadsDir)) diskUsed = walk(uploadsDir);
    } catch (e) {}

    const memUsage = process.memoryUsage();
    res.json({
      success: true,
      db_latency_ms: dbLatencyMs,
      uptime_seconds: process.uptime(),
      memory_mb: Math.round(memUsage.rss / 1024 / 1024),
      heap_mb: Math.round(memUsage.heapUsed / 1024 / 1024),
      node_version: process.version,
      disk_uploads_bytes: diskUsed,
      table_sizes: tableSizes,
      timestamp: new Date().toISOString(),
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Generic export endpoint (full table)
router.get('/maintenance/export/:entity', async (req, res) => {
  const allowed = ['users', 'schools', 'books', 'transactions', 'digital_content', 'advertisements', 'notifications', 'logs'];
  if (!allowed.includes(req.params.entity)) return res.status(400).json({ error: 'unknown entity' });
  try {
    const r = await db.query(`SELECT * FROM ${req.params.entity}`);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=${req.params.entity}_export.csv`);
    const headers = (r.rows && r.rows[0]) ? Object.keys(r.rows[0]) : [];
    res.send(buildCSV(headers, r.rows || []));
  } catch (err) { res.status(500).send('Export Error: ' + err.message); }
});

// ─── E. Notifications: schedule + delivery status ────────────────────
router.post('/notifications/schedule', async (req, res) => {
  const { message, type, scope, school_code, role_target, user_id, run_at } = req.body;
  if (!message || !run_at) return res.status(400).json({ error: 'message and run_at required' });
  if (!scope) return res.status(400).json({ error: 'scope required' });
  try {
    await db.query(
      `INSERT INTO scheduled_notifications
        (message, type, scope, school_code, role_target, user_id, run_at, status, created_by, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'pending',$8,NOW())`,
      [message, type || 'info', scope, school_code || null, role_target || null,
       user_id || null, run_at, req.session.user_id]
    );
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/notifications/scheduled', async (req, res) => {
  const { status } = req.query;
  try {
    let where = '1=1';
    const params = [];
    if (status) { params.push(status); where += ` AND status = $${params.length}`; }
    const r = await db.query(`SELECT * FROM scheduled_notifications WHERE ${where} ORDER BY run_at DESC LIMIT 100`, params);
    res.json({ success: true, scheduled: r.rows || [] });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/notifications/scheduled/:id/cancel', async (req, res) => {
  try {
    await db.query(`UPDATE scheduled_notifications SET status = 'cancelled' WHERE id = $1 AND status = 'pending'`, [req.params.id]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/notifications/scheduled/:id/delete', async (req, res) => {
  try {
    await db.query(`DELETE FROM scheduled_notifications WHERE id = $1`, [req.params.id]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/notifications/status', async (req, res) => {
  try {
    const [byType, byRead, total] = await Promise.all([
      db.query(`SELECT type, COUNT(*) as c FROM notifications GROUP BY type`),
      db.query(`SELECT SUM(CASE WHEN is_read = 1 OR read_at IS NOT NULL THEN 1 ELSE 0 END) as read_count,
                       SUM(CASE WHEN is_read = 0 AND read_at IS NULL THEN 1 ELSE 0 END) as unread_count,
                       COUNT(*) as total FROM notifications`),
      db.query(`SELECT COUNT(*) as c FROM notifications`),
    ]);
    res.json({ success: true, by_type: byType.rows || [], summary: (byRead.rows && byRead.rows[0]) || {}, total: safeInt(total.rows[0]?.c || 0) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ─── F. Additional Reports (all 13) ──────────────────────────────────
function sendCSV(res, filename, headers, rows) {
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename=${filename}`);
  res.send(buildCSV(headers, rows || []));
}

router.get('/export/schools', async (req, res) => {
  try {
    const r = await db.query(`SELECT * FROM schools ORDER BY created_at DESC`);
    const headers = r.rows && r.rows[0] ? Object.keys(r.rows[0]) : ['school_code','name'];
    sendCSV(res, 'schools_export.csv', headers, r.rows);
  } catch (err) { res.status(500).send('Export Error: ' + err.message); }
});

router.get('/export/students', async (req, res) => {
  try {
    const r = await db.query(`SELECT id, name, phone, email, school_code, class, section, admission_no, is_banned, created_at FROM users WHERE role = 'student' ORDER BY school_code, name`);
    sendCSV(res, 'students_export.csv', ['id','name','phone','email','school_code','class','section','admission_no','is_banned','created_at'], r.rows);
  } catch (err) { res.status(500).send('Export Error'); }
});

router.get('/export/teachers', async (req, res) => {
  try {
    const r = await db.query(`SELECT id, name, phone, email, school_code, is_banned, created_at FROM users WHERE role = 'teacher' ORDER BY school_code, name`);
    sendCSV(res, 'teachers_export.csv', ['id','name','phone','email','school_code','is_banned','created_at'], r.rows);
  } catch (err) { res.status(500).send('Export Error'); }
});

router.get('/export/librarians', async (req, res) => {
  try {
    const r = await db.query(`SELECT id, name, phone, email, school_code, is_banned, created_at FROM users WHERE role = 'librarian' ORDER BY school_code, name`);
    sendCSV(res, 'librarians_export.csv', ['id','name','phone','email','school_code','is_banned','created_at'], r.rows);
  } catch (err) { res.status(500).send('Export Error'); }
});

router.get('/export/reading-stats', async (req, res) => {
  try {
    const r = await db.query(`
      SELECT u.id, u.name, u.school_code, u.role,
             t.total_books_borrowed, t.currently_borrowed,
             t.total_books_read, COALESCE(u.reading_streak, 0) as reading_streak
      FROM users u
      LEFT JOIN (
        SELECT user_id,
               COUNT(*) as total_books_borrowed,
               SUM(CASE WHEN return_date IS NULL THEN 1 ELSE 0 END) as currently_borrowed,
               SUM(CASE WHEN return_date IS NOT NULL THEN 1 ELSE 0 END) as total_books_read
        FROM transactions GROUP BY user_id
      ) t ON t.user_id = u.id
      WHERE u.role IN ('student', 'teacher')
      ORDER BY u.school_code, u.name
    `);
    sendCSV(res, 'reading_stats.csv', ['id','name','school_code','role','total_books_borrowed','currently_borrowed','total_books_read','reading_streak'], r.rows);
  } catch (err) { res.status(500).send('Export Error: ' + err.message); }
});

router.get('/export/community-uploads', async (req, res) => {
  try {
    const r = await db.query(`SELECT id, title, category, subject, school_code, status, views, downloads, created_at FROM digital_content WHERE school_code IS NOT NULL AND school_code <> 'GLOBAL' ORDER BY created_at DESC`);
    sendCSV(res, 'community_uploads.csv', ['id','title','category','subject','school_code','status','views','downloads','created_at'], r.rows);
  } catch (err) { res.status(500).send('Export Error: ' + err.message); }
});

router.get('/export/digital-usage', async (req, res) => {
  try {
    const r = await db.query(`SELECT dc.id, dc.title, dc.category, dc.school_code,
                                      dc.views, dc.downloads,
                                      COUNT(DISTINCT COALESCE(rp.student_id, rp.id)) as unique_readers,
                                      COUNT(rp.id) as sessions
                               FROM digital_content dc
                               LEFT JOIN reading_progress rp ON rp.content_id = dc.id
                               WHERE dc.school_code IS NOT NULL AND dc.school_code <> 'GLOBAL'
                               GROUP BY dc.id, dc.title, dc.category, dc.school_code, dc.views, dc.downloads
                               ORDER BY dc.views DESC`);
    sendCSV(res, 'digital_usage.csv', ['id','title','category','school_code','views','downloads','unique_readers','sessions'], r.rows);
  } catch (err) { res.status(500).send('Export Error: ' + err.message); }
});

router.get('/export/global-usage', async (req, res) => {
  try {
    const r = await db.query(`SELECT dc.id, dc.title, dc.category, dc.school_code,
                                      dc.views, dc.downloads,
                                      COUNT(DISTINCT COALESCE(rp.student_id, rp.id)) as unique_readers,
                                      COUNT(rp.id) as sessions
                               FROM digital_content dc
                               LEFT JOIN reading_progress rp ON rp.content_id = dc.id
                               WHERE dc.school_code = 'GLOBAL'
                               GROUP BY dc.id, dc.title, dc.category, dc.school_code, dc.views, dc.downloads
                               ORDER BY dc.views DESC`);
    sendCSV(res, 'global_usage.csv', ['id','title','category','school_code','views','downloads','unique_readers','sessions'], r.rows);
  } catch (err) { res.status(500).send('Export Error: ' + err.message); }
});

router.get('/export/advertisements', async (req, res) => {
  try {
    const r = await db.query(`SELECT id, title, subtitle, status, target_section, priority, start_time, end_time, impressions, clicks FROM advertisements ORDER BY created_at DESC`);
    sendCSV(res, 'advertisements.csv', ['id','title','subtitle','status','target_section','priority','start_time','end_time','impressions','clicks'], r.rows);
  } catch (err) { res.status(500).send('Export Error'); }
});

router.get('/export/ai-search-usage', async (req, res) => {
  try {
    // read from logs where module = 'ai_search'
    const r = await db.query(`SELECT id, user_id, action, ip_address, created_at FROM logs WHERE module = 'ai_search' ORDER BY created_at DESC LIMIT 5000`);
    sendCSV(res, 'ai_search_usage.csv', ['id','user_id','action','ip_address','created_at'], r.rows);
  } catch (err) { res.status(500).send('Export Error'); }
});

// Direct CSV Export
router.get('/backups/export', async (req, res) => {
  try {
    const users = await db.query('SELECT id, name, phone, email, role, school_code FROM users');
    const schools = await db.query('SELECT * FROM schools');
    const books = await db.query('SELECT id, title, author, isbn, school_code FROM books');
    let csv = '# LIBRIKA SYSTEM DATABASE EXPORT\n';
    csv += '# SCHOOLS\n' + buildCSV(['id','school_code','name','status'], schools.rows || []) + '\n\n';
    csv += '# USERS\n' + buildCSV(['id','name','phone','email','role','school_code'], users.rows || []) + '\n\n';
    csv += '# BOOKS\n' + buildCSV(['id','title','author','isbn','school_code'], books.rows || []);
    
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=librika_full_backup.csv');
    res.send(csv);
  } catch (err) {
    res.status(500).send('Export error: ' + err.message);
  }
});

// ── AI Assistant Route ──────────────────────────────────────────────
router.get(['/ai', '/ai-chat'], (req, res) => {
  try {
    res.render('student_ai', {
      title: 'AI Assistant - librika.in',
      active: 'ai',
      notifCount: 0,
      school_name: 'E-Pathshala Network'
    });
  } catch(err) {
    res.redirect('/superadmin');
  }
});

// ─────────────────────────────────────────────
//  SUPER ADMIN SUPPORT HELPDESK & TICKETS API
// ─────────────────────────────────────────────

router.get('/support', (req, res) => {
  res.redirect('/super-admin#support');
});

router.get('/api/support/tickets', async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(5, parseInt(req.query.limit, 10) || 15));
    const offset = (page - 1) * limit;

    const ticketTypeFilter = (req.query.ticket_type || 'all').trim().toLowerCase();
    const statusFilter = (req.query.status || 'all').trim().toLowerCase();
    const priorityFilter = (req.query.priority || 'all').trim().toLowerCase();
    const categoryFilter = (req.query.category || 'all').trim().toLowerCase();
    const schoolFilter = (req.query.school || 'all').trim();
    const roleFilter = (req.query.role || 'all').trim().toLowerCase();
    const search = (req.query.search || '').trim();

    const whereClauses = [];
    const params = [];

    // 1. Two-Tier Ticket Type Filter: Logged vs Unlogged vs All
    if (ticketTypeFilter === 'logged') {
      whereClauses.push(`(st.ticket_type = 'logged' OR (st.user_id > 0 AND LOWER(COALESCE(st.user_role, '')) != 'visitor'))`);
    } else if (ticketTypeFilter === 'unlogged') {
      whereClauses.push(`(st.ticket_type = 'unlogged' OR st.user_id = 0 OR st.user_id IS NULL OR LOWER(COALESCE(st.user_role, '')) = 'visitor')`);
    }

    // 2. Status Filter (including 'closed')
    if (statusFilter !== 'all') {
      if (statusFilter === 'in_progress') {
        whereClauses.push(`(LOWER(st.status) = 'in_progress' OR LOWER(st.status) = 'pending')`);
      } else {
        params.push(statusFilter);
        whereClauses.push(`LOWER(st.status) = $${params.length}`);
      }
    }

    if (priorityFilter !== 'all') {
      params.push(priorityFilter);
      whereClauses.push(`LOWER(st.priority) = $${params.length}`);
    }

    if (categoryFilter !== 'all') {
      params.push(categoryFilter);
      whereClauses.push(`LOWER(st.category) = $${params.length}`);
    }

    if (schoolFilter !== 'all' && schoolFilter !== '') {
      params.push(schoolFilter);
      whereClauses.push(`st.school_code = $${params.length}`);
    }

    if (roleFilter !== 'all') {
      params.push(roleFilter);
      whereClauses.push(`(LOWER(st.user_role) = $${params.length} OR LOWER(COALESCE(u.role, '')) = $${params.length})`);
    }

    if (search) {
      params.push(`%${search.toLowerCase()}%`);
      const pIdx = params.length;
      whereClauses.push(`(
        LOWER(st.subject) LIKE $${pIdx} OR 
        LOWER(st.message) LIKE $${pIdx} OR 
        LOWER(COALESCE(st.user_name, '')) LIKE $${pIdx} OR 
        LOWER(COALESCE(st.visitor_email, '')) LIKE $${pIdx} OR 
        LOWER(COALESCE(st.visitor_phone, '')) LIKE $${pIdx} OR 
        LOWER(COALESCE(u.name, '')) LIKE $${pIdx} OR 
        LOWER(COALESCE(u.email, '')) LIKE $${pIdx} OR 
        LOWER(COALESCE(u.phone, '')) LIKE $${pIdx} OR 
        LOWER(COALESCE(st.school_code, '')) LIKE $${pIdx}
      )`);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    // Overall KPI Stats (across all tickets)
    const statsQuery = `
      SELECT 
        COUNT(*) as total,
        COUNT(CASE WHEN LOWER(status) = 'open' THEN 1 END) as open_count,
        COUNT(CASE WHEN LOWER(status) = 'in_progress' OR LOWER(status) = 'pending' THEN 1 END) as in_progress_count,
        COUNT(CASE WHEN LOWER(status) = 'resolved' THEN 1 END) as resolved_count,
        COUNT(CASE WHEN LOWER(status) = 'closed' THEN 1 END) as closed_count,
        COUNT(CASE WHEN ticket_type = 'unlogged' OR user_id = 0 OR LOWER(user_role) = 'visitor' THEN 1 END) as unlogged_count,
        COUNT(CASE WHEN ticket_type = 'logged' OR (user_id > 0 AND LOWER(user_role) != 'visitor') THEN 1 END) as logged_count,
        COUNT(CASE WHEN LOWER(priority) = 'urgent' OR LOWER(priority) = 'high' THEN 1 END) as urgent_count
      FROM support_tickets
    `;
    const statsRes = await db.query(statsQuery).catch(() => ({ rows: [{}] }));
    const sRow = statsRes.rows[0] || {};
    const stats = {
      total: safeInt(sRow.total || sRow['COUNT(*)'], 0),
      open: safeInt(sRow.open_count, 0),
      in_progress: safeInt(sRow.in_progress_count, 0),
      resolved: safeInt(sRow.resolved_count, 0),
      closed: safeInt(sRow.closed_count, 0),
      unlogged: safeInt(sRow.unlogged_count, 0),
      logged: safeInt(sRow.logged_count, 0),
      urgent: safeInt(sRow.urgent_count, 0)
    };

    // Filtered count
    const countSql = `
      SELECT COUNT(*) as total
      FROM support_tickets st
      LEFT JOIN users u ON st.user_id = u.id
      ${whereSql}
    `;
    const countRes = await db.query(countSql, params).catch(() => ({ rows: [{ total: 0 }] }));
    const filteredTotal = safeInt(countRes.rows[0]?.total || countRes.rows[0]?.['COUNT(*)'], 0);

    // Filtered page query with two-tier contacts and AI attributes
    const dataSql = `
      SELECT 
        st.id,
        st.user_id,
        st.user_role,
        COALESCE(st.user_name, u.name, 'Patron') as user_name,
        COALESCE(st.ticket_type, CASE WHEN st.user_id = 0 OR LOWER(st.user_role) = 'visitor' THEN 'unlogged' ELSE 'logged' END) as ticket_type,
        st.visitor_email,
        st.visitor_phone,
        COALESCE(st.visitor_email, u.email) as contact_email,
        COALESCE(st.visitor_phone, u.phone) as contact_phone,
        st.ai_triage_reply,
        st.ai_status,
        st.assigned_to,
        st.category,
        st.subject,
        st.message,
        st.priority,
        st.status,
        st.reply,
        st.school_code,
        st.closed_at,
        st.created_at,
        st.updated_at,
        u.email as user_email,
        u.phone as user_phone,
        u.role as account_role,
        COALESCE(s.name, st.school_code, 'Direct Patron') as school_name
      FROM support_tickets st
      LEFT JOIN users u ON st.user_id = u.id
      LEFT JOIN schools s ON st.school_code = s.school_code
      ${whereSql}
      ORDER BY 
        CASE WHEN LOWER(st.status) = 'open' THEN 1 WHEN LOWER(st.status) = 'in_progress' THEN 2 WHEN LOWER(st.status) = 'resolved' THEN 3 ELSE 4 END,
        CASE WHEN LOWER(st.priority) = 'urgent' THEN 1 WHEN LOWER(st.priority) = 'high' THEN 2 ELSE 3 END,
        st.id DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `;
    const dataParams = [...params, limit, offset];
    const dataRes = await db.query(dataSql, dataParams).catch(err => {
      console.error('[SA Support Tickets Query Error]:', err);
      return { rows: [] };
    });

    // Unique schools list for filter
    const schoolsRes = await db.query(
      `SELECT DISTINCT school_code, name FROM schools ORDER BY name ASC`
    ).catch(() => ({ rows: [] }));

    res.json({
      success: true,
      stats,
      tickets: dataRes.rows || [],
      schools: schoolsRes.rows || [],
      pagination: {
        page,
        limit,
        total: filteredTotal,
        totalPages: Math.ceil(filteredTotal / limit) || 1
      }
    });
  } catch (err) {
    console.error('Failed to fetch support tickets for super admin:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/api/support/ticket/:id', async (req, res) => {
  const ticketId = req.params.id;
  try {
    const r = await db.query(`
      SELECT 
        st.*,
        COALESCE(st.ticket_type, CASE WHEN st.user_id = 0 OR LOWER(st.user_role) = 'visitor' THEN 'unlogged' ELSE 'logged' END) as ticket_type,
        COALESCE(st.visitor_email, u.email) as contact_email,
        COALESCE(st.visitor_phone, u.phone) as contact_phone,
        u.email as user_email,
        u.phone as user_phone,
        u.role as account_role,
        COALESCE(s.name, st.school_code, 'Direct Patron') as school_name
      FROM support_tickets st
      LEFT JOIN users u ON st.user_id = u.id
      LEFT JOIN schools s ON st.school_code = s.school_code
      WHERE st.id = $1
    `, [ticketId]);

    if (!r.rows || r.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Ticket not found' });
    }

    const ticket = r.rows[0];

    // History from same user (if user_id > 0)
    let userHistory = [];
    if (ticket.user_id && ticket.user_id > 0) {
      const historyRes = await db.query(`
        SELECT id, subject, status, priority, created_at
        FROM support_tickets
        WHERE user_id = $1 AND id != $2
        ORDER BY id DESC LIMIT 5
      `, [ticket.user_id, ticketId]).catch(() => ({ rows: [] }));
      userHistory = historyRes.rows || [];
    } else if (ticket.visitor_email) {
      const historyRes = await db.query(`
        SELECT id, subject, status, priority, created_at
        FROM support_tickets
        WHERE visitor_email = $1 AND id != $2
        ORDER BY id DESC LIMIT 5
      `, [ticket.visitor_email, ticketId]).catch(() => ({ rows: [] }));
      userHistory = historyRes.rows || [];
    }

    res.json({
      success: true,
      ticket,
      user_history: userHistory
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/api/support/ticket/:id/reply', async (req, res) => {
  const ticketId = req.params.id;
  const { reply, status, notify_user, send_email } = req.body;

  if (!reply || !reply.trim()) {
    return res.status(400).json({ success: false, error: 'Reply text cannot be empty' });
  }

  try {
    const tRes = await db.query(`
      SELECT st.*, u.email as user_email, u.name as user_full_name
      FROM support_tickets st
      LEFT JOIN users u ON st.user_id = u.id
      WHERE st.id = $1
    `, [ticketId]);

    if (!tRes.rows || tRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Ticket not found' });
    }
    const ticket = tRes.rows[0];
    const newStatus = status || 'resolved';
    const isClosed = newStatus.toLowerCase() === 'closed';
    const isUnlogged = ticket.ticket_type === 'unlogged' || !ticket.user_id || ticket.user_id === 0 || ticket.user_role === 'visitor';
    const recipientEmail = isUnlogged ? (ticket.visitor_email || ticket.contact_email) : (ticket.user_email || ticket.visitor_email);

    // Update database
    if (isClosed) {
      await db.query(
        `UPDATE support_tickets 
         SET reply = $1, status = $2, closed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP 
         WHERE id = $3`,
        [reply.trim(), newStatus, ticketId]
      );
    } else {
      await db.query(
        `UPDATE support_tickets 
         SET reply = $1, status = $2, closed_at = NULL, updated_at = CURRENT_TIMESTAMP 
         WHERE id = $3`,
        [reply.trim(), newStatus, ticketId]
      );
    }

    // 1. Dispatch Gmail email if requested or if unlogged ticket
    let emailSent = false;
    let emailError = null;
    const shouldSendEmail = (send_email === true || send_email === 'true' || send_email === '1') || 
                           (isUnlogged && send_email !== false && send_email !== 'false' && send_email !== '0');

    if (shouldSendEmail && recipientEmail) {
      const mailResult = await sendTicketReplyEmail({
        to: recipientEmail,
        subject: ticket.subject,
        replyText: reply.trim(),
        ticketId: ticket.id,
        userName: ticket.user_name || ticket.user_full_name || (isUnlogged ? 'Visitor' : 'Patron'),
        isUnlogged,
        senderName: (req.session && req.session.user_name) || 'Super Administrator'
      });
      emailSent = mailResult.success;
      if (!mailResult.success) emailError = mailResult.error;
    }

    // 2. Dispatch real-time in-app notification to the ticket owner if logged in
    if (!isUnlogged && notify_user !== false && ticket.user_id && ticket.user_id > 0) {
      const io = req.app.get('io');
      const targetUrl = ticket.user_role === 'student' ? '/student?module=support' : '/admin?module=support';
      await notificationService.notifyUser({
        io,
        userId: ticket.user_id,
        schoolCode: ticket.school_code || 'GLOBAL',
        title: `Support Ticket #${ticket.id} Updated: ${ticket.subject}`,
        message: reply.trim().substring(0, 150) + (reply.trim().length > 150 ? '...' : ''),
        type: 'support_reply',
        url: targetUrl
      }).catch(err => console.warn('Could not dispatch ticket update push/notification:', err.message));
    }

    try {
      logActivity(req, 'SUPPORT_TICKET_REPLIED', { 
        ticketId, 
        status: newStatus, 
        isUnlogged, 
        emailSent, 
        recipient: recipientEmail 
      });
    } catch (e) {}

    res.json({
      success: true,
      message: emailSent 
        ? `Reply sent via Gmail to ${recipientEmail} and ticket updated successfully.` 
        : `Reply recorded and ticket updated successfully.`,
      status: newStatus,
      email_sent: emailSent,
      recipient: recipientEmail,
      email_error: emailError
    });
  } catch (err) {
    console.error('Failed to submit ticket reply:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/api/support/ticket/:id/ai-triage', async (req, res) => {
  const ticketId = req.params.id;
  try {
    const intakeRes = await processTicketIntake(ticketId, req.app.get('io'));
    if (!intakeRes || !intakeRes.success) {
      return res.status(400).json({ success: false, error: intakeRes?.error || 'AI triage failed' });
    }
    res.json({
      success: true,
      message: 'Ticket successfully re-triaged with AI assistant.',
      ai_reply: intakeRes.aiReply,
      ai_status: intakeRes.aiStatus
    });
  } catch (err) {
    console.error('AI triage error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/api/support/ticket/:id/status', async (req, res) => {
  const ticketId = req.params.id;
  const { status } = req.body;
  const validStatuses = ['open', 'in_progress', 'resolved', 'closed'];

  if (!status || !validStatuses.includes(status.toLowerCase())) {
    return res.status(400).json({ success: false, error: 'Invalid status' });
  }

  try {
    const isClosed = status.toLowerCase() === 'closed';
    if (isClosed) {
      await db.query(
        `UPDATE support_tickets SET status = $1, closed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
        [status.toLowerCase(), ticketId]
      );
    } else {
      await db.query(
        `UPDATE support_tickets SET status = $1, closed_at = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
        [status.toLowerCase(), ticketId]
      );
    }
    try {
      logActivity(req, 'SUPPORT_TICKET_STATUS_CHANGED', { ticketId, status });
    } catch (e) {}
    res.json({ success: true, message: `Status updated to ${status}` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/api/support/ticket/:id/priority', async (req, res) => {
  const ticketId = req.params.id;
  const { priority } = req.body;
  const validPriorities = ['urgent', 'high', 'normal', 'low'];

  if (!priority || !validPriorities.includes(priority.toLowerCase())) {
    return res.status(400).json({ success: false, error: 'Invalid priority' });
  }

  try {
    await db.query(
      `UPDATE support_tickets SET priority = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
      [priority.toLowerCase(), ticketId]
    );
    res.json({ success: true, message: `Priority updated to ${priority}` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/api/support/ticket/create', async (req, res) => {
  const { user_id, user_name, user_role, school_code, category, subject, message, priority } = req.body;

  if (!subject || !message) {
    return res.status(400).json({ success: false, error: 'Subject and message are required' });
  }

  try {
    const ins = await db.query(
      `INSERT INTO support_tickets 
       (user_id, user_role, user_name, category, subject, message, priority, status, school_code)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'open', $8)`,
      [
        user_id || req.session.user_id || 1,
        user_role || 'super_admin',
        user_name || req.session.user_name || 'Super Admin',
        category || 'general',
        subject.trim(),
        message.trim(),
        priority || 'normal',
        school_code || 'GLOBAL'
      ]
    );

    const ticketId = ins.lastId || ins.rows?.[0]?.id || null;
    res.json({ success: true, message: 'Ticket created successfully', ticketId });
  } catch (err) {
    console.error('Failed to create support ticket:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete('/api/support/ticket/:id', async (req, res) => {
  const ticketId = req.params.id;
  try {
    const tRes = await db.query('SELECT * FROM support_tickets WHERE id = $1', [ticketId]);
    if (tRes && tRes.rows && tRes.rows[0]) {
      assertCanDeleteTicket(tRes.rows[0]);
    }
    await db.query('DELETE FROM support_tickets WHERE id = $1', [ticketId]);
    try {
      logActivity(req, 'SUPPORT_TICKET_DELETED', { ticketId });
    } catch (e) {}
    res.json({ success: true, message: 'Ticket deleted successfully' });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

router.get('/api/support/export', async (req, res) => {
  try {
    const r = await db.query(`
      SELECT 
        st.id,
        st.created_at,
        st.user_name,
        st.user_role,
        st.school_code,
        st.category,
        st.priority,
        st.status,
        st.subject,
        st.message,
        st.reply,
        st.updated_at,
        u.email as user_email,
        u.phone as user_phone,
        COALESCE(s.name, st.school_code) as school_name
      FROM support_tickets st
      LEFT JOIN users u ON st.user_id = u.id
      LEFT JOIN schools s ON st.school_code = s.school_code
      ORDER BY st.id DESC
    `);
    const headers = [
      'Ticket ID', 'Created Date', 'User Name', 'Role', 'School Code',
      'School Name', 'Phone', 'Email', 'Category', 'Priority', 'Status',
      'Subject', 'Message', 'Reply', 'Updated Date'
    ];
    const rows = (r.rows || []).map(row => ({
      'Ticket ID': `#TKT-${row.id}`,
      'Created Date': row.created_at || '',
      'User Name': row.user_name || '',
      'Role': row.user_role || '',
      'School Code': row.school_code || '',
      'School Name': row.school_name || '',
      'Phone': row.user_phone || '',
      'Email': row.user_email || '',
      'Category': row.category || '',
      'Priority': row.priority || '',
      'Status': row.status || '',
      'Subject': row.subject || '',
      'Message': (row.message || '').replace(/\r?\n/g, ' '),
      'Reply': (row.reply || '').replace(/\r?\n/g, ' '),
      'Updated Date': row.updated_at || ''
    }));
    const csvContent = buildCSV(headers, rows);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=librika_support_tickets_${Date.now()}.csv`);
    res.send(csvContent);
  } catch (err) {
    res.status(500).send('CSV export error: ' + err.message);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Super Admin Community Reports & Content Moderation Endpoints
// ─────────────────────────────────────────────────────────────────────────────
router.get('/api/community/reports', async (req, res) => {
  try {
    const status = (req.query.status || 'all').trim().toLowerCase();
    const search = (req.query.search || '').trim();

    let whereClause = 'WHERE 1=1';
    const params = [];

    if (status === 'pending') {
      whereClause += " AND r.status = 'pending'";
    } else if (status === 'resolved') {
      whereClause += " AND r.status != 'pending'";
    }

    if (search) {
      params.push(`%${search}%`);
      const pIdx = params.length;
      whereClause += ` AND (r.reason LIKE $${pIdx} OR r.details LIKE $${pIdx} OR r.reporter_name LIKE $${pIdx} OR p.title LIKE $${pIdx} OR p.author_name LIKE $${pIdx})`;
    }

    const reportsRes = await db.query(`
      SELECT r.id, r.post_id, r.reporter_id, r.reporter_name, r.reason, r.details,
             r.status, r.created_at, r.resolved_by, r.resolved_at, r.resolution_action,
             p.title as post_title, p.content as post_content, p.author_name, p.author_role,
             p.author_id, p.category as post_category, p.attachment_url, p.attachment_name
      FROM community_reports r
      LEFT JOIN community_posts p ON r.post_id = p.id
      ${whereClause}
      ORDER BY (CASE WHEN r.status = 'pending' THEN 1 ELSE 2 END), r.created_at DESC
      LIMIT 100
    `, params);

    res.json({
      success: true,
      reports: reportsRes.rows || []
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/api/community/reports/:id/action', async (req, res) => {
  try {
    const reportId = parseInt(req.params.id, 10);
    const action = String(req.body.action || '').trim().toLowerCase();
    const notes = (req.body.notes || '').trim();
    const adminName = req.session.name || req.session.username || 'Super Administrator';

    const rRes = await db.query('SELECT * FROM community_reports WHERE id = $1', [reportId]);
    if (!rRes.rows || rRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Report not found.' });
    }
    const report = rRes.rows[0];
    const postId = report.post_id;

    if (action === 'delete_post') {
      if (postId > 0) {
        await db.query('DELETE FROM community_comments WHERE post_id = $1', [postId]).catch(() => {});
        await db.query('DELETE FROM community_likes WHERE post_id = $1', [postId]).catch(() => {});
        await db.query('DELETE FROM community_posts WHERE id = $1', [postId]).catch(() => {});
      }

      await db.query(`
        UPDATE community_reports
        SET status = 'resolved',
            resolution_action = 'deleted_post',
            resolved_by = $1,
            resolved_at = CURRENT_TIMESTAMP
        WHERE id = $2
      `, [adminName, reportId]);

      return res.json({ success: true, message: `Offending post #${postId} deleted and report resolved.` });
    }

    if (action === 'ban_user') {
      let authorId = null;
      if (postId > 0) {
        const pCheck = await db.query('SELECT author_id FROM community_posts WHERE id = $1', [postId]);
        authorId = pCheck.rows?.[0]?.author_id;
        await db.query('DELETE FROM community_comments WHERE post_id = $1', [postId]).catch(() => {});
        await db.query('DELETE FROM community_likes WHERE post_id = $1', [postId]).catch(() => {});
        await db.query('DELETE FROM community_posts WHERE id = $1', [postId]).catch(() => {});
      }

      if (authorId) {
        await db.query("UPDATE users SET status = 'suspended' WHERE id = $1", [authorId]).catch(() => {});
      }

      await db.query(`
        UPDATE community_reports
        SET status = 'resolved',
            resolution_action = 'banned_user',
            resolved_by = $1,
            resolved_at = CURRENT_TIMESTAMP
        WHERE id = $2
      `, [adminName, reportId]);

      return res.json({ success: true, message: `Author suspended, post #${postId} removed, and report resolved.` });
    }

    if (action === 'dismiss') {
      await db.query(`
        UPDATE community_reports
        SET status = 'dismissed',
            resolution_action = 'dismissed',
            resolved_by = $1,
            resolved_at = CURRENT_TIMESTAMP
        WHERE id = $2
      `, [adminName, reportId]);

      return res.json({ success: true, message: `Report #${reportId} dismissed.` });
    }

    res.status(400).json({ success: false, error: 'Invalid action. Expected delete_post, ban_user, or dismiss.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Super Admin Action Approvals & Guardrails Endpoints
// ─────────────────────────────────────────────────────────────────────────────
router.get('/api/approvals', async (req, res) => {
  try {
    const status = (req.query.status || 'all').trim().toLowerCase();
    const search = (req.query.search || '').trim();

    let whereClause = 'WHERE 1=1';
    const params = [];

    if (status && status !== 'all') {
      params.push(status);
      whereClause += ` AND a.status = $${params.length}`;
    }

    if (search) {
      params.push(`%${search}%`);
      const pIdx = params.length;
      whereClause += ` AND (a.target_title LIKE $${pIdx} OR a.requester_name LIKE $${pIdx} OR a.action_type LIKE $${pIdx} OR a.reason LIKE $${pIdx})`;
    }

    const approvalsRes = await db.query(`
      SELECT a.id, a.action_type, a.target_id, a.target_title, a.requester_id, a.requester_name,
             a.requester_role, a.payload, a.reason, a.status, a.reviewed_by, a.reviewed_at,
             a.review_notes, a.created_at
      FROM action_approvals a
      ${whereClause}
      ORDER BY (CASE WHEN a.status = 'pending' THEN 1 ELSE 2 END), a.created_at DESC
      LIMIT 100
    `, params);

    res.json({
      success: true,
      approvals: approvalsRes.rows || []
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/api/approvals', async (req, res) => {
  try {
    const { action_type, target_id = null, target_title, payload = {}, reason = 'Direct submission' } = req.body;
    if (!action_type || !target_title) {
      return res.status(400).json({ success: false, error: 'action_type and target_title are required' });
    }
    const payloadStr = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const result = await db.query(`
      INSERT INTO action_approvals (action_type, target_id, target_title, requester_id, requester_name, requester_role, payload, reason, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending')
    `, [
      action_type,
      target_id ? String(target_id) : null,
      target_title,
      String(req.session.user_id || req.session.userId || 0),
      req.session.name || req.session.username || 'Administrator',
      req.session.role || 'super_admin',
      payloadStr,
      reason
    ]);
    res.json({ success: true, message: 'Action approval request submitted successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/api/approvals/:id/approve', async (req, res) => {
  try {
    const approvalId = parseInt(req.params.id, 10);
    const adminName = req.session.name || req.session.username || 'Super Administrator';

    const aRes = await db.query('SELECT * FROM action_approvals WHERE id = $1', [approvalId]);
    if (!aRes.rows || aRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Approval request not found.' });
    }
    const item = aRes.rows[0];
    if (item.status !== 'pending') {
      return res.status(400).json({ success: false, error: `Request already marked as ${item.status}.` });
    }

    let payload = {};
    try { payload = JSON.parse(item.payload || '{}'); } catch (e) {}

    // Execute the underlying action based on action_type
    const actionType = item.action_type;
    const isMySQL = !!db.mysqlPool;

    if (actionType === 'add_slang') {
      const { word, category = 'abusive', severity = 'high', language = 'universal' } = payload;
      if (word) {
        if (isMySQL) {
          await db.query(`
            INSERT INTO slang_dictionary (word, category, severity, language)
            VALUES ($1, $2, $3, $4)
            ON DUPLICATE KEY UPDATE category = $2, severity = $3, language = $4
          `, [word, category, severity, language]);
        } else {
          await db.query(`
            INSERT OR IGNORE INTO slang_dictionary (word, category, severity, language)
            VALUES ($1, $2, $3, $4)
          `, [word, category, severity, language]);
        }
        try {
          const { invalidateSlangCache } = require('../services/communityModerationEngine');
          invalidateSlangCache();
        } catch (e) {}
      }
    } else if (actionType === 'delete_slang') {
      const { id, word } = payload;
      if (id) {
        await db.query('DELETE FROM slang_dictionary WHERE id = $1', [id]);
      } else if (word) {
        await db.query('DELETE FROM slang_dictionary WHERE word = $1', [word]);
      }
      try {
        const { invalidateSlangCache } = require('../services/communityModerationEngine');
        invalidateSlangCache();
      } catch (e) {}
    } else if (actionType === 'delete_book') {
      const { id } = payload;
      const bookId = id || item.target_id;
      if (bookId) {
        await db.query('DELETE FROM book_copies WHERE book_id = $1', [bookId]).catch(() => {});
        await db.query('DELETE FROM books WHERE id = $1', [bookId]).catch(() => {});
      }
    } else if (actionType === 'delete_user') {
      const { id } = payload;
      const userId = id || item.target_id;
      if (userId) {
        await db.query("UPDATE users SET status = 'deleted', deleted_at = CURRENT_TIMESTAMP WHERE id = $1", [userId]).catch(() => {});
      }
    } else if (actionType === 'delete_community_post') {
      const { id } = payload;
      const postId = id || item.target_id;
      if (postId) {
        await db.query('DELETE FROM community_comments WHERE post_id = $1', [postId]).catch(() => {});
        await db.query('DELETE FROM community_likes WHERE post_id = $1', [postId]).catch(() => {});
        await db.query('DELETE FROM community_posts WHERE id = $1', [postId]).catch(() => {});
      }
    }

    // Mark approval record as approved
    await db.query(`
      UPDATE action_approvals
      SET status = 'approved',
          reviewed_by = $1,
          reviewed_at = CURRENT_TIMESTAMP
      WHERE id = $2
    `, [adminName, approvalId]);

    // Send notification to requester
    if (item.requester_id) {
      await db.query(`
        INSERT INTO notifications (user_id, title, message, type, is_read, link)
        VALUES ($1, $2, $3, 'approval_granted', 0, '/super-admin#approvals')
      `, [item.requester_id, 'Action Request Approved', `Your request to ${item.action_type} "${item.target_title || ''}" was APPROVED by ${adminName}.`]).catch(() => {});
    }

    res.json({ success: true, message: `Request #${approvalId} approved and executed successfully.` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/api/approvals/:id/reject', async (req, res) => {
  try {
    const approvalId = parseInt(req.params.id, 10);
    const adminName = req.session.name || req.session.username || 'Super Administrator';
    const notes = (req.body.notes || 'Declined by Super Administrator').trim();

    const aRes = await db.query('SELECT * FROM action_approvals WHERE id = $1', [approvalId]);
    if (!aRes.rows || aRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Approval request not found.' });
    }

    await db.query(`
      UPDATE action_approvals
      SET status = 'rejected',
          reviewed_by = $1,
          reviewed_at = CURRENT_TIMESTAMP,
          review_notes = $2
      WHERE id = $3
    `, [adminName, notes, approvalId]);

    const item = aRes.rows[0];
    if (item.requester_id) {
      await db.query(`
        INSERT INTO notifications (user_id, title, message, type, is_read, link)
        VALUES ($1, $2, $3, 'approval_rejected', 0, '/super-admin#approvals')
      `, [item.requester_id, 'Action Request Rejected', `Your request to ${item.action_type} "${item.target_title || ''}" was rejected by ${adminName}. Notes: ${notes}`]).catch(() => {});
    }

    res.json({ success: true, message: `Request #${approvalId} rejected.` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────
//  PM2 MOBILE AGENT (PROMPT FROM PHONE)
// ─────────────────────────────────────────────
router.get('/mobile-agent', (req, res) => {
  res.render('mobile_agent', {
    user: req.session || {}
  });
});

router.post('/api/mobile-agent/chat', async (req, res) => {
  const { runMobileAgentPrompt } = require('../services/mobileAgentService');
  const prompt = String(req.body?.prompt || '').trim();
  const history = Array.isArray(req.body?.history) ? req.body.history : [];
  if (!prompt) {
    return res.status(400).json({ success: false, error: 'Prompt is required.' });
  }
  try {
    const out = await runMobileAgentPrompt({
      prompt,
      history,
      user: { id: req.session?.user_id, name: req.session?.name, role: req.session?.role }
    });
    await logActivity(req, {
      userId: req.session?.user_id,
      action: `PM2 Mobile Agent prompt: "${prompt.slice(0, 80)}"`,
      module: 'system'
    }).catch(() => {});
    res.json({ success: true, reply: out.reply, steps: out.steps || [] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
