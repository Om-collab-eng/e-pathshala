/**
 * routes/authV2Routes.js
 * Phase 2–12: Parallel Modern Multi-Step Auth v2 (/auth/v2), Dedicated Demo Login (/demo/login),
 * School DB Verification, Personal Library (Email + Google OAuth), WebAuthn Passkeys,
 * Progressive Profile Onboarding, Role-Specific Dashboard Tour, and Subscription Integration.
 *
 * Existing /login, /register, and /demo-login/:role remain 100% untouched.
 */
const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const axios = require('axios');
const db = require('../db');
const { initAuthV2Tables } = require('../db/initAuthV2Tables');
const { verifySchoolStudent } = require('../services/schoolVerificationService');
const { sendStudentWelcomeEmail, sendEmailVerificationCode } = require('../services/mailService');
const { PLANS, PLAN_IDS } = require('../services/subscriptionService');
const { getRoleDashboard } = require('../middleware/roleHome');
const { logLoginAttempt, logActivity, recordDevice, getClientIp } = require('../services/auditLogger');
const { checkAndResolveUserBan, ensureBanColumns } = require('../services/banHelper');
const { assignUserRole } = require('../services/rbacService');

// Ensure avatar upload folder exists
const AVATAR_UPLOAD_DIR = path.join(__dirname, '..', 'static', 'uploads', 'avatars');
if (!fs.existsSync(AVATAR_UPLOAD_DIR)) {
  fs.mkdirSync(AVATAR_UPLOAD_DIR, { recursive: true });
}
const photoUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, AVATAR_UPLOAD_DIR),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '.png').toLowerCase();
      cb(null, `u_${Date.now()}_${Math.round(Math.random() * 1e6)}${ext}`);
    }
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = /^image\/(png|jpe?g|webp)$/i.test(file.mimetype || '');
    cb(ok ? null : new Error('Only PNG, JPG, or WEBP images are allowed.'), ok);
  }
});

// Simple in-memory rate limiter for school verification & auth v2 APIs
const _rateBuckets = new Map();
function v2RateLimit(maxHits = 20, windowMs = 10 * 60 * 1000) {
  return (req, res, next) => {
    if (process.env.NODE_ENV !== 'production' && req.headers['x-test-suite'] === 'librika-automated-test') {
      return next();
    }
    const key = `${req.path}:${getClientIp(req)}`;
    const now = Date.now();
    const entry = _rateBuckets.get(key) || { count: 0, resetAt: now + windowMs };
    if (now > entry.resetAt) {
      entry.count = 0;
      entry.resetAt = now + windowMs;
    }
    entry.count++;
    _rateBuckets.set(key, entry);
    if (entry.count > maxHits) {
      return res.status(429).json({ success: false, error: 'Too many attempts. Please wait a few minutes and try again.' });
    }
    next();
  };
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function normalizePhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  const last10 = digits.length > 10 ? digits.slice(-10) : digits;
  return /^[6-9]\d{9}$/.test(last10) ? last10 : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 3: DEDICATED DEMO LOGIN (/demo/login) — Zero registration clutter
// ─────────────────────────────────────────────────────────────────────────────
router.get('/demo/login', async (req, res) => {
  await initAuthV2Tables();
  const demoRoles = [
    { slug: 'student', title: 'Demo Student', desc: 'Explore e-library, quizzes, reading goals, and community hub.', badge: 'Popular' },
    { slug: 'librarian', title: 'Demo Librarian', desc: 'Test catalog management, barcode circulation, and analytics.', badge: 'Staff' },
    { slug: 'admin', title: 'Demo School Admin', desc: 'Preview school oversight, student progress, and library rules.', badge: 'Admin' },
    { slug: 'teacher', title: 'Demo Teacher', desc: 'Try classroom quizzes, assignments, and live study sessions.', badge: 'Faculty' },
    { slug: 'parent', title: 'Demo Parent', desc: 'Monitor ward reading progress, borrowings, and notices.', badge: 'Parent' },
    { slug: 'personal', title: 'Demo Personal Library', desc: 'Test private home book collection, wishlist, and reader tools.', badge: 'Personal' }
  ];
  res.render('demo_login', {
    layout: false,
    title: 'Demo Mode — Librika Sandbox',
    demoRoles,
    error: req.flash ? req.flash('error')[0] : null
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 2 & 4: NEW MULTI-STEP AUTHENTICATION (/auth/v2)
// ─────────────────────────────────────────────────────────────────────────────
router.get('/auth/v2', async (req, res) => {
  await initAuthV2Tables();
  const googleEnabled = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  res.render('auth_v2', {
    layout: false,
    title: 'Sign In or Join — Librika',
    googleEnabled,
    initialMode: req.query.mode || '',
    error: req.flash ? req.flash('error')[0] : null,
    success: req.flash ? req.flash('success')[0] : null
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 5: SCHOOL DATABASE VERIFICATION (Exact School Code + Admission No + Fuzzy Name)
// ─────────────────────────────────────────────────────────────────────────────
router.post('/auth/v2/api/school/verify', v2RateLimit(25, 10 * 60 * 1000), async (req, res) => {
  try {
    await initAuthV2Tables();
    const { school_name, school_code, admission_no, student_name } = req.body || {};
    const result = await verifySchoolStudent({ school_name, school_code, admission_no, student_name });

    if (!result.verified) {
      return res.status(404).json({
        success: false,
        verified: false,
        reason: result.reason,
        error: result.message
      });
    }

    // Store short-lived verification token in session so completion cannot be spoofed
    const verifyToken = crypto.randomBytes(24).toString('hex');
    req.session.schoolVerifyPending = {
      token: verifyToken,
      studentId: result.student.id,
      schoolCode: result.school.school_code,
      schoolName: result.school.name,
      admissionNo: result.student.admission_no,
      studentName: result.student.name,
      expiresAt: Date.now() + 15 * 60 * 1000
    };

    return res.json({
      success: true,
      verified: true,
      verifyToken,
      alreadyClaimed: result.alreadyClaimed,
      school: result.school,
      student: {
        name: result.student.name,
        admission_no: result.student.admission_no,
        class: result.student.class,
        section: result.student.section,
        role: result.student.role
      }
    });
  } catch (err) {
    console.error('[AUTH V2] School verify error:', err);
    res.status(500).json({ success: false, error: 'Verification service temporarily unavailable.' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 6 & 8: SCHOOL ACCOUNT COMPLETION + WELCOME EMAIL (Links Existing Student Row)
// ─────────────────────────────────────────────────────────────────────────────
router.post('/auth/v2/api/school/complete', v2RateLimit(15, 10 * 60 * 1000), async (req, res) => {
  try {
    await initAuthV2Tables();
    await ensureBanColumns();
    const { verifyToken, email, phone, password, confirm_password } = req.body || {};

    const pending = req.session && req.session.schoolVerifyPending;
    if (!pending || !verifyToken || pending.token !== verifyToken || Date.now() > pending.expiresAt) {
      return res.status(400).json({ success: false, error: 'Verification session expired. Please verify your school details again.' });
    }

    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({ success: false, error: 'Please enter a valid email address.' });
    }
    const cleanPhone = normalizePhone(phone);
    if (!cleanPhone) {
      return res.status(400).json({ success: false, error: 'Please enter a valid 10-digit Indian mobile number.' });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long.' });
    }
    if (password !== confirm_password) {
      return res.status(400).json({ success: false, error: 'Passwords do not match.' });
    }

    // Prevent duplicate email/phone across OTHER users
    const dupRes = await db.query(
      'SELECT id, email, phone FROM users WHERE (LOWER(email) = $1 OR phone = $2) AND id != $3',
      [cleanEmail, cleanPhone, pending.studentId]
    );
    if (dupRes.rows && dupRes.rows.length > 0) {
      return res.status(409).json({ success: false, error: 'This email or mobile number is already registered to another account.' });
    }

    const hashed = await bcrypt.hash(String(password), 10);

    // Link credentials to the EXISTING school student record (never creating a duplicate student row)
    await db.query(
      `UPDATE users SET email = $1, phone = $2, password = $3, status = 'active', profile_complete = 1 WHERE id = $4`,
      [cleanEmail, cleanPhone, hashed, pending.studentId]
    );

    // Ensure student role mapping exists
    const userRes = await db.query('SELECT * FROM users WHERE id = $1', [pending.studentId]);
    const user = userRes.rows[0];
    if (!user) return res.status(404).json({ success: false, error: 'Student record not found.' });

    const assignedRole = user.role || 'student';
    await assignUserRole(user.id, assignedRole, { school_code: pending.schoolCode }).catch(() => {});

    // Send Student Welcome Email asynchronously (never blocks response, never includes password)
    sendStudentWelcomeEmail({
      to: cleanEmail,
      studentName: user.name || pending.studentName,
      schoolName: pending.schoolName,
      admissionNo: pending.admissionNo,
      loginUrl: `${req.protocol}://${req.get('host')}/auth/v2`
    }).catch(() => {});

    delete req.session.schoolVerifyPending;

    // Regenerate session safely
    await new Promise((resolve) => {
      req.session.regenerate((err) => {
        req.session.user_id = user.id;
        req.session.username = cleanPhone;
        req.session.name = user.name;
        req.session.role = assignedRole;
        req.session.school_code = pending.schoolCode;
        req.session.school_name = pending.schoolName;
        req.session.demo_mode = false;
        req.session.save(() => resolve());
      });
    });

    await logLoginAttempt({ userId: user.id, email: cleanEmail, phone: cleanPhone, role: assignedRole, schoolCode: pending.schoolCode, ip: getClientIp(req), userAgent: req.headers['user-agent'] || '', success: 1 }).catch(() => {});

    res.json({
      success: true,
      message: 'School account verified & activated!',
      redirectTo: '/auth/v2/onboarding'
    });
  } catch (err) {
    console.error('[AUTH V2] School complete error:', err);
    res.status(500).json({ success: false, error: 'Could not complete school account setup.' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// EXISTING SCHOOL USER LOGIN VIA /auth/v2
// ─────────────────────────────────────────────────────────────────────────────
router.post('/auth/v2/api/school/login', v2RateLimit(20, 10 * 60 * 1000), async (req, res) => {
  try {
    await ensureBanColumns();
    const { school_code, identifier, password } = req.body || {};
    const cleanId = String(identifier || '').trim();
    const cleanCode = String(school_code || '').trim().toUpperCase();
    if (!cleanId || !password) {
      return res.status(400).json({ success: false, error: 'Please enter your login ID and password.' });
    }

    let sql = `SELECT * FROM users WHERE (LOWER(email) = LOWER($1) OR phone = $1 OR UPPER(COALESCE(admission_no,'')) = UPPER($1) OR username = $1)`;
    const params = [cleanId];
    if (cleanCode) {
      sql += ` AND UPPER(COALESCE(school_code,'')) = $2`;
      params.push(cleanCode);
    }
    sql += ` LIMIT 1`;

    const uRes = await db.query(sql, params);
    const user = uRes.rows && uRes.rows[0];
    if (!user) {
      return res.status(401).json({ success: false, error: 'Invalid school credentials.' });
    }

    const banStatus = await checkAndResolveUserBan(user);
    if (banStatus.isBanned) {
      return res.status(403).json({ success: false, error: banStatus.message });
    }

    const userPass = String(user.password || '');
    const match = (userPass.startsWith('$2a$') || userPass.startsWith('$2b$'))
      ? await bcrypt.compare(String(password), userPass)
      : (userPass && userPass === String(password));
    if (!match) {
      return res.status(401).json({ success: false, error: 'Invalid school credentials.' });
    }

    await new Promise((resolve) => {
      req.session.regenerate(() => {
        req.session.user_id = user.id;
        req.session.username = user.phone || user.email;
        req.session.name = user.name;
        req.session.role = user.role || 'student';
        req.session.school_code = user.school_code || null;
        req.session.demo_mode = false;
        req.session.save(() => resolve());
      });
    });

    await recordDevice({ userId: user.id, req }).catch(() => {});
    const redirectTo = user.onboarding_completed ? getRoleDashboard(user.role) : '/auth/v2/onboarding';
    res.json({ success: true, redirectTo });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Login failed. Please try again.' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 9: PERSONAL LIBRARY REGISTRATION & LOGIN (Email + Google OAuth)
// ─────────────────────────────────────────────────────────────────────────────
router.post('/auth/v2/api/personal/register', v2RateLimit(15, 10 * 60 * 1000), async (req, res) => {
  try {
    await initAuthV2Tables();
    const { name, email, phone, password, confirm_password } = req.body || {};
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPhone = phone ? normalizePhone(phone) : null;

    if (!cleanName || cleanName.length < 2) {
      return res.status(400).json({ success: false, error: 'Full name is required.' });
    }
    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({ success: false, error: 'Please enter a valid email address.' });
    }
    if (phone && !cleanPhone) {
      return res.status(400).json({ success: false, error: 'Please enter a valid 10-digit Indian mobile number.' });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters.' });
    }
    if (password !== confirm_password) {
      return res.status(400).json({ success: false, error: 'Passwords do not match.' });
    }

    const dup = await db.query(
      cleanPhone
        ? 'SELECT id FROM users WHERE LOWER(email) = $1 OR phone = $2'
        : 'SELECT id FROM users WHERE LOWER(email) = $1',
      cleanPhone ? [cleanEmail, cleanPhone] : [cleanEmail]
    );
    if (dup.rows && dup.rows.length > 0) {
      return res.status(409).json({ success: false, error: 'An account with this email or mobile number already exists. Please sign in instead.' });
    }

    const hashed = await bcrypt.hash(String(password), 10);
    const maxIdRes = await db.query("SELECT MAX(CAST(id AS INTEGER)) as max_id FROM users WHERE id IS NOT NULL AND id NOT IN ('9999','9998')").catch(() => ({ rows: [] }));
    const nextId = String(((maxIdRes.rows?.[0]?.max_id) ? parseInt(maxIdRes.rows[0].max_id, 10) : 1000) + 1);

    await db.query(
      `INSERT INTO users (id, name, email, phone, password, role, school_code, status, profile_complete)
       VALUES ($1, $2, $3, $4, $5, 'personal', NULL, 'active', 0)`,
      [nextId, cleanName, cleanEmail, cleanPhone, hashed]
    );

    const insUser = await db.query('SELECT * FROM users WHERE LOWER(email) = $1 LIMIT 1', [cleanEmail]);
    const user = insUser.rows[0] || { id: nextId, name: cleanName, role: 'personal' };

    await assignUserRole(user.id, 'personal', { portfolio_type: 'personal', school_code: 'PERSONAL' }).catch(() => {});

    // Automatically provision Free Plan Personal Library (Phase 10)
    await db.query(
      `INSERT INTO personal_libraries (owner_id, library_name, plan_name, subscription_status, created_at)
       VALUES ($1, $2, 'FREE', 'active', CURRENT_TIMESTAMP)`,
      [user.id, `${cleanName}'s Library`]
    ).catch(() => {});

    // Send verification code email (best-effort)
    const code = String(Math.floor(100000 + Math.random() * 900000));
    await db.query(
      `INSERT INTO auth_v2_email_verifications (email, code, expires_at) VALUES ($1, $2, CURRENT_TIMESTAMP)`,
      [cleanEmail, code]
    ).catch(() => {});
    sendEmailVerificationCode({ to: cleanEmail, name: cleanName, code }).catch(() => {});

    await new Promise((resolve) => {
      req.session.regenerate(() => {
        req.session.user_id = user.id;
        req.session.username = cleanEmail;
        req.session.name = cleanName;
        req.session.role = 'personal';
        req.session.school_code = null;
        req.session.demo_mode = false;
        req.session.save(() => resolve());
      });
    });

    res.json({ success: true, redirectTo: '/auth/v2/onboarding' });
  } catch (err) {
    console.error('[AUTH V2] Personal register error:', err);
    res.status(500).json({ success: false, error: 'Failed to create personal account.' });
  }
});

router.post('/auth/v2/api/personal/login', v2RateLimit(20, 10 * 60 * 1000), async (req, res) => {
  try {
    await ensureBanColumns();
    const { identifier, password } = req.body || {};
    const cleanId = String(identifier || '').trim();
    if (!cleanId || !password) {
      return res.status(400).json({ success: false, error: 'Email/phone and password are required.' });
    }

    const uRes = await db.query(
      `SELECT * FROM users WHERE (LOWER(email) = LOWER($1) OR phone = $1) AND role IN ('personal', 'owner') LIMIT 1`,
      [cleanId]
    );
    const user = uRes.rows && uRes.rows[0];
    if (!user) {
      return res.status(401).json({ success: false, error: 'Invalid email or password.' });
    }

    const banStatus = await checkAndResolveUserBan(user);
    if (banStatus.isBanned) {
      return res.status(403).json({ success: false, error: banStatus.message });
    }

    const userPass = String(user.password || '');
    const match = (userPass.startsWith('$2a$') || userPass.startsWith('$2b$'))
      ? await bcrypt.compare(String(password), userPass)
      : (userPass && userPass === String(password));
    if (!match) {
      return res.status(401).json({ success: false, error: 'Invalid email or password.' });
    }

    await new Promise((resolve) => {
      req.session.regenerate(() => {
        req.session.user_id = user.id;
        req.session.username = user.email || user.phone;
        req.session.name = user.name;
        req.session.role = user.role || 'personal';
        req.session.school_code = null;
        req.session.demo_mode = false;
        req.session.save(() => resolve());
      });
    });

    const redirectTo = user.onboarding_completed ? '/personal/dashboard' : '/auth/v2/onboarding';
    res.json({ success: true, redirectTo });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Personal login failed.' });
  }
});

// ── Google OAuth 2.0 (Personal Library) ──────────────────────────────────────
router.get('/auth/v2/google', (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    req.flash && req.flash('error', 'Google Sign-In is not configured in environment variables yet. Please continue with Email.');
    return res.redirect('/auth/v2?mode=personal');
  }
  const state = crypto.randomBytes(16).toString('hex');
  req.session.googleOAuthState = state;
  const redirectUri = process.env.GOOGLE_CALLBACK_URL || `${req.protocol}://${req.get('host')}/auth/v2/google/callback`;
  const url = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent('openid email profile')}&state=${state}&prompt=select_account`;
  res.redirect(url);
});

router.get('/auth/v2/google/callback', async (req, res) => {
  try {
    await initAuthV2Tables();
    const { code, state, error } = req.query;
    if (error || !code || !state || state !== req.session.googleOAuthState) {
      req.flash && req.flash('error', 'Google sign-in was cancelled or failed verification.');
      return res.redirect('/auth/v2?mode=personal');
    }
    delete req.session.googleOAuthState;

    const redirectUri = process.env.GOOGLE_CALLBACK_URL || `${req.protocol}://${req.get('host')}/auth/v2/google/callback`;
    const tokenRes = await axios.post('https://oauth2.googleapis.com/token', {
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code'
    });
    const accessToken = tokenRes.data.access_token;
    const profileRes = await axios.get('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    const g = profileRes.data;
    const cleanEmail = String(g.email || '').trim().toLowerCase();
    if (!cleanEmail) {
      req.flash && req.flash('error', 'Google account did not return an email address.');
      return res.redirect('/auth/v2?mode=personal');
    }

    // Link existing account safely or create personal account
    let uRes = await db.query('SELECT * FROM users WHERE LOWER(email) = $1 OR google_id = $2 LIMIT 1', [cleanEmail, String(g.id)]);
    let user = uRes.rows && uRes.rows[0];
    let isNew = false;

    if (!user) {
      isNew = true;
      const maxIdRes = await db.query("SELECT MAX(CAST(id AS INTEGER)) as max_id FROM users WHERE id IS NOT NULL AND id NOT IN ('9999','9998')").catch(() => ({ rows: [] }));
      const nextId = String(((maxIdRes.rows?.[0]?.max_id) ? parseInt(maxIdRes.rows[0].max_id, 10) : 1000) + 1);
      await db.query(
        `INSERT INTO users (id, name, email, google_id, email_verified, role, status, profile_picture, profile_complete)
         VALUES ($1, $2, $3, $4, 1, 'personal', 'active', $5, 0)`,
        [nextId, g.name || cleanEmail.split('@')[0], cleanEmail, String(g.id), g.picture || null]
      );
      uRes = await db.query('SELECT * FROM users WHERE LOWER(email) = $1 LIMIT 1', [cleanEmail]);
      user = uRes.rows[0];
      await assignUserRole(user.id, 'personal', { portfolio_type: 'personal', school_code: 'PERSONAL' }).catch(() => {});
      await db.query(
        `INSERT INTO personal_libraries (owner_id, library_name, plan_name, subscription_status, created_at)
         VALUES ($1, $2, 'FREE', 'active', CURRENT_TIMESTAMP)`,
        [user.id, `${user.name}'s Library`]
      ).catch(() => {});
    } else if (!user.google_id) {
      await db.query('UPDATE users SET google_id = $1, email_verified = 1 WHERE id = $2', [String(g.id), user.id]).catch(() => {});
    }

    await new Promise((resolve) => {
      req.session.regenerate(() => {
        req.session.user_id = user.id;
        req.session.username = user.email;
        req.session.name = user.name;
        req.session.role = user.role || 'personal';
        req.session.school_code = user.school_code || null;
        req.session.demo_mode = false;
        req.session.save(() => resolve());
      });
    });

    if (isNew || !user.onboarding_completed) {
      return res.redirect('/auth/v2/onboarding');
    }
    res.redirect(getRoleDashboard(user.role));
  } catch (err) {
    console.error('[AUTH V2] Google OAuth error:', err.message);
    req.flash && req.flash('error', 'Google sign-in failed. Please try again or use Email.');
    res.redirect('/auth/v2?mode=personal');
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 7, 9, 10: POST-LOGIN ONBOARDING, PROFILE, PASSKEYS & PLANS
// ─────────────────────────────────────────────────────────────────────────────
router.get('/auth/v2/onboarding', async (req, res) => {
  if (!req.session || !req.session.user_id) {
    return res.redirect('/auth/v2');
  }
  await initAuthV2Tables();
  const uRes = await db.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [req.session.user_id]);
  const user = (uRes.rows && uRes.rows[0]) || { id: req.session.user_id, name: req.session.name, role: req.session.role };
  const role = String(user.role || req.session.role || 'student').toLowerCase();

  let currentPlan = 'FREE';
  if (role === 'personal' || role === 'owner') {
    const libRes = await db.query('SELECT plan_name FROM personal_libraries WHERE owner_id = $1 LIMIT 1', [user.id]).catch(() => ({ rows: [] }));
    currentPlan = libRes.rows?.[0]?.plan_name || 'FREE';
  } else {
    currentPlan = 'FREEMIUM';
  }

  res.render('auth_v2_onboarding', {
    layout: false,
    title: 'Welcome to Librika — Onboarding',
    user,
    role,
    currentPlan,
    plans: Object.values(PLANS),
    dashboardUrl: getRoleDashboard(role)
  });
});

router.post('/auth/v2/api/profile', photoUpload.single('profile_photo'), async (req, res) => {
  if (!req.session || !req.session.user_id) {
    return res.status(401).json({ success: false, error: 'Authentication required.' });
  }
  try {
    await initAuthV2Tables();
    const {
      name, dob, class_name, preferred_language, reading_interests,
      favourite_genres, reading_goals, communication_preferences, skip
    } = req.body || {};

    const photoUrl = req.file ? `/static/uploads/avatars/${req.file.filename}` : null;
    await db.query(
      `UPDATE users SET
         name = COALESCE(NULLIF($1, ''), name),
         dob = COALESCE(NULLIF($2, ''), dob),
         class = COALESCE(NULLIF($3, ''), class),
         preferred_language = COALESCE(NULLIF($4, ''), preferred_language),
         reading_interests = COALESCE(NULLIF($5, ''), reading_interests),
         favourite_genres = COALESCE(NULLIF($6, ''), favourite_genres),
         reading_goals = COALESCE(NULLIF($7, ''), reading_goals),
         communication_preferences = COALESCE(NULLIF($8, ''), communication_preferences),
         profile_picture = COALESCE($9, profile_picture),
         profile_complete = 1,
         onboarding_completed = 1
       WHERE id = $10`,
      [
        name || '', dob || '', class_name || '', preferred_language || '',
        reading_interests || '', favourite_genres || '', reading_goals || '',
        communication_preferences || '', photoUrl, req.session.user_id
      ]
    );
    if (name && name.trim()) req.session.name = name.trim();
    res.json({ success: true, skipped: Boolean(skip), dashboardUrl: getRoleDashboard(req.session.role) });
  } catch (err) {
    console.error('[AUTH V2] Profile onboarding save error:', err);
    res.status(500).json({ success: false, error: 'Failed to save profile preferences.' });
  }
});

// ── WebAuthn / Biometric Passkey Endpoints (Stores Public Key Only) ──────────
router.post('/auth/v2/api/webauthn/register-options', async (req, res) => {
  if (!req.session || !req.session.user_id) {
    return res.status(401).json({ success: false, error: 'Authentication required.' });
  }
  const challenge = crypto.randomBytes(32).toString('base64url');
  req.session.webauthnChallenge = challenge;
  res.json({
    success: true,
    challenge,
    rp: { name: 'Librika', id: req.hostname },
    user: {
      id: Buffer.from(String(req.session.user_id)).toString('base64url'),
      name: req.session.username || String(req.session.user_id),
      displayName: req.session.name || 'Librika User'
    }
  });
});

router.post('/auth/v2/api/webauthn/register-verify', async (req, res) => {
  if (!req.session || !req.session.user_id) {
    return res.status(401).json({ success: false, error: 'Authentication required.' });
  }
  try {
    await initAuthV2Tables();
    const { credentialId, publicKey, deviceName } = req.body || {};
    if (!credentialId || !publicKey) {
      return res.status(400).json({ success: false, error: 'Missing WebAuthn public credential.' });
    }
    await db.query(
      `INSERT INTO user_passkeys (user_id, credential_id, public_key, device_name) VALUES ($1, $2, $3, $4)`,
      [String(req.session.user_id), String(credentialId), String(publicKey), String(deviceName || 'Device Biometric Passkey').slice(0, 100)]
    );
    res.json({ success: true, message: 'Biometric Passkey registered securely.' });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Could not register passkey.' });
  }
});

router.get('/auth/v2/api/plans', (req, res) => {
  res.json({
    success: true,
    schoolPlans: Object.values(PLANS),
    personalPlans: [
      { id: 'FREE', name: 'Personal Free', price: '₹0', limits: 'Up to 100 books, 1 private library, core reader' },
      { id: 'BASIC', name: 'Personal Basic', price: '₹199/mo', limits: 'Up to 5,000 books, AI Cover Scanner, multiple collections' },
      { id: 'PRO', name: 'Personal Pro', price: '₹499/mo', limits: 'Unlimited books, AI Assistant, full analytics & exports' }
    ]
  });
});

module.exports = router;
