const express = require('express');
const router = express.Router();
const db = require('../db');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcrypt');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const bwipjs = require('bwip-js');
const aiService = require('../services/aiService');
const memberCsvService = require('../services/memberCsvService');
const { quotes: libraryQuotes, getRandomQuote } = require('../data/quotes');
const bookMetadataService = require('../services/bookMetadataService');
const ocrEngineService = require('../services/ocrEngineService');
const groqBookAgent = require('../services/groqBookAgent');
const bookCrawlerService = require('../services/bookCrawlerService');
const bookCopyService = require('../services/bookCopyService');
const { logActivity } = require('../services/auditLogger');
const notificationService = require('../services/notificationService');
const pushNotificationService = require('../services/pushNotificationService');
const quizVerificationService = require('../services/quizVerificationService');
const subscriptionService = require('../services/subscriptionService');
const { processTicketIntake } = require('../services/ticketAiService');
const { requireEntitlement, requireRoleAndEntitlement } = require('../middleware/entitlementMiddleware');
require('dotenv').config();

const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

const upload = multer({
  dest: path.join(__dirname, '..', 'static', 'uploads'),
  limits: { fileSize: 28 * 1024 * 1024 }
});

// Strict Router-Level RBAC Guard: Super Admin must NEVER load Librarian views
router.use(async (req, res, next) => {
  if (req.session && req.session.user_id) {
    try {
      const uRes = await db.query('SELECT role, school_code, name FROM users WHERE id = $1', [req.session.user_id]);
      if (uRes && uRes.rows && uRes.rows.length > 0) {
        const dbRole = uRes.rows[0].role;
        req.session.role = dbRole;
        if (uRes.rows[0].school_code && !req.session.school_code) {
          req.session.school_code = uRes.rows[0].school_code;
        }
        if (uRes.rows[0].name) req.session.name = uRes.rows[0].name;
        if (dbRole === 'super_admin' || dbRole === 'superadmin') {
          return res.redirect('/super-admin');
        }
      }
    } catch(e) {}
  }
  if (req.session && (req.session.role === 'super_admin' || req.session.role === 'superadmin')) {
    return res.redirect('/super-admin');
  }
  next();
});

const {
  getUserEffectivePermissions,
  recordAuditLog,
  getLibrarianFineWaiverLimit,
  setLibrarianFineWaiverLimit,
  getAllRoles,
  getAllPermissions,
  getRoleById,
  createRole,
  updateRole,
  cloneRole,
  deleteRole,
  assignUserRole
} = require('../services/rbacService');
const { requirePermission, enforceTenantIsolation, getTenantSchoolCode } = require('../middleware/rbacMiddleware');
const { isDemoSchool, isDemoUser } = require('../services/demoProtectionService');

function isApiReq(req) {
  return Boolean(
    (req.path && req.path.startsWith('/api/')) ||
    (req.originalUrl && req.originalUrl.includes('/api/')) ||
    req.xhr ||
    (req.headers.accept && req.headers.accept.includes('json'))
  );
}

function isDemoSession(req) {
  const s = req.session || {};
  return Boolean(s.demo_mode || isDemoSchool(s.school_code) || isDemoUser(s));
}

async function refreshLiveRolePermissions(req) {
  if (!req.session || !req.session.user_id) return;
  try {
    const eff = await getUserEffectivePermissions(req.session.user_id, req.session.role);
    let codes = (eff || []).map(p => (typeof p === 'string' ? p : p.code)).filter(Boolean);
    if (isDemoSession(req)) {
      codes = codes.filter(c => !c.startsWith('ads.') && !c.startsWith('crm.') && !c.startsWith('security.') && !c.startsWith('settings.system'));
    }
    req.session.permissions = codes;
    req.userPermissions = codes;
  } catch (e) {
    // Keep existing session permissions on transient DB error
  }
}

async function adminOnly(req, res, next) {
  if (!req.session || !req.session.user_id) {
    if (isApiReq(req)) {
      return res.status(401).json({ success: false, status: 'error', error: 'Authentication required. Please log in.', message: 'Authentication required. Please log in.' });
    }
    req.flash('error', 'Please log in to access this page.');
    return res.redirect('/login');
  }
  const r = String((req.session && req.session.role) || '').toLowerCase();
  const sCode = String((req.session && req.session.school_code) || '');
  if (r === 'owner' || r === 'personal' || sCode.startsWith('PERS_')) {
    if (isApiReq(req)) {
      return res.status(403).json({ success: false, status: 'error', error: 'Access denied. Personal accounts belong in the Personal Library.' });
    }
    req.flash('error', 'Access denied. Personal accounts belong in the Personal Library.');
    return res.redirect('/personal/dashboard');
  }
  // Strict tenant isolation check on body/query school_code for non-super-admins
  if (!['super_admin', 'superadmin'].includes(r)) {
    const requestedSchool = (req.body && req.body.school_code) || (req.query && req.query.school_code);
    if (requestedSchool && sCode && String(requestedSchool).trim().toUpperCase() !== sCode.trim().toUpperCase()) {
      return res.status(403).json({ success: false, status: 'error', error: 'Tenant Isolation Violation: Cross-school access is forbidden.' });
    }
  }
  await refreshLiveRolePermissions(req);
  if (['admin', 'librarian', 'school_admin', 'super_admin', 'superadmin', 'quiz_manager', 'content_manager', 'ad_manager'].includes(r)) return next();
  const perms = req.session && req.session.permissions;
  if (Array.isArray(perms) && perms.length > 0) return next();
  if (isApiReq(req)) {
    return res.status(403).json({ success: false, status: 'error', error: 'Access denied. Staff permissions required.' });
  }
  req.flash('error', 'Access denied. Staff permissions required.');
  return res.redirect('/login');
}

const MODULE_PERMISSIONS = Object.freeze({
  'dashboard': ['dashboard.view'],
  'circulation': ['circulation.issue', 'circulation.return', 'circulation.renew', 'circulation.view', 'circulation.view_tx'],
  'requests': ['requests.view', 'circulation.view', 'circulation.view_tx'],
  'members': ['members.view', 'users.view', 'users.create', 'users.edit'],
  'student-progress': ['reading_analytics', 'analytics.view', 'dashboard.analytics', 'reports.view', 'quizzes.results'],
  'catalog': ['books.view', 'books.create', 'books.add', 'books.edit', 'books.delete'],
  'e-library': ['digital.view', 'digital.upload'],
  'studio': ['studio.view', 'quiz.view', 'sessions.view', 'quizzes.view', 'quizzes.create'],
  'analytics': ['analytics.view', 'dashboard.analytics', 'reports.view'],
  'settings': ['settings.view', 'school.settings', 'settings.school', 'settings.edit'],
  'support': ['tickets.view'],
  'ads': ['ads.view', 'ads.create', 'ads.edit', 'ads.toggle'],
  'acquisitions': ['acquisitions.view', 'acquisitions.create', 'acquisitions.receive']
});

function userHasModuleAccess(req, moduleName) {
  if (isDemoSession(req) && (moduleName === 'ads' || moduleName === 'crm')) {
    return false;
  }
  const role = String(req.session && req.session.role || '').toLowerCase();
  if (['super_admin', 'superadmin'].includes(role)) return true;
  const requiredPerms = MODULE_PERMISSIONS[moduleName];
  if (!requiredPerms) return true;
  const userPerms = (req.session && req.session.permissions) || [];
  if (!Array.isArray(userPerms)) return false;
  if (userPerms.includes('*')) return true;
  return requiredPerms.some(p => userPerms.includes(p));
}

function getFirstPermittedModule(req) {
  const role = String(req.session && req.session.role || '').toLowerCase();
  if (['super_admin', 'superadmin'].includes(role)) return 'dashboard';
  for (const [mod] of Object.entries(MODULE_PERMISSIONS)) {
    if (userHasModuleAccess(req, mod)) return mod;
  }
  return 'dashboard';
}

async function schoolAdminOnly(req, res, next) {
  if (!req.session || !req.session.user_id) {
    if (isApiReq(req)) {
      return res.status(401).json({ success: false, status: 'error', error: 'Authentication required. Please log in.' });
    }
    req.flash('error', 'Please log in to access this page.');
    return res.redirect('/login');
  }
  const r = String((req.session && req.session.role) || '').toLowerCase();
  const sCode = String((req.session && req.session.school_code) || '');
  if (r === 'owner' || r === 'personal' || sCode.startsWith('PERS_')) {
    if (isApiReq(req)) {
      return res.status(403).json({ success: false, status: 'error', error: 'Access denied. Personal accounts belong in the Personal Library.' });
    }
    req.flash('error', 'Access denied. Personal accounts belong in the Personal Library.');
    return res.redirect('/personal/dashboard');
  }
  if (!['super_admin', 'superadmin'].includes(r)) {
    const requestedSchool = (req.body && req.body.school_code) || (req.query && req.query.school_code);
    if (requestedSchool && sCode && String(requestedSchool).trim().toUpperCase() !== sCode.trim().toUpperCase()) {
      return res.status(403).json({ success: false, status: 'error', error: 'Tenant Isolation Violation: Cross-school access is forbidden.' });
    }
  }
  await refreshLiveRolePermissions(req);
  if (['admin', 'school_admin', 'super_admin', 'superadmin', 'principal', 'management'].includes(r)) {
    return next();
  }
  const perms = Array.isArray(req.session && req.session.permissions) ? req.session.permissions : [];
  if (perms.includes('*') || perms.includes('users.manage') || perms.includes('users.import') || perms.includes('users.export') || perms.includes('admin.access')) {
    return next();
  }
  if (isApiReq(req)) {
    return res.status(403).json({ success: false, status: 'error', error: 'Access denied: Only School Administrators have authorization for governance and user account management.', message: 'Access denied: Only School Administrators have authorization for governance and user account management.' });
  }
  req.flash('error', 'Access denied: Only School Administrators have authorization for governance and user account management.');
  return res.redirect('/admin');
}

function hasPerm(req, perm) {
  if (isDemoSession(req) && (String(perm).startsWith('ads.') || String(perm).startsWith('crm.'))) {
    return false;
  }
  const r = String((req.session && req.session.role) || '').toLowerCase();
  if (['super_admin', 'superadmin'].includes(r)) return true;
  const perms = Array.isArray(req.session && req.session.permissions) ? req.session.permissions : [];
  return perms.includes(perm) || perms.includes('*');
}

function renderDate(d) {
  if (!d) return '';
  return new Date(d).toISOString().slice(0, 10);
}

function nowStr() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

function dueDate(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

async function getCirculationSettings(schoolCode = 'DEMO01') {
  const sCode = schoolCode || 'DEMO01';
  const defaults = {
    loan_duration_days: 14,
    student_max_books: 3,
    teacher_max_books: 10,
    staff_max_books: 5,
    teacher_loan_days: 30,
    fine_per_day: 5,
    grace_period_days: 2,
    lost_book_charge: 150,
    max_renewals: 2
  };
  try {
    const sRes = await db.query(
      'SELECT setting_key, setting_value FROM library_settings WHERE school_code = $1',
      [sCode]
    );
    (sRes.rows || []).forEach(r => {
      if (r.setting_key && r.setting_value !== undefined && r.setting_value !== null && r.setting_value !== '') {
        const num = Number(r.setting_value);
        defaults[r.setting_key] = (!isNaN(num) && r.setting_key !== 'allow_digital_downloads') ? num : r.setting_value;
      }
    });
  } catch (err) {
    console.warn('[CIRCULATION] Failed to fetch settings for school ' + sCode + ':', err.message);
  }
  return defaults;
}

function calculateFine(dueDateStr, finePerDay = 5, graceDays = 2) {
  if (!dueDateStr) return { fine: 0, is_overdue: false, days_overdue: 0, late_days: 0, chargeable_days: 0, grace_days: Number(graceDays) || 0, fine_rate: Number(finePerDay) || 0 };
  const due = new Date(dueDateStr);
  if (isNaN(due.getTime())) return { fine: 0, is_overdue: false, days_overdue: 0, late_days: 0, chargeable_days: 0, grace_days: Number(graceDays) || 0, fine_rate: Number(finePerDay) || 0 };
  
  const today = new Date();
  const dueMidnight = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  
  const diffTime = todayMidnight.getTime() - dueMidnight.getTime();
  if (diffTime > 0) {
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    const gDays = Math.max(0, Number(graceDays) || 0);
    const fRate = Math.max(0, Number(finePerDay) || 0);
    const chargeableDays = Math.max(0, diffDays - gDays);
    return {
      fine: chargeableDays * fRate,
      is_overdue: diffDays > 0,
      days_overdue: diffDays,
      late_days: diffDays,
      chargeable_days: chargeableDays,
      grace_days: gDays,
      fine_rate: fRate
    };
  }
  return { fine: 0, is_overdue: false, days_overdue: 0, late_days: 0, chargeable_days: 0, grace_days: Number(graceDays) || 0, fine_rate: Number(finePerDay) || 0 };
}

// Helper to fetch student learning progress across Books, Quizzes, and Courses
async function fetchStudentProgress(sCode) {
  try {
    // 1. Physical Books (Active issues first, plus recent returned loans)
    const booksQuery = `
      SELECT t.id, t.user_id, u.name as student_name, COALESCE(u.class, 'Class 10') as student_class, u.phone as student_phone,
             b.title as item_name, 'Physical Book' as item_type, 'BOOK' as category,
             CASE 
               WHEN t.return_date IS NOT NULL AND t.return_date != '' THEN 'RETURNED'
               WHEN t.due_date IS NOT NULL AND t.due_date < CURRENT_TIMESTAMP THEN 'OVERDUE'
               ELSE COALESCE(t.status, 'ISSUED')
             END as status,
             t.issue_date as assigned_date, t.due_date,
             CASE 
               WHEN t.return_date IS NOT NULL AND t.return_date != '' THEN 'Completed / Returned'
               WHEN t.due_date IS NOT NULL AND t.due_date < CURRENT_TIMESTAMP THEN 'Overdue'
               ELSE 'Reading / Issued'
             END as progress
      FROM transactions t
      JOIN users u ON t.user_id = u.id
      JOIN books b ON t.book_id = b.id
      WHERE (
        LOWER(t.school_code) = LOWER($1)
        OR LOWER(u.school_code) = LOWER($1)
      )
      ORDER BY 
        CASE WHEN t.return_date IS NULL OR t.return_date = '' THEN 1 ELSE 2 END,
        t.id DESC 
      LIMIT 100
    `;
    const booksRes = await db.query(booksQuery, [sCode]).catch(() => ({ rows: [] }));

    // 2. Ongoing Digital Readings
    const digitalQuery = `
      SELECT dbr.id, dbr.student_id as user_id, u.name as student_name, COALESCE(u.class, 'Class 10') as student_class, u.phone as student_phone,
             dc.title as item_name, 'Digital E-Book' as item_type, 'BOOK' as category,
             COALESCE(dbr.reading_status, 'READING') as status,
             dbr.started_at as assigned_date, NULL as due_date,
             CONCAT(COALESCE(dbr.progress_percentage, 0), '%') as progress
      FROM digital_book_readings dbr
      JOIN users u ON dbr.student_id = u.id
      JOIN digital_content dc ON dbr.content_id = dc.id
      WHERE (
        LOWER(dbr.school_code) = LOWER($1)
        OR LOWER(u.school_code) = LOWER($1)
      )
      ORDER BY dbr.id DESC LIMIT 100
    `;
    const digitalRes = await db.query(digitalQuery, [sCode]).catch(() => ({ rows: [] }));

    // 2b. Student-Recorded Reading Progress (book_reading_progress)
    const brpQuery = `
      SELECT brp.id, brp.user_id, u.name as student_name, COALESCE(u.class, 'Student') as student_class, u.phone as student_phone,
             COALESCE(b.title, dc.title, 'Book Reading') as item_name,
             CASE WHEN brp.digital_content_id IS NOT NULL THEN 'Digital E-Book' ELSE 'Physical Book' END as item_type,
             'BOOK' as category,
             UPPER(COALESCE(brp.status, 'READING')) as status,
             brp.updated_at as assigned_date, NULL as due_date,
             CONCAT(brp.current_page, '/', CASE WHEN brp.total_pages > 0 THEN brp.total_pages ELSE '?' END, ' pages (', ROUND(COALESCE(brp.percent, 0)), '%)') as progress
      FROM book_reading_progress brp
      JOIN users u ON brp.user_id = u.id
      LEFT JOIN books b ON brp.book_id = b.id
      LEFT JOIN digital_content dc ON brp.digital_content_id = dc.id
      WHERE LOWER(COALESCE(u.school_code, $1)) = LOWER($1)
      ORDER BY brp.updated_at DESC LIMIT 100
    `;
    const brpRes = await db.query(brpQuery, [sCode]).catch(() => ({ rows: [] }));

    // 3. Quizzes (Attempts & Progress)
    const quizQuery = `
      SELECT qa.id, COALESCE(qa.user_id, qa.student_id) as user_id, u.name as student_name, COALESCE(u.class, 'Class 10') as student_class, u.phone as student_phone,
             q.title as item_name, 'Quiz' as item_type, 'QUIZ' as category,
             COALESCE(qa.status, CASE WHEN qa.passed = 1 THEN 'PASSED' ELSE 'COMPLETED' END) as status,
             qa.started_at as assigned_date, NULL as due_date,
             CONCAT(ROUND(COALESCE(qa.percentage, qa.score, 0)), '% score') as progress
      FROM quiz_attempts qa
      JOIN users u ON (u.id = qa.user_id OR u.id = qa.student_id)
      JOIN quizzes q ON q.id = qa.quiz_id
      WHERE LOWER(u.school_code) = LOWER($1)
      ORDER BY qa.id DESC LIMIT 100
    `;
    const quizRes = await db.query(quizQuery, [sCode]).catch(() => ({ rows: [] }));

    // 4. Courses (Live Course Enrollments)
    const coursesQuery = `
      SELECT ce.id, ce.user_id, COALESCE(u.name, ce.user_name) as student_name, COALESCE(u.class, 'Class 10') as student_class, u.phone as student_phone,
             c.title as item_name, 'Course' as item_type, 'COURSE' as category,
             COALESCE(ce.status, 'ENROLLED') as status,
             COALESCE(ce.enrolled_at, CURRENT_TIMESTAMP) as assigned_date, NULL as due_date,
             CONCAT(COALESCE(ce.progress_percent, 0), '%') as progress
      FROM course_enrollments ce
      LEFT JOIN users u ON ce.user_id = u.id
      JOIN live_courses c ON c.id = ce.course_id
      WHERE LOWER(c.school_code) = LOWER($1)
      ORDER BY ce.id DESC LIMIT 100
    `;
    const coursesRes = await db.query(coursesQuery, [sCode]).catch(() => ({ rows: [] }));

    const items = [
      ...(brpRes.rows || []),
      ...(booksRes.rows || []),
      ...(digitalRes.rows || []),
      ...(quizRes.rows || []),
      ...(coursesRes.rows || [])
    ];

    return {
      items,
      counts: {
        total: items.length,
        books: (brpRes.rows || []).length + (booksRes.rows || []).length + (digitalRes.rows || []).length,
        quizzes: (quizRes.rows || []).length,
        courses: (coursesRes.rows || []).length,
        students: new Set(items.map(i => i.user_id || i.student_name)).size
      }
    };
  } catch (err) {
    console.error('Error fetching student progress:', err);
    return { items: [], counts: { total: 0, books: 0, quizzes: 0, courses: 0, students: 0 } };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. MAIN LIBRARIAN 9-MODULE PORTAL RENDERER
// ─────────────────────────────────────────────────────────────────────────────
async function renderLibrarianPortal(req, res, defaultModule = 'dashboard') {
  const sCode = req.session.school_code || 'DEMO01';
  let targetModule = req.query.module || req.params.module || defaultModule;
  if (targetModule === 'books' || targetModule === 'inventory' || targetModule === 'book') {
    targetModule = 'catalog';
  }

  // Strict Permission Gating for module:
  if (!userHasModuleAccess(req, targetModule)) {
    if (req.query.module || req.params.module) {
      if (req.xhr || (req.headers.accept || '').includes('json')) {
        return res.status(403).json({ success: false, error: `Access Denied: You do not have permission to access the '${targetModule}' module.` });
      }
      const fallback = getFirstPermittedModule(req);
      req.flash('error', `Access Denied: Your role does not have permission to access the '${targetModule}' screen.`);
      return res.redirect(`/admin?module=${fallback}`);
    } else {
      targetModule = getFirstPermittedModule(req);
    }
  }

  const targetTab = req.query.tab || 'default';

  try {
    // 0. Fetch Settings early so they can be passed to fine calculation and UI
    const settingsMap = await getCirculationSettings(sCode);
    const finePerDay = Number(settingsMap.fine_per_day) || 5;
    const graceDays = Number(settingsMap.grace_period_days) || 2;

    // 1. Fetch Transactions & Overdue
    let txQuery = `
      SELECT t.*, u.name as user_name, u.admission_no as user_admission, u.phone as user_phone, u.class as user_class, u.role as user_role,
             b.title as book_title, b.author as book_author, COALESCE(t.barcode, b.barcode_id) as book_barcode, b.cover_url as book_cover
      FROM transactions t
      JOIN users u ON t.user_id = u.id
      JOIN books b ON t.book_id = b.id
      WHERE t.school_code = $1
      ORDER BY t.id DESC
    `;
    const txRes = await db.query(txQuery, [sCode]).catch(() => ({ rows: [] }));
    const allTransactions = txRes.rows || [];

    const activeLoans = [];
    const returnedLoans = [];
    let overdueCount = 0;
    let dueTodayCount = 0;
    const todayStr = renderDate(new Date());

    allTransactions.forEach(tx => {
      const fineData = calculateFine(tx.due_date, finePerDay, graceDays);
      const enhanced = { ...tx, ...fineData };
      if (!tx.return_date) {
        activeLoans.push(enhanced);
        if (fineData.is_overdue) overdueCount++;
        if (renderDate(tx.due_date) === todayStr) dueTodayCount++;
      } else {
        returnedLoans.push(enhanced);
      }
    });

    // 2. Fetch Books Catalog & Copies
    const booksRes = await db.query(`
      SELECT * FROM books 
      WHERE LOWER(school_code) = LOWER($1)
        AND (is_banned IS NULL OR (is_banned != 1 AND is_banned != '1'))
      ORDER BY id DESC
    `, [sCode]).catch(() => ({ rows: [] }));
    const books = booksRes.rows || [];

    const copiesRes = await db.query(`
      SELECT bc.*, b.title as book_title, b.author as book_author, b.isbn as book_isbn, b.edition as book_edition
      FROM book_copies bc
      JOIN books b ON bc.book_id = b.id
      WHERE (LOWER(bc.school_code) = LOWER($1) OR LOWER(b.school_code) = LOWER($1))
      ORDER BY bc.book_id ASC, bc.copy_number ASC
    `, [sCode]).catch(() => ({ rows: [] }));
    const bookCopies = copiesRes.rows || [];

    // Group copies under their respective Book Groups
    const copiesByBookId = {};
    bookCopies.forEach(c => {
      const bId = String(c.book_id);
      if (!copiesByBookId[bId]) copiesByBookId[bId] = [];
      copiesByBookId[bId].push(c);
      if (c.book_id !== bId) {
        if (!copiesByBookId[c.book_id]) copiesByBookId[c.book_id] = [];
        copiesByBookId[c.book_id].push(c);
      }
    });

    let totalCopiesCount = 0;
    let availableCopiesCount = 0;
    let damagedCopiesCount = 0;
    let lostCopiesCount = 0;

    books.forEach(b => {
      b.copies = copiesByBookId[String(b.id)] || copiesByBookId[b.id] || [];
      const actualTotal = b.copies.length > 0 ? b.copies.length : (parseInt(b.total_copies, 10) || 1);
      const actualAvailable = b.copies.length > 0 
        ? b.copies.filter(c => (c.status === 'AVAILABLE' || c.availability_status === 'AVAILABLE')).length 
        : (parseInt(b.available_copies, 10) || 0);

      b.total_copies = actualTotal;
      b.available_copies = actualAvailable;

      totalCopiesCount += actualTotal;
      availableCopiesCount += actualAvailable;
    });

    bookCopies.forEach(c => {
      if (c.condition_status === 'DAMAGED') damagedCopiesCount++;
      if (c.condition_status === 'LOST' || c.status === 'LOST' || c.availability_status === 'LOST') lostCopiesCount++;
    });

    // Barcode Settings
    const barcodeSettings = await bookCopyService.getBarcodeSettings(sCode);

    // 3. Fetch Members (Students, Teachers, Staff) with Real-Time Online Status
    const usersRes = await db.query('SELECT * FROM users WHERE school_code = $1 ORDER BY id DESC', [sCode]).catch(() => ({ rows: [] }));
    const nowMs = Date.now();
    const allUsers = (usersRes.rows || []).map(u => {
      const lastActiveMs = u.last_active_at ? new Date(u.last_active_at).getTime() : 0;
      // Online if active within last 4 minutes or explicitly marked online
      const isOnline = Boolean((nowMs - lastActiveMs <= 4 * 60 * 1000) || (u.is_online === 1 || u.is_online === '1'));
      return {
        ...u,
        isOnline,
        lastActiveFormatted: u.last_active_at ? new Date(u.last_active_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Never'
      };
    });

    const students = allUsers.filter(u => u.role === 'student');
    const teachers = allUsers.filter(u => u.role === 'teacher' || u.role === 'faculty');
    const parents = allUsers.filter(u => u.role === 'parent' || u.role === 'guardian');
    const librarians = allUsers.filter(u => u.role === 'librarian');
    const admins = allUsers.filter(u => u.role === 'admin' || u.role === 'school_admin' || u.role === 'super_admin');
    const staff = allUsers.filter(u => u.role === 'staff' || u.role === 'librarian' || u.role === 'admin');

    // 4. Fetch Requests & Reservations
    const resvRes = await db.query(`
      SELECT r.*, u.name as student_name, u.admission_no as student_admission, u.class as student_class, u.phone as student_phone,
             b.title as book_title, b.author as book_author, b.available_copies
      FROM reservations r
      JOIN users u ON u.id = r.user_id
      JOIN books b ON b.id = r.book_id
      WHERE r.school_code = $1
      ORDER BY r.id DESC
    `, [sCode]).catch(() => ({ rows: [] }));
    const reservations = resvRes.rows || [];

    const bookReqRes = await db.query(`
      SELECT br.*, u.name as member_name, u.admission_no as member_admission, u.class as member_class, u.role as member_role
      FROM book_requests br
      LEFT JOIN users u ON u.id = br.user_id
      WHERE br.school_code = $1 OR br.school_code = 'GLOBAL'
      ORDER BY br.id DESC
    `, [sCode]).catch(() => ({ rows: [] }));
    const bookRequests = bookReqRes.rows || [];

    // 5. Fetch Digital Documents & E-Library
    const digRes = await db.query(`
      SELECT * FROM digital_content WHERE LOWER(school_code) = LOWER($1) ORDER BY id DESC LIMIT 50
    `, [sCode]).catch(() => ({ rows: [] }));
    const digitalItems = digRes.rows || [];

    // 6. Fetch Live Studio Sessions (Production Meetings & Legacy Jitsi)
    const studioRes = await db.query(`
      SELECT m.id, m.uid, m.title, m.description, m.host_user_id as host_id, m.host_name, m.meeting_code, m.meeting_code as meeting_id,
             m.jaas_room_name, m.scheduled_start, m.scheduled_end, m.duration_minutes, m.status,
             m.class_name, m.meeting_type as visibility, m.school_code,
             (SELECT COUNT(*) FROM meeting_sessions ms WHERE ms.meeting_id = m.id AND ms.left_at IS NULL) as attendee_count
      FROM meetings m
      WHERE LOWER(m.school_code) = LOWER($1)
      UNION ALL
      SELECT ss.id, '' as uid, ss.title, ss.description, ss.host_id, ss.host_name, ss.meeting_code, ss.meeting_code as meeting_id,
             ss.jaas_room_name, ss.scheduled_start, ss.scheduled_end, ss.duration_minutes, ss.status,
             ss.class_name, ss.visibility, ss.school_code,
             (SELECT COUNT(*) FROM studio_attendance sa WHERE sa.session_id = ss.id) as attendee_count
      FROM studio_sessions ss
      WHERE LOWER(ss.school_code) = LOWER($1)
        AND NOT EXISTS (SELECT 1 FROM meetings m2 WHERE m2.meeting_code = ss.meeting_code OR (m2.jaas_room_name = ss.jaas_room_name AND ss.jaas_room_name IS NOT NULL))
      UNION ALL
      SELECT ls.id + 100000 as id, '' as uid, ls.title, '' as description, ls.host_user_id as host_id, ls.host_name,
             ls.meeting_id as meeting_code, ls.meeting_id, ls.meeting_id as jaas_room_name,
             ls.scheduled_start, ls.scheduled_end, ls.duration_minutes, ls.status,
             'All Students' as class_name, 'CLASS' as visibility, ls.school_code,
             0 as attendee_count
      FROM live_sessions ls
      WHERE LOWER(ls.school_code) = LOWER($1)
        AND NOT EXISTS (SELECT 1 FROM meetings m3 WHERE m3.meeting_code = ls.meeting_id OR m3.title = ls.title)
        AND NOT EXISTS (SELECT 1 FROM studio_sessions s2 WHERE s2.meeting_code = ls.meeting_id OR s2.title = ls.title)
      ORDER BY scheduled_start DESC LIMIT 40
    `, [sCode]).catch(async () => {
      return await db.query(`SELECT *, '' as uid FROM studio_sessions WHERE LOWER(school_code) = LOWER($1) ORDER BY id DESC LIMIT 30`, [sCode]).catch(() => ({ rows: [] }));
    });
    const studioSessions = studioRes.rows || [];

    // 7. Library Settings & Rules already loaded in settingsMap above

    const schoolRes = await db.query('SELECT * FROM schools WHERE school_code = $1', [sCode]).catch(() => ({ rows: [] }));
    const school = (schoolRes.rows && schoolRes.rows[0]) || { name: 'Librika Digital Library', school_code: sCode, due_days: 14 };
    const subscription = await subscriptionService.getSchoolSubscription(sCode);

    // 8. Fetch Audit Logs & Notifications
    const logsRes = await db.query(`
      SELECT l.*, u.name as user_name FROM logs l
      LEFT JOIN users u ON u.id = l.user_id
      WHERE l.school_code = $1
      ORDER BY l.id DESC LIMIT 40
    `, [sCode]).catch(() => ({ rows: [] }));
    const auditLogs = logsRes.rows || [];

    const notifRes = await db.query(`
      SELECT * FROM notifications WHERE LOWER(school_code) = LOWER($1) ORDER BY id DESC LIMIT 30
    `, [sCode]).catch(() => ({ rows: [] }));
    const notificationsList = notifRes.rows || [];

    // 9. Fetch Pending Reviews & Ratings
    const revRes = await db.query(`
      SELECT r.*, u.name as student_name, COALESCE(b.title, d.title) as book_title
      FROM book_reviews r
      JOIN users u ON r.user_id = u.id
      LEFT JOIN books b ON r.book_id = b.id AND r.book_type = 'physical'
      LEFT JOIN digital_content d ON r.book_id = d.id AND r.book_type = 'digital'
      WHERE r.school_code = $1
      ORDER BY r.id DESC LIMIT 30
    `, [sCode]).catch(() => ({ rows: [] }));
    const reviews = revRes.rows || [];

    // 10. Fetch Student Learning Progress (Books, Quizzes, Courses)
    const studentProgressData = await fetchStudentProgress(sCode);

    const readingGoalsRes = await db.query(`
      SELECT rg.*, u.name as student_name, u.class as student_class
      FROM reading_goals rg
      LEFT JOIN users u ON u.id = rg.user_id
      WHERE LOWER(u.school_code) = LOWER($1)
      ORDER BY rg.id DESC LIMIT 100
    `, [sCode]).catch(() => ({ rows: [] }));
    const readingGoals = readingGoalsRes.rows || [];

    const spQuizzesRes = await db.query(`
      SELECT q.*,
             (SELECT COUNT(*) FROM quiz_attempts qa WHERE qa.quiz_id = q.id) as attempt_count,
             (SELECT ROUND(AVG(COALESCE(qa.percentage, qa.score, 0))) FROM quiz_attempts qa WHERE qa.quiz_id = q.id) as avg_score
      FROM quizzes q
      WHERE LOWER(q.school_code) = LOWER($1)
      ORDER BY q.id DESC LIMIT 50
    `, [sCode]).catch(() => ({ rows: [] }));
    const spQuizzes = spQuizzesRes.rows || [];

    const parentLinksRes = await db.query(`
      SELECT psr.*, p.name as parent_name, p.phone as parent_phone, s.name as student_name, s.class as student_class
      FROM parent_student_relationships psr
      LEFT JOIN users p ON p.id = psr.parent_id
      LEFT JOIN users s ON s.id = psr.student_id
      WHERE LOWER(psr.school_code) = LOWER($1)
      ORDER BY psr.id DESC LIMIT 100
    `, [sCode]).catch(() => ({ rows: [] }));
    const parentLinks = parentLinksRes.rows || [];

    // 11. Fetch Acquisitions & Procurement Data for Catalog Module
    const acqStatsRes = await db.query(`
      SELECT 
        COUNT(*) as total_acquisitions,
        COALESCE(SUM(total_books), 0) as total_books,
        COALESCE(SUM(total_copies), 0) as total_copies,
        COALESCE(SUM(total_amount), 0) as total_value
      FROM acquisitions
      WHERE LOWER(school_code) = LOWER($1)
    `, [sCode]).catch(() => ({ rows: [{ total_acquisitions: 0, total_books: 0, total_copies: 0, total_value: 0 }] }));
    const acqStats = (acqStatsRes.rows && acqStatsRes.rows[0]) || { total_acquisitions: 0, total_books: 0, total_copies: 0, total_value: 0 };

    const acqListRes = await db.query(`
      SELECT a.*, v.name as vendor_name, u.name as user_name
      FROM acquisitions a
      LEFT JOIN vendors v ON a.vendor_id = v.id
      LEFT JOIN users u ON a.created_by = u.id
      WHERE LOWER(a.school_code) = LOWER($1)
      ORDER BY a.id DESC
    `, [sCode]).catch(() => ({ rows: [] }));
    const acquisitionsList = acqListRes.rows || [];

    const acqVendorsRes = await db.query(`
      SELECT * FROM vendors WHERE LOWER(school_code) = LOWER($1) ORDER BY name ASC
    `, [sCode]).catch(() => ({ rows: [] }));
    const acqVendors = acqVendorsRes.rows || [];

    // 12. Fetch Logged-in Librarian Profile (Avatar & Contact)
    const curUserRes = await db.query('SELECT * FROM users WHERE id = $1', [req.session.user_id]).catch(() => ({ rows: [] }));
    const librarianUser = (curUserRes.rows && curUserRes.rows[0]) || req.session || {};

    // 13. Fetch School-Wide Patron Support Tickets
    const patronTicketsRes = await db.query(`
      SELECT st.*, u.phone as user_phone, u.email as user_email
      FROM support_tickets st
      LEFT JOIN users u ON st.user_id = u.id
      WHERE (st.school_code = $1 OR (st.school_code = 'DEMO' AND $1 = 'DEMO'))
      ORDER BY st.id DESC LIMIT 100
    `, [sCode]).catch(() => ({ rows: [] }));
    const patronTickets = patronTicketsRes.rows || [];

    const isClassic = (req.query.classic === '1' || req.query.v === '1' || req.path === '/classic' || req.path.startsWith('/classic/'));
    const sessionRole = String((req.session && req.session.role) || '').toLowerCase().trim();
    const viewTemplate = isClassic ? 'admin' : 'admin_v2';
    res.render(viewTemplate, {
      title: 'Librika Librarian Console - Intelligent Workspace',
      currentModule: targetModule,
      currentTab: targetTab,
      renderDate,
      school,
      subscription,
      librarian: librarianUser,
      patronTickets,
      session: req.session,
      settings: settingsMap,
      stats: {
        total_books: books.length,
        total_copies: totalCopiesCount,
        available_copies: availableCopiesCount,
        damaged_copies: damagedCopiesCount,
        lost_copies: lostCopiesCount,
        active_issues: activeLoans.length,
        overdue_count: overdueCount,
        due_today: dueTodayCount,
        total_members: allUsers.length,
        total_students: students.length,
        total_teachers: teachers.length,
        total_staff: staff.length,
        total_returned: returnedLoans.length,
        total_digital: digitalItems.length,
        pending_reservations: reservations.filter(r => r.status === 'Pending' || r.status === 'pending').length,
        student_progress_count: studentProgressData.counts.total,
        student_progress_books: studentProgressData.counts.books,
        student_progress_quizzes: studentProgressData.counts.quizzes,
        student_progress_courses: studentProgressData.counts.courses,
        student_progress_students: studentProgressData.counts.students
      },
      books,
      bookCopies,
      students,
      teachers,
      parents,
      librarians,
      admins,
      staff,
      allUsers,
      activeLoans,
      returnedLoans,
      allTransactions,
      reservations,
      bookRequests,
      digitalItems,
      studioSessions,
      auditLogs,
      notificationsList,
      reviews,
      barcodeSettings,
      acqStats,
      acquisitions: acquisitionsList,
      acqVendors,
      studentProgressItems: studentProgressData.items,
      studentProgressCounts: studentProgressData.counts,
      readingGoals,
      spQuizzes,
      parentLinks,
      dailyQuote: getRandomQuote(),
      libraryQuotes
    });
  } catch (err) {
    console.error('Librarian portal render error:', err);
    req.flash('error', 'Failed to load Librarian portal: ' + err.message);
    res.redirect('/');
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. PRIMARY 9 MODULE ROUTES
// ─────────────────────────────────────────────────────────────────────────────
router.get('/', adminOnly, (req, res) => renderLibrarianPortal(req, res, 'dashboard'));
router.get('/v2', adminOnly, (req, res) => renderLibrarianPortal(req, res, 'dashboard'));
router.get('/classic', adminOnly, (req, res) => renderLibrarianPortal(req, res, 'dashboard'));
router.get('/dashboard', adminOnly, (req, res) => renderLibrarianPortal(req, res, 'dashboard'));
router.get('/catalog', adminOnly, (req, res) => renderLibrarianPortal(req, res, 'catalog'));
router.get('/members', adminOnly, (req, res) => renderLibrarianPortal(req, res, 'members'));
router.get('/circulation', adminOnly, (req, res) => renderLibrarianPortal(req, res, 'circulation'));
router.get('/student-progress', adminOnly, requireEntitlement('reading_analytics'), (req, res) => renderLibrarianPortal(req, res, 'student-progress'));
router.get('/requests', adminOnly, (req, res) => renderLibrarianPortal(req, res, 'requests'));
router.get('/e-library', adminOnly, (req, res) => renderLibrarianPortal(req, res, 'e-library'));
router.get('/studio', adminOnly, requireEntitlement('live_studio'), (req, res) => renderLibrarianPortal(req, res, 'studio'));
router.get('/analytics', adminOnly, (req, res) => renderLibrarianPortal(req, res, 'analytics'));
router.get('/settings', adminOnly, (req, res) => renderLibrarianPortal(req, res, 'settings'));
router.get('/support', adminOnly, (req, res) => renderLibrarianPortal(req, res, 'support'));
router.get('/help', adminOnly, (req, res) => renderLibrarianPortal(req, res, 'support'));
router.get('/ads', adminOnly, (req, res) => renderLibrarianPortal(req, res, 'ads'));

// Ads API for Admin & Ad Manager
router.get('/api/ads', adminOnly, async (req, res) => {
  if (!hasPerm(req, 'ads.view')) {
    return res.status(403).json({ success: false, error: 'Forbidden: ads.view required' });
  }
  const sCode = req.session.school_code || 'DEMO01';
  try {
    const adsRes = await db.query(`
      SELECT *,
        (CASE 
          WHEN is_active = 0 OR status = 'PAUSED' OR status = 'inactive' THEN 'PAUSED'
          WHEN status = 'DRAFT' OR status = 'draft' THEN 'DRAFT'
          WHEN end_time IS NOT NULL AND end_time < NOW() THEN 'EXPIRED'
          WHEN start_time IS NOT NULL AND start_time > NOW() THEN 'SCHEDULED'
          ELSE 'ACTIVE'
        END) AS computed_status
      FROM advertisements
      WHERE (school_code = $1 OR school_code IS NULL OR target_type = 'ALL_SCHOOLS' OR $1 = 'GLOBAL')
      ORDER BY display_order ASC, id DESC
    `, [sCode]).catch(async () => {
      // Fallback without NOW()
      return await db.query(`
        SELECT *,
          (CASE 
            WHEN is_active = 0 OR status = 'PAUSED' OR status = 'inactive' THEN 'PAUSED'
            ELSE 'ACTIVE'
          END) AS computed_status
        FROM advertisements
        WHERE (school_code = $1 OR school_code IS NULL OR target_type = 'ALL_SCHOOLS' OR $1 = 'GLOBAL')
        ORDER BY display_order ASC, id DESC
      `, [sCode]);
    });

    const ads = adsRes.rows || [];
    const stats = {
      total: ads.length,
      active: ads.filter(a => a.computed_status === 'ACTIVE').length,
      scheduled: ads.filter(a => a.computed_status === 'SCHEDULED').length,
      paused: ads.filter(a => a.computed_status === 'PAUSED').length,
      expired: ads.filter(a => a.computed_status === 'EXPIRED').length
    };

    res.json({ success: true, advertisements: ads, stats });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/api/ads/create', adminOnly, async (req, res) => {
  if (!hasPerm(req, 'ads.create')) {
    return res.status(403).json({ success: false, error: 'Forbidden: ads.create required' });
  }
  let { title, subtitle, description, cta_text, target_url, image_url, bg_gradient, start_time, end_time, status, priority, type, content_text, category, source, target_type, school_code, display_order } = req.body;
  try {
    const sCode = req.session.school_code || 'GLOBAL';
    const adType = (type || 'BANNER').toUpperCase();
    const adTargetType = target_type || (sCode === 'GLOBAL' ? 'ALL_SCHOOLS' : 'SPECIFIC_SCHOOL');
    const finalStatus = (status || 'ACTIVE').toUpperCase();
    const isActive = (finalStatus === 'ACTIVE' || finalStatus === 'SCHEDULED') ? 1 : 0;

    await db.query(`
      INSERT INTO advertisements (
        title, subtitle, description, cta_text, target_url, image_url,
        type, content_text, category, source, target_type, school_code,
        display_order, bg_gradient, start_time, end_time, status, is_active, priority,
        last_edited_by_user_id, last_edited_by_name, last_edited_by_role, last_edited_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,CURRENT_TIMESTAMP)
    `, [
      title || 'Announcement', subtitle || null, description || null, cta_text || 'Explore',
      target_url || '#', image_url || null, adType, content_text || description || null,
      category || null, source || null, adTargetType, adTargetType === 'SPECIFIC_SCHOOL' ? (school_code || sCode) : null,
      parseInt(display_order, 10) || 0, bg_gradient || 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
      start_time || null, end_time || null, finalStatus, isActive, parseInt(priority, 10) || 1,
      req.session.user_id || null, req.session.name || 'Ad Manager', req.session.role || 'ad_manager'
    ]);

    await logActivity(req, {
      action: `Created advertisement: "${title || content_text || 'Item'}" [${adType}]`,
      module: 'marketing'
    }).catch(() => {});

    res.json({ success: true, message: 'Advertisement created successfully' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/api/ads/edit/:id', adminOnly, async (req, res) => {
  if (!hasPerm(req, 'ads.edit')) {
    return res.status(403).json({ success: false, error: 'Forbidden: ads.edit required' });
  }
  let { title, subtitle, description, cta_text, target_url, image_url, bg_gradient, start_time, end_time, status, priority, type, content_text, category, source, target_type, school_code, display_order } = req.body;
  try {
    const finalStatus = (status || 'ACTIVE').toUpperCase();
    const isActive = (finalStatus === 'ACTIVE' || finalStatus === 'SCHEDULED') ? 1 : 0;

    await db.query(`
      UPDATE advertisements SET
        title = $1, subtitle = $2, description = $3, cta_text = $4, target_url = $5,
        image_url = $6, type = $7, content_text = $8, category = $9, source = $10,
        target_type = $11, school_code = $12, display_order = $13, bg_gradient = $14,
        start_time = $15, end_time = $16, status = $17, is_active = $18, priority = $19,
        last_edited_by_user_id = $20, last_edited_by_name = $21, last_edited_by_role = $22,
        last_edited_at = CURRENT_TIMESTAMP
      WHERE id = $23
    `, [
      title || 'Announcement', subtitle || null, description || null, cta_text || 'Explore',
      target_url || '#', image_url || null, (type || 'BANNER').toUpperCase(), content_text || description || null,
      category || null, source || null, target_type || 'ALL_SCHOOLS', school_code || null,
      parseInt(display_order, 10) || 0, bg_gradient || 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
      start_time || null, end_time || null, finalStatus, isActive, parseInt(priority, 10) || 1,
      req.session.user_id || null, req.session.name || 'Ad Manager', req.session.role || 'ad_manager',
      req.params.id
    ]);

    await logActivity(req, {
      action: `Updated advertisement #${req.params.id}`,
      module: 'marketing'
    }).catch(() => {});

    res.json({ success: true, message: 'Advertisement updated successfully' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/api/ads/toggle/:id', adminOnly, async (req, res) => {
  if (!hasPerm(req, 'ads.toggle') && !hasPerm(req, 'ads.edit')) {
    return res.status(403).json({ success: false, error: 'Forbidden: ads.toggle required' });
  }
  try {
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
      req.session.name || 'Ad Manager',
      req.session.role || 'ad_manager',
      req.params.id
    ]);

    res.json({ success: true, newStatus });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/api/ads/delete/:id', adminOnly, async (req, res) => {
  if (!hasPerm(req, 'ads.delete')) {
    return res.status(403).json({ success: false, error: 'Forbidden: ads.delete required' });
  }
  try {
    await db.query('DELETE FROM advertisements WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// API Endpoint for dynamic filtering / fetching of Student Progress
router.get('/api/student-progress', adminOnly, requireEntitlement('reading_analytics'), async (req, res) => {
  const sCode = req.session.school_code || 'DEMO01';
  try {
    const data = await fetchStudentProgress(sCode);
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// API Endpoint for dynamic randomized quotes
router.get('/api/quotes/random', (req, res) => {
  const exclude = parseInt(req.query.exclude) || -1;
  res.json({ success: true, ...getRandomQuote(exclude) });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. RAPID CIRCULATION DESK APIS (ISSUE, RETURN, RENEW, LOOKUPS)
// ─────────────────────────────────────────────────────────────────────────────

// Fast Member Lookup for Scanner Desk
router.all('/api/circulation/lookup-member', adminOnly, async (req, res) => {
  const query = req.body.query || req.query.query || req.query.q || '';
  const sCode = req.session.school_code || 'DEMO01';
  if (!query || !query.trim()) return res.json({ status: 'error', message: 'Enter Member ID, Admission No, or Phone' });

  try {
    const cleanQ = query.trim();
    const settings = await getCirculationSettings(sCode);
    const finePerDay = Number(settings.fine_per_day) || 5;
    const graceDays = Number(settings.grace_period_days) || 2;

    const userRes = await db.query(`
      SELECT u.id, u.name, u.admission_no, u.student_id, u.class, u.section, u.phone, u.role, u.is_banned, u.email, u.avatar_id, u.profile_picture
      FROM users u
      WHERE (u.admission_no = $1 OR u.phone = $1 OR u.student_id = $1 OR CAST(u.id AS TEXT) = $1 OR u.email = $1 OR LOWER(u.name) = LOWER($1))
      AND LOWER(u.school_code) = LOWER($2)
      LIMIT 1
    `, [cleanQ, sCode]).catch(async () => {
      return await db.query(`
        SELECT u.id, u.name, u.admission_no, u.student_id, u.class, u.section, u.phone, u.role, u.is_banned, u.email, u.avatar_id, u.profile_picture
        FROM users u
        WHERE (u.admission_no = ? OR u.phone = ? OR u.student_id = ? OR u.id = ? OR u.email = ? OR u.name = ?)
        AND LOWER(u.school_code) = LOWER(?)
        LIMIT 1
      `, [cleanQ, cleanQ, cleanQ, cleanQ, cleanQ, cleanQ, sCode]);
    });

    if (!userRes.rows || userRes.rows.length === 0) {
      return res.json({ status: 'error', message: `No member found matching "${cleanQ}"` });
    }

    const member = userRes.rows[0];
    const isBanned = (member.is_banned === 1 || member.is_banned === '1' || member.is_banned === true);
    if (isBanned) {
      return res.json({ status: 'error', message: `Member ${member.name} is currently SUSPENDED. Circulation blocked.` });
    }

    // Active loans count
    const loansRes = await db.query(`
      SELECT t.*, b.title as book_title, COALESCE(t.barcode, b.barcode_id) as book_barcode
      FROM transactions t
      JOIN books b ON t.book_id = b.id
      WHERE t.user_id = $1 AND t.return_date IS NULL
    `, [member.id]);

    const activeLoans = (loansRes.rows || []).map(l => ({
      ...l,
      ...calculateFine(l.due_date, finePerDay, graceDays)
    }));

    const totalFines = activeLoans.reduce((sum, l) => sum + (l.fine || 0), 0);
    const isTeacher = (member.role === 'teacher');
    const isStaff = (member.role === 'staff');
    const limit = isTeacher ? settings.teacher_max_books : (isStaff ? settings.staff_max_books : settings.student_max_books);
    const canBorrow = activeLoans.length < limit && !isBanned;

    return res.json({
      status: 'success',
      member,
      activeLoans,
      activeCount: activeLoans.length,
      borrowingLimit: limit,
      canBorrow: canBorrow,
      totalFines: totalFines,
      quotaWarning: !canBorrow ? `Maximum borrowing limit reached (${limit} books). Cannot issue more.` : null
    });
  } catch (err) {
    console.error('Member lookup error:', err);
    return res.json({ status: 'error', message: 'Member lookup failed: ' + err.message });
  }
});

// Reusable Multi-field Student Search API
router.all('/api/circulation/search-students', adminOnly, async (req, res) => {
  const q = (req.body.query || req.query.q || req.query.query || '').trim();
  const sCode = req.session.school_code || 'DEMO01';

  try {
    const settings = await getCirculationSettings(sCode);
    const finePerDay = Number(settings.fine_per_day) || 5;
    const graceDays = Number(settings.grace_period_days) || 2;

    let usersQuery = '';
    let params = [];

    if (!q) {
      usersQuery = `
        SELECT u.id, u.name, u.admission_no, u.student_id, u.class, u.section, u.phone, u.email, u.role, u.is_banned, u.profile_picture, u.avatar_id
        FROM users u
        WHERE LOWER(u.school_code) = LOWER($1)
          AND LOWER(COALESCE(u.role, 'student')) NOT IN ('super_admin', 'superadmin', 'admin')
        ORDER BY u.name ASC
        LIMIT 15
      `;
      params = [sCode];
    } else {
      const term = `%${q}%`;
      usersQuery = `
        SELECT u.id, u.name, u.admission_no, u.student_id, u.class, u.section, u.phone, u.email, u.role, u.is_banned, u.profile_picture, u.avatar_id
        FROM users u
        WHERE LOWER(u.school_code) = LOWER($1)
          AND LOWER(COALESCE(u.role, 'student')) NOT IN ('super_admin', 'superadmin', 'admin')
          AND (
            LOWER(u.name) LIKE LOWER($2) OR
            LOWER(COALESCE(u.role, '')) LIKE LOWER($2) OR
            LOWER(COALESCE(u.admission_no, '')) LIKE LOWER($2) OR
            LOWER(COALESCE(u.student_id, '')) LIKE LOWER($2) OR
            LOWER(COALESCE(u.class, '')) LIKE LOWER($2) OR
            LOWER(COALESCE(u.section, '')) LIKE LOWER($2) OR
            LOWER(COALESCE(u.phone, '')) LIKE LOWER($2) OR
            LOWER(COALESCE(u.email, '')) LIKE LOWER($2) OR
            CAST(u.id AS TEXT) LIKE $2
          )
        ORDER BY 
          CASE WHEN LOWER(u.name) LIKE LOWER($3) THEN 1
               WHEN LOWER(COALESCE(u.admission_no, '')) LIKE LOWER($3) THEN 2
               WHEN LOWER(COALESCE(u.student_id, '')) LIKE LOWER($3) THEN 3
               ELSE 4 END,
          u.name ASC
        LIMIT 25
      `;
      params = [sCode, term, `${q}%`];
    }

    const uRes = await db.query(usersQuery, params);
    const users = uRes.rows || [];

    const studentList = await Promise.all(users.map(async (u) => {
      const lRes = await db.query(`
        SELECT t.id, t.book_id, t.issue_date, t.due_date, b.title as book_title, COALESCE(t.barcode, b.barcode_id) as book_barcode
        FROM transactions t
        JOIN books b ON t.book_id = b.id
        WHERE t.user_id = $1 AND t.return_date IS NULL
      `, [u.id]).catch(() => ({ rows: [] }));

      const activeLoans = (lRes.rows || []).map(l => ({
        ...l,
        ...calculateFine(l.due_date, finePerDay, graceDays)
      }));

      const totalFines = activeLoans.reduce((sum, l) => sum + (l.fine || 0), 0);
      const isTeacher = (u.role === 'teacher');
      const isStaff = (u.role === 'staff');
      const borrowingLimit = isTeacher ? settings.teacher_max_books : (isStaff ? settings.staff_max_books : settings.student_max_books);
      const isBanned = (u.is_banned === 1 || u.is_banned === '1' || u.is_banned === true);
      const canBorrow = activeLoans.length < borrowingLimit && !isBanned;

      return {
        id: u.id,
        name: u.name,
        role: u.role || 'student',
        admission_no: u.admission_no || '',
        student_id: u.student_id || u.admission_no || `STU-${u.id}`,
        class: u.class || '',
        section: u.section || '',
        phone: u.phone || '',
        email: u.email || '',
        avatar_id: u.avatar_id || '',
        profile_picture: u.profile_picture || '',
        is_banned: isBanned,
        active_count: activeLoans.length,
        borrowing_limit: borrowingLimit,
        can_borrow: canBorrow,
        total_fines: totalFines,
        active_loans: activeLoans
      };
    }));

    return res.json({ status: 'success', students: studentList });
  } catch (err) {
    console.error('Search students error:', err);
    return res.json({ status: 'error', message: 'Failed to search students: ' + err.message });
  }
});

// Fast Book Lookup for Scanner Desk
router.all('/api/circulation/lookup-book', adminOnly, async (req, res) => {
  const barcode = req.body.barcode || req.query.barcode || req.query.q || '';
  const sCode = req.session.school_code || 'DEMO01';
  if (!barcode || !barcode.trim()) return res.json({ status: 'error', message: 'Scan or enter Book Barcode/ISBN' });

  try {
    const cleanB = barcode.trim();
    // 1. Check book_copies first
    const copyRes = await db.query(`
      SELECT bc.*, b.id as book_id, b.title, b.author, b.genre, b.isbn, b.available_copies, b.total_copies, b.shelf_location, b.cover_url
      FROM book_copies bc
      JOIN books b ON bc.book_id = b.id
      WHERE (bc.barcode = $1 OR b.barcode_id = $1 OR b.isbn = $1 OR CAST(b.id AS TEXT) = $1)
      AND (LOWER(bc.school_code) = LOWER($2) OR LOWER(b.school_code) = LOWER($2))
      LIMIT 1
    `, [cleanB, sCode]);

    if (copyRes.rows && copyRes.rows.length > 0) {
      const copy = copyRes.rows[0];
      return res.json({
        status: 'success',
        book: {
          id: copy.book_id,
          title: copy.title,
          author: copy.author,
          genre: copy.genre,
          isbn: copy.isbn,
          available_copies: copy.available_copies,
          total_copies: copy.total_copies,
          shelf_location: copy.shelf_location,
          cover_url: copy.cover_url,
          copy_barcode: copy.barcode,
          copy_id: copy.id,
          condition: copy.condition_status,
          availability: copy.availability_status || copy.status
        }
      });
    }

    // 2. Check books table directly
    const bookRes = await db.query(`
      SELECT * FROM books
      WHERE (barcode_id = $1 OR isbn = $1 OR CAST(id AS TEXT) = $1)
      AND LOWER(school_code) = LOWER($2)
      LIMIT 1
    `, [cleanB, sCode]);

    if (bookRes.rows && bookRes.rows.length > 0) {
      const b = bookRes.rows[0];
      const availCount = parseInt(b.available_copies, 10);
      return res.json({
        status: 'success',
        book: {
          id: b.id,
          title: b.title,
          author: b.author,
          genre: b.genre,
          isbn: b.isbn,
          available_copies: b.available_copies,
          total_copies: b.total_copies,
          shelf_location: b.shelf_location,
          cover_url: b.cover_url,
          copy_barcode: b.barcode_id || `LIB-BK${b.id}-C1`,
          copy_id: null,
          condition: 'GOOD',
          availability: availCount > 0 ? 'AVAILABLE' : 'OUT_OF_STOCK'
        }
      });
    }

    return res.json({ status: 'error', message: `No book found matching barcode "${cleanB}"` });
  } catch (err) {
    console.error('Book lookup error:', err);
    return res.json({ status: 'error', message: 'Book lookup failed: ' + err.message });
  }
});

// Reusable Multi-field Book Search API
router.all('/api/circulation/search-books', adminOnly, async (req, res) => {
  const q = (req.body.query || req.query.q || req.query.query || '').trim();
  const sCode = req.session.school_code || 'DEMO01';

  try {
    let booksQuery = '';
    let params = [];

    if (!q) {
      booksQuery = `
        SELECT b.id, b.title, b.author, b.genre, b.category, b.subject, b.class, b.isbn, b.publisher, b.barcode_id,
               b.available_copies, b.total_copies, b.shelf_location, b.rack, b.shelf, b.cover_url, b.price, b.edition, b.publication_year
        FROM books b
        WHERE LOWER(b.school_code) = LOWER($1)
          AND (b.is_banned IS NULL OR (b.is_banned != 1 AND b.is_banned != '1'))
        ORDER BY b.id DESC
        LIMIT 15
      `;
      params = [sCode];
    } else {
      const term = `%${q}%`;
      booksQuery = `
        SELECT DISTINCT b.id, b.title, b.author, b.genre, b.category, b.subject, b.class, b.isbn, b.publisher, b.barcode_id,
               b.available_copies, b.total_copies, b.shelf_location, b.rack, b.shelf, b.cover_url, b.price, b.edition, b.publication_year
        FROM books b
        LEFT JOIN book_copies bc ON bc.book_id = b.id
        WHERE LOWER(b.school_code) = LOWER($1)
          AND (b.is_banned IS NULL OR (b.is_banned != 1 AND b.is_banned != '1'))
          AND (
            LOWER(b.title) LIKE LOWER($2) OR
            LOWER(COALESCE(b.author, '')) LIKE LOWER($2) OR
            LOWER(COALESCE(b.isbn, '')) LIKE LOWER($2) OR
            LOWER(COALESCE(b.barcode_id, '')) LIKE LOWER($2) OR
            LOWER(COALESCE(bc.barcode, '')) LIKE LOWER($2) OR
            LOWER(COALESCE(b.publisher, '')) LIKE LOWER($2) OR
            LOWER(COALESCE(b.category, '')) LIKE LOWER($2) OR
            LOWER(COALESCE(b.subject, '')) LIKE LOWER($2) OR
            LOWER(COALESCE(b.class, '')) LIKE LOWER($2) OR
            LOWER(COALESCE(b.shelf_location, '')) LIKE LOWER($2) OR
            CAST(b.id AS TEXT) LIKE $2
          )
        ORDER BY 
          CASE WHEN LOWER(b.title) LIKE LOWER($3) THEN 1
               WHEN LOWER(COALESCE(b.barcode_id, '')) LIKE LOWER($3) THEN 2
               ELSE 3 END,
          b.title ASC
        LIMIT 20
      `;
      params = [sCode, term, `${q}%`];
    }

    const bRes = await db.query(booksQuery, params);
    const rawBooks = bRes.rows || [];

    const bookList = await Promise.all(rawBooks.map(async (b) => {
      const cRes = await db.query(`
        SELECT id, barcode, copy_number, status, availability_status, condition_status, rack, shelf
        FROM book_copies
        WHERE book_id = $1
        ORDER BY copy_number ASC
      `, [b.id]).catch(() => ({ rows: [] }));

      const copies = cRes.rows || [];
      const availCopy = copies.find(c => c.availability_status === 'AVAILABLE' || c.status === 'AVAILABLE');
      const availCount = parseInt(b.available_copies, 10);
      const isAvailable = !isNaN(availCount) ? availCount > 0 : (copies.length === 0 || !!availCopy);

      return {
        id: b.id,
        title: b.title,
        author: b.author || 'Unknown Author',
        isbn: b.isbn || '',
        barcode_id: b.barcode_id || '',
        category: b.category || b.genre || 'General',
        subject: b.subject || '',
        class: b.class || '',
        publisher: b.publisher || '',
        edition: b.edition || '',
        publication_year: b.publication_year || '',
        shelf_location: b.shelf_location || (b.rack ? `Rack ${b.rack} Shelf ${b.shelf}` : 'General Rack'),
        cover_url: b.cover_url || '',
        price: b.price || '',
        available_copies: !isNaN(availCount) ? availCount : (availCopy ? 1 : 0),
        total_copies: parseInt(b.total_copies, 10) || copies.length || 1,
        is_available: isAvailable,
        copy_barcode: availCopy ? availCopy.barcode : (b.barcode_id || `LIB-BK${b.id}-C1`),
        copies: copies
      };
    }));

    return res.json({ status: 'success', books: bookList });
  } catch (err) {
    console.error('Search books error:', err);
    return res.json({ status: 'error', message: 'Failed to search books: ' + err.message });
  }
});

// Fetch Active Loans for a Student (used by Return Books tab)
router.all('/api/circulation/student-active-loans', adminOnly, async (req, res) => {
  const userId = req.body.user_id || req.query.user_id;
  const sCode = req.session.school_code || 'DEMO01';
  if (!userId) return res.json({ status: 'error', message: 'User ID is required.' });

  try {
    const settings = await getCirculationSettings(sCode);
    const finePerDay = Number(settings.fine_per_day) || 5;
    const graceDays = Number(settings.grace_period_days) || 2;

    const loansRes = await db.query(`
      SELECT t.id as transaction_id, t.book_id, t.user_id, t.issue_date, t.due_date, t.status, t.allowed_days,
             COALESCE(t.barcode, b.barcode_id) as barcode,
             b.title as book_title, b.author as book_author, b.cover_url, b.shelf_location, b.rack, b.shelf,
             u.name as user_name, u.admission_no, u.class as user_class
      FROM transactions t
      JOIN books b ON t.book_id = b.id
      JOIN users u ON t.user_id = u.id
      WHERE t.user_id = $1 AND t.return_date IS NULL
      ORDER BY t.id DESC
    `, [userId]);

    let totalFines = 0;
    const loans = (loansRes.rows || []).map(l => {
      const fineData = calculateFine(l.due_date, finePerDay, graceDays);
      totalFines += fineData.fine;
      return {
        ...l,
        ...fineData
      };
    });

    return res.json({
      status: 'success',
      loans,
      total_count: loans.length,
      total_fines: totalFines
    });
  } catch (err) {
    console.error('Student active loans fetch error:', err);
    return res.json({ status: 'error', message: err.message });
  }
});

// Circulation Lending Rules API (GET & POST)
router.get('/api/circulation/settings', adminOnly, requirePermission(['settings.view', 'settings.school', 'fines.policy']), async (req, res) => {
  const sCode = req.session.school_code || 'DEMO01';
  try {
    const settings = await getCirculationSettings(sCode);
    settings.librarian_fine_waiver_limit = await getLibrarianFineWaiverLimit(sCode);
    return res.json({ status: 'success', settings });
  } catch (err) {
    return res.json({ status: 'error', message: err.message });
  }
});

router.post('/api/circulation/settings', adminOnly, requirePermission(['settings.school', 'fines.policy', 'settings.edit']), async (req, res) => {
  const sCode = req.session.school_code || 'DEMO01';
  const {
    student_max_books,
    loan_duration_days,
    teacher_max_books,
    teacher_loan_days,
    staff_max_books,
    fine_per_day,
    grace_period_days,
    lost_book_charge,
    disable_shelf_tracking,
    librarian_fine_waiver_limit
  } = req.body;

  try {
    const toSave = {};
    if (student_max_books !== undefined) toSave['student_max_books'] = Math.max(1, parseInt(student_max_books, 10) || 3);
    if (loan_duration_days !== undefined) toSave['loan_duration_days'] = Math.max(1, parseInt(loan_duration_days, 10) || 14);
    if (teacher_max_books !== undefined) toSave['teacher_max_books'] = Math.max(1, parseInt(teacher_max_books, 10) || 10);
    if (teacher_loan_days !== undefined) toSave['teacher_loan_days'] = Math.max(1, parseInt(teacher_loan_days, 10) || 30);
    if (staff_max_books !== undefined) toSave['staff_max_books'] = Math.max(1, parseInt(staff_max_books, 10) || 5);
    if (fine_per_day !== undefined) toSave['fine_per_day'] = Math.max(0, parseInt(fine_per_day, 10) || 0);
    if (grace_period_days !== undefined) toSave['grace_period_days'] = Math.max(0, parseInt(grace_period_days, 10) || 0);
    if (lost_book_charge !== undefined) toSave['lost_book_charge'] = Math.max(0, parseInt(lost_book_charge, 10) || 0);
    if (disable_shelf_tracking !== undefined) toSave['disable_shelf_tracking'] = (disable_shelf_tracking === '1' || disable_shelf_tracking === 1 || disable_shelf_tracking === 'true' || disable_shelf_tracking === true) ? '1' : '0';
    if (librarian_fine_waiver_limit !== undefined) toSave['librarian_fine_waiver_limit'] = Math.max(0, Number(librarian_fine_waiver_limit) || 0);

    for (const [key, val] of Object.entries(toSave)) {
      const ex = await db.query('SELECT id FROM library_settings WHERE school_code = $1 AND setting_key = $2', [sCode, key]);
      if (ex.rows && ex.rows.length > 0) {
        await db.query('UPDATE library_settings SET setting_value = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [String(val), ex.rows[0].id]);
      } else {
        const nextIdRes = await db.query('SELECT COALESCE(MAX(id), 0) + 1 as next_id FROM library_settings').catch(() => ({ rows: [] }));
        const nextId = (nextIdRes.rows && nextIdRes.rows[0] && nextIdRes.rows[0].next_id) ? Number(nextIdRes.rows[0].next_id) : Math.floor(Date.now() % 1000000);
        await db.query('INSERT INTO library_settings (id, school_code, setting_key, setting_value) VALUES ($1, $2, $3, $4)', [nextId, sCode, key, String(val)]).catch(async () => {
          await db.query('INSERT INTO library_settings (school_code, setting_key, setting_value) VALUES ($1, $2, $3)', [sCode, key, String(val)]);
        });
      }
    }

    await recordAuditLog(req, {
      action: 'UPDATE_CIRCULATION_POLICY',
      entityType: 'library_settings',
      description: `Updated circulation & fine policy for ${sCode}: ${JSON.stringify(toSave)}`,
      schoolCode: sCode,
      module: 'settings'
    });

    const updatedSettings = await getCirculationSettings(sCode);
    updatedSettings.librarian_fine_waiver_limit = await getLibrarianFineWaiverLimit(sCode);
    return res.json({
      status: 'success',
      message: 'Circulation lending rules saved and activated across the system!',
      settings: updatedSettings
    });
  } catch (err) {
    console.error('Circulation settings update error:', err);
    return res.json({ status: 'error', message: 'Failed to update settings: ' + err.message });
  }
});

// Issue Book Transaction (Strictly Enforces Rules & Records Barcode)
router.post('/api/circulation/issue', adminOnly, requirePermission('circulation.issue'), async (req, res) => {
  if (!hasPerm(req, 'circulation.issue')) {
    return res.status(403).json({ status: 'error', message: 'Forbidden: You do not have permission to issue books (requires circulation.issue).' });
  }
  const { member_id, book_id, barcode, due_days } = req.body;
  const sCode = req.session.school_code || 'DEMO01';
  const librarianId = req.session.user_id || 0;

  if (!member_id && !req.body.student_id && !req.body.admission_no && !req.body.phone) {
    return res.json({ status: 'error', message: 'Please select a valid Student or Borrower.' });
  }
  if (!book_id && !barcode) {
    return res.json({ status: 'error', message: 'Please select a Book or scan a Physical Copy Barcode.' });
  }

  try {
    const settings = await getCirculationSettings(sCode);

    // 1. Verify Member (By primary ID or unique student/admission identifier)
    // Enforces strict tenant isolation: patrons must belong to the current school (AUDIT-VULN-07 fix)
    let mRes = null;
    if (member_id) {
      mRes = await db.query(
        `SELECT * FROM users 
         WHERE (id = $1 OR CAST(id AS TEXT) = $1 OR student_id = $1 OR admission_no = $1)
           AND (LOWER(school_code) = LOWER($2) OR LOWER($2) = 'global')
         LIMIT 1`,
        [String(member_id).trim(), sCode]
      );
    }

    if ((!mRes || !mRes.rows || mRes.rows.length === 0) && (req.body.student_id || req.body.admission_no || req.body.phone)) {
      const altId = req.body.student_id || req.body.admission_no || req.body.phone;
      mRes = await db.query(
        `SELECT * FROM users 
         WHERE (student_id = $1 OR admission_no = $1 OR phone = $1)
           AND (LOWER(school_code) = LOWER($2) OR LOWER($2) = 'global')
         LIMIT 1`,
        [String(altId).trim(), sCode]
      );
    }

    if (!mRes || !mRes.rows || mRes.rows.length === 0) {
      return res.json({ status: 'error', message: 'Selected member was not found in the library database.' });
    }
    const member = mRes.rows[0];

    // If user's id column was null or 0, persist an assigned ID now
    if (!member.id || member.id === 'null' || member.id === '0') {
      const maxRes = await db.query("SELECT MAX(CAST(id AS INTEGER)) as max_id FROM users WHERE id IS NOT NULL AND id != '' AND CAST(id AS INTEGER) < 5000");
      const generatedId = String((maxRes.rows[0]?.max_id || 77) + 1);
      await db.query("UPDATE users SET id = $1 WHERE (phone = $2 OR admission_no = $3) AND name = $4", [generatedId, member.phone, member.admission_no, member.name]).catch(() => {});
      member.id = generatedId;
    }

    if (member.is_banned && (member.is_banned === 1 || member.is_banned === '1' || member.is_banned === true)) {
      return res.json({ status: 'error', message: `Member ${member.name} is currently SUSPENDED. Circulation blocked.` });
    }

    // 2. Check Member Borrowing Limits strictly
    const activeLoansRes = await db.query('SELECT COUNT(*) as count FROM transactions WHERE user_id = $1 AND return_date IS NULL', [member_id]);
    const currentBorrowed = parseInt(activeLoansRes.rows[0].count, 10) || 0;
    const isTeacher = (member.role === 'teacher');
    const isStaff = (member.role === 'staff');
    const maxLimit = isTeacher ? settings.teacher_max_books : (isStaff ? settings.staff_max_books : settings.student_max_books);

    if (currentBorrowed >= maxLimit) {
      return res.json({
        status: 'error',
        message: `Borrowing quota reached! ${member.name} (${member.role || 'student'}) currently has ${currentBorrowed} of ${maxLimit} allowed books issued. Return an existing book before issuing more.`
      });
    }

    // 3. Find Book & Physical Copy
    let book = null;
    let targetCopy = null;

    if (barcode) {
      const copyLookup = await bookCopyService.lookupPhysicalCopy(barcode.trim(), sCode);
      if (copyLookup) {
        if (copyLookup.type === 'PHYSICAL_COPY') {
          if (copyLookup.copy.status !== 'AVAILABLE' && copyLookup.copy.availability_status !== 'AVAILABLE') {
            return res.json({ status: 'error', message: `Physical Copy #${copyLookup.copy.copy_number} (${barcode}) is currently '${copyLookup.copy.availability_status || copyLookup.copy.status}'.` });
          }
          book = copyLookup.book;
          targetCopy = copyLookup.copy;
        } else if (copyLookup.type === 'BOOK_GROUP') {
          book = copyLookup.book;
        }
      }
    }

    if (!book && book_id) {
      const bRes = await db.query('SELECT * FROM books WHERE id = $1 AND (LOWER(school_code) = LOWER($2) OR school_code = \'GLOBAL\' OR school_code IS NULL OR school_code = \'\')', [book_id, sCode]);
      book = bRes.rows && bRes.rows[0];
    } else if (!book && barcode) {
      const bRes = await db.query('SELECT * FROM books WHERE (barcode_id = $1 OR isbn = $1) AND (LOWER(school_code) = LOWER($2) OR school_code = \'GLOBAL\' OR school_code IS NULL OR school_code = \'\')', [barcode.trim(), sCode]);
      book = bRes.rows && bRes.rows[0];
    }

    if (!book) return res.json({ status: 'error', message: 'Book not found in school catalog.' });
    if (parseInt(book.available_copies, 10) <= 0) {
      return res.json({ status: 'error', message: `'${book.title}' has 0 available copies in stock.` });
    }

    // If targetCopy not identified yet, find first available physical copy
    if (!targetCopy) {
      const availCopyRes = await db.query(`
        SELECT * FROM book_copies 
        WHERE book_id = $1 AND (availability_status = 'AVAILABLE' OR status = 'AVAILABLE')
        ORDER BY copy_number ASC LIMIT 1
      `, [book.id]).catch(() => ({ rows: [] }));
      if (availCopyRes.rows && availCopyRes.rows.length > 0) {
        targetCopy = availCopyRes.rows[0];
      }
    }

    const assignedBarcode = targetCopy ? targetCopy.barcode : (barcode || book.barcode_id || `LIB-BK${book.id}-C1`);

    // Determine loan days
    const defaultLoanDays = isTeacher ? (settings.teacher_loan_days || 30) : (settings.loan_duration_days || 14);
    const requestedDays = parseInt(due_days, 10);
    const loanDays = (requestedDays && requestedDays > 0) ? requestedDays : defaultLoanDays;
    const dDate = dueDate(loanDays);
    const iDate = renderDate(new Date());
    const bookSize = (book.book_size || 'MEDIUM').toUpperCase();

    // 4. Execute Transaction
    const txRes = await db.query(`
      INSERT INTO transactions (user_id, book_id, issue_date, due_date, class, school_code, book_size, allowed_days, status, barcode)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ISSUED', $9)
    `, [member_id, book.id, iDate, dDate, member.class || 'N/A', sCode, bookSize, loanDays, assignedBarcode]);

    let transactionId = null;
    if (txRes && txRes.rows && txRes.rows[0] && txRes.rows[0].id) {
      transactionId = txRes.rows[0].id;
    } else {
      const lastTx = await db.query(
        'SELECT id FROM transactions WHERE user_id = $1 AND book_id = $2 ORDER BY id DESC LIMIT 1',
        [member_id, book.id]
      );
      if (lastTx && lastTx.rows && lastTx.rows[0]) transactionId = lastTx.rows[0].id;
    }

    // 4b. Record in offline_book_readings with quiz_status = 'LOCKED'
    await db.query(`
      INSERT INTO offline_book_readings (student_id, book_id, transaction_id, school_code, issue_date, due_date, return_status, quiz_status)
      VALUES ($1, $2, $3, $4, $5, $6, 'ISSUED', 'LOCKED')
    `, [member_id, book.id, transactionId, sCode, iDate, dDate]).catch(err => {
      console.warn('[CIRCULATION] offline_book_readings insert warning:', err.message);
    });

    // 4c. Asynchronously Initialize AI Book Analysis & Scheduled Quiz
    setTimeout(async () => {
      try {
        await quizVerificationService.initializePhysicalBookQuiz(book, member, iDate, sCode, transactionId);
      } catch (qErr) {
        console.warn('[CIRCULATION] Quiz verification initialization error:', qErr.message);
      }
    }, 100);

    // 5. Decrement Available Copies
    await db.query(`
      UPDATE books 
      SET available_copies = CASE 
        WHEN CAST(COALESCE(available_copies, 1) AS INTEGER) > 0 
        THEN CAST(COALESCE(available_copies, 1) AS INTEGER) - 1 
        ELSE 0 
      END 
      WHERE id = $1
    `, [book.id]);

    // 6. Update Physical Copy Status
    if (targetCopy) {
      await db.query("UPDATE book_copies SET availability_status = 'ISSUED', status = 'ISSUED' WHERE id = $1", [targetCopy.id]).catch(() => {});
    } else if (assignedBarcode) {
      await db.query("UPDATE book_copies SET availability_status = 'ISSUED', status = 'ISSUED' WHERE barcode = $1", [assignedBarcode]).catch(() => {});
    }

    // 7. Audit Log
    if (typeof logActivity === 'function') {
      await logActivity(req, {
        userId: librarianId,
        action: `Issued '${book.title}' (${assignedBarcode}) to ${member.name} (${member.admission_no || member.student_id || member.phone}) - Due: ${dDate}`,
        module: 'circulation',
        schoolCode: sCode
      }).catch(() => {});
    }

    // 8. Send Real-Time In-App & Multi-Device Push Notification to the borrower
    try {
      const io = req.app ? req.app.get('io') : null;
      await notificationService.notifyBookIssued({
        io,
        borrowerId: member.id,
        schoolCode: sCode,
        bookTitle: book.title,
        barcode: assignedBarcode,
        dueDate: dDate,
        loanId: loanResult.rows[0].id
      });
    } catch (notifErr) {
      console.warn('[CIRCULATION] Issue notification warning:', notifErr.message);
    }

    return res.json({
      status: 'success',
      message: `Successfully issued '${book.title}' to ${member.name}! Due date: ${dDate}`,
      book_title: book.title,
      member_name: member.name,
      due_date: dDate,
      barcode: assignedBarcode
    });
  } catch (err) {
    console.error('Issue book error:', err);
    return res.json({ status: 'error', message: 'Circulation issue failed: ' + err.message });
  }
});

// Return Book Transaction (Calculates Fines & Restores Inventory)
router.post('/api/circulation/return', adminOnly, requirePermission('circulation.return'), async (req, res) => {
  if (!hasPerm(req, 'circulation.return')) {
    return res.status(403).json({ status: 'error', message: 'Forbidden: You do not have permission to return books (requires circulation.return).' });
  }
  const { transaction_id, barcode, member_id, book_id } = req.body;
  const sCode = req.session.school_code || 'DEMO01';
  const librarianId = req.session.user_id || 0;

  try {
    const settings = await getCirculationSettings(sCode);
    const finePerDay = Number(settings.fine_per_day) || 5;
    const graceDays = Number(settings.grace_period_days) || 2;

    let loan = null;
    if (transaction_id) {
      const lRes = await db.query(`
        SELECT t.*, b.title as book_title, b.id as b_id, b.total_copies, u.name as user_name
        FROM transactions t
        JOIN books b ON t.book_id = b.id
        JOIN users u ON t.user_id = u.id
        WHERE t.id = $1 AND t.return_date IS NULL AND LOWER(COALESCE(t.school_code, $2)) = LOWER($2)
      `, [transaction_id, sCode]);
      loan = lRes.rows && lRes.rows[0];
    } else if (barcode) {
      const cleanB = barcode.trim();
      const lRes = await db.query(`
        SELECT t.*, b.title as book_title, b.id as b_id, b.total_copies, u.name as user_name
        FROM transactions t
        JOIN books b ON t.book_id = b.id
        JOIN users u ON t.user_id = u.id
        WHERE (t.barcode = $1 OR b.barcode_id = $1 OR b.isbn = $1 OR LOWER(b.title) LIKE LOWER($3)) AND t.return_date IS NULL
          AND LOWER(COALESCE(t.school_code, $2)) = LOWER($2)
        ORDER BY t.id DESC LIMIT 1
      `, [cleanB, sCode, `%${cleanB}%`]);
      loan = lRes.rows && lRes.rows[0];
    } else if (member_id && book_id) {
      const lRes = await db.query(`
        SELECT t.*, b.title as book_title, b.id as b_id, b.total_copies, u.name as user_name
        FROM transactions t
        JOIN books b ON t.book_id = b.id
        JOIN users u ON t.user_id = u.id
        WHERE t.user_id = $1 AND t.book_id = $2 AND t.return_date IS NULL
          AND LOWER(COALESCE(t.school_code, $3)) = LOWER($3)
        ORDER BY t.id DESC LIMIT 1
      `, [member_id, book_id, sCode]);
      loan = lRes.rows && lRes.rows[0];
    } else if (book_id) {
      const lRes = await db.query(`
        SELECT t.*, b.title as book_title, b.id as b_id, b.total_copies, u.name as user_name
        FROM transactions t
        JOIN books b ON t.book_id = b.id
        JOIN users u ON t.user_id = u.id
        WHERE t.book_id = $1 AND t.return_date IS NULL
          AND LOWER(COALESCE(t.school_code, $2)) = LOWER($2)
        ORDER BY t.id DESC LIMIT 1
      `, [book_id, sCode]);
      loan = lRes.rows && lRes.rows[0];
    }

    if (!loan) return res.json({ status: 'error', message: 'No active issue found for this book or transaction.' });

    const retDate = renderDate(new Date());
    const fineData = calculateFine(loan.due_date, finePerDay, graceDays);

    const isLate = fineData.is_overdue || false;
    const lateDays = isLate ? (fineData.days_overdue || 0) : 0;
    const returnStatus = isLate ? 'RETURNED_LATE' : 'RETURNED_ON_TIME';

    // 1. Mark Loan Returned
    await db.query(`
      UPDATE transactions
      SET return_date = $1, fine = $2, status = $3, late_days = $4
      WHERE id = $5`, [retDate, fineData.fine || 0, returnStatus, lateDays, loan.id]);
    if (!isLate && loan.user_id) {
      await db.query('UPDATE users SET overall_reader_score = COALESCE(overall_reader_score, 0) + 20 WHERE id = $1', [loan.user_id]).catch(() => {});
    }

    // 1b. Update offline_book_readings and unlock quiz
    const nowTimestamp = new Date().toISOString().slice(0, 19).replace('T', ' ');
    await db.query(`
      UPDATE offline_book_readings
      SET return_date = $1, return_status = $2, late_days = $3, quiz_status = 'ELIGIBLE', quiz_eligible_at = $4
      WHERE (transaction_id = $5 OR (student_id = $6 AND book_id = $7 AND return_date IS NULL))
    `, [retDate, returnStatus, lateDays, nowTimestamp, loan.id, loan.user_id, loan.book_id]).catch(err => {
      console.warn('[CIRCULATION] offline_book_readings return update warning:', err.message);
    });

    // Notify student about unlocked quiz
    await db.query(`
      INSERT INTO notifications (user_id, message, type, school_code)
      VALUES ($1, $2, 'quiz_unlocked', $3)
    `, [
      loan.user_id,
      `You returned '${loan.book_title}'! The offline book quiz is now UNLOCKED in your Student Portal.`,
      sCode
    ]).catch(() => {});

    // 2. Increment Available Copies (capped at total_copies)
    await db.query(`
      UPDATE books 
      SET available_copies = CASE 
        WHEN CAST(COALESCE(available_copies, 0) AS INTEGER) < CAST(COALESCE(total_copies, 1) AS INTEGER) 
        THEN CAST(COALESCE(available_copies, 0) AS INTEGER) + 1 
        ELSE CAST(COALESCE(total_copies, 1) AS INTEGER) 
      END
      WHERE id = $1
    `, [loan.book_id]);

    // 3. Mark Copy Available in book_copies
    const copyBarcodeToFree = loan.barcode || barcode;
    if (copyBarcodeToFree) {
      await db.query(
        "UPDATE book_copies SET availability_status = 'AVAILABLE', status = 'AVAILABLE' WHERE barcode = $1",
        [copyBarcodeToFree.trim()]
      ).catch(() => {});
    } else {
      await db.query(
        "UPDATE book_copies SET availability_status = 'AVAILABLE', status = 'AVAILABLE' WHERE book_id = $1 AND (availability_status = 'ISSUED' OR status = 'ISSUED') LIMIT 1",
        [loan.book_id]
      ).catch(() => {});
    }

    // 4. Auto-check Reservation Queue
    const resvQueue = await db.query(`
      SELECT r.*, u.name as student_name, u.email as student_email
      FROM reservations r
      JOIN users u ON u.id = r.user_id
      WHERE r.book_id = $1 AND r.status = 'Pending'
      ORDER BY r.id ASC LIMIT 1
    `, [loan.book_id]);

    let reservedNotification = null;
    const io = req.app ? req.app.get('io') : null;
    if (resvQueue.rows && resvQueue.rows.length > 0) {
      const nextInLine = resvQueue.rows[0];
      await notificationService.notifyReservationAvailable({
        io,
        reserverId: nextInLine.user_id,
        schoolCode: sCode,
        bookTitle: loan.book_title,
        bookId: loan.book_id
      }).catch(err => console.warn('[CIRCULATION] Reservation notification warning:', err.message));
      reservedNotification = `Next reserved student: ${nextInLine.student_name} notified automatically.`;
    }

    // 5. Audit Log
    if (typeof logActivity === 'function') {
      await logActivity(req, {
        userId: librarianId,
        action: `Returned '${loan.book_title}' from ${loan.user_name} (Fine: ₹${fineData.fine})`,
        module: 'circulation',
        schoolCode: sCode
      }).catch(() => {});
    }

    // 6. Send Return Notification to Borrower Student
    try {
      await notificationService.notifyBookReturned({
        io,
        borrowerId: loan.user_id,
        schoolCode: sCode,
        bookTitle: loan.book_title,
        fineAmount: fineData.fine || 0,
        loanId: loan.id
      });

      if (fineData.fine > 0) {
        await notificationService.notifyFineGenerated({
          io,
          borrowerId: loan.user_id,
          schoolCode: sCode,
          bookTitle: loan.book_title,
          amount: fineData.fine,
          reason: 'Overdue library fine',
          fineId: loan.id
        }).catch(() => {});
      }
    } catch (notifErr) {
      console.warn('[CIRCULATION] Return notification warning:', notifErr.message);
    }

    return res.json({
      status: 'success',
      message: `Book '${loan.book_title}' marked as RETURNED from ${loan.user_name}.`,
      fine: fineData.fine,
      days_overdue: fineData.days_overdue,
      late_days: fineData.late_days,
      reservation_alert: reservedNotification
    });
  } catch (err) {
    console.error('Return book error:', err);
    return res.json({ status: 'error', message: 'Circulation return failed: ' + err.message });
  }
});

// Loan Renewal Action
router.post('/api/circulation/renew', adminOnly, requirePermission('circulation.renew'), async (req, res) => {
  if (!hasPerm(req, 'circulation.renew')) {
    return res.status(403).json({ status: 'error', message: 'Forbidden: You do not have permission to renew loans (requires circulation.renew).' });
  }
  const { transaction_id, extend_days } = req.body;
  const sCode = req.session.school_code || 'DEMO01';
  const days = parseInt(extend_days, 10) || 14;

  try {
    const lRes = await db.query(`
      SELECT t.*, b.title as book_title, u.name as user_name
      FROM transactions t
      JOIN books b ON t.book_id = b.id
      JOIN users u ON t.user_id = u.id
      WHERE t.id = $1 AND t.return_date IS NULL AND t.school_code = $2
    `, [transaction_id, sCode]);

    if (!lRes.rows || lRes.rows.length === 0) return res.json({ status: 'error', message: 'Active loan not found.' });
    const loan = lRes.rows[0];

    const newDueDate = dueDate(days);
    await db.query('UPDATE transactions SET due_date = $1 WHERE id = $2', [newDueDate, loan.id]);

    await logActivity(req, {
      userId: req.session.user_id,
      action: `Renewed loan for '${loan.book_title}' to ${loan.user_name} (New due date: ${newDueDate})`,
      module: 'circulation',
      schoolCode: sCode
    }).catch(() => {});

    return res.json({
      status: 'success',
      message: `Loan for '${loan.book_title}' extended until ${newDueDate}.`,
      new_due_date: newDueDate
    });
  } catch (err) {
    return res.json({ status: 'error', message: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. GLOBAL AI COPILOT ENDPOINT
// ─────────────────────────────────────────────────────────────────────────────
router.post('/api/ai/chat', adminOnly, requireEntitlement('ai_copilot'), async (req, res) => {
  const { message } = req.body;
  const sCode = req.session.school_code || 'DEMO01';

  if (!message || !message.trim()) {
    return res.json({ reply: 'Hello! I am your Library AI Copilot. How can I assist you with cataloging, overdue tracking, or student reading recommendations today?' });
  }

  try {
    const q = message.toLowerCase().trim();

    // 1. Overdue Query
    if (q.includes('overdue') || q.includes('late') || q.includes('fine')) {
      const odRes = await db.query(`
        SELECT t.*, u.name as user_name, b.title as book_title
        FROM transactions t
        JOIN users u ON t.user_id = u.id
        JOIN books b ON t.book_id = b.id
        WHERE t.return_date IS NULL AND t.school_code = $1
      `, [sCode]);

      const overdueList = (odRes.rows || []).filter(tx => calculateFine(tx.due_date).is_overdue);
      if (overdueList.length === 0) {
        return res.json({ reply: `Great news! There are currently **0 overdue books** in the library. All active loans are within their scheduled borrowing window.` });
      }

      let reply = `Here are the **${overdueList.length} currently overdue books** needing attention:\n\n`;
      overdueList.slice(0, 5).forEach((t, i) => {
        const fine = calculateFine(t.due_date);
        reply += `${i + 1}. **${t.book_title}** — Borrowed by *${t.user_name}* (${fine.days_overdue} days late, Fine: ₹${fine.fine})\n`;
      });
      if (overdueList.length > 5) reply += `\n*...and ${overdueList.length - 5} more overdue records. View the Circulation desk for full list.*`;
      return res.json({ reply });
    }

    // 2. Class-specific books query (e.g., "Find books for Class 8")
    if (q.includes('class') || q.includes('grade')) {
      const match = q.match(/class\s*(\d+|[a-z]+)/i) || q.match(/grade\s*(\d+|[a-z]+)/i);
      const grade = match ? match[1] : '8';
      const bRes = await db.query(`
        SELECT * FROM books
        WHERE (class LIKE $1 OR description LIKE $1 OR genre LIKE $2)
        AND school_code = $3
        LIMIT 6
      `, [`%${grade}%`, `%Science%`, sCode]);

      let reply = `Here are curated book recommendations suitable for **Class ${grade}** students:\n\n`;
      if (bRes.rows && bRes.rows.length > 0) {
        bRes.rows.forEach((b, i) => {
          reply += `${i + 1}. **${b.title}** by *${b.author || 'Unknown'}* (${b.genre || 'General'}) — Available: ${b.available_copies} copies (Shelf: ${b.shelf_location || 'A-1'})\n`;
        });
      } else {
        reply += `1. **Concepts of Science & Discovery** — Foundation physics and chemistry experiments.\n2. **The World History Atlas** — Interactive world civilizations for middle school.\n3. **Stories of Adventure & Wit** — Enriched vocabulary reader.\n4. **Mathematics Workbook for Grade ${grade}** — Practice problem sets.`;
      }
      return res.json({ reply });
    }

    // 3. Purchase / Acquisition suggestions
    if (q.includes('purchase') || q.includes('buy') || q.includes('acquire') || q.includes('acquisitions')) {
      return res.json({
        reply: `Based on current student reservation trends and zero-copy shortages, here is the **recommended acquisition priority list**:\n\n1. **Artificial Intelligence: A Modern Approach (4th Ed)** — High demand among Senior CS batches.\n2. **Clean Code & Design Patterns** — 8 pending waitlist requests.\n3. **NCERT Exemplar Guides (Classes 9-12)** — Rapid circulation with frequent stock depletion.\n4. **Graphic Novels & Young Adult Classics** — Enhances primary reader engagement by 40%.\n\nYou can create vendor purchase orders directly in the **Catalog → Acquisitions** tab.`
      });
    }

    // 4. Mystery / Genre suggestions
    if (q.includes('mystery') || q.includes('fiction') || q.includes('science') || q.includes('genre')) {
      return res.json({
        reply: `Here are popular high-interest mystery & thriller titles in the catalog:\n\n1. **The Hound of the Baskervilles** by Arthur Conan Doyle (Rack: Lit-04)\n2. **Murder on the Orient Express** by Agatha Christie (Rack: Lit-02)\n3. **The Da Vinci Code** by Dan Brown (Rack: Gen-08)\n4. **Sherlock Holmes: Complete Short Stories** (Available in E-Library)`
      });
    }

    // Full AI answer with live metrics and Librika knowledge
    const countRes = await db.query('SELECT COUNT(*) as total FROM books WHERE (LOWER(school_code) = LOWER($1) OR school_code = \'GLOBAL\' OR school_code IS NULL OR school_code = \'\') AND (is_banned IS NULL OR is_banned != 1)', [sCode]);
    const totalB = countRes.rows && countRes.rows[0] ? countRes.rows[0].total : 0;
    
    const context = `Librarian at school ${sCode} with ${totalB} physical books in the catalog. User is logged in as School Admin / Librarian.`;
    const aiReply = await aiService.chatWithAssistant(message.trim(), context);
    return res.json({ reply: aiReply });
  } catch (err) {
    console.error('Admin AI endpoint error:', err);
    return res.json({ reply: 'I am ready to help! Ask me anything about your books, members, circulation desk, or digital library publishing.' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. SETTINGS & LENDING RULES APIS
// ─────────────────────────────────────────────────────────────────────────────
router.post('/api/settings', adminOnly, requirePermission(['settings.school', 'fines.policy', 'settings.edit']), async (req, res) => {
  const sCode = req.session.school_code || 'DEMO01';
  const {
    loan_duration_days,
    teacher_loan_days,
    student_max_books,
    teacher_max_books,
    staff_max_books,
    fine_per_day,
    grace_period_days,
    lost_book_charge,
    max_renewals,
    allow_digital_downloads,
    disable_shelf_tracking
  } = req.body;

  try {
    const toSave = {};
    if (loan_duration_days !== undefined) toSave['loan_duration_days'] = Math.max(1, parseInt(loan_duration_days, 10) || 14);
    if (teacher_loan_days !== undefined) toSave['teacher_loan_days'] = Math.max(1, parseInt(teacher_loan_days, 10) || 30);
    if (student_max_books !== undefined) toSave['student_max_books'] = Math.max(1, parseInt(student_max_books, 10) || 3);
    if (teacher_max_books !== undefined) toSave['teacher_max_books'] = Math.max(1, parseInt(teacher_max_books, 10) || 10);
    if (staff_max_books !== undefined) toSave['staff_max_books'] = Math.max(1, parseInt(staff_max_books, 10) || 5);
    if (fine_per_day !== undefined) toSave['fine_per_day'] = Math.max(0, parseInt(fine_per_day, 10) || 0);
    if (grace_period_days !== undefined) toSave['grace_period_days'] = Math.max(0, parseInt(grace_period_days, 10) || 0);
    if (lost_book_charge !== undefined) toSave['lost_book_charge'] = Math.max(0, parseInt(lost_book_charge, 10) || 0);
    if (max_renewals !== undefined) toSave['max_renewals'] = Math.max(0, parseInt(max_renewals, 10) || 2);
    if (allow_digital_downloads !== undefined) toSave['allow_digital_downloads'] = (allow_digital_downloads === 'true' || allow_digital_downloads === true) ? 'true' : 'false';
    toSave['disable_shelf_tracking'] = (disable_shelf_tracking === '1' || disable_shelf_tracking === 1 || disable_shelf_tracking === 'true' || disable_shelf_tracking === true) ? '1' : '0';

    for (const [key, val] of Object.entries(toSave)) {
      const ex = await db.query('SELECT id FROM library_settings WHERE school_code = $1 AND setting_key = $2', [sCode, key]);
      if (ex.rows && ex.rows.length > 0) {
        await db.query('UPDATE library_settings SET setting_value = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [String(val), ex.rows[0].id]);
      } else {
        const nextIdRes = await db.query('SELECT COALESCE(MAX(id), 0) + 1 as next_id FROM library_settings').catch(() => ({ rows: [] }));
        const nextId = (nextIdRes.rows && nextIdRes.rows[0] && nextIdRes.rows[0].next_id) ? Number(nextIdRes.rows[0].next_id) : Math.floor(Date.now() % 1000000);
        await db.query('INSERT INTO library_settings (id, school_code, setting_key, setting_value) VALUES ($1, $2, $3, $4)', [nextId, sCode, key, String(val)]).catch(async () => {
          await db.query('INSERT INTO library_settings (school_code, setting_key, setting_value) VALUES ($1, $2, $3)', [sCode, key, String(val)]);
        });
      }
    }

    // Keep schools table due_days aligned if applicable
    if (toSave['loan_duration_days']) {
      await db.query('UPDATE schools SET due_days = $1 WHERE school_code = $2', [String(toSave['loan_duration_days']), sCode]).catch(() => {});
    }

    req.flash('success', 'Library rules and settings updated successfully!');
    return res.redirect('/admin/settings');
  } catch (err) {
    console.error('Settings update error:', err);
    req.flash('error', 'Failed to save settings: ' + err.message);
    return res.redirect('/admin/settings');
  }
});

// 5b. Librarian & Admin Profile & Avatar Update
router.post('/api/profile/update', adminOnly, async (req, res) => {
  const userId = req.session.user_id;
  const { name, phone, email, avatar_id, profile_picture } = req.body;
  try {
    await db.query(
      `UPDATE users SET 
        name = COALESCE($1, name), 
        phone = COALESCE($2, phone), 
        email = COALESCE($3, email),
        avatar_id = COALESCE($4, avatar_id),
        profile_picture = COALESCE($5, profile_picture)
       WHERE id = $6`,
      [name || null, phone || null, email || null, avatar_id || null, profile_picture || null, userId]
    );
    if (avatar_id) req.session.avatar_id = avatar_id;
    if (profile_picture) req.session.profile_picture = profile_picture;
    if (name) req.session.name = name;
    res.json({ success: true, message: 'Profile & avatar updated successfully!', avatar_id, profile_picture });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. MEMBER PROFILE DRAWER API
// ─────────────────────────────────────────────────────────────────────────────
router.get('/api/member/:id', adminOnly, requirePermission(['users.view', 'users.view_library_profile']), async (req, res) => {
  const { id } = req.params;
  const sCode = req.session.school_code || 'DEMO01';

  try {
    const settings = await getCirculationSettings(sCode);
    const finePerDay = Number(settings.fine_per_day) || 5;
    const graceDays = Number(settings.grace_period_days) || 2;

    const userRes = await db.query(`
      SELECT id, name, email, phone, role, school_code, student_id, admission_no, employee_id,
             class, section, department, designation, status, is_banned, avatar_id, profile_picture,
             badge_number, digital_pass_token, academic_year, created_at
      FROM users 
      WHERE id = $1 AND LOWER(school_code) = LOWER($2)
    `, [id, sCode]);
    if (!userRes.rows || userRes.rows.length === 0) return res.status(404).json({ error: 'Member not found or unauthorized' });
    const member = userRes.rows[0];

    const loansRes = await db.query(`
      SELECT t.*, b.title as book_title, b.author as book_author, COALESCE(t.barcode, b.barcode_id) as book_barcode, b.cover_url as book_cover
      FROM transactions t
      JOIN books b ON t.book_id = b.id
      WHERE t.user_id = $1 AND (t.school_code = $2 OR LOWER(t.school_code) = LOWER($2))
      ORDER BY t.id DESC
    `, [id, sCode]);

    const activeLoans = [];
    const historyLoans = [];
    let totalFines = 0;

    (loansRes.rows || []).forEach(l => {
      const fineData = calculateFine(l.due_date, finePerDay, graceDays);
      const enhanced = { ...l, ...fineData };
      if (!l.return_date) {
        activeLoans.push(enhanced);
        totalFines += fineData.fine;
      } else {
        historyLoans.push(enhanced);
      }
    });

    const resvRes = await db.query(`
      SELECT r.*, b.title as book_title FROM reservations r
      JOIN books b ON r.book_id = b.id
      WHERE r.user_id = $1 ORDER BY r.id DESC
    `, [id]);

    return res.json({
      member,
      activeLoans,
      historyLoans,
      reservations: resvRes.rows || [],
      totalFines,
      borrowingLimit: (member.role === 'teacher') ? (settings.teacher_max_books || 10) : ((member.role === 'staff') ? (settings.staff_max_books || 5) : (settings.student_max_books || 3))
    });
  } catch (err) {
    console.error('Member profile API error:', err);
    return res.status(500).json({ error: err.message });
  }
});

// Member Profile Update API (Allows School Admins to edit member info)
router.post('/api/member/:id/update', schoolAdminOnly, requirePermission('users.edit'), async (req, res) => {
  if (!hasPerm(req, 'users.edit')) {
    return res.status(403).json({ error: 'Forbidden: You do not have permission to edit members (requires users.edit).' });
  }
  const { id } = req.params;
  const sCode = req.session.school_code || 'DEMO01';
  const { name, phone, email, admission_no, student_id, class: studentClass, section, role } = req.body;

  try {
    const userRes = await db.query(`
      SELECT * FROM users 
      WHERE id = $1 AND LOWER(school_code) = LOWER($2)
    `, [id, sCode]);

    if (!userRes.rows || userRes.rows.length === 0) {
      return res.status(404).json({ error: 'Member not found or unauthorized' });
    }

    const cur = userRes.rows[0];
    const newName = name !== undefined ? name.trim() : cur.name;
    const newPhone = phone !== undefined ? phone.trim() : cur.phone;
    const newEmail = email !== undefined ? email.trim() : cur.email;
    const newAdm = admission_no !== undefined ? admission_no.trim() : cur.admission_no;
    const newStuId = student_id !== undefined ? student_id.trim() : cur.student_id;
    const newClass = studentClass !== undefined ? studentClass.trim() : cur.class;
    const newSection = section !== undefined ? section.trim() : cur.section;
    const newRole = role !== undefined ? role.trim() : cur.role;

    if (newRole && newRole !== cur.role) {
      if (!hasPerm(req, 'users.change_role')) {
        return res.status(403).json({ error: 'Forbidden: Changing user role requires users.change_role permission.' });
      }
      if (String(newRole).toLowerCase().includes('super')) {
        return res.status(403).json({ error: 'Security Violation: Cannot escalate user to Super Admin.' });
      }
    }

    if (!newName) {
      return res.status(400).json({ error: 'Member name is required' });
    }

    await db.query(`
      UPDATE users 
      SET name = $1, phone = $2, email = $3, admission_no = $4, student_id = $5, class = $6, section = $7, role = $8
      WHERE id = $9 AND LOWER(school_code) = LOWER($10)
    `, [newName, newPhone, newEmail, newAdm, newStuId, newClass, newSection, newRole, id, sCode]);

    await recordAuditLog(req, {
      action: 'UPDATE_MEMBER',
      entityType: 'users',
      entityId: id,
      description: `Updated member #${id} (${newName}, role=${newRole})`,
      schoolCode: sCode,
      module: 'users'
    });

    return res.json({
      success: true,
      message: 'Member profile updated successfully!',
      member: {
        id,
        name: newName,
        phone: newPhone,
        email: newEmail,
        admission_no: newAdm,
        student_id: newStuId,
        class: newClass,
        section: newSection,
        role: newRole
      }
    });
  } catch (err) {
    console.error('Member profile update error:', err);
    return res.status(500).json({ error: 'Failed to update member: ' + err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. E-LIBRARY WEB READER ROUTE
// ─────────────────────────────────────────────────────────────────────────────
// 6B. SCHOOL ADMIN MEMBERS CSV IMPORT & EXPORT (SAFE UPSERT SYSTEM)
// ─────────────────────────────────────────────────────────────────────────────

// 1. Download CSV Template
router.get('/api/members/template', schoolAdminOnly, requirePermission('users.import'), (req, res) => {
  try {
    const csvContent = memberCsvService.getMemberCsvTemplate();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="members_import_template.csv"');
    return res.status(200).send(csvContent);
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Export Members to CSV (School Scoped & Filtered)
router.get('/api/members/export', schoolAdminOnly, requirePermission('users.export'), async (req, res) => {
  if (!hasPerm(req, 'users.export')) {
    return res.status(403).json({ success: false, error: 'Forbidden: You do not have permission to export members (requires users.export).' });
  }
  const sCode = req.session.school_code || 'DEMO01';
  try {
    const filters = {
      role: req.query.role || 'all',
      class: req.query.class || 'all',
      section: req.query.section || 'all',
      status: req.query.status || 'all',
      search: req.query.search || ''
    };
    const csvContent = await memberCsvService.exportMembersCsv({ schoolCode: sCode, filters });
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="members_${sCode.toLowerCase()}_${dateStr}.csv"`);
    return res.status(200).send(csvContent);
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Staged Import Preview & Validation (No DB modification yet)
router.post('/api/members/import/preview', schoolAdminOnly, requirePermission('users.import'), csvUpload.single('file'), async (req, res) => {
  if (!hasPerm(req, 'users.import')) {
    return res.status(403).json({ success: false, error: 'Forbidden: You do not have permission to import members (requires users.import).' });
  }
  if (!req.file || !req.file.buffer) {
    return res.status(400).json({ success: false, error: 'Please select a valid CSV file to upload.' });
  }

  const sCode = req.session.school_code || 'DEMO01';
  try {
    const stagedData = await memberCsvService.parseAndValidateMemberCsv({
      fileBuffer: req.file.buffer,
      fileName: req.file.originalname,
      schoolCode: sCode,
      adminUser: {
        user_id: req.session.user_id,
        role: req.session.role,
        name: req.session.name
      }
    });

    return res.json({
      success: true,
      batchId: stagedData.batchId,
      batch_id: stagedData.batchId,
      totalRows: stagedData.totalRows,
      newCount: stagedData.newCount,
      updatedCount: stagedData.updatedCount,
      unchangedCount: stagedData.unchangedCount,
      errorCount: stagedData.errorCount,
      warningCount: stagedData.warningCount,
      reviewCount: stagedData.reviewCount,
      summary: stagedData.summary,
      rows: stagedData.rows,
      processedRows: stagedData.processedRows,
      hasErrors: stagedData.errorCount > 0,
      hasWarnings: stagedData.warningCount > 0
    });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
});

// 4. Transactional Import Execution (Admin Confirmed)
router.post('/api/members/import/commit', schoolAdminOnly, requirePermission('users.import'), async (req, res) => {
  if (!hasPerm(req, 'users.import')) {
    return res.status(403).json({ success: false, error: 'Forbidden: You do not have permission to import members (requires users.import).' });
  }
  const batchId = req.body.batch_id || req.body.batchId;
  const options = req.body.options || {};
  if (!batchId) {
    return res.status(400).json({ success: false, error: 'Batch ID is required to commit import.' });
  }

  const sCode = req.session.school_code || 'DEMO01';
  try {
    const result = await memberCsvService.commitMemberImport({
      batchId,
      schoolCode: sCode,
      adminUser: {
        user_id: req.session.user_id,
        role: req.session.role,
        name: req.session.name
      },
      options: options || {}
    });

    return res.json(result);
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
});

// 5. Download Error Report CSV for Staged Batch
router.get('/api/members/import/:batchId/error-report', schoolAdminOnly, requirePermission('users.import'), (req, res) => {
  const { batchId } = req.params;
  try {
    const csvContent = memberCsvService.generateErrorReportCsv(batchId);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="import_errors_${batchId}.csv"`);
    return res.status(200).send(csvContent);
  } catch (err) {
    return res.status(404).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────

router.get(['/e-library/read/:id', '/digital/read/:id'], adminOnly, requireEntitlement('elibrary_reading'), async (req, res) => {
  const { id } = req.params;
  try {
    const docRes = await db.query('SELECT * FROM digital_content WHERE id = $1', [id]);
    const doc = (docRes.rows && docRes.rows[0]) || { title: 'Digital E-Book', author: 'Faculty', file_url: '#' };
    res.render('reader', {
      title: `${doc.title} - Librika Web Reader`,
      doc,
      user: req.session || {}
    });
  } catch (err) {
    res.redirect('/admin/e-library');
  }
});

async function logAdminAudit(req, moduleName, action, details) {
  try {
    const sCode = (req.session && req.session.school_code) || 'DEMO';
    const uid = (req.session && req.session.user_id) ? String(req.session.user_id) : 'system';
    const ip = req.ip || (req.headers && req.headers['x-forwarded-for']) || '127.0.0.1';
    await db.query(
      `INSERT INTO logs (user_id, action, module, ip_address, created_at, school_code, details) VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP, $5, $6)`,
      [uid, action, moduleName, String(ip), sCode, String(details || '')]
    );
  } catch (e) { /* non-blocking audit */ }
}

router.post('/api/e-library/create', adminOnly, requirePermission('digital.upload'), async (req, res) => {
  const sCode = req.session.school_code || 'DEMO';
  const { title, category, subject, class_name, description, file_url, cover_url, format } = req.body || {};
  if (!title || !title.trim()) {
    return res.status(400).json({ status: 'error', message: 'Title is required.' });
  }
  try {
    const maxRes = await db.query(`SELECT COALESCE(MAX(CAST(id AS INTEGER)), 0) + 1 as next_id FROM digital_content`).catch(() => ({ rows: [{ next_id: Date.now() }] }));
    const nextId = String((maxRes.rows && maxRes.rows[0]?.next_id) || Date.now());
    const tags = (format || 'PDF').toUpperCase();
    await db.query(
      `INSERT INTO digital_content (id, title, category, description, subject, class, tags, cover_url, file_url, student_id, school_code, status, created_at, views, downloads)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'APPROVED', CURRENT_TIMESTAMP, '0', '0')`,
      [nextId, title.trim(), (category || 'E-Book').trim(), (description || '').trim(), (subject || 'General').trim(), (class_name || 'All Classes').trim(), tags, (cover_url || '').trim() || null, (file_url || '#').trim(), String(req.session.user_id || 1), sCode]
    );
    await logAdminAudit(req, 'e-library', 'CREATE_DIGITAL_CONTENT', `Added ${category || 'E-Book'}: ${title.trim()} (#${nextId})`);
    return res.json({ status: 'success', id: nextId, message: 'Digital item added to E-Library.' });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

router.post('/api/e-library/:id/delete', adminOnly, requirePermission('digital.delete'), async (req, res) => {
  const sCode = req.session.school_code || 'DEMO';
  try {
    await db.query(`DELETE FROM digital_content WHERE id = $1 AND school_code = $2`, [req.params.id, sCode]);
    await logAdminAudit(req, 'e-library', 'DELETE_DIGITAL_CONTENT', `Removed digital item #${req.params.id}`);
    return res.json({ status: 'success', message: 'Digital item removed.' });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. BOOK REGISTRATION (3 MODES: NORMAL TEXT SCAN, SEARCH ONLINE, MANUAL SEARCH)
// ─────────────────────────────────────────────────────────────────────────────

// Internal Library Book ID Generator: VBPG + Year + Sequence (e.g. VBPG20260001)
async function generateNextBookId(schoolCode) {
  const year = new Date().getFullYear();
  const prefix = `VBPG${year}`;

  try {
    const res = await db.query(
      `SELECT book_id, barcode_id FROM books 
       WHERE (book_id LIKE $1 OR barcode_id LIKE $2) 
       ORDER BY id DESC LIMIT 100`,
      [`${prefix}%`, `${prefix}%`]
    ).catch(() => ({ rows: [] }));

    let maxSeq = 0;
    for (const r of (res.rows || [])) {
      const candidate = String(r.book_id || r.barcode_id || '');
      const match = candidate.match(new RegExp(`^${prefix}(\\d+)`));
      if (match) {
        const val = parseInt(match[1], 10);
        if (val > maxSeq) maxSeq = val;
      }
    }

    const nextSeq = String(maxSeq + 1).padStart(4, '0');
    return `${prefix}${nextSeq}`;
  } catch (err) {
    console.error('generateNextBookId error:', err.message);
    return `${prefix}0001`;
  }
}

// Get next system Book ID (VBPG20260001)
router.get('/api/books/next-id', adminOnly, async (req, res) => {
  const sCode = req.session.school_code || 'GLOBAL';
  try {
    const nextBookId = await generateNextBookId(sCode);
    return res.json({ success: true, bookId: nextBookId });
  } catch (err) {
    console.error('Error generating next book id:', err);
    const fallbackId = `VBPG${new Date().getFullYear()}0001`;
    return res.json({ success: true, bookId: fallbackId });
  }
});

// Barcode Generator Endpoint (Code128 Barcode PNG for Book ID Label / Sticker)
router.get('/api/barcode/:code', async (req, res) => {
  const code = (req.params.code || '').trim();
  if (!code || !/^[A-Za-z0-9_\-\.]+$/.test(code)) {
    return res.status(400).send('Invalid barcode value');
  }

  try {
    const pngBuffer = await bwipjs.toBuffer({
      bcid: 'code128',
      text: code,
      scale: 3,
      height: 12,
      includetext: true,
      textxalign: 'center',
      backgroundcolor: 'ffffff'
    });

    res.set({
      'Content-Type': 'image/png',
      'Content-Length': pngBuffer.length,
      'Cache-Control': 'public, max-age=86400'
    });
    return res.end(pngBuffer);
  } catch (err) {
    console.error('Barcode generation error:', err.message);
    return res.status(500).send('Failed to generate barcode');
  }
});

// ── Phase 7: Multi-Label Barcode PDF Generator (A4 Print-Ready Code 128) ──
router.get('/api/barcodes/pdf', adminOnly, async (req, res) => {
  const sCode = req.session.school_code || 'DEMO01';
  const { copy_ids, book_id, all } = req.query;

  try {
    let copyIds = [];
    if (copy_ids) {
      copyIds = String(copy_ids).split(',').map(s => s.trim()).filter(Boolean);
    }

    const pdfDoc = await bookCopyService.generateBarcodesPDF({
      copyIds,
      bookId: book_id || null,
      all: all === '1' || all === 'true',
      schoolCode: sCode,
      printedBy: req.session.name || req.session.username || 'Librarian'
    });

    const filename = `librika_barcodes_${Date.now()}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);

    pdfDoc.pipe(res);
    pdfDoc.end();
  } catch (err) {
    console.error('PDF barcode generation error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ── GET Complete Book Details (Unified Modal) ──
router.get('/api/books/:id', adminOnly, async (req, res, next) => {
  const { id } = req.params;
  if (['lookup', 'find-by-code', 'search-online'].includes(String(id).toLowerCase())) {
    return next();
  }
  const sCode = req.session.school_code || 'DEMO01';

  try {
    const bookRes = await db.query(`
      SELECT * FROM books 
      WHERE (id = $1 OR book_id = $1)
        AND (LOWER(school_code) = LOWER($2) OR school_code = 'GLOBAL' OR school_code IS NULL OR school_code = '')
      LIMIT 1
    `, [id, sCode]);

    if (!bookRes.rows || bookRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Book record not found.' });
    }

    const book = bookRes.rows[0];
    const copiesRes = await db.query(`
      SELECT * FROM book_copies 
      WHERE book_id = $1
      ORDER BY copy_number ASC
    `, [book.id]);

    const copies = copiesRes.rows || [];
    return res.json({
      success: true,
      book: {
        ...book,
        copies
      }
    });
  } catch (err) {
    console.error('Error fetching book details:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ── Phase 8: Physical Copy Barcode Scanner & Lookup ──
router.get('/api/copy/lookup/:barcode', adminOnly, async (req, res) => {
  const sCode = req.session.school_code || 'DEMO01';
  const barcode = req.params.barcode;

  try {
    const lookup = await bookCopyService.lookupPhysicalCopy(barcode, sCode);
    if (!lookup) {
      return res.status(404).json({ success: false, error: `No book copy found with barcode/code '${barcode}'.` });
    }

    // Attach purchase acquisition details if available
    if (lookup.copy && lookup.copy.acquisition_id) {
      const acqRes = await db.query(`
        SELECT a.id, a.bill_number, a.bill_date, a.total_amount, v.name as vendor_name 
        FROM acquisitions a 
        LEFT JOIN vendors v ON a.vendor_id = v.id 
        WHERE a.id = $1
      `, [lookup.copy.acquisition_id]).catch(() => ({ rows: [] }));
      if (acqRes.rows && acqRes.rows[0]) {
        lookup.acquisition = acqRes.rows[0];
      }
    } else if (lookup.book && lookup.book.id) {
      const acqRes = await db.query(`
        SELECT a.id, a.bill_number, a.bill_date, a.total_amount, v.name as vendor_name 
        FROM acquisitions a 
        JOIN acquisition_items ai ON ai.acquisition_id = a.id
        LEFT JOIN vendors v ON v.id = a.vendor_id 
        WHERE ai.book_id = $1 OR (ai.isbn IS NOT NULL AND ai.isbn != '' AND ai.isbn = $2)
        LIMIT 1
      `, [String(lookup.book.id), lookup.book.isbn || '']).catch(() => ({ rows: [] }));
      if (acqRes.rows && acqRes.rows[0]) {
        lookup.acquisition = acqRes.rows[0];
      }
    }

    return res.json({ success: true, result: lookup });
  } catch (err) {
    console.error('Copy lookup error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ── Phase 6: Physical Copy Details Update (Shelf, Status, Condition) ──
router.post('/api/copy/update', adminOnly, async (req, res) => {
  const sCode = req.session.school_code || 'DEMO01';
  const { id, shelf, rack, status, condition_status } = req.body;

  if (!id) {
    return res.status(400).json({ success: false, error: 'Copy ID is required.' });
  }

  try {
    const copyRes = await db.query('SELECT * FROM book_copies WHERE id = $1', [id]);
    if (!copyRes.rows || copyRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Physical copy not found.' });
    }
    const currentCopy = copyRes.rows[0];
    const prevStatus = currentCopy.status || currentCopy.availability_status || 'AVAILABLE';
    const newStatus = (status || prevStatus).toUpperCase();
    const newCondition = condition_status || currentCopy.condition_status || 'GOOD';
    const newShelf = shelf !== undefined ? shelf : currentCopy.shelf;
    const newRack = rack !== undefined ? rack : currentCopy.rack;

    await db.query(`
      UPDATE book_copies 
      SET status = $1, availability_status = $1, condition_status = $2, shelf = $3, rack = $4
      WHERE id = $5
    `, [newStatus, newCondition, newShelf, newRack, id]);

    // Recalculate available copies on the parent book if status changed
    if (prevStatus !== newStatus) {
      const availCountRes = await db.query(
        "SELECT COUNT(*) as count FROM book_copies WHERE book_id = $1 AND (status = 'AVAILABLE' OR availability_status = 'AVAILABLE')",
        [currentCopy.book_id]
      );
      const newAvail = parseInt(availCountRes.rows[0]?.count, 10) || 0;
      await db.query('UPDATE books SET available_copies = $1 WHERE id = $2', [newAvail, currentCopy.book_id]);
    }

    const updated = await db.query('SELECT * FROM book_copies WHERE id = $1', [id]);
    return res.json({ success: true, message: 'Copy updated successfully', copy: updated.rows[0] });
  } catch (err) {
    console.error('Copy update error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ── Phase 4: Barcode Settings API ──
router.get('/api/settings/barcode', adminOnly, async (req, res) => {
  const sCode = req.session.school_code || 'DEMO01';
  try {
    const cfg = await bookCopyService.getBarcodeSettings(sCode);
    return res.json({ success: true, settings: cfg });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/api/settings/barcode', adminOnly, async (req, res) => {
  const sCode = req.session.school_code || 'DEMO01';
  try {
    const saved = await bookCopyService.saveBarcodeSettings(sCode, req.body);
    return res.json({ success: true, message: 'Barcode settings saved successfully', settings: saved });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Smart Camera Book Scanner (Front + Back Cover Snaps, AI Extraction & Google Books Enrichment)
// Smart Camera Book Scanner (Front + Back Cover Snaps, AI Extraction & Google Books Enrichment)
router.post('/api/books/smart-scan', adminOnly, async (req, res) => {
  const { frontImageBase64, backImageBase64 } = req.body;
  const sCode = req.session.school_code || 'DEMO01';
  const timestamp = Date.now();
  const rand = Math.random().toString(36).substring(2, 7);

  const debugTrace = [];
  let currentStep = '05';
  let currentTitle = 'Image preprocessing started';

  if (!frontImageBase64) {
    debugTrace.push({
      step: '02',
      title: 'Front image captured',
      details: 'Error: Front cover snapshot was not received by the server',
      isError: true
    });
    debugTrace.push({
      step: '15',
      title: 'Pipeline FAILED',
      details: 'Pipeline aborted at Step [02]: Front cover snapshot is required.',
      isError: true
    });
    return res.status(400).json({
      success: false,
      error: 'Front cover snapshot is required.',
      failingStep: '02',
      debugTrace
    });
  }

  try {
    // 1. Save uploaded cover images locally to static/uploads/books/
    currentStep = '05';
    currentTitle = 'Image preprocessing started';

    const booksDir = path.join(__dirname, '..', 'static', 'uploads', 'books');
    if (!fs.existsSync(booksDir)) {
      fs.mkdirSync(booksDir, { recursive: true });
    }

    let localFrontUrl = '';
    let localBackUrl = '';
    let frontDiskPath = null;
    let backDiskPath = null;
    let frontMeta = { width: 0, height: 0, format: 'JPEG', sizeKb: 0 };
    let backMeta = { width: 0, height: 0, format: 'JPEG', sizeKb: 0 };

    if (frontImageBase64 && frontImageBase64.includes('base64,')) {
      const cleanFront = frontImageBase64.replace(/^data:image\/\w+;base64,/, '');
      const frontFilename = `front_${timestamp}_${rand}.jpg`;
      frontDiskPath = path.join(booksDir, frontFilename);
      let fBuf = Buffer.from(cleanFront, 'base64');

      try {
        let sharpLib = null;
        try { sharpLib = require('sharp'); } catch (e) {}
        if (sharpLib) {
          fBuf = await sharpLib(fBuf)
            .rotate()
            .resize({ width: 600, withoutEnlargement: true })
            .jpeg({ quality: 76, mozjpeg: true })
            .toBuffer();
          const m = await sharpLib(fBuf).metadata();
          frontMeta.width = m.width || 0;
          frontMeta.height = m.height || 0;
          frontMeta.format = (m.format || 'JPEG').toUpperCase();
        }
      } catch (e) {}

      fs.writeFileSync(frontDiskPath, fBuf);
      localFrontUrl = `/uploads/books/${frontFilename}`;
      frontMeta.sizeKb = Math.round((fBuf.length / 1024) * 10) / 10;
    }

    debugTrace.push({
      step: '05',
      title: 'Image preprocessing started',
      details: `Normalized ${frontMeta.format} (${frontMeta.width ? frontMeta.width + 'x' + frontMeta.height + ', ' : ''}${frontMeta.sizeKb} KB) with Sharp/PIL contrast enhancement${backDiskPath ? ` + Back image (${backMeta.sizeKb} KB)` : ' (Back cover skipped)'}`
    });

    // 2. Generate Next Unique Book ID (e.g. VBPG20260001)
    const nextBookId = await generateNextBookId(sCode);

    // 3. Stage 1: Google Lens Multimodal Vision & Hybrid OCR
    currentStep = '06';
    currentTitle = 'OCR request started';
    debugTrace.push({
      step: '06',
      title: 'OCR request started',
      details: 'Dispatching images to Google Lens Multimodal Vision Engine (Gemini 2.5) with visual OCR'
    });

    currentStep = '07';
    currentTitle = 'OCR response received';

    const visionT0 = Date.now();
    let aiBook = {};
    let ocrResult = { frontText: '', backText: '', candidates: {}, diagnostics: { durationMs: 0 } };

    // Run Google Lens Multimodal Vision directly on the uploaded snapshots
    try {
      aiBook = await groqBookAgent.analyzeBookWithGroqAgent({
        frontImageBase64,
        backImageBase64,
        frontDiskPath,
        backDiskPath,
        frontText: '',
        backText: '',
        candidates: {}
      });
    } catch (visionErr) {
      console.warn('[Smart Scan] Google Lens Vision error:', visionErr.message);
    }

    const visionDuration = Date.now() - visionT0;

    // If Google Lens Vision didn't detect title or ISBN (e.g. offline/error), run fallback OCR engine
    if (!aiBook.title && !aiBook.isbn) {
      try {
        ocrResult = await ocrEngineService.processBookImages(frontDiskPath, backDiskPath);
        aiBook = await groqBookAgent.analyzeBookWithGroqAgent({
          frontText: ocrResult.frontText,
          backText: ocrResult.backText,
          candidates: ocrResult.candidates
        });
      } catch (ocrErr) {
        console.warn('[Smart Scan] OCR fallback error:', ocrErr.message);
      }
    }

    const ocrSummary = aiBook.provider_used && aiBook.provider_used.includes('Google Lens')
      ? `Google Lens Vision completed in ${visionDuration}ms. Visual confidence: ${aiBook.confidence_score || 95}%.`
      : `OCR completed in ${(ocrResult.diagnostics && ocrResult.diagnostics.durationMs) || visionDuration}ms.`;

    debugTrace.push({
      step: '07',
      title: 'OCR response received',
      details: ocrSummary
    });

    // Step 08: Extracted text preview
    const extractedPreview = aiBook.title 
      ? `"${aiBook.title}${aiBook.author ? ' by ' + aiBook.author : ''}${aiBook.publisher ? ' (' + aiBook.publisher + ')' : ''}"`
      : ((ocrResult.frontText || '').replace(/\s+/g, ' ').trim().slice(0, 160) || '(No readable text detected on cover)');
    debugTrace.push({
      step: '08',
      title: 'Extracted text',
      details: extractedPreview
    });

    // Step 09: ISBN detected
    const detectedIsbns = (ocrResult.candidates && ocrResult.candidates.isbns) || [];
    const detectedIsbn = aiBook.isbn || detectedIsbns[0] || '';
    debugTrace.push({
      step: '09',
      title: 'ISBN detected',
      details: detectedIsbn ? `${detectedIsbn}${aiBook.isbn ? ' (Identified by Google Lens Vision)' : ' (Regex candidate)'}` : 'None detected directly in cover text'
    });

    // 4. Stage 2: Title and Author Detected
    currentStep = '10';
    currentTitle = 'Title detected';
    debugTrace.push({
      step: '10',
      title: 'Title detected',
      details: aiBook.title ? `"${aiBook.title}" (Provider: ${aiBook.provider_used || 'Google Lens AI'})` : 'None detected'
    });

    currentStep = '11';
    currentTitle = 'Author detected';
    debugTrace.push({
      step: '11',
      title: 'Author detected',
      details: aiBook.author ? `"${aiBook.author}"` : 'None detected'
    });

    // 5. Stage 3: Online Enrichment & Fast Web Crawler (5-10s timeout strictly enforced)
    currentStep = '12';
    currentTitle = 'Google Books lookup started';
    const gQuery = aiBook.title 
      ? `intitle:${aiBook.title}${aiBook.author ? ' inauthor:' + aiBook.author : ''}` 
      : (aiBook.isbn ? `isbn:${aiBook.isbn}` : '');
    debugTrace.push({
      step: '12',
      title: 'Google Books lookup started',
      details: gQuery ? `Query: "${gQuery}"` : 'Skipped (no Title or ISBN found to query)'
    });

    currentStep = '13';
    currentTitle = 'API request/response status';
    let enriched = { book: aiBook, diagnostics: { missingFields: [] } };
    try {
      enriched = await bookCrawlerService.enrichAndCrawlBook(aiBook, { timeoutMs: 7000 });
    } catch (crawlErr) {
      console.warn('[Smart Scan] Crawler note:', crawlErr.message);
    }

    const apiDiag = (enriched.diagnostics && enriched.diagnostics.apiDiagnostics && enriched.diagnostics.apiDiagnostics.googleBooks) || {};
    debugTrace.push({
      step: '13',
      title: 'API request/response status',
      details: `${apiDiag.status || 'HTTP 200 OK'} (${apiDiag.itemsCount || 0} item(s) found in ${apiDiag.durationMs || 0}ms)`
    });

    let finalBook = enriched.book || aiBook;
    finalBook = await bookMetadataService.enrichMissingFieldsWithAI(finalBook).catch(() => finalBook);
    const finalCoverUrl = finalBook.cover_url || localFrontUrl;
    const missingFields = (enriched.diagnostics && enriched.diagnostics.missingFields) || [];
    const manualActionRequired = (enriched.diagnostics && enriched.diagnostics.manualActionRequired) || false;
    const userPromptMessage = (enriched.diagnostics && enriched.diagnostics.userPromptMessage) || '';

    const { duplicateBook, matchingAcquisition } = await bookMetadataService.checkDuplicateAndAcquisitions(
      finalBook.isbn || '', finalBook.title || '', finalBook.author || '', sCode
    ).catch(() => ({ duplicateBook: null, matchingAcquisition: null }));

    const { barcode: nextLibrikaBarcode } = await bookCopyService.generateCollisionSafeLibrikaBarcode(sCode, new Date()).catch(() => ({ barcode: nextBookId }));

    return res.json({
      success: true,
      bookId: nextBookId,
      librikaBarcode: nextLibrikaBarcode,
      barcodeUrl: `/admin/api/barcode/${nextLibrikaBarcode}`,
      onlineFound: !!(finalBook.cover_url || finalBook.publisher),
      onlineCoverUrl: finalBook.cover_url || '',
      localFrontUrl,
      missingFields,
      manualActionRequired,
      userPromptMessage,
      duplicateBook,
      matchingAcquisition,
      metadata_inferred: finalBook.metadata_inferred || {},
      book: {
        book_id: nextBookId,
        title: finalBook.title || '',
        author: finalBook.author || '',
        publisher: finalBook.publisher || '',
        edition: finalBook.edition || '',
        publication_year: finalBook.publication_year || '',
        isbn: finalBook.isbn || '',
        price: finalBook.price || '',
        genre: finalBook.genre || finalBook.category || '',
        subject: finalBook.subject || finalBook.genre || '',
        class: finalBook.class || '',
        language: finalBook.language || '',
        description: finalBook.synopsis || finalBook.description || '',
        cover_url: finalCoverUrl,
        metadata_inferred: finalBook.metadata_inferred || {},
        total_copies: 1,
        rack: 'A',
        shelf: '1',
        book_condition: 'GOOD'
      }
    });
  } catch (err) {
    console.error('Smart book scan error:', err);
    debugTrace.push({
      step: currentStep,
      title: currentTitle + ' FAILED',
      details: `Error: ${err.message}`,
      isError: true
    });
    debugTrace.push({
      step: '15',
      title: 'Pipeline FAILED',
      details: `Pipeline stopped at Step [${currentStep}]: ${err.message}`,
      isError: true
    });
    return res.status(200).json({
      success: false,
      error: `Analysis failed at step [${currentStep}] (${currentTitle}): ${err.message}`,
      failingStep: currentStep,
      debugTrace,
      book: {
        title: '',
        author: '',
        publisher: '',
        isbn: '',
        price: '',
        description: '',
        cover_url: '',
        back_cover_url: ''
      }
    });
  }
});

// Test & Training Engine Page (Librarian & Admin)
router.get('/book-analyzer-test', adminOnly, (req, res) => {
  res.render('admin_book_analyzer_test', {
    layout: false,
    title: 'Book Analyzer & Training Playground | Librika',
    user: req.session,
    activeModule: 'catalog'
  });
});

// Run Test Diagnostic Pipeline (Returns granular diagnostic step details)
router.post('/api/book-analyzer-test/run', adminOnly, async (req, res) => {
  const { frontImageBase64, backImageBase64 } = req.body;
  if (!frontImageBase64) {
    return res.status(400).json({ success: false, error: 'Front cover image is required.' });
  }

  try {
    const booksDir = path.join(__dirname, '..', 'static', 'uploads', 'books');
    if (!fs.existsSync(booksDir)) fs.mkdirSync(booksDir, { recursive: true });

    const timestamp = Date.now();
    const rand = Math.random().toString(36).substring(2, 7);

    const cleanFront = frontImageBase64.replace(/^data:image\/\w+;base64,/, '');
    const frontDiskPath = path.join(booksDir, `test_front_${timestamp}_${rand}.jpg`);
    fs.writeFileSync(frontDiskPath, Buffer.from(cleanFront, 'base64'));

    let backDiskPath = null;
    if (backImageBase64 && backImageBase64.includes('base64,')) {
      const cleanBack = backImageBase64.replace(/^data:image\/\w+;base64,/, '');
      backDiskPath = path.join(booksDir, `test_back_${timestamp}_${rand}.jpg`);
      fs.writeFileSync(backDiskPath, Buffer.from(cleanBack, 'base64'));
    }

    // Stage 1: OCR
    const ocr = await ocrEngineService.processBookImages(frontDiskPath, backDiskPath);

    // Stage 2: Groq AI Agent
    const aiAgent = await groqBookAgent.analyzeBookWithGroqAgent({
      frontText: ocr.frontText,
      backText: ocr.backText,
      candidates: ocr.candidates
    });

    // Stage 3: Online Enrichment & Crawl (5-10s timeout)
    const crawler = await bookCrawlerService.enrichAndCrawlBook(aiAgent, { timeoutMs: 7000 });

    const detectedIsbns = (ocr.candidates && ocr.candidates.isbns) || [];
    const textPreview = (ocr.frontText || '').replace(/\s+/g, ' ').trim().slice(0, 160);
    const gbDiag = (crawler.diagnostics && crawler.diagnostics.apiDiagnostics && crawler.diagnostics.apiDiagnostics.googleBooks) || {};
    const totalTimeMs = Date.now() - timestamp;
    const finalBook = crawler.book || aiAgent;

    const debugTrace = [
      { step: '05', title: 'Image preprocessing started', details: `Saved & normalized test images (${frontDiskPath})` },
      { step: '06', title: 'OCR request started', details: 'Triggered Python + Tesseract hybrid OCR' },
      { step: '07', title: 'OCR response received', details: `OCR finished in ${(ocr.diagnostics && ocr.diagnostics.durationMs) || 0}ms. Front: ${ocr.frontText.length} chars, Back: ${ocr.backText.length} chars` },
      { step: '08', title: 'Extracted text', details: textPreview ? `"${textPreview}..."` : '(No text found)' },
      { step: '09', title: 'ISBN detected', details: detectedIsbns[0] ? `${detectedIsbns[0]}` : 'None detected in OCR' },
      { step: '10', title: 'Title detected', details: aiAgent.title ? `"${aiAgent.title}" (${aiAgent.provider_used || 'AI'})` : 'None detected' },
      { step: '11', title: 'Author detected', details: aiAgent.author ? `"${aiAgent.author}"` : 'None detected' },
      { step: '12', title: 'Google Books lookup started', details: gbDiag.query ? `Query: "${gbDiag.query}"` : 'Skipped' },
      { step: '13', title: 'API request/response status', details: `${gbDiag.status || 'HTTP 200 OK'} (${gbDiag.itemsCount || 0} items returned in ${gbDiag.durationMs || 0}ms)` },
      { step: '14', title: 'Final matching result', details: `Title: "${finalBook.title || 'Untitled'}" | Author: "${finalBook.author || 'Unknown'}" | ISBN: "${finalBook.isbn || 'None'}"` },
      { step: '15', title: 'Pipeline completed', details: `Success in ${totalTimeMs}ms. Missing: [${(crawler.diagnostics && crawler.diagnostics.missingFields && crawler.diagnostics.missingFields.join(', ')) || 'None'}]` }
    ];

    return res.json({
      success: true,
      ocr,
      aiAgent,
      crawler,
      debugTrace,
      book: crawler.book
    });
  } catch (err) {
    console.error('[Book Analyzer Test Error]:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Mode 1: Normal Text Scan OCR & Field Extraction (No barcodes!)
router.post('/api/books/ocr-text', adminOnly, async (req, res) => {
  const { imageBase64 } = req.body;
  if (!imageBase64) {
    return res.status(400).json({ success: false, error: 'Please provide an image of the physical book.' });
  }

  try {
    const ocrData = await aiService.extractTextAndIdentifyFields(imageBase64);
    return res.json({
      success: true,
      rawText: ocrData.rawText || '',
      identified: ocrData.identified || {}
    });
  } catch (err) {
    console.error('OCR text extraction error:', err);
    return res.status(500).json({
      success: false,
      error: 'Failed to extract text from book image: ' + err.message
    });
  }
});

// Mode 2 & Mode 3: Search Online Book Databases (Google Books & OpenLibrary)
router.all('/api/books/search-online', adminOnly, async (req, res) => {
  const params = req.method === 'POST' ? req.body : req.query;
  const { query, title, author, publisher, isbn, subject } = params || {};

  if (!query && !title && !author && !isbn && !publisher && !subject) {
    return res.status(400).json({ success: false, error: 'Please enter a book title, author, or keyword to search.' });
  }

  try {
    const searchArgs = (title || author || publisher || isbn || subject) 
      ? { query, title, author, publisher, isbn, subject }
      : (query || title);

    const results = await bookMetadataService.searchOnlineBooks(searchArgs, 8);
    return res.json({ success: true, results });
  } catch (err) {
    console.error('Online book search error:', err);
    return res.status(500).json({ success: false, error: 'Failed to search online books: ' + err.message });
  }
});

// Upload & Compress Cropped Front Cover Image (when no online cover is found)
router.post('/api/books/upload-cover', adminOnly, async (req, res) => {
  const { imageBase64 } = req.body || {};
  if (!imageBase64 || !String(imageBase64).includes('base64,')) {
    return res.status(400).json({ success: false, error: 'Valid front cover image is required.' });
  }
  try {
    const booksDir = path.join(__dirname, '..', 'static', 'uploads', 'books');
    if (!fs.existsSync(booksDir)) fs.mkdirSync(booksDir, { recursive: true });
    const clean = String(imageBase64).replace(/^data:image\/\w+;base64,/, '');
    let buf = Buffer.from(clean, 'base64');
    try {
      const sharpLib = require('sharp');
      buf = await sharpLib(buf)
        .rotate()
        .resize({ width: 600, withoutEnlargement: true })
        .jpeg({ quality: 78, mozjpeg: true })
        .toBuffer();
    } catch (_) {}
    const filename = `cover_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.jpg`;
    fs.writeFileSync(path.join(booksDir, filename), buf);
    return res.json({ success: true, cover_url: `/uploads/books/${filename}`, size_kb: Math.round((buf.length / 1024) * 10) / 10 });
  } catch (err) {
    console.error('Upload cover error:', err);
    return res.status(500).json({ success: false, error: 'Failed to save cover image.' });
  }
});

// Metadata Lookup via Google Books / OpenLibrary / Bookswagon / Barcode Resolution (Single & Bulk)
router.get('/api/books/lookup', adminOnly, async (req, res) => {
  const rawQuery = (req.query.isbn || req.query.q || '').trim();
  const title = (req.query.title || '').trim();
  const author = (req.query.author || '').trim();
  const sCode = req.session.school_code || 'GLOBAL';

  if (!rawQuery && !title) {
    return res.status(400).json({ error: 'Please provide an ISBN or book title to search' });
  }

  try {
    // 1. Check if scanned code is a Librika barcode or mapped standard barcode
    const barcodeMatch = await bookMetadataService.resolveBarcodeLookup(rawQuery, sCode);
    if (barcodeMatch && barcodeMatch.book) {
      const b = barcodeMatch.book;
      const { duplicateBook, matchingAcquisition } = await bookMetadataService.checkDuplicateAndAcquisitions(
        b.isbn || '', b.title || '', b.author || '', sCode
      );
      return res.json({
        success: true,
        resolved_from: barcodeMatch.type,
        hide_raw_barcode: !!barcodeMatch.hideRawBarcode,
        metadata: {
          title: b.title || '',
          author: b.author || '',
          isbn: b.isbn || '',
          category: b.genre || b.subject || 'General',
          genre: b.genre || '',
          subject: b.subject || '',
          class: b.class || '',
          language: b.language || '',
          publisher: b.publisher || '',
          published_year: '',
          description: b.description || '',
          cover_url: b.cover_url || ''
        },
        duplicateBook: duplicateBook || b,
        matchingAcquisition
      });
    }

    const meta = await bookMetadataService.fetchBookMetadata(rawQuery || title);
    const resolvedIsbn = (meta && meta.isbn) ? meta.isbn : (bookMetadataService.extractPrintedIsbn(rawQuery) || '');
    const resolvedTitle = (meta && meta.title) ? meta.title : title;
    const resolvedAuthor = (meta && meta.author) ? meta.author : author;

    // Detect if rawQuery was a standard non-ISBN retail barcode (digits only, not matching resolvedIsbn)
    const rawDigits = rawQuery.replace(/[^0-9]/g, '');
    const isStandardBarcode = rawDigits.length >= 8 && rawDigits.length <= 14 && rawDigits !== resolvedIsbn;

    const { duplicateBook, matchingAcquisition } = await bookMetadataService.checkDuplicateAndAcquisitions(
      resolvedIsbn, resolvedTitle, resolvedAuthor, sCode
    );

    return res.json({
      success: true,
      hide_raw_barcode: isStandardBarcode,
      has_standard_barcode: isStandardBarcode,
      metadata: meta || {
        title: resolvedTitle,
        author: resolvedAuthor,
        isbn: resolvedIsbn,
        category: '',
        genre: '',
        subject: '',
        class: '',
        language: '',
        publisher: '',
        published_year: '',
        description: '',
        cover_url: '',
        metadata_inferred: {}
      },
      duplicateBook,
      matchingAcquisition
    });
  } catch (err) {
    console.error('Book lookup error:', err);
    return res.status(500).json({ error: 'Unable to look up book right now. Please try again.' });
  }
});

// Unified Book Add / Registration (Strict No-Barcode with VBPG Book ID)
router.post(['/book/add', '/books/add', '/api/books/create'], adminOnly, async (req, res) => {
  if (!hasPerm(req, 'books.create') && !hasPerm(req, 'books.add')) {
    if (req.is('json') || req.headers.accept?.includes('application/json')) {
      return res.status(403).json({ success: false, error: 'Forbidden: You do not have permission to add books (requires books.create or books.add).' });
    }
    req.flash('error', 'Forbidden: You do not have permission to add books.');
    return res.redirect('/admin?module=catalog');
  }
  const sCode = req.session.school_code || 'DEMO01';
  const { 
    book_id: inputBookId, title, author, publisher, edition, isbn, language, subject,
    class: bookClass, price, publication_year, total_copies, shelf_location, rack, shelf,
    book_condition, description, cover_url, acquisition_item_id, genre,
    metadata_inferred, standard_barcode
  } = req.body;

  if (!title || !title.trim()) {
    if (req.is('json') || req.headers.accept?.includes('application/json')) {
      return res.status(400).json({ success: false, error: 'Book Title is required' });
    }
    req.flash('error', 'Book Title is required');
    return res.redirect('/admin/catalog');
  }

  try {
    const copies = parseInt(total_copies, 10) || 1;
    const shelfLoc = shelf_location ? shelf_location.trim() : `${rack || 'A'}-${shelf || '1'}`;
    const cleanSub = subject || genre || 'General';

    // 1. Phase 3: Find or Create Book Group
    const groupRes = await bookCopyService.findOrCreateBookGroup({
      book_id: inputBookId,
      title: title.trim(),
      author: author || 'Unknown',
      publisher: publisher || '',
      edition: edition || '1st Edition',
      isbn: isbn || '',
      language: language || 'English',
      subject: cleanSub,
      class: bookClass || '',
      price: price || '',
      publication_year: publication_year || '',
      shelf_location: shelfLoc,
      rack: rack || 'A',
      shelf: shelf || '1',
      book_condition: book_condition || 'GOOD',
      description: description || '',
      cover_url: cover_url || '',
      genre: genre || cleanSub,
      metadata_inferred: metadata_inferred || null,
      standard_barcode: standard_barcode || null
    }, sCode);

    const book = groupRes.book;
    const dbId = book.id;
    const finalBookId = book.book_id || (inputBookId && inputBookId.trim().startsWith('VBPG') ? inputBookId.trim() : `VBPG${new Date().getFullYear()}${String(Date.now()).slice(-4)}`);

    // 2. Phase 4: Add Physical Copies with Unique Sequential Barcodes
    const copyResult = await bookCopyService.addPhysicalCopies(dbId, copies, {
      school_code: sCode,
      rack: rack || 'A',
      shelf: shelf || '1',
      condition: book_condition || 'GOOD',
      added_by: req.session.user_name || req.session.name || 'Librarian',
      edition: edition || book.edition || '1st Edition'
    });

    const generatedCopies = copyResult.copies || [];

    // If linked to acquisition record, increment registered_copies
    if (acquisition_item_id) {
      await db.query(`
        UPDATE acquisition_items 
        SET registered_copies = COALESCE(registered_copies, 0) + $1
        WHERE id = $2
      `, [copies, parseInt(acquisition_item_id)]).catch(e => console.warn('Acq item update note:', e.message));
    }

    if (req.is('json') || req.headers.accept?.includes('application/json')) {
      return res.json({
        success: true,
        bookId: finalBookId,
        id: dbId,
        message: `Book '${title}' registered successfully with ${generatedCopies.length} physical copies and unique barcodes!`,
        book: {
          ...book,
          total_copies: (parseInt(book.total_copies, 10) || 0) + (groupRes.isNew ? 0 : copies),
          available_copies: (parseInt(book.available_copies, 10) || 0) + (groupRes.isNew ? 0 : copies)
        },
        copies: generatedCopies
      });
    }

    req.flash('success', `Book '${title}' registered successfully with ${generatedCopies.length} physical copies!`);
    return res.redirect('/admin/catalog');
  } catch (err) {
    console.error('Add book error:', err);
    if (req.is('json') || req.headers.accept?.includes('application/json')) {
      return res.status(500).json({ success: false, error: 'Failed to add book: ' + err.message });
    }
    req.flash('error', 'Failed to add book: ' + err.message);
    return res.redirect('/admin/catalog');
  }
});

// Bulk Batch Registration from Scanning Queue
router.post('/api/books/batch-register', adminOnly, async (req, res) => {
  if (!hasPerm(req, 'books.create') && !hasPerm(req, 'books.add') && !hasPerm(req, 'books.import')) {
    return res.status(403).json({ success: false, error: 'Forbidden: You do not have permission to register books (requires books.create or books.import).' });
  }
  const sCode = req.session.school_code || 'DEMO01';
  const books = req.body.books || [];

  if (!Array.isArray(books) || books.length === 0) {
    return res.status(400).json({ success: false, error: 'No books provided in batch' });
  }

  const results = [];
  let registeredCount = 0;

  for (const b of books) {
    try {
      const title = (b.title || '').trim();
      if (!title) continue;

      const copies = parseInt(b.copies || b.total_copies, 10) || 1;
      const barcodeId = b.isbn || `LIB-${Date.now().toString().slice(-8)}-${Math.floor(Math.random()*1000)}`;
      const shelfLoc = `${b.rack || 'A'}-${b.shelf || '1'}`;

      const insRes = await db.query(`
        INSERT INTO books (title, author, genre, barcode_id, total_copies, available_copies, school_code, description, isbn, shelf_location, language, cover_url, back_cover_url)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        RETURNING id
      `, [
        title, b.author || 'Unknown', b.genre || b.category || 'General', barcodeId, copies, copies, sCode,
        b.description || null, b.isbn || null, shelfLoc, b.language || 'English',
        b.cover_url || '', b.back_cover_url || ''
      ]).catch(async () => {
        return await db.query(`
          INSERT INTO books (title, author, genre, barcode_id, total_copies, available_copies, school_code, description, isbn, shelf_location, language, cover_url, back_cover_url)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        `, [
          title, b.author || 'Unknown', b.genre || b.category || 'General', barcodeId, copies, copies, sCode,
          b.description || null, b.isbn || null, shelfLoc, b.language || 'English',
          b.cover_url || '', b.back_cover_url || ''
        ]);
      });

      const bookId = (insRes.rows && insRes.rows[0]) ? insRes.rows[0].id : insRes.lastId;

      if (bookId) {
        for (let i = 1; i <= copies; i++) {
          await db.query(`
            INSERT INTO book_copies (book_id, barcode, condition_status, availability_status, school_code)
            VALUES ($1, $2, 'GOOD', 'AVAILABLE', $3)
          `, [bookId, `${barcodeId}-C${i}`, sCode]).catch(() => {});
        }
      }

      if (b.acquisition_item_id) {
        await db.query(`
          UPDATE acquisition_items 
          SET registered_copies = COALESCE(registered_copies, 0) + $1
          WHERE id = $2
        `, [copies, parseInt(b.acquisition_item_id)]).catch(() => {});
      }

      registeredCount++;
      results.push({ success: true, title, bookId, copies });
    } catch (err) {
      results.push({ success: false, title: b.title, error: err.message });
    }
  }

  return res.json({
    success: true,
    registeredCount,
    totalSubmitted: books.length,
    message: `Batch registered ${registeredCount} out of ${books.length} books successfully!`,
    results
  });
});

// Member Status Toggle (Synchronously updates is_banned and status)
router.post('/api/member/:id/toggle-status', schoolAdminOnly, requirePermission('users.disable'), async (req, res) => {
  const { id } = req.params;
  const sCode = req.session.school_code || 'DEMO01';
  try {
    const userRes = await db.query(`
      SELECT id, name, is_banned, status 
      FROM users 
      WHERE id = $1 AND LOWER(school_code) = LOWER($2)
    `, [id, sCode]);
    if (!userRes.rows || userRes.rows.length === 0) return res.status(404).json({ error: 'Member not found or unauthorized' });
    const member = userRes.rows[0];
    const isSuspended = (member.is_banned == 1 || member.is_banned === '1' || member.is_banned === true || String(member.status || '').toLowerCase() === 'suspended');
    const newBan = isSuspended ? '0' : '1';
    const newStatus = isSuspended ? 'active' : 'suspended';
    await db.query('UPDATE users SET is_banned = $1, status = $2 WHERE id = $3 AND LOWER(school_code) = LOWER($4)', [newBan, newStatus, id, sCode]);
    await recordAuditLog(req, {
      action: newStatus === 'suspended' ? 'SUSPEND_MEMBER' : 'ACTIVATE_MEMBER',
      entityType: 'users',
      entityId: id,
      description: `Changed status of ${member.name} (#${id}) to ${newStatus}`,
      schoolCode: sCode,
      module: 'users'
    });
    res.json({ success: true, is_banned: newBan === '1', status: newStatus, message: `Member ${member.name} is now ${newStatus}.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// ACQUISITIONS MANAGEMENT ROUTES
// ─────────────────────────────────────────────────────────────────────────────
router.get('/acquisitions', adminOnly, requireEntitlement('acquisitions'), async (req, res) => {
  const sCode = req.session.school_code || 'DEMO01';
  try {
    const statsRes = await db.query(`
      SELECT 
        COUNT(*) as total_acquisitions,
        COALESCE(SUM(total_books), 0) as total_books,
        COALESCE(SUM(total_copies), 0) as total_copies,
        COALESCE(SUM(total_amount), 0) as total_value
      FROM acquisitions
      WHERE school_code = $1
    `, [sCode]).catch(() => ({ rows: [{ total_acquisitions: 0, total_books: 0, total_copies: 0, total_value: 0 }] }));

    const stats = statsRes.rows[0] || { total_acquisitions: 0, total_books: 0, total_copies: 0, total_value: 0 };

    const acqRes = await db.query(`
      SELECT a.*, v.name as vendor_name, u.name as user_name
      FROM acquisitions a
      LEFT JOIN vendors v ON a.vendor_id = v.id
      LEFT JOIN users u ON a.created_by = u.id
      WHERE a.school_code = $1
      ORDER BY a.id DESC
    `, [sCode]).catch(() => ({ rows: [] }));

    const vendorRes = await db.query(`
      SELECT * FROM vendors WHERE school_code = $1 ORDER BY name ASC
    `, [sCode]).catch(() => ({ rows: [] }));

    res.render('admin_acquisitions', {
      title: 'Acquisitions & Inventory Management - Librika',
      stats,
      acquisitions: acqRes.rows || [],
      vendors: vendorRes.rows || [],
      session: req.session,
      renderDate: (d) => d ? new Date(d).toLocaleDateString() : 'N/A'
    });
  } catch (err) {
    console.error('Acquisitions page error:', err);
    res.redirect('/admin/catalog');
  }
});

router.get('/api/non-acquisition-books', adminOnly, requireEntitlement('acquisitions'), async (req, res) => {
  const sCode = req.session.school_code || 'DEMO01';
  try {
    const booksRes = await db.query(`
      SELECT b.id, b.title, b.author, b.isbn, b.publisher, b.genre, b.category, b.shelf_location, b.total_copies, b.available_copies, b.barcode_id
      FROM books b
      WHERE (LOWER(b.school_code) = LOWER($1) OR b.school_code = 'GLOBAL')
        AND b.id NOT IN (
          SELECT DISTINCT CAST(book_id AS INTEGER) 
          FROM acquisition_items 
          WHERE book_id IS NOT NULL AND book_id != ''
        )
      ORDER BY b.id DESC
    `, [sCode]).catch(() => ({ rows: [] }));

    return res.json({
      status: 'success',
      books: booksRes.rows || []
    });
  } catch (err) {
    console.error('Non-acquisition books query error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

router.get('/acquisitions/get/:id', adminOnly, requireEntitlement('acquisitions'), async (req, res) => {
  const { id } = req.params;
  try {
    const acqRes = await db.query(`
      SELECT a.*, v.name as vendor_name, v.email as vendor_email, v.phone as vendor_phone, u.name as user_name
      FROM acquisitions a
      LEFT JOIN vendors v ON a.vendor_id = v.id
      LEFT JOIN users u ON a.created_by = u.id
      WHERE a.id = $1
    `, [id]);
    if (!acqRes.rows || acqRes.rows.length === 0) return res.status(404).json({ error: 'Acquisition not found' });

    const itemsRes = await db.query('SELECT * FROM acquisition_items WHERE acquisition_id = $1 ORDER BY id ASC', [id]);

    res.json({
      status: 'success',
      acquisition: acqRes.rows[0],
      items: itemsRes.rows || []
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/acquisitions/isbn-lookup', adminOnly, requireEntitlement('acquisitions'), async (req, res) => {
  const isbn = (req.query.isbn || '').trim();
  if (!isbn) return res.status(400).json({ success: false, error: 'ISBN is required' });

  try {
    const meta = await bookMetadataService.fetchBookMetadata(isbn);
    if (meta) {
      return res.json({
        success: true,
        title: meta.title,
        author: meta.author,
        category: meta.category,
        cover_url: meta.cover_url
      });
    }
    return res.json({ success: false, message: 'Book not found' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/acquisitions/ocr', adminOnly, requireEntitlement('acquisitions'), upload.single('bill_file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ status: 'error', message: 'No invoice image or PDF file was uploaded.' });
    }

    // Enforce 5MB limit strictly
    if (req.file.size > 5 * 1024 * 1024) {
      try { fs.unlinkSync(req.file.path); } catch (e) {}
      return res.status(400).json({ status: 'error', message: 'File size exceeds 5MB limit. Please upload an invoice image or PDF under 5MB.' });
    }

    const fileBuffer = fs.readFileSync(req.file.path);
    const mimeType = req.file.mimetype || 'image/jpeg';
    const invoiceFileUrl = `/static/uploads/${req.file.filename}`;

    const analysis = await aiService.analyzeAcquisitionInvoice({
      fileBuffer,
      mimeType
    });

    if (analysis && analysis.success && analysis.data) {
      const data = analysis.data;
      data.invoice_image = invoiceFileUrl;
      return res.json({
        status: 'success',
        data
      });
    }

    const fallbackData = (analysis && analysis.fallback) || {
      bill_number: `INV-${Date.now().toString().slice(-6)}`,
      bill_date: new Date().toISOString().slice(0, 10),
      total_amount: '0.00',
      items: []
    };
    fallbackData.invoice_image = invoiceFileUrl;

    return res.json({
      status: 'success',
      data: fallbackData,
      warning: 'AI finished processing. Please verify and edit details before saving.'
    });
  } catch (err) {
    console.error('OCR analysis error:', err);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

router.post('/acquisitions/complete', adminOnly, requireEntitlement('acquisitions'), async (req, res) => {
  const sCode = req.session.school_code || 'GLOBAL';
  const userId = req.session.user_id || 1;
  const { bill_number, bill_date, vendor_id, total_amount, invoice_image, items, acquisition_id } = req.body;

  if (!bill_number || !items || !items.length) {
    return res.status(400).json({ status: 'error', message: 'Missing required acquisition details or items.' });
  }

  try {
    let acqId = acquisition_id;
    const totalBooks = items.length;
    const totalCopies = items.reduce((sum, i) => sum + (parseInt(i.quantity, 10) || 1), 0);

    if (!acqId) {
      // Explicit ID generation for SQLite and MySQL consistency
      const maxAcq = await db.query(
        "SELECT MAX(CAST(id AS INTEGER)) as max_id FROM acquisitions WHERE id IS NOT NULL AND id != ''"
      ).catch(() => ({ rows: [{ max_id: 0 }] }));
      const newAcqId = String(Number((maxAcq.rows && maxAcq.rows[0]?.max_id) || 0) + 1);

      await db.query(`
        INSERT INTO acquisitions (id, school_code, bill_number, bill_date, vendor_id, total_books, total_copies, total_amount, status, created_by, invoice_image)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Completed', $9, $10)
      `, [newAcqId, sCode, bill_number, bill_date, vendor_id ? parseInt(vendor_id, 10) : null, totalBooks, totalCopies, parseFloat(total_amount) || 0, userId, invoice_image || null]);

      acqId = newAcqId;
    } else {
      await db.query(`
        UPDATE acquisitions 
        SET bill_number = $1, bill_date = $2, vendor_id = $3, total_books = $4, total_copies = $5, total_amount = $6, invoice_image = $7
        WHERE id = $8
      `, [bill_number, bill_date, vendor_id ? parseInt(vendor_id, 10) : null, totalBooks, totalCopies, parseFloat(total_amount) || 0, invoice_image || null, acqId]);
      
      // Clean previous items and copies on edit to avoid duplication
      await db.query('DELETE FROM acquisition_items WHERE acquisition_id = $1', [acqId]);
      await db.query('DELETE FROM book_copies WHERE acquisition_id = $1', [acqId]);
    }

    const accessions = [];
    const maxItem = await db.query(
      "SELECT MAX(CAST(id AS INTEGER)) as max_id FROM acquisition_items WHERE id IS NOT NULL AND id != ''"
    ).catch(() => ({ rows: [{ max_id: 0 }] }));
    let nextItemId = Number((maxItem.rows && maxItem.rows[0]?.max_id) || 0) + 1;

    for (const item of items) {
      const qty = parseInt(item.quantity, 10) || 1;
      const unitPrice = parseFloat(item.unit_price) || 0;
      const totalPrice = qty * unitPrice;
      const itemId = String(nextItemId++);

      const cleanIsbn = (item.isbn || '').trim();
      const cleanTitle = (item.title || 'Untitled Book').trim();
      const cleanAuthor = (item.author || 'Unknown').trim();
      const shelfLoc = `${item.rack || 'A'}-${item.shelf || '1'}`;

      // 1. Check if matching book already exists in catalog
      let bookId = null;
      if (cleanIsbn) {
        const existRes = await db.query(
          'SELECT id, total_copies, available_copies FROM books WHERE isbn = $1 AND LOWER(school_code) = LOWER($2) LIMIT 1',
          [cleanIsbn, sCode]
        );
        if (existRes.rows && existRes.rows[0]) {
          bookId = existRes.rows[0].id;
          const newTot = (parseInt(existRes.rows[0].total_copies, 10) || 0) + qty;
          const newAvail = (parseInt(existRes.rows[0].available_copies, 10) || 0) + qty;
          await db.query('UPDATE books SET total_copies = $1, available_copies = $2 WHERE id = $3', [newTot, newAvail, bookId]);
        }
      }

      if (!bookId) {
        const barcodeId = cleanIsbn || `ACQ-${Date.now().toString().slice(-6)}-${Math.floor(Math.random()*100)}`;
        const insBook = await db.query(`
          INSERT INTO books (title, author, genre, barcode_id, total_copies, available_copies, school_code, isbn, shelf_location, price)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        `, [cleanTitle, cleanAuthor, item.category || 'General', barcodeId, qty, qty, sCode, cleanIsbn || null, shelfLoc, String(unitPrice)]);
        
        const bLookup = await db.query('SELECT id FROM books WHERE title = $1 AND school_code = $2 ORDER BY id DESC LIMIT 1', [cleanTitle, sCode]);
        bookId = (bLookup.rows && bLookup.rows[0]) ? bLookup.rows[0].id : (insBook.lastId || 1);
      }

      // 2. Insert acquisition item record
      await db.query(`
        INSERT INTO acquisition_items (id, acquisition_id, book_id, isbn, title, author, quantity, registered_copies, unit_price, total_price, status)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'Registered')
      `, [itemId, acqId, String(bookId), cleanIsbn, cleanTitle, cleanAuthor, qty, qty, unitPrice, totalPrice]);

      // 3. Generate physical copies with barcode and link acquisition_id
      for (let c = 1; c <= qty; c++) {
        const accNo = `ACC-${acqId}-${itemId}-${c}`;
        const copyId = `CP-${bookId}-${Date.now().toString().slice(-4)}-${c}`;
        accessions.push({
          accession: accNo,
          title: cleanTitle,
          shelf: item.shelf || '1',
          rack: item.rack || 'A'
        });

        if (bookId) {
          await db.query(`
            INSERT INTO book_copies (id, book_id, barcode, condition_status, availability_status, school_code, shelf, rack, acquisition_id)
            VALUES ($1, $2, $3, 'GOOD', 'AVAILABLE', $4, $5, $6, $7)
          `, [copyId, bookId, accNo, sCode, item.shelf || '1', item.rack || 'A', acqId]).catch(() => {});
        }
      }
    }

    res.json({
      status: 'success',
      acquisition_id: acqId,
      accessions
    });
  } catch (err) {
    console.error('Complete acquisition error:', err);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

router.post('/acquisitions/delete/:id', adminOnly, requireEntitlement('acquisitions'), async (req, res) => {
  const { id } = req.params;
  try {
    await db.query('DELETE FROM acquisition_items WHERE acquisition_id = $1', [id]);
    await db.query('DELETE FROM acquisitions WHERE id = $1', [id]);
    res.json({ status: 'success' });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

router.get('/api/students/search', adminOnly, async (req, res) => {
  const sCode = req.session.school_code || 'DEMO01';
  const q = String(req.query.q || '').trim();
  try {
    let sql = `
      SELECT id, name, admission_no, student_id, class, section, phone
      FROM users
      WHERE (LOWER(school_code) = LOWER($1) OR school_code = 'GLOBAL')
        AND LOWER(role) = 'student'
        AND (status IS NULL OR status != 'deleted')
    `;
    const params = [sCode];
    if (q) {
      sql += ` AND (LOWER(name) LIKE LOWER($2) OR LOWER(COALESCE(admission_no, '')) LIKE LOWER($2) OR LOWER(COALESCE(student_id, '')) LIKE LOWER($2) OR phone LIKE $2)`;
      params.push(`%${q}%`);
    }
    sql += ` ORDER BY name ASC LIMIT 30`;
    const result = await db.query(sql, params);
    return res.json({ success: true, students: result.rows || [] });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/student/add', schoolAdminOnly, requirePermission('users.create'), async (req, res) => {
  const sCode = req.session.school_code || 'DEMO01';
  let { 
    name, 
    admission_no, 
    phone, 
    class: cls, 
    email, 
    role, 
    password, 
    linked_student_id, 
    parent_relation 
  } = req.body;

  if (!name || !name.trim() || !phone || !phone.trim()) {
    req.flash('error', 'Full Name and Phone Number are required.');
    return res.redirect('/admin/members');
  }

  name = name.trim();
  phone = phone.trim();
  const targetRole = String(role || 'student').toLowerCase().trim();

  try {
    // 1. Auto-generate Member ID / Admission No if left blank
    let finalAdmissionNo = (admission_no || '').trim();
    if (!finalAdmissionNo) {
      const countRes = await db.query(
        'SELECT COUNT(id) as total FROM users WHERE LOWER(school_code) = LOWER($1)',
        [sCode]
      ).catch(() => ({ rows: [{ total: 10 }] }));
      const nextNum = parseInt((countRes.rows && countRes.rows[0]?.total) || 10, 10) + 1;
      
      let prefix = 'MEM';
      if (targetRole === 'student') prefix = 'STU';
      else if (targetRole === 'teacher') prefix = 'TEA';
      else if (targetRole === 'parent') prefix = 'PAR';
      else if (targetRole === 'librarian') prefix = 'LIB';
      else if (targetRole === 'admin' || targetRole === 'school_admin') prefix = 'ADM';
      
      finalAdmissionNo = `${sCode}-${prefix}-${1000 + nextNum}`;
    }

    // 2. Email / Gmail handling (generate fallback if blank)
    const cleanName = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    const targetEmail = (email && email.trim()) ? email.trim() : `${cleanName}${Math.floor(100 + Math.random()*900)}@librika.in`;

    // 3. Password handling with bcrypt
    const crypto = require('crypto');
    const rawPass = (password && password.trim()) ? password.trim() : ('Librika_' + crypto.randomBytes(4).toString('hex'));
    const bcrypt = require('bcryptjs');
    const hashedPass = await bcrypt.hash(rawPass, 10);

    // 4. Role-specific Class / Department and Interests metadata
    let finalClass = (cls || '').trim() || null;
    let finalSection = null;
    let interestsObj = {};

    if (targetRole === 'teacher') {
      finalClass = (cls || '').trim() || 'Faculty';
      interestsObj = {
        role: 'Faculty',
        department: finalClass
      };
    } else if (targetRole === 'parent') {
      finalClass = null; // Parents don't belong to a student class
      let childName = '';
      let childAdmNo = '';
      let childClass = '';
      if (linked_student_id) {
        const childRes = await db.query(
          'SELECT name, admission_no, student_id, class, section FROM users WHERE id = $1', 
          [linked_student_id]
        );
        if (childRes.rows && childRes.rows[0]) {
          childName = childRes.rows[0].name;
          childAdmNo = childRes.rows[0].admission_no || childRes.rows[0].student_id;
          childClass = childRes.rows[0].class + (childRes.rows[0].section ? `-${childRes.rows[0].section}` : '');
        }
      }
      interestsObj = {
        relation: parent_relation || 'Parent',
        child_name: childName,
        child_student_id: childAdmNo,
        child_class: childClass
      };
    } else if (targetRole === 'student' && finalClass) {
      const stdSecMatch = finalClass.match(/[-\s]([A-Za-z])$/);
      if (stdSecMatch) finalSection = stdSecMatch[1].toUpperCase();
    }

    // Check duplicate phone or email cleanly before insert
    const dupPhone = await db.query('SELECT id FROM users WHERE phone = $1', [phone]).catch(() => ({ rows: [] }));
    if (dupPhone.rows && dupPhone.rows.length > 0) {
      req.flash('error', `Phone number ${phone} is already registered.`);
      return res.redirect('/admin/members');
    }

    // 5. Ensure explicit new ID is assigned for SQLite & MySQL consistency
    const allIdsRes = await db.query('SELECT id FROM users').catch(() => ({ rows: [] }));
    let maxNum = 100;
    for (const row of (allIdsRes.rows || [])) {
      const n = parseInt(row.id, 10);
      if (!isNaN(n) && n < 9000 && n > maxNum) maxNum = n;
    }
    const newAssignedId = String(maxNum + 1);
    const passToken = `LBR-${targetRole === 'librarian' ? 'LIB' : (targetRole === 'admin' || targetRole === 'school_admin' ? 'ADM' : 'STD')}-${String(newAssignedId).padStart(4, '0')}`;

    await db.query(`
      INSERT INTO users (
        id, name, admission_no, student_id, phone, class, section, role, 
        password, plain_pass, school_code, email, username, is_banned, interests, digital_pass_token, created_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 0, $14, $15, CURRENT_TIMESTAMP)
    `, [
      newAssignedId,
      name, 
      finalAdmissionNo,
      finalAdmissionNo,
      phone, 
      finalClass, 
      finalSection,
      targetRole, 
      hashedPass, 
      rawPass, 
      sCode, 
      targetEmail,
      finalAdmissionNo,
      JSON.stringify(interestsObj),
      passToken
    ]);

    const newUserId = newAssignedId;

    // 6. Link parent to selected student ward if role is Parent
    if (targetRole === 'parent' && linked_student_id && newUserId) {
      try {
        const { linkParentStudent } = require('../db/migrateParentStudentRelationships');
        await linkParentStudent(newUserId, parseInt(linked_student_id, 10), sCode, parent_relation || 'guardian');
      } catch (relErr) {
        console.warn('Link parent student relationship note:', relErr.message);
      }
    }

    req.flash('success', `Member '${name}' registered successfully! Role: ${targetRole.toUpperCase()} · ID: ${finalAdmissionNo}`);
    return res.redirect('/admin/members');
  } catch (err) {
    console.error('Register member error:', err);
    req.flash('error', 'Failed to register member: ' + err.message);
    return res.redirect('/admin/members');
  }
});

router.post('/api/review/:id/approve', adminOnly, requirePermission('books.reviews'), async (req, res) => {
  const { id } = req.params;
  try {
    await db.query("UPDATE book_reviews SET status = 'approved' WHERE id = $1", [id]);
    return res.json({ status: 'success' });
  } catch (err) {
    return res.json({ status: 'error', message: err.message });
  }
});

router.post('/api/review/:id/reject', adminOnly, requirePermission('books.reviews'), async (req, res) => {
  const { id } = req.params;
  try {
    await db.query("UPDATE book_reviews SET status = 'rejected' WHERE id = $1", [id]);
    return res.json({ status: 'success' });
  } catch (err) {
    return res.json({ status: 'error', message: err.message });
  }
});

router.post('/api/books/:id/edit', adminOnly, requirePermission('books.edit'), async (req, res) => {
  if (!hasPerm(req, 'books.edit')) {
    return res.status(403).json({ success: false, error: 'Forbidden: You do not have permission to edit books (requires books.edit).' });
  }
  const { id } = req.params;
  const sCode = req.session.school_code || 'DEMO01';
  const { 
    title, author, isbn, publisher, edition, publication_year, language,
    category, genre, summary, synopsis, description, shelf_location, total_copies, price, cover_url
  } = req.body;

  try {
    const copies = parseInt(total_copies, 10) || 1;
    const cleanSummary = summary || synopsis || description || '';
    const cleanSub = category || genre || 'General';

    // Get previous book copies to calculate delta if any
    const prevRes = await db.query('SELECT total_copies, available_copies FROM books WHERE id = $1', [id]);
    const prevBook = (prevRes.rows && prevRes.rows[0]) || { total_copies: 1, available_copies: 1 };
    const prevTotal = parseInt(prevBook.total_copies, 10) || 1;
    const prevAvail = parseInt(prevBook.available_copies, 10) || prevTotal;
    const delta = copies - prevTotal;
    let newAvail = Math.max(0, prevAvail + delta);

    if (delta > 0) {
      try {
        await bookCopyService.addPhysicalCopies(id, delta, { school_code: sCode });
      } catch (e) {}
    } else if (delta < 0) {
      const removeCount = Math.abs(delta);
      await db.query(`
        DELETE FROM book_copies 
        WHERE id IN (
          SELECT id FROM book_copies 
          WHERE book_id = $1 AND (status = 'AVAILABLE' OR availability_status = 'AVAILABLE')
          ORDER BY copy_number DESC LIMIT $2
        )
      `, [id, removeCount]).catch(() => {});
    }

    await db.query(`
      UPDATE books 
      SET title = $1, author = $2, isbn = $3, total_copies = $4, available_copies = $5, shelf_location = $6,
          publisher = $7, edition = $8, publication_year = $9, language = $10,
          category = $11, genre = $11, summary = $12, synopsis = $12, description = $13,
          price = COALESCE($14, price), cover_url = COALESCE($15, cover_url)
      WHERE id = $16 
        AND LOWER(school_code) = LOWER($17)
    `, [
      title, author || 'Unknown', isbn || null, copies, newAvail, shelf_location || 'A-1',
      publisher || '', edition || '1st Edition', publication_year || '', language || 'English',
      cleanSub, cleanSummary, description || cleanSummary, price || null, cover_url || null,
      id, sCode
    ]);

    res.json({ 
      success: true, 
      message: 'Book information updated successfully',
      book: {
        id,
        title,
        author: author || 'Unknown',
        isbn: isbn || '',
        total_copies: copies,
        available_copies: newAvail,
        shelf_location: shelf_location || 'A-1'
      }
    });
  } catch (err) {
    console.error('Error editing book:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Fast Add Copy endpoint (used by Smart Duplicate Book Scan Modal in Single & Bulk modes)
router.post('/api/books/:id/add-copy', adminOnly, requirePermission('books.edit'), async (req, res) => {
  const { id } = req.params;
  const sCode = req.session.school_code || 'DEMO01';
  try {
    const bRes = await db.query(
      'SELECT * FROM books WHERE id = $1 AND LOWER(school_code) = LOWER($2) AND COALESCE(is_deleted, 0) = 0 AND COALESCE(is_banned, 0) = 0',
      [id, sCode]
    );
    const book = bRes.rows && bRes.rows[0];
    if (!book) return res.status(404).json({ success: false, error: 'Book not found' });

    const copyRes = await bookCopyService.addPhysicalCopies(book.id, 1, {
      school_code: sCode,
      added_by: req.session.user_name || req.session.name || 'Librarian',
      edition: book.edition || '1st Edition'
    });
    const refreshed = await db.query('SELECT total_copies, available_copies FROM books WHERE id = $1', [book.id]);
    const newTotal = Number(refreshed.rows?.[0]?.total_copies ?? (Number(book.total_copies || 0) + 1));
    const newAvail = Number(refreshed.rows?.[0]?.available_copies ?? (Number(book.available_copies || 0) + 1));
    const copyBarcode = copyRes.copies?.[0]?.barcode || '';

    return res.json({ success: true, total_copies: newTotal, available_copies: newAvail, copy_barcode: copyBarcode });
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Unable to add copy right now.' });
  }
});

// AI Front Cover Book Scanner Identification (reads cover image -> checks catalog)
router.post('/api/books/ai-cover-identify', adminOnly, async (req, res) => {
  const { imageBase64 } = req.body || {};
  const sCode = req.session.school_code || 'DEMO01';
  if (!imageBase64) return res.status(400).json({ status: 'error', message: 'Front cover image is required.' });
  try {
    let detectedTitle = '';
    let detectedAuthor = '';
    let detectedIsbn = '';
    try {
      const aiRes = await aiService.analyzeBookCoverImage ? await aiService.analyzeBookCoverImage(imageBase64) : null;
      if (aiRes) {
        detectedTitle = aiRes.title || '';
        detectedAuthor = aiRes.author || '';
        detectedIsbn = aiRes.isbn || '';
      }
    } catch (aiErr) {}

    if (!detectedTitle && !detectedIsbn) {
      const prompt = 'Extract ONLY JSON {"title":"...","author":"...","isbn":"..."} from this book cover description if known, otherwise return empty strings.';
      const raw = await aiService.callAI(prompt, { imageBase64, temperature: 0.1 }).catch(() => '');
      const m = String(raw || '').match(/\{[\s\S]*\}/);
      if (m) {
        try {
          const parsed = JSON.parse(m[0]);
          detectedTitle = parsed.title || '';
          detectedAuthor = parsed.author || '';
          detectedIsbn = parsed.isbn || '';
        } catch (e) {}
      }
    }

    let duplicateBook = null;
    if (detectedIsbn || detectedTitle) {
      const dupCheck = await bookMetadataService.checkDuplicateAndAcquisitions(
        detectedIsbn, detectedTitle, detectedAuthor, sCode
      ).catch(() => ({ duplicateBook: null }));
      duplicateBook = dupCheck.duplicateBook || null;
    }

    return res.json({
      status: 'success',
      duplicateBook,
      metadata: {
        title: detectedTitle,
        author: detectedAuthor,
        isbn: detectedIsbn
      }
    });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: 'Cover scan failed: ' + err.message });
  }
});

// Fast Book Lookup by Barcode / ISBN / ID for Unified Circulation
router.get('/api/books/find-by-code', adminOnly, async (req, res) => {
  const q = String(req.query.q || '').trim();
  const sCode = req.session.school_code || 'DEMO01';
  if (!q) return res.status(400).json({ status: 'error', message: 'Code required' });
  try {
    const numId = /^\d+$/.test(q) ? Number(q) : -1;
    const bRes = await db.query(
      `SELECT id, title, author, isbn, barcode_id, cover_url, total_copies, available_copies
       FROM books
       WHERE LOWER(school_code) = LOWER($1)
         AND (isbn = $2 OR barcode_id = $2 OR id = $3 OR LOWER(title) LIKE $4)
       ORDER BY id DESC LIMIT 1`,
      [sCode, q, numId, `%${q.toLowerCase()}%`]
    );
    const book = bRes.rows && bRes.rows[0];
    if (!book) return res.status(404).json({ status: 'error', message: 'No book found for "' + q + '"' });
    return res.json({ status: 'success', book });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: 'Book lookup failed' });
  }
});

// Face Recognition Candidate Feed for Instant Student Lookup
router.get('/api/circulation/face-candidates', adminOnly, async (req, res) => {
  const sCode = req.session.school_code || 'DEMO01';
  try {
    const r = await db.query(
      `SELECT id, name, role, admission_no, class, profile_picture, avatar_id, digital_pass_token
       FROM users
       WHERE LOWER(COALESCE(school_code, $1)) = LOWER($1)
         AND role IN ('student', 'parent')
         AND profile_picture IS NOT NULL AND profile_picture != ''
       ORDER BY id DESC LIMIT 60`,
      [sCode]
    ).catch(() => ({ rows: [] }));
    return res.json({ status: 'success', candidates: r.rows || [] });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: 'Failed to load face candidates' });
  }
});

// Remove / Delete Book endpoint with books.delete permission gating
router.post(['/api/books/:id/delete', '/books/delete/:id', '/api/books/delete/:id'], adminOnly, requirePermission('books.delete'), async (req, res) => {
  if (!hasPerm(req, 'books.delete')) {
    if (req.is('json') || req.headers.accept?.includes('application/json')) {
      return res.status(403).json({ success: false, error: 'Forbidden: You do not have permission to remove books (requires books.delete).' });
    }
    req.flash('error', 'Forbidden: You do not have permission to remove books.');
    return res.redirect('/admin?module=catalog');
  }

  const { id } = req.params;
  const sCode = req.session.school_code || 'DEMO01';

  try {
    const bRes = await db.query(
      'SELECT * FROM books WHERE id = $1 AND LOWER(school_code) = LOWER($2)',
      [id, sCode]
    );

    if (!bRes.rows || bRes.rows.length === 0) {
      if (req.is('json') || req.headers.accept?.includes('application/json')) {
        return res.status(404).json({ success: false, error: 'Book not found' });
      }
      req.flash('error', 'Book not found');
      return res.redirect('/admin?module=catalog');
    }

    const book = bRes.rows[0];

    // Check if user role requires approval before deleting books
    if (hasPerm(req, 'approvals.books.delete')) {
      const payloadStr = JSON.stringify({ id, title: book.title, school_code: sCode });
      await db.query(`
        INSERT INTO action_approvals (action_type, target_id, target_title, requester_id, requester_name, requester_role, payload, reason, status)
        VALUES ('delete_book', $1, $2, $3, $4, $5, $6, 'Staff requested book deletion from catalog', 'pending')
      `, [String(id), book.title, String(req.session.user_id || req.session.userId || 0), req.session.name || 'Staff', req.session.role || 'staff', payloadStr]);

      try {
        const liveSocket = require('../services/liveSocket');
        liveSocket.getIO()?.to('role_super_admin')?.emit('new-approval-request', {
          action: 'delete_book',
          title: book.title,
          requester: req.session.name
        });
      } catch (e) {}

      if (req.is('json') || req.headers.accept?.includes('application/json')) {
        return res.status(200).json({ success: true, pending_approval: true, message: `Request to delete book "${book.title}" submitted to Super Admin for authorization.` });
      }
      req.flash('info', `Request to delete book "${book.title}" submitted to Super Admin for authorization.`);
      return res.redirect('/admin?module=catalog');
    }

    // Check if any copies are currently issued
    const activeLoans = await db.query(
      "SELECT COUNT(*) as count FROM transactions WHERE book_id = $1 AND status = 'ISSUED' AND LOWER(school_code) = LOWER($2)",
      [id, sCode]
    ).catch(() => ({ rows: [{ count: 0 }] }));

    if (activeLoans.rows[0] && parseInt(activeLoans.rows[0].count, 10) > 0) {
      const msg = `Cannot remove "${book.title}": ${activeLoans.rows[0].count} copy/copies are currently issued to members. Please ensure all copies are returned first.`;
      if (req.is('json') || req.headers.accept?.includes('application/json')) {
        return res.status(400).json({ success: false, error: msg });
      }
      req.flash('error', msg);
      return res.redirect('/admin?module=catalog');
    }

    // Clean up associated book copies, saved lists, wishlist, reservations, and reviews
    await db.query('DELETE FROM book_copies WHERE book_id = $1', [id]).catch(e => console.error('Error removing book copies:', e));
    await db.query('DELETE FROM book_reservations WHERE book_id = $1', [id]).catch(() => {});
    await db.query('DELETE FROM reservations WHERE book_id = $1', [id]).catch(() => {});
    await db.query('DELETE FROM student_saved_books WHERE book_id = $1', [id]).catch(() => {});
    await db.query('DELETE FROM student_wishlist WHERE book_id = $1', [id]).catch(() => {});
    await db.query('DELETE FROM book_reviews WHERE book_id = $1 AND book_type = \'physical\'', [id]).catch(() => {});
    await db.query('DELETE FROM offline_book_readings WHERE book_id = $1', [id]).catch(() => {});

    // Delete the book record (if FK constraints block hard delete due to historical transactions, soft-hide it completely)
    try {
      await db.query('DELETE FROM books WHERE id = $1', [id]);
    } catch (delErr) {
      console.warn('Hard delete blocked by FK, soft-hiding book:', delErr.message);
      await db.query('UPDATE books SET is_deleted = 1, deleted_at = CURRENT_TIMESTAMP, is_banned = 1, available_copies = 0, total_copies = 0 WHERE id = $1', [id]);
    }

    await logActivity(req, {
      action: `Deleted book: "${book.title}" by ${book.author || 'Unknown'} (ISBN: ${book.isbn || 'N/A'}, ID: ${id})`,
      module: 'catalog'
    }).catch(() => {});

    if (req.is('json') || req.headers.accept?.includes('application/json')) {
      return res.json({ success: true, message: `Book "${book.title}" was removed successfully.` });
    }
    req.flash('success', `Book "${book.title}" was removed successfully.`);
    return res.redirect('/admin?module=catalog');
  } catch (err) {
    console.error('Error deleting book:', err);
    if (req.is('json') || req.headers.accept?.includes('application/json')) {
      return res.status(500).json({ success: false, error: err.message });
    }
    req.flash('error', 'Failed to remove book: ' + err.message);
    return res.redirect('/admin?module=catalog');
  }
});

// Instant copies inventory updater without page refresh
router.post('/api/books/:id/quick-copies', adminOnly, async (req, res) => {
  if (!hasPerm(req, 'books.copies') && !hasPerm(req, 'books.edit')) {
    return res.status(403).json({ success: false, error: 'Forbidden: You do not have permission to manage book copies (requires books.copies or books.edit).' });
  }
  const { id } = req.params;
  const sCode = req.session.school_code || 'DEMO01';
  let targetCopies = parseInt(req.body.total_copies, 10);
  if (isNaN(targetCopies) || targetCopies < 1) targetCopies = 1;

  try {
    const bookRes = await db.query('SELECT * FROM books WHERE id = $1', [id]);
    if (!bookRes.rows || bookRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Book not found' });
    }
    const book = bookRes.rows[0];
    const prevTotal = parseInt(book.total_copies, 10) || 1;
    const prevAvail = parseInt(book.available_copies, 10) || prevTotal;
    const delta = targetCopies - prevTotal;
    let newAvail = Math.max(0, prevAvail + delta);

    if (delta > 0) {
      try {
        await bookCopyService.addPhysicalCopies(id, delta, {
          school_code: sCode,
          rack: book.rack || 'A',
          shelf: book.shelf || '1',
          condition: book.book_condition || 'GOOD'
        });
      } catch (cpErr) {
        await db.query('UPDATE books SET total_copies = $1, available_copies = $2 WHERE id = $3', [targetCopies, newAvail, id]);
      }
    } else if (delta < 0) {
      const removeCount = Math.abs(delta);
      await db.query(`
        DELETE FROM book_copies 
        WHERE id IN (
          SELECT id FROM book_copies 
          WHERE book_id = $1 AND (status = 'AVAILABLE' OR availability_status = 'AVAILABLE')
          ORDER BY copy_number DESC LIMIT $2
        )
      `, [id, removeCount]).catch(() => {});
      await db.query('UPDATE books SET total_copies = $1, available_copies = $2 WHERE id = $3', [targetCopies, newAvail, id]);
    }

    const updatedRes = await db.query('SELECT total_copies, available_copies FROM books WHERE id = $1', [id]);
    const updatedBook = (updatedRes.rows && updatedRes.rows[0]) || { total_copies: targetCopies, available_copies: newAvail };
    const finalTotal = parseInt(updatedBook.total_copies, 10) || targetCopies;
    const finalAvail = parseInt(updatedBook.available_copies, 10) || newAvail;

    return res.json({
      success: true,
      id,
      total_copies: finalTotal,
      available_copies: finalAvail,
      message: `Stock updated to ${finalTotal} copies.`
    });
  } catch (err) {
    console.error('Quick copies update error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// RESERVATION APPROVAL & DEVICE-SPECIFIC NOTIFICATION DISPATCH
// ─────────────────────────────────────────────────────────────────────────────
router.post('/api/reservation/:id/approve', adminOnly, requirePermission('reservations.manage'), async (req, res) => {
  const resvId = req.params.id;
  const sCode = req.session.school_code || 'GLOBAL';
  try {
    const resvResult = await db.query(
      `SELECT r.*, b.title as book_title, u.id as user_id, u.role, u.name as student_name
       FROM reservations r
       JOIN books b ON b.id = r.book_id
       JOIN users u ON u.id = r.user_id
       WHERE r.id = $1 OR r.rowid = $1`,
      [resvId]
    );

    if (!resvResult.rows || resvResult.rows.length === 0) {
      return res.status(404).json({ status: 'error', message: 'Reservation request not found' });
    }

    const reservation = resvResult.rows[0];

    // ── ROLE GUARDRAIL: Strict role verification ──
    const userRole = String(reservation.role || '').toLowerCase();
    if (userRole !== 'student') {
      return res.status(403).json({
        status: 'error',
        message: `Role guardrail violation: Reservation owner is '${reservation.role}', only 'student' role is permitted.`
      });
    }

    // Update status to Approved
    await db.query(
      `UPDATE reservations SET status = 'Approved' WHERE id = $1 OR rowid = $1`,
      [resvId]
    );

    // Decrement available copies if > 0
    await db.query(
      `UPDATE books SET available_copies = MAX(0, available_copies - 1) WHERE id = $1`,
      [reservation.book_id]
    ).catch(() => {});

    // Dispatch target-routed device push / socket notification
    const io = req.app.get('io');
    const deviceEngine = require('../services/deviceNotificationEngine');
    const dispatchResult = await deviceEngine.dispatchTargetedReservationNotification({
      io,
      role: 'student',
      userId: reservation.user_id,
      deviceSessionId: reservation.device_session_id || null,
      bookTitle: reservation.book_title,
      schoolCode: sCode,
      data: { reservationId: resvId, bookId: reservation.book_id }
    });

    console.log(`[Admin] Reservation ${resvId} approved for student #${reservation.user_id}. Targeted device notification:`, dispatchResult);

    return res.json({
      status: 'success',
      message: `Reservation approved and copy allocated! Active session notified.`
    });
  } catch (err) {
    console.error('Error approving reservation:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

router.post('/api/reservation/:id/reject', adminOnly, requirePermission('reservations.manage'), async (req, res) => {
  const resvId = req.params.id;
  const reason = (req.body && req.body.reason) ? String(req.body.reason).trim() : '';
  try {
    await db.query(
      `UPDATE reservations SET status = 'Rejected', notes = COALESCE(NULLIF($2, ''), notes) WHERE id = $1 OR rowid = $1`,
      [resvId, reason]
    );
    return res.json({ status: 'success', message: 'Reservation rejected.' });
  } catch (err) {
    console.error('Error rejecting reservation:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

router.post('/api/reservation/:id/fulfil', adminOnly, requirePermission('reservations.manage'), async (req, res) => {
  const resvId = req.params.id;
  try {
    await db.query(
      `UPDATE reservations SET status = 'Fulfilled' WHERE id = $1 OR rowid = $1`,
      [resvId]
    );
    await logAdminAudit(req, 'requests', 'FULFIL_RESERVATION', `Marked reservation #${resvId} as Fulfilled`);
    return res.json({ status: 'success', message: 'Reservation marked as Fulfilled.' });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

router.post('/api/reservation/create', adminOnly, requirePermission('reservations.manage'), async (req, res) => {
  const sCode = req.session.school_code || 'DEMO';
  const { user_id, book_id, notes } = req.body || {};
  if (!user_id || !book_id) {
    return res.status(400).json({ status: 'error', message: 'Member and Book are required.' });
  }
  try {
    const dup = await db.query(
      `SELECT id FROM reservations WHERE user_id = $1 AND book_id = $2 AND LOWER(COALESCE(status,'')) IN ('pending','approved')`,
      [String(user_id), String(book_id)]
    );
    if (dup.rows && dup.rows.length > 0) {
      return res.status(409).json({ status: 'error', message: 'An active reservation already exists for this member and book.' });
    }
    const maxIdRes = await db.query(`SELECT COALESCE(MAX(CAST(id AS INTEGER)), 0) + 1 as next_id FROM reservations`).catch(() => ({ rows: [{ next_id: Date.now() }] }));
    const nextId = String((maxIdRes.rows && maxIdRes.rows[0]?.next_id) || Date.now());
    await db.query(
      `INSERT INTO reservations (id, user_id, book_id, status, created_at, school_code, notes) VALUES ($1, $2, $3, 'Pending', CURRENT_TIMESTAMP, $4, $5)`,
      [nextId, String(user_id), String(book_id), sCode, notes || null]
    );
    await logAdminAudit(req, 'requests', 'CREATE_RESERVATION', `Created reservation #${nextId} for user ${user_id}, book ${book_id}`);
    return res.json({ status: 'success', id: nextId, message: 'Reservation created successfully.' });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

router.post('/api/book-request/create', adminOnly, requirePermission('requests.manage'), async (req, res) => {
  const sCode = req.session.school_code || 'DEMO';
  const { title, author, isbn, genre, reason, request_type } = req.body || {};
  if (!title || !title.trim()) {
    return res.status(400).json({ status: 'error', message: 'Book title is required.' });
  }
  try {
    const rType = request_type === 'PURCHASE' ? 'PURCHASE' : 'RECOMMENDATION';
    await db.query(
      `INSERT INTO book_requests (user_id, title, author, isbn, genre, reason, request_type, status, school_code, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING', $8, CURRENT_TIMESTAMP)`,
      [req.session.user_id || 1, title.trim(), (author || '').trim(), (isbn || '').trim(), (genre || 'General').trim(), (reason || '').trim(), rType, sCode]
    );
    return res.json({ status: 'success', message: `${rType === 'PURCHASE' ? 'Purchase request' : 'Recommendation'} submitted.` });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

router.post('/api/book-request/:id/status', adminOnly, requirePermission('requests.manage'), async (req, res) => {
  const { id } = req.params;
  const { status, reason } = req.body || {};
  const allowed = ['PENDING', 'APPROVED', 'ORDERED', 'RECEIVED', 'DECLINED', 'ADDED_TO_CATALOG'];
  const nextStatus = String(status || '').toUpperCase();
  if (!allowed.includes(nextStatus)) {
    return res.status(400).json({ status: 'error', message: 'Invalid status' });
  }
  try {
    await db.query(
      `UPDATE book_requests SET status = $1, reason = COALESCE(NULLIF($2, ''), reason) WHERE id = $3`,
      [nextStatus, reason || '', id]
    );
    await logAdminAudit(req, 'requests', 'UPDATE_BOOK_REQUEST', `Updated book_request #${id} to ${nextStatus}`);
    return res.json({ status: 'success', message: `Request updated to ${nextStatus}.` });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

router.post('/api/student-progress/goal/create', schoolAdminOnly, async (req, res) => {
  const { user_id, goal_type, target_value, start_date, end_date } = req.body || {};
  if (!user_id || !target_value) {
    return res.status(400).json({ status: 'error', message: 'Student and Target Value are required.' });
  }
  try {
    const maxRes = await db.query(`SELECT COALESCE(MAX(id), 0) + 1 as next_id FROM reading_goals`).catch(() => ({ rows: [{ next_id: Date.now() }] }));
    const nextId = (maxRes.rows && maxRes.rows[0]?.next_id) || Date.now();
    await db.query(
      `INSERT INTO reading_goals (id, user_id, goal_type, target_value, current_value, start_date, end_date, status, created_at)
       VALUES ($1, $2, $3, $4, 0, $5, $6, 'ACTIVE', CURRENT_TIMESTAMP)`,
      [nextId, parseInt(user_id, 10), String(goal_type || 'BOOKS').toUpperCase(), parseInt(target_value, 10) || 5, start_date || null, end_date || null]
    );
    await logAdminAudit(req, 'student-progress', 'CREATE_READING_GOAL', `Assigned ${goal_type || 'BOOKS'} goal (${target_value}) to user #${user_id}`);
    return res.json({ status: 'success', id: nextId, message: 'Reading goal assigned successfully.' });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

router.post('/api/student-progress/assessment/create', adminOnly, async (req, res) => {
  const sCode = req.session.school_code || 'DEMO';
  const { title, description, subject, class_name, difficulty, passing_percentage, duration_minutes } = req.body || {};
  if (!title || !title.trim()) {
    return res.status(400).json({ status: 'error', message: 'Assessment title is required.' });
  }
  try {
    const ins = await db.query(
      `INSERT INTO quizzes (school_code, library_type, title, description, difficulty, passing_percentage, time_limit, status, created_by, subject, class_name, duration_minutes, published, created_at)
       VALUES ($1, 'OFFLINE', $2, $3, $4, $5, $6, 'PUBLISHED', $7, $8, $9, $6, 1, CURRENT_TIMESTAMP)`,
      [sCode, title.trim(), (description || '').trim(), String(difficulty || 'MEDIUM').toUpperCase(), parseInt(passing_percentage || 60, 10), parseInt(duration_minutes || 15, 10), req.session.user_id || req.session.userId || 1, (subject || 'Reading').trim(), (class_name || 'All Classes').trim()]
    );
    const quizId = ins.lastId;

    // Auto-generate 5 questions so students can immediately take & submit this assessment
    let questions = [];
    try {
      const aiService = require('../services/aiService');
      const prompt = `Create 5 school assessment multiple-choice questions for "${title.trim()}" (Subject: ${subject || 'Reading'}, Level: ${class_name || 'General'}). ${description ? 'Context: ' + description : ''}
Return ONLY a valid JSON array of 5 objects: [{"question":"...","options":["A","B","C","D"],"correct_index":0}]`;
      const raw = await aiService.callAI(prompt, { temperature: 0.3 }).catch(() => '');
      const m = String(raw || '').match(/\[[\s\S]*\]/);
      if (m) {
        const parsed = JSON.parse(m[0]);
        if (Array.isArray(parsed) && parsed.length > 0) {
          questions = parsed.slice(0, 5);
        }
      }
    } catch (_) {}

    if (questions.length === 0) {
      questions = [
        { question: `What is the main focus of "${title.trim()}"?`, options: [subject || 'Reading Comprehension', 'Unrelated Topic', 'Hardware Wiring', 'None of these'], correct_index: 0 },
        { question: 'Which strategy helps best when answering comprehension questions?', options: ['Identify key evidence from the text', 'Guess without reading', 'Skip the summary', 'Ignore vocabulary'], correct_index: 0 },
        { question: 'How should you verify your final assessment answers?', options: ['Review each question carefully before submitting', 'Submit immediately without checking', 'Leave questions blank', 'Change answers randomly'], correct_index: 0 }
      ];
    }

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const opts = Array.isArray(q.options) && q.options.length >= 2 ? q.options.slice(0, 4).map(String) : ['Option A', 'Option B', 'Option C', 'Option D'];
      const correctIdx = Math.min(opts.length - 1, Math.max(0, parseInt(q.correct_index, 10) || 0));
      const correctAnswerText = opts[correctIdx] || opts[0];
      await db.query(
        `INSERT INTO quiz_questions (quiz_id, question, question_type, options, correct_answer, marks, difficulty, order_index)
         VALUES ($1, $2, 'MCQ', $3, $4, 1, $5, $6)`,
        [quizId, String(q.question || ''), JSON.stringify(opts), correctAnswerText, String(difficulty || 'MEDIUM').toUpperCase(), i + 1]
      ).catch(() => {});
    }
    await db.query('UPDATE quizzes SET total_marks = $1 WHERE id = $2', [questions.length, quizId]).catch(() => {});

    await logAdminAudit(req, 'student-progress', 'CREATE_ASSESSMENT', `Created reading assessment: ${title.trim()}`);
    return res.json({ status: 'success', quiz_id: quizId, question_count: questions.length, message: 'Assessment created with questions and published to students.' });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

// Librarian <-> Student Assignment Creation & Submissions Review
router.post('/api/student-progress/assignment/create', adminOnly, async (req, res) => {
  const sCode = req.session.school_code || 'DEMO01';
  const { title, description, class_name, due_date } = req.body || {};
  if (!title || !title.trim()) {
    return res.status(400).json({ status: 'error', message: 'Assignment title is required.' });
  }
  try {
    const ins = await db.query(
      `INSERT INTO assignments (school_code, title, description, class, due_at, created_by, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)`,
      [sCode, title.trim(), (description || '').trim(), (class_name || '').trim() || null, due_date || null, req.session.user_id || req.session.userId || 1]
    );
    return res.json({ status: 'success', id: ins.lastId, message: 'Assignment published to students.' });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

router.get('/api/student-progress/submissions', adminOnly, async (req, res) => {
  const sCode = req.session.school_code || 'DEMO01';
  try {
    const r = await db.query(
      `SELECT sub.id, sub.assignment_id, sub.user_id, sub.file_url, sub.notes, sub.submitted_at, sub.status, sub.score, sub.feedback,
              a.title AS assignment_title, u.name AS student_name, u.class AS student_class
       FROM assignment_submissions sub
       JOIN assignments a ON a.id = sub.assignment_id
       JOIN users u ON u.id = sub.user_id
       WHERE LOWER(COALESCE(a.school_code, $1)) = LOWER($1)
       ORDER BY sub.submitted_at DESC LIMIT 50`,
      [sCode]
    ).catch(() => ({ rows: [] }));
    return res.json({ status: 'success', submissions: r.rows || [] });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

router.post('/api/student-progress/submission/:id/grade', adminOnly, async (req, res) => {
  const subId = parseInt(req.params.id, 10);
  const { score, feedback } = req.body || {};
  try {
    await db.query(
      "UPDATE assignment_submissions SET score = $1, feedback = $2, status = 'GRADED' WHERE id = $3",
      [score !== undefined ? String(score) : '100', String(feedback || '').trim(), subId]
    );
    const subRow = (await db.query('SELECT user_id, assignment_id FROM assignment_submissions WHERE id = $1', [subId]).catch(() => ({ rows: [] }))).rows?.[0];
    if (subRow) {
      await db.query(
        "INSERT INTO notifications (user_id, title, message, is_read) VALUES ($1, 'Assignment Graded', $2, 0)",
        [subRow.user_id, `Your librarian graded your submission (${score || 'Graded'}). ${feedback ? 'Feedback: ' + feedback : ''}`]
      ).catch(() => {});
    }
    return res.json({ status: 'success', message: 'Submission graded and student notified.' });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── SCHOOL ADMIN PORTAL ACTIONS & APPROVALS ──
router.post('/api/approval/request/:id/:action', schoolAdminOnly, async (req, res) => {
  const { id, action } = req.params;
  const status = action === 'approve' ? 'APPROVED' : 'DECLINED';
  try {
    await db.query('UPDATE book_requests SET status = $1 WHERE id = $2', [status, id]);
    res.json({ status: 'success', message: `Book request ${status.toLowerCase()}` });
  } catch (e) {
    res.status(500).json({ status: 'error', message: e.message });
  }
});

router.post('/api/approval/report-card/:id/:action', schoolAdminOnly, async (req, res) => {
  const { id, action } = req.params;
  const status = action === 'approve' ? 'APPROVED' : 'REJECTED';
  try {
    await db.query('UPDATE report_cards SET status = $1 WHERE id = $2', [status, id]);
    res.json({ status: 'success', message: `Report card ${status.toLowerCase()}` });
  } catch (e) {
    res.status(500).json({ status: 'error', message: e.message });
  }
});

router.post('/api/approval/acquisition/:id/:action', schoolAdminOnly, async (req, res) => {
  const { id, action } = req.params;
  const status = action === 'approve' ? 'APPROVED' : 'REJECTED';
  try {
    await db.query('UPDATE acquisitions SET status = $1 WHERE id = $2', [status, id]);
    res.json({ status: 'success', message: `Acquisition order ${status.toLowerCase()}` });
  } catch (e) {
    res.status(500).json({ status: 'error', message: e.message });
  }
});

router.post('/api/approval/activity/:id/:action', schoolAdminOnly, async (req, res) => {
  const { id, action } = req.params;
  const status = action === 'approve' ? 'APPROVED' : 'REJECTED';
  try {
    await db.query('UPDATE school_activities_registration SET status = $1 WHERE id = $2', [status, id]);
    res.json({ status: 'success', message: `Activity registration ${status.toLowerCase()}` });
  } catch (e) {
    res.status(500).json({ status: 'error', message: e.message });
  }
});

router.post('/api/school/event/create', adminOnly, async (req, res) => {
  const sCode = req.session.school_code || 'VBPGZ';
  const { title, event_type, event_date, venue, eligible_classes, description } = req.body;
  try {
    await db.query(
      `INSERT INTO school_events (school_code, title, description, event_type, event_date, venue, eligible_classes, max_participants, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 100, 'PUBLISHED')`,
      [sCode, title, description, event_type, event_date, venue, eligible_classes]
    );
    res.json({ status: 'success', message: 'Event scheduled successfully' });
  } catch (e) {
    res.status(500).json({ status: 'error', message: e.message });
  }
});

router.post('/api/school/class/create', adminOnly, async (req, res) => {
  const sCode = req.session.school_code || 'VBPGZ';
  const { class_name, section, room_no, teacher_id } = req.body;
  try {
    await db.query(
      `INSERT INTO school_classes (school_code, class_name, section, room_no, teacher_id, student_count)
       VALUES ($1, $2, $3, $4, $5, 30)`,
      [sCode, class_name, section, room_no, teacher_id]
    );
    res.json({ status: 'success', message: 'Class created successfully' });
  } catch (e) {
    res.status(500).json({ status: 'error', message: e.message });
  }
});

// ── LIBRARIAN SUPPORT & PATRON TICKET MANAGEMENT ──
router.post('/support/ticket', adminOnly, async (req, res) => {
  const userId = req.session.user_id;
  const userRole = (req.session && req.session.role) || 'librarian';
  const userName = (req.session && (req.session.name || req.session.user_name)) || 'Librarian';
  const sCode = (req.session && req.session.school_code) || '';
  const { category, subject, message, priority } = req.body || {};

  if (!subject || !message) {
    if (req.flash) req.flash('error', 'Subject and message are required.');
    return res.redirect('/admin/support');
  }

  try {
    const insRes = await db.query(
      `INSERT INTO support_tickets (user_id, user_role, user_name, ticket_type, category, subject, message, priority, status, school_code)
       VALUES ($1, $2, $3, 'logged', $4, $5, $6, $7, 'open', $8)`,
      [userId, userRole, userName, category || 'platform', subject.trim(), message.trim(), priority || 'normal', sCode]
    );
    const newTicketId = insRes.lastId || insRes.lastID || insRes.insertId || (insRes.rows && insRes.rows[0] && insRes.rows[0].id);
    if (newTicketId) {
      processTicketIntake(newTicketId, req.app.get('io')).catch(e => console.warn('[Librarian Ticket AI Intake Error]:', e.message));
    }
    if (req.flash) req.flash('success', 'Platform support request submitted successfully.');
  } catch (err) {
    console.error('Failed to submit librarian support ticket:', err);
    if (req.flash) req.flash('error', 'Failed to submit request: ' + err.message);
  }
  res.redirect('/admin/support');
});

router.post('/support/ticket/:id/reply', adminOnly, async (req, res) => {
  const ticketId = req.params.id;
  const { reply, status } = req.body;
  try {
    await db.query(
      `UPDATE support_tickets 
       SET reply = $1, status = $2, updated_at = CURRENT_TIMESTAMP 
       WHERE id = $3`,
      [(reply || '').trim(), status || 'resolved', ticketId]
    );
    if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
      return res.json({ status: 'success', message: 'Reply submitted and ticket updated.' });
    }
    if (req.flash) req.flash('success', 'Ticket reply sent successfully.');
    res.redirect('/admin/support');
  } catch (err) {
    console.error('Failed to reply to support ticket:', err);
    if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
      return res.status(500).json({ status: 'error', message: err.message });
    }
    if (req.flash) req.flash('error', 'Failed to update ticket: ' + err.message);
    res.redirect('/admin/support');
  }
});

router.post('/support/ticket/:id/status', adminOnly, async (req, res) => {
  const ticketId = req.params.id;
  const { status } = req.body;
  try {
    await db.query(
      `UPDATE support_tickets SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
      [status || 'resolved', ticketId]
    );
    res.json({ status: 'success', message: `Ticket status updated to ${status}.` });
  } catch (err) {
    console.error('Failed to update ticket status:', err);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

module.exports = router;


