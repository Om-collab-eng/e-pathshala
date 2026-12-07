require('dotenv').config();
const express = require('express');
const http = require('http');
const session = require('express-session');
const pgSession = require('connect-pg-simple')(session);
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const { Pool } = require('pg');
const bcrypt = require('bcrypt');
const ejsMate = require('ejs-mate');
const flash = require('connect-flash');
const db = require('./db');
const { initLiveSocket } = require('./services/liveSocket');
const { registerRateLimiter, adClickRateLimiter } = require('./middleware/securityRateLimiter');

const cookieParser = require('cookie-parser');
const app = express();
const server = http.createServer(app);
app.set('trust proxy', 1);

app.use(cookieParser());

// Defensive Security Standards Hardening (OWASP / A05:2021 Security Misconfiguration)
app.disable('x-powered-by');

// Universal HTTP Defensive Security Headers Middleware
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  res.setHeader(
    'Permissions-Policy',
    'camera=(self "https://8x8.vc"), microphone=(self "https://8x8.vc"), geolocation=(), payment=(), interest-cohort=()'
  );
  // Robust Content-Security-Policy supporting WebRTC (8x8.vc), CDNs, Cloudinary, YouTube, Socket.IO, Google Fonts
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; " +
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://8x8.vc https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://cdn.tailwindcss.com https://www.gstatic.com; " +
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com; " +
    "font-src 'self' https://fonts.gstatic.com https://cdnjs.cloudflare.com data:; " +
    "img-src 'self' data: blob: https: https://res.cloudinary.com https://images.unsplash.com; " +
    "media-src 'self' blob: https://8x8.vc; " +
    "connect-src 'self' wss: ws: https:; " +
    "frame-src 'self' https://8x8.vc https://www.youtube.com https://www.youtube-nocookie.com; " +
    "object-src 'none'; " +
    "base-uri 'self';"
  );
  next();
});

const PORT = process.env.PORT || 5001;

// Initialize Live Socket.IO engine and attach to app for multi-device broadcasts
const io = initLiveSocket(server, db);
app.set('io', io);


const usePostgres = !!process.env.DATABASE_URL && process.env.USE_SQLITE !== '1';

let pool;
if (usePostgres) {
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });
}

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

app.engine('ejs', ejsMate);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.set('layout', 'base');
app.set('view cache', process.env.NODE_ENV === 'production');

// Dynamic SVG Avatar endpoint: Serves 36 human avatars with optional custom background colors (?bg=HEX or avatar_XX__HEX.svg)
app.get(['/static/avatars/:file', '/avatars/:file'], (req, res, next) => {
  const rawFile = req.params.file;
  if (!rawFile || !rawFile.toLowerCase().endsWith('.svg')) return next();
  
  if (rawFile.includes('..') || rawFile.includes('/') || rawFile.includes('\\') || rawFile.includes('%2e') || rawFile.includes('%2f')) {
    try {
      const { logSecurityIncident } = require('./services/securityIncidentLogger');
      logSecurityIncident(req, {
        eventType: 'PATH_TRAVERSAL_ATTEMPT',
        severity: 'HIGH',
        details: { attempted_payload: rawFile, endpoint: '/avatars/' }
      });
    } catch (e) {}
    return next();
  }

  const file = path.basename(rawFile);
  let baseId = path.basename(file.replace(/\.svg$/i, ''));
  let bg = req.query.bg || null;

  if (baseId.includes('__')) {
    const parts = baseId.split('__');
    baseId = parts[0];
    if (!bg) bg = parts[1];
  }

  baseId = baseId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!baseId) return next();

  const svgPath = path.join(__dirname, 'static', 'avatars', `${baseId}.svg`);
  if (!fs.existsSync(svgPath)) {
    return next();
  }

  try {
    let svgContent = fs.readFileSync(svgPath, 'utf8');
    if (bg) {
      const cleanHex = String(bg).replace(/[^a-fA-F0-9]/g, '');
      if (cleanHex.length === 3 || cleanHex.length === 6) {
        svgContent = svgContent.replace(
          /id="avatar-bg"\s+cx="60"\s+cy="60"\s+r="58"\s+fill="[^"]*"/,
          `id="avatar-bg" cx="60" cy="60" r="58" fill="#${cleanHex}"`
        );
      }
    }
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(svgContent);
  } catch (err) {
    return next(err);
  }
});

// Serve static assets at root (e.g. /coursera-librika.css, /logo.png, /student.css) and under /static
app.use(express.static(path.join(__dirname, 'static'), { index: false }));
app.use(express.static(path.join(__dirname, 'public'), { index: false }));
app.use('/static', express.static(path.join(__dirname, 'static'), { index: false }));
app.use('/uploads', express.static(path.join(__dirname, 'static', 'uploads'), { index: false }));
app.use('/digital_content', express.static(path.join(__dirname, 'static', 'digital_content'), { index: false }));

// Root Service Worker route with root scope authorization for Web Push
app.get('/sw.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript');
  res.setHeader('Service-Worker-Allowed', '/');
  res.sendFile(path.join(__dirname, 'static', 'sw.js'));
});

app.use(express.json({ limit: '35mb' }));
app.use(express.urlencoded({ extended: true, limit: '35mb' }));

app.post(['/api/log-error', '/log-error'], (req, res) => {
  const { message, error, url } = req.body || {};
  if (message || error) {
    console.warn('[CLIENT ERROR REPORT]:', message || error, url || '');
  }
  res.status(200).json({ success: true });
});


let MySQLStore;
try {
  MySQLStore = require('express-mysql-session')(session);
} catch (e) {}

const isProduction = process.env.NODE_ENV === 'production';
if (isProduction && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET === 'librika_super_secret_session_2026')) {
  console.error('FATAL: SESSION_SECRET must be explicitly set to a custom strong secret in production mode!');
  process.exit(1);
}

const sessionConfig = {
  secret: process.env.SESSION_SECRET || 'librika_super_secret_session_2026',
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days persistence
    httpOnly: true,
    secure: isProduction ? 'auto' : false, // secure automatically over HTTPS behind trust proxy
    sameSite: 'lax',
    path: '/'
  },
};

if (db.mysqlPool && MySQLStore) {
  try {
    sessionConfig.store = new MySQLStore({
      clearExpired: true,
      checkExpirationInterval: 900000, // 15 mins
      expiration: 30 * 24 * 60 * 60 * 1000, // 30 days
      createDatabaseTable: true,
      schema: {
        tableName: 'sessions',
        columnNames: { session_id: 'session_id', expires: 'expires', data: 'data' }
      }
    }, db.mysqlPool);
  } catch (storeErr) {
    console.error('MySQL session store error:', storeErr);
  }
} else if (usePostgres && pool) {
  sessionConfig.store = new pgSession({ pool, tableName: 'sessions' });
}

app.use(session(sessionConfig));

app.use(flash());

// Inject res.locals.homeUrl so every EJS can render <a href="<%= homeUrl %>">
// without per-view hardcoding. Impersonation-aware.
const { homeUrlMiddleware, superAdminIsolation, getRoleDashboard } = require('./middleware/roleHome');
app.use(homeUrlMiddleware);

// Super-admin isolation: if a super_admin session tries to hit a
// role-specific dashboard, bounce them back to /super-admin.
app.use(superAdminIsolation);

app.use(async (req, res, next) => {
  if (req.session && req.session.user_id) {
    const now = Date.now();
    const shouldVerify = !req.session._user_checked_at || (now - req.session._user_checked_at > 15000);
    if (shouldVerify) {
      try {
        const uRes = await db.query('SELECT id, name, role, school_code, is_banned, status FROM users WHERE id = $1', [req.session.user_id]);
        if (uRes && uRes.rows && uRes.rows.length > 0) {
          const u = uRes.rows[0];
          const isSuspended = (u.is_banned === 1 || u.is_banned === '1' || u.is_banned === true || String(u.status || '').toLowerCase() === 'suspended');
          if (isSuspended) {
            req.session.destroy(() => {});
            return res.redirect('/login?error=account_suspended');
          }
          req.session.role = u.role || req.session.role;
          req.session.name = u.name || req.session.name;
          req.session.user_name = u.name || req.session.user_name;
          req.session.school_code = u.school_code || req.session.school_code;
          req.session._user_checked_at = now;

          // Load effective permissions into session
          try {
            const { getUserEffectivePermissions } = require('./services/rbacService');
            const perms = await getUserEffectivePermissions(u.id, u.role);
            req.session.permissions = (perms || []).map(p => typeof p === 'string' ? p : p.code);
          } catch (pErr) {}

          // Presence heartbeat: update last_active_at every 30s per active session
          if (!req.session.last_presence || (now - req.session.last_presence > 30000)) {
            req.session.last_presence = now;
            db.query('UPDATE users SET last_active_at = CURRENT_TIMESTAMP, is_online = 1 WHERE id = $1', [u.id]).catch(() => {});
          }
        }
      } catch (e) {}
    }

    if (!req.session.permissions) {
      try {
        const { getUserEffectivePermissions } = require('./services/rbacService');
        const perms = await getUserEffectivePermissions(req.session.user_id, req.session.role);
        req.session.permissions = (perms || []).map(p => typeof p === 'string' ? p : p.code);
      } catch (pErr) {}
    }
  }

  res.locals.session = req.session || {};
  res.locals.userPermissions = (req.session && req.session.permissions) || [];
  res.locals.hasPerm = (perm) => {
    const role = String(req.session && req.session.role || '').toLowerCase();
    if (role === 'super_admin' || role === 'superadmin' || role === 'super_super_admin' || role === 'admin') return true;
    const perms = (req.session && req.session.permissions) || [];
    if (!Array.isArray(perms)) return false;
    return perms.includes(perm) || perms.includes('*');
  };

  // Convert connect-flash messages into template locals:
  const flashData = (req.flash && typeof req.flash === 'function') ? req.flash() : {};
  res.locals.success = (flashData.success && flashData.success[0]) || null;
  res.locals.error = (flashData.error && flashData.error[0]) || null;
  res.locals.messages = [];
  if (Array.isArray(flashData)) {
    for (const msg of flashData) {
      if (msg && msg[0] === 'success' && !res.locals.success) res.locals.success = msg[1];
      if (msg && msg[0] === 'error' && !res.locals.error) res.locals.error = msg[1];
    }
  } else if (typeof flashData === 'object' && flashData !== null) {
    for (const [type, msgs] of Object.entries(flashData)) {
      if (Array.isArray(msgs)) {
        msgs.forEach(m => res.locals.messages.push([type, m]));
      }
    }
  }

  // Compatibility helpers for EJS layouts (express-ejs-layouts & ejs-mate)
  res.locals.defineContent = res.locals.defineContent || function(name) { return ''; };
  res.locals.contentFor = res.locals.contentFor || function(name) { return ''; };

  // Global view defaults
  res.locals.school_name = (req.session && req.session.school_name) || 'Librika Digital Library';
  res.locals.school_code = (req.session && req.session.school_code) || 'DEMO01';
  res.locals.school_plan = (req.session && req.session.school_plan) || 'PRO';
  res.locals.user_name = (req.session && req.session.name) || 'User';
  res.locals.school_perms = (req.session && req.session.school_perms) || {
    canImportCSV: true,
    canExportCSV: true,
    canUseAIScanner: true,
    canUseBarcodeScanner: true,
    canUseAdvancedAnalytics: true,
    canUsePublishing: true
  };
  res.locals.school_limits = (req.session && req.session.school_limits) || {
    studentLimit: 999999,
    bookLimit: 999999,
    storageLimitGB: 999
  };

  next();
});

const upload = multer({
  dest: 'static/uploads/',
  limits: { fileSize: 28 * 1024 * 1024 }
});

// Global Maintenance & Security Boundary Middleware (Applies to all web & portal routes)
const maintenanceMiddleware = require('./middleware/maintenanceMiddleware');
app.use(maintenanceMiddleware);

// --- AUTH ROUTES ---

app.get('/', async (req, res) => {
  // APK & Native Mobile Client Detection: Zero Landing Page Policy
  const rawCookie = req.headers.cookie || '';
  const isApkClient = Boolean(
    req.query.source === 'apk' ||
    req.query.apk === '1' ||
    req.query.app === '1' ||
    req.headers['x-requested-with'] === 'in.librika.app' ||
    req.headers['x-librika-app'] === '1' ||
    (req.headers['user-agent'] && (
      req.headers['user-agent'].includes('LibrikaAPK') ||
      req.headers['user-agent'].includes('in.librika.app') ||
      req.headers['user-agent'].includes('CapacitorHttp') ||
      (req.headers['user-agent'].includes('Android') && req.headers['user-agent'].includes('wv'))
    )) ||
    (req.cookies && req.cookies.is_apk === '1') ||
    rawCookie.includes('is_apk=1') ||
    (req.session && req.session.is_apk)
  );

  if (isApkClient) {
    if (req.session) req.session.is_apk = true;
    res.cookie('is_apk', '1', { maxAge: 365 * 24 * 60 * 60 * 1000, httpOnly: false, sameSite: 'lax' });
    if (req.session && req.session.user_id) {
      return res.redirect(getRoleDashboard(req.session.role));
    }
    return res.redirect('/login');
  }

  try {
    // 1. Fetch live featured published digital books & courses
    const digitalRes = await db.query(
      `SELECT d.*, u.name as author_name 
       FROM digital_content d 
       LEFT JOIN users u ON d.student_id = u.id 
       WHERE d.status = 'Published' 
       ORDER BY d.featured DESC, d.views DESC, d.created_at DESC 
       LIMIT 12`
    ).catch(() => ({ rows: [] }));

    // 2. Fetch popular public library books
    const booksRes = await db.query(
      `SELECT b.* 
       FROM books b 
       WHERE (b.is_banned IS NULL OR b.is_banned = '0' OR b.is_banned = '') 
       ORDER BY b.id DESC 
       LIMIT 12`
    ).catch(() => ({ rows: [] }));

    // 3. Fetch summary stats
    const statsRes = await db.query(
      `SELECT 
        (SELECT COUNT(*) FROM books) as total_books,
        (SELECT COUNT(*) FROM digital_content WHERE status = 'Published') as total_digital,
        (SELECT COUNT(*) FROM users WHERE role = 'student') as total_learners,
        (SELECT COUNT(*) FROM schools) as total_institutions`
    ).catch(() => ({ rows: [{ total_books: 12500, total_digital: 3800, total_learners: 45000, total_institutions: 520 }] }));

    const stats = statsRes.rows[0] || { total_books: 12500, total_digital: 3800, total_learners: 45000, total_institutions: 520 };

    res.render('index', {
      layout: false,
      title: 'Librika - Online Courses, Free E-Books & Digital Library Platform',
      featuredDigital: digitalRes.rows || [],
      featuredBooks: booksRes.rows || [],
      stats: {
        books: parseInt(stats.total_books, 10) || 12500,
        digital: parseInt(stats.total_digital, 10) || 3800,
        learners: parseInt(stats.total_learners, 10) || 45000,
        institutions: parseInt(stats.total_institutions, 10) || 520
      }
    });
  } catch (err) {
    console.error('Home route error:', err);
    res.render('index', { 
      layout: false,
      title: 'Librika - Online Courses, Free E-Books & Digital Library Platform',
      featuredDigital: [],
      featuredBooks: [],
      stats: { books: 12500, digital: 3800, learners: 45000, institutions: 520 }
    });
  }
});

const EXPLORE_CATEGORIES = [
  { slug: 'all', label: 'All Resources', short: 'All', desc: 'Browse all curated courses, free e-books, degrees, and exam vaults.' },
  { slug: 'courses', label: 'Popular Courses', short: 'Courses', desc: 'Interactive technology, coding, data science, and skill courses.' },
  { slug: 'books', label: 'Free Public E-Books', short: 'E-Books', desc: 'Open-access textbooks, classics, and digital library titles.' },
  { slug: 'degrees', label: 'Specializations & Degrees', short: 'Degrees', desc: 'Structured multi-week career and business tracks.' },
  { slug: 'exams', label: 'Competitive Exam Vaults', short: 'Exams', desc: 'Focused prep vaults for UPSC, JEE, NEET, and Olympiads.' }
];

const CURATED_EXPLORE_ITEMS = [
  { category: 'courses', badge: 'Course', title: 'Full-Stack Modern Web & Cloud Architecture', author: 'MIT OpenCourseWare', skills: 'Node.js, React, Docker, Cloud APIs, SQL', rating: '4.9', level: 'Beginner · 6 Weeks', gradient: 'linear-gradient(135deg, #00255D, #0056D2)', url: '/login?returnTo=/student/courses' },
  { category: 'courses', badge: 'Course', title: 'Applied Machine Learning & Generative AI', author: 'Stanford Open AI', skills: 'Python, Neural Nets, LLMs, Prompt Engineering', rating: '4.9', level: 'Intermediate · 8 Weeks', gradient: 'linear-gradient(135deg, #4C1D95, #7C3AED)', url: '/login?returnTo=/student/courses' },
  { category: 'books', badge: 'E-Book', title: 'Introduction to Algorithms & Data Structures', author: 'Open Textbook Initiative', skills: 'Algorithms, Trees, Graphs, Dynamic Programming', rating: '4.8', level: 'Free PDF / EPUB', gradient: 'linear-gradient(135deg, #065F46, #10B981)', url: '/login?returnTo=/student' },
  { category: 'books', badge: 'E-Book', title: 'Principles of Modern Physics & Quantum Mechanics', author: 'OpenStax Library', skills: 'Wave Mechanics, Optics, Relativity, Thermodynamics', rating: '4.7', level: 'Free Digital Book', gradient: 'linear-gradient(135deg, #1E3A8A, #3B82F6)', url: '/login?returnTo=/student' },
  { category: 'degrees', badge: 'Specialization', title: 'Corporate Finance, Accounting & FinTech', author: 'Wharton Open Track', skills: 'Valuation, Financial Modeling, Risk Analysis', rating: '4.8', level: 'Career Certificate · 10 Weeks', gradient: 'linear-gradient(135deg, #78350F, #D97706)', url: '/login?returnTo=/student/courses' },
  { category: 'exams', badge: 'Exam Vault', title: 'UPSC, JEE & NEET Mastery Test Bank', author: 'Librika Exam Hub', skills: 'Mock Tests, Past Papers, Speed Drills', rating: '4.9', level: 'Practice Vault', gradient: 'linear-gradient(135deg, #881337, #E11D48)', url: '/login?returnTo=/student#quizzes' }
];

app.get(['/explore', '/explore/:category'], async (req, res) => {
  const slug = String(req.params.category || 'all').toLowerCase().trim();
  const catIndex = EXPLORE_CATEGORIES.findIndex(c => c.slug === slug);
  const activeCat = catIndex >= 0 ? EXPLORE_CATEGORIES[catIndex] : EXPLORE_CATEGORIES[0];
  const nextCategory = EXPLORE_CATEGORIES[(Math.max(0, catIndex) + 1) % EXPLORE_CATEGORIES.length];

  let items = [...CURATED_EXPLORE_ITEMS];
  try {
    const digRes = await db.query(
      `SELECT d.id, d.title, d.category, d.description, d.cover_url, u.name as author_name
       FROM digital_content d
       LEFT JOIN users u ON d.student_id = u.id
       WHERE d.status = 'Published'
       ORDER BY d.id DESC LIMIT 24`
    ).catch(() => ({ rows: [] }));
    (digRes.rows || []).forEach(r => {
      items.push({
        category: 'books',
        badge: r.category || 'Digital Book',
        title: r.title,
        author: r.author_name || 'Librika Digital Library',
        skills: r.description || 'Digital E-Book',
        rating: '4.8',
        level: 'Free Access',
        coverUrl: r.cover_url || '',
        gradient: 'linear-gradient(135deg, #0F172A, #334155)',
        url: '/login?returnTo=/student'
      });
    });

    const bookRes = await db.query(
      `SELECT id, title, author, category, cover_url FROM books
       WHERE (is_banned IS NULL OR is_banned = '0' OR is_banned = '')
       ORDER BY id DESC LIMIT 24`
    ).catch(() => ({ rows: [] }));
    (bookRes.rows || []).forEach(b => {
      items.push({
        category: 'books',
        badge: b.category || 'Library Book',
        title: b.title,
        author: b.author || 'Campus Catalog',
        skills: b.category || 'General Reading',
        rating: '4.7',
        level: 'Library Catalog',
        coverUrl: b.cover_url || '',
        gradient: 'linear-gradient(135deg, #1E293B, #475569)',
        url: '/login?returnTo=/student'
      });
    });
  } catch (e) {}

  if (activeCat.slug !== 'all') {
    items = items.filter(i => i.category === activeCat.slug);
  }

  res.render('catalog_category', {
    layout: false,
    activeCategory: activeCat.slug,
    categoryLabel: activeCat.label,
    categoryDesc: activeCat.desc,
    categories: EXPLORE_CATEGORIES,
    nextCategory,
    items
  });
});

const authController = require('./controllers/authController');

app.get('/login', authController.getLogin);
app.post('/login', authController.postLogin);
app.get('/login/2fa', authController.getLogin2fa);
app.post('/login/2fa', authController.postLogin2fa);
app.get('/forgot-password', authController.getForgotPassword);
app.post('/forgot-password', authController.postForgotPassword);
app.get('/reset-password', authController.getResetPassword);
app.post('/reset-password', authController.postResetPassword);

const { sendWelcomeEmail } = require('./services/mailService');

function levenshteinDistance(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function fuzzyNameSimilarity(inputName, dbName) {
  const clean = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const a = clean(inputName);
  const b = clean(dbName);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (b.includes(a) || a.includes(b)) return 0.9;

  const maxLen = Math.max(a.length, b.length);
  const levSim = maxLen > 0 ? 1 - (levenshteinDistance(a, b) / maxLen) : 0;

  const tokensA = a.split(' ').filter(Boolean);
  const tokensB = b.split(' ').filter(Boolean);
  const matchedTokens = tokensA.filter(t => tokensB.some(tb => tb === t || levenshteinDistance(t, tb) <= 1));
  const tokenSim = Math.max(tokensA.length, tokensB.length) > 0
    ? matchedTokens.length / Math.max(tokensA.length, tokensB.length)
    : 0;

  return Math.max(levSim, tokenSim);
}

app.get('/api/auth/schools', async (req, res) => {
  const q = String(req.query.q || '').trim();
  try {
    const sql = q
      ? `SELECT school_code, name FROM schools
         WHERE UPPER(school_code) NOT IN ('DEMO', 'DPS123', 'DEMO01', 'PERS_DEMO')
           AND (LOWER(name) LIKE LOWER($1) OR LOWER(school_code) LIKE LOWER($1))
         ORDER BY name ASC LIMIT 12`
      : `SELECT school_code, name FROM schools
         WHERE UPPER(school_code) NOT IN ('DEMO', 'DPS123', 'DEMO01', 'PERS_DEMO')
         ORDER BY name ASC LIMIT 20`;
    const params = q ? [`%${q}%`] : [];
    const r = await db.query(sql, params);
    res.json({ success: true, schools: r.rows || [] });
  } catch (err) {
    res.json({ success: true, schools: [] });
  }
});

app.post('/api/auth/verify-school-member', registerRateLimiter, async (req, res) => {
  const schoolCode = String(req.body.school_code || '').trim();
  const admissionNo = String(req.body.admission_no || '').trim();
  const fullName = String(req.body.full_name || '').trim();
  const schoolName = String(req.body.school_name || '').trim();

  if (!schoolCode || !admissionNo || !fullName) {
    return res.status(400).json({
      success: false,
      code: 'MISSING_FIELDS',
      message: 'Please enter School Code, Admission Number, and Full Name.'
    });
  }

  try {
    const r = await db.query(
      `SELECT u.*, s.name as school_name
       FROM users u
       LEFT JOIN schools s ON LOWER(u.school_code) = LOWER(s.school_code)
       WHERE LOWER(u.school_code) = LOWER($1)
         AND (LOWER(u.admission_no) = LOWER($2) OR LOWER(u.student_id) = LOWER($2) OR LOWER(u.employee_id) = LOWER($2))
       LIMIT 1`,
      [schoolCode, admissionNo]
    );

    if (!r || !r.rows || r.rows.length === 0) {
      return res.status(404).json({
        success: false,
        code: 'NOT_FOUND',
        message: 'Your record was not found in this school directory. Kindly ask your School Admin to register you first.'
      });
    }

    const user = r.rows[0];
    const similarity = fuzzyNameSimilarity(fullName, user.name);
    if (similarity < 0.65) {
      return res.status(403).json({
        success: false,
        code: 'NAME_MISMATCH',
        message: 'School Code and Admission Number matched, but the name does not closely match our records. Please check spelling or contact your School Admin.'
      });
    }

    const isAlreadyActivated = Boolean(user.last_login_at) || user.profile_complete === 1 || user.profile_complete === true || user.profile_complete === '1';
    if (isAlreadyActivated) {
      return res.status(409).json({
        success: false,
        code: 'ALREADY_ACTIVATED',
        message: 'Your account is already activated! Please sign in with your password or use Forgot Password.'
      });
    }

    req.session.pending_activation = {
      userId: user.id,
      schoolCode: user.school_code,
      schoolName: user.school_name || schoolName || user.school_code,
      admissionNo: user.admission_no || admissionNo,
      matchedName: user.name,
      role: user.role || 'student',
      verifiedAt: Date.now()
    };

    return req.session.save(() => {
      res.json({
        success: true,
        similarity: Math.round(similarity * 100),
        member: {
          name: user.name,
          school_name: user.school_name || schoolName || user.school_code,
          school_code: user.school_code,
          admission_no: user.admission_no || admissionNo,
          class_name: user.class || '',
          section: user.section || '',
          email: user.email || '',
          phone: user.phone || ''
        }
      });
    });
  } catch (err) {
    console.error('School member verification error:', err);
    return res.status(500).json({
      success: false,
      code: 'SERVER_ERROR',
      message: 'Unable to verify school record right now. Please try again.'
    });
  }
});

app.get('/api/countries', async (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  try {
    let sql = `SELECT iso2, name, dial_code FROM countries`;
    const params = [];
    if (q) {
      sql += ` WHERE LOWER(name) LIKE $1 OR LOWER(iso2) LIKE $1 OR dial_code LIKE $1`;
      params.push(`%${q}%`);
    }
    sql += ` ORDER BY (CASE WHEN iso2 = 'IN' THEN 0 ELSE 1 END), name ASC LIMIT 250`;
    const r = await db.query(sql, params);
    res.json({ success: true, countries: r.rows || [] });
  } catch (err) {
    const { COUNTRIES_SEED } = require('./db/initCountriesTable');
    const list = COUNTRIES_SEED
      .map(([iso2, name, dial_code]) => ({ iso2, name, dial_code }))
      .filter(c => !q || c.name.toLowerCase().includes(q) || c.iso2.toLowerCase().includes(q) || c.dial_code.includes(q));
    res.json({ success: true, countries: list });
  }
});

app.get('/register', (req, res) => {
  res.render('register', {
    title: 'Join - librika.in',
    initialType: req.query.type === 'personal' ? 'personal' : (req.query.type === 'school' ? 'school' : '')
  });
});

app.post('/register', registerRateLimiter, upload.single('profile_photo'), async (req, res) => {
  const { account_type, name, school_code, library_name, email, phone, country, country_code, password, confirm_password } = req.body;
  const isPersonal = account_type === 'personal';
  const wantsJson = Boolean((req.headers.accept && req.headers.accept.includes('application/json')) || req.xhr);

  const sendRegError = (statusCode, field, message, fallbackPath = '/register') => {
    if (wantsJson) {
      return res.status(statusCode).json({ success: false, field, message });
    }
    req.flash('error', message);
    return res.redirect(fallbackPath);
  };

  if (isPersonal && (!name || !String(name).trim())) {
    return sendRegError(400, 'name', 'Please enter your full name.');
  }
  if (isPersonal && (!library_name || !String(library_name).trim())) {
    return sendRegError(400, 'library_name', 'Please enter a name for your Personal Library.');
  }
  if (!phone) {
    return sendRegError(400, 'phone', 'Mobile number is required.');
  }
  if (!password) {
    return sendRegError(400, 'password', 'Password is required.');
  }
  if (confirm_password && password !== confirm_password) {
    return sendRegError(400, 'confirm_password', 'Passwords do not match. Please re-enter.');
  }
  if (password.length < 6) {
    return sendRegError(400, 'password', 'Password must be at least 6 characters long.');
  }

  const rawDigits = String(phone).replace(/\D/g, '');
  if (!/^\d{10}$/.test(rawDigits)) {
    return sendRegError(400, 'phone', 'Please enter a valid 10-digit mobile number.');
  }
  const cleanPhone = rawDigits;
  const cleanCountry = (country && String(country).trim()) ? String(country).trim() : 'India';
  const cleanCountryCode = (country_code && String(country_code).trim()) ? String(country_code).trim() : '+91';
  const cleanEmail = email && String(email).trim() ? String(email).trim().toLowerCase() : null;

  try {
    if (!isPersonal) {
      // School Member Activation Path — requires prior verification in session
      const pending = req.session && req.session.pending_activation;
      if (!pending || !pending.userId || (Date.now() - (pending.verifiedAt || 0) > 30 * 60 * 1000)) {
        return sendRegError(400, 'general', 'Please verify your School Code, Admission Number, and Name first.', '/register?type=school');
      }

      // Check phone/email collision against OTHER users
      const conflictSql = cleanEmail
        ? 'SELECT id, phone, email FROM users WHERE (phone = $1 OR LOWER(email) = $2) AND CAST(id AS CHAR) != CAST($3 AS CHAR)'
        : 'SELECT id, phone, email FROM users WHERE phone = $1 AND CAST(id AS CHAR) != CAST($2 AS CHAR)';
      const conflictParams = cleanEmail ? [cleanPhone, cleanEmail, String(pending.userId)] : [cleanPhone, String(pending.userId)];
      const existing = await db.query(conflictSql, conflictParams);

      if (existing && existing.rows && existing.rows.length > 0) {
        const match = existing.rows[0];
        if (match.phone === cleanPhone) {
          return sendRegError(409, 'phone', 'This mobile number is already linked to another account.', '/register?type=school');
        }
        return sendRegError(409, 'email', 'This email address is already linked to another account.', '/register?type=school');
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      await db.query(
        `UPDATE users
         SET phone = $1,
             username = $1,
             email = COALESCE($2, email),
             password = $3,
             country = $4,
             country_code = $5,
             plan_name = COALESCE(plan_name, 'FREE'),
             profile_complete = 0
         WHERE CAST(id AS CHAR) = CAST($6 AS CHAR)`,
        [cleanPhone, cleanEmail, hashedPassword, cleanCountry, cleanCountryCode, String(pending.userId)]
      );

      if (cleanEmail) {
        sendWelcomeEmail({
          to: cleanEmail,
          userName: pending.matchedName,
          loginId: `${cleanCountryCode} ${cleanPhone}`,
          schoolName: pending.schoolName,
          schoolCode: pending.schoolCode,
          admissionNo: pending.admissionNo,
          role: pending.role || 'student',
          planName: 'FREE'
        }).catch(() => {});
      }

      req.session.regenerate((regenErr) => {
        if (regenErr) console.error('Session regeneration error on activation:', regenErr);
        req.session.user_id = pending.userId;
        req.session.username = cleanPhone;
        req.session.name = pending.matchedName;
        req.session.role = pending.role || 'student';
        req.session.school_code = pending.schoolCode;
        req.session.school_name = pending.schoolName;
        if (wantsJson) {
          return res.json({ success: true, redirectUrl: '/complete-profile' });
        }
        req.flash('success', 'Account verified & activated! Personalize your reading profile.');
        res.redirect('/complete-profile');
      });
      return;
    }

    // Personal Library Registration Path
    let existing;
    if (cleanEmail) {
      existing = await db.query(
        'SELECT id, phone, email FROM users WHERE phone = $1 OR LOWER(email) = $2',
        [cleanPhone, cleanEmail]
      );
    } else {
      existing = await db.query(
        'SELECT id, phone, email FROM users WHERE phone = $1',
        [cleanPhone]
      );
    }

    if (existing && existing.rows && existing.rows.length > 0) {
      const match = existing.rows[0];
      if (match.phone === cleanPhone) {
        return sendRegError(409, 'phone', 'An account with this mobile number already exists.', '/register?type=personal');
      }
      return sendRegError(409, 'email', 'An account with this email address already exists.', '/register?type=personal');
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const maxIdRes = await db.query("SELECT MAX(CAST(id AS INTEGER)) as max_id FROM users WHERE id IS NOT NULL AND id NOT IN ('9999', '9998')");
    const nextNumeric = (maxIdRes.rows && maxIdRes.rows[0] && maxIdRes.rows[0].max_id) ? (parseInt(maxIdRes.rows[0].max_id, 10) + 1) : 100;
    const targetId = String(nextNumeric);

    await db.query(
      `INSERT INTO users (id, name, email, phone, username, password, role, school_code, country, country_code, plan_name, profile_complete)
       VALUES ($1, $2, $3, $4, $5, $6, 'personal', NULL, $7, $8, 'FREE', 0)`,
      [targetId, name.trim(), cleanEmail, cleanPhone, cleanPhone, hashedPassword, cleanCountry, cleanCountryCode]
    );

    const newUserRes = await db.query('SELECT id FROM users WHERE phone = $1', [cleanPhone]);
    const userId = newUserRes.rows[0] ? newUserRes.rows[0].id : targetId;

    // Create default personal library if requested
    if (library_name && String(library_name).trim()) {
      try {
        const maxLibRes = await db.query('SELECT MAX(CAST(id AS INTEGER)) as max_id FROM personal_libraries');
        const nextLibId = (maxLibRes.rows && maxLibRes.rows[0] && maxLibRes.rows[0].max_id) ? (parseInt(maxLibRes.rows[0].max_id, 10) + 1) : 1;
        await db.query(
          `INSERT INTO personal_libraries (id, owner_id, library_name, plan_name, created_at) VALUES ($1, $2, $3, 'FREE', CURRENT_TIMESTAMP)`,
          [nextLibId, userId, String(library_name).trim()]
        );
      } catch (libErr) {
        console.warn('Default personal library creation note:', libErr.message);
      }
    }

    if (cleanEmail) {
      sendWelcomeEmail({
        to: cleanEmail,
        userName: name.trim(),
        loginId: `${cleanCountryCode} ${cleanPhone}`,
        schoolName: library_name ? String(library_name).trim() : 'Personal Library',
        role: 'personal',
        planName: 'FREE'
      }).catch(() => {});
    }

    // Session Fixation Defense: Regenerate session upon registration
    req.session.regenerate((regenErr) => {
      if (regenErr) console.error('Session regeneration error on register:', regenErr);
      req.session.user_id = userId;
      req.session.username = cleanPhone;
      req.session.name = name.trim();
      req.session.role = 'personal';
      req.session.school_code = null;
      if (wantsJson) {
        return res.json({ success: true, redirectUrl: '/complete-profile' });
      }
      req.flash('success', 'Personal Library created! Personalize your reading profile.');
      res.redirect('/complete-profile');
    });
  } catch (err) {
    console.error('Registration error:', err);
    return sendRegError(500, 'general', 'An error occurred during registration. Please try again.');
  }
});

app.get('/profile', async (req, res) => {
  if (!req.session || !req.session.user_id) return res.redirect('/login');
  try {
    const userService = require('./services/userService');
    const profile = await userService.getUserProfile(req.session.user_id);
    if (!profile) {
      req.flash('error', 'Profile not found.');
      return res.redirect('/home');
    }
    const rawUserRes = await db.query('SELECT country_code, plan_name, interests FROM users WHERE CAST(id AS CHAR) = CAST($1 AS CHAR) LIMIT 1', [String(req.session.user_id)]).catch(() => ({ rows: [] }));
    const extra = (rawUserRes.rows && rawUserRes.rows[0]) || {};
    profile.country_code = extra.country_code || '+91';
    profile.planName = extra.plan_name || 'FREE';
    profile.interests = extra.interests || '';

    const countriesRes = await db.query(`SELECT iso2, name, dial_code FROM countries ORDER BY (CASE WHEN iso2 = 'IN' THEN 0 ELSE 1 END), name ASC`).catch(() => ({ rows: [] }));
    const countries = (countriesRes.rows && countriesRes.rows.length > 0)
      ? countriesRes.rows
      : [{ iso2: 'IN', name: 'India', dial_code: '+91' }];

    res.render('profile', {
      title: 'My Profile & Account Info - librika.in',
      profile,
      countries
    });
  } catch (err) {
    console.error('Get /profile error:', err);
    req.flash('error', 'Unable to load profile.');
    return res.redirect('/home');
  }
});

app.post('/profile', upload.single('profile_photo'), async (req, res) => {
  if (!req.session || !req.session.user_id) return res.redirect('/login');
  const { name, gender, dob, email, country, country_code, phone, address, city, pincode, interests, avatar_id } = req.body;
  try {
    const cleanPhone = phone ? String(phone).replace(/\D/g, '').slice(-10) : null;
    if (phone && !/^\d{10}$/.test(cleanPhone)) {
      req.flash('error', 'Mobile number must be exactly 10 digits.');
      return res.redirect('/profile');
    }
    const profilePicturePath = req.file ? `/uploads/${req.file.filename}` : null;
    const updates = [];
    const values = [];
    let idx = 1;
    const pushField = (col, val) => { updates.push(`${col} = $${idx++}`); values.push(val); };

    if (name && String(name).trim()) pushField('name', String(name).trim());
    if (gender !== undefined) pushField('gender', String(gender || '').trim() || null);
    if (dob !== undefined) pushField('dob', String(dob || '').trim() || null);
    if (email !== undefined) pushField('email', String(email || '').trim().toLowerCase() || null);
    if (country && String(country).trim()) pushField('country', String(country).trim());
    if (country_code && String(country_code).trim()) pushField('country_code', String(country_code).trim());
    if (cleanPhone) pushField('phone', cleanPhone);
    if (address !== undefined) pushField('address', String(address || '').trim() || null);
    if (city !== undefined) pushField('city', String(city || '').trim() || null);
    if (pincode !== undefined) pushField('pincode', String(pincode || '').trim() || null);
    if (interests !== undefined) pushField('interests', String(interests || '').trim() || null);
    if (avatar_id && String(avatar_id).trim()) pushField('avatar_id', String(avatar_id).trim());
    if (profilePicturePath) pushField('profile_picture', profilePicturePath);

    if (updates.length > 0) {
      values.push(String(req.session.user_id));
      await db.query(`UPDATE users SET ${updates.join(', ')} WHERE CAST(id AS CHAR) = $${idx}`, values);
      if (name && String(name).trim()) {
        req.session.name = String(name).trim();
        req.session.user_name = String(name).trim();
      }
    }
    req.flash('success', 'Your profile details have been updated.');
    return res.redirect('/profile');
  } catch (err) {
    console.error('Post /profile error:', err);
    req.flash('error', 'Failed to save profile changes.');
    return res.redirect('/profile');
  }
});

app.get('/complete-profile', async (req, res) => {
  if (!req.session || !req.session.user_id) return res.redirect('/login');
  let currentUser = {};
  try {
    const uRes = await db.query('SELECT id, name, email, phone, role, school_code, admission_no, class, section, dob, address, interests, avatar_id, plan_name FROM users WHERE CAST(id AS CHAR) = CAST($1 AS CHAR) LIMIT 1', [String(req.session.user_id)]);
    if (uRes && uRes.rows && uRes.rows[0]) currentUser = uRes.rows[0];
  } catch (e) {}
  res.render('complete_profile', {
    title: 'Welcome & Profile Setup - librika.in',
    user: currentUser
  });
});

app.post('/complete-profile', async (req, res) => {
  if (!req.session || !req.session.user_id) return res.redirect('/login');
  const { name, dob, address, avatar_id, interests } = req.body;
  try {
    const updates = [];
    const values = [];
    let idx = 1;
    if (name && String(name).trim()) { updates.push(`name = $${idx++}`); values.push(String(name).trim()); }
    if (dob && String(dob).trim()) { updates.push(`dob = $${idx++}`); values.push(String(dob).trim()); }
    if (address && String(address).trim()) { updates.push(`address = $${idx++}`); values.push(String(address).trim()); }
    if (avatar_id && String(avatar_id).trim()) { updates.push(`avatar_id = $${idx++}`); values.push(String(avatar_id).trim()); }
    if (interests) {
      const cleanInterests = Array.isArray(interests) ? interests.join(', ') : String(interests).trim();
      if (cleanInterests) {
        updates.push(`interests = $${idx++}`);
        values.push(cleanInterests);
      }
    }
    updates.push(`profile_complete = 1`);
    values.push(String(req.session.user_id));

    await db.query(
      `UPDATE users SET ${updates.join(', ')} WHERE CAST(id AS CHAR) = $${idx}`,
      values
    );
    if (name && String(name).trim()) req.session.name = String(name).trim();

    req.flash('success', 'Profile saved! Enjoy your guided tour.');
    if (req.session.role === 'personal' || req.session.role === 'owner') return res.redirect('/personal?tour=1');
    if (req.session.role === 'student') return res.redirect('/student?tour=1');
    return res.redirect('/home');
  } catch (err) {
    console.error('Profile update error:', err);
    req.flash('error', 'Failed to update profile');
    res.redirect('/complete-profile');
  }
});

app.get('/logout', (req, res) => {
  res.header('Cache-Control', 'no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0');
  res.header('Pragma', 'no-cache');
  res.header('Expires', '-1');
  req.session.destroy((err) => {
    if (err) console.error('Logout error:', err);
    res.clearCookie('connect.sid');
    res.redirect('/login');
  });
});

app.get('/demo-mode', (req, res) => {
  req.session.demo_mode = true;
  req.session.save(() => res.redirect('/demo'));
});

app.get('/exit-demo', (req, res) => {
  res.header('Cache-Control', 'no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0');
  res.header('Pragma', 'no-cache');
  res.header('Expires', '-1');
  req.session.destroy((err) => {
    if (err) console.error('Exit demo error:', err);
    res.clearCookie('connect.sid', { path: '/' });
    res.redirect('/demo');
  });
});

// ── Route Mounting ─────────────────────────────────────────────────
// Live Video Classroom, Course Studio & LMS routes
const liveRoutes = require('./routes/liveRoutes');
app.use('/', liveRoutes);

// Database Migrations & Schema Initialization (AUDIT-VULN-06 fix)
// In production, migrations are executed via scripts/run_production_migrations.js during deployment to avoid startup table locks.
if (process.env.NODE_ENV !== 'production' || process.env.RUN_STARTUP_MIGRATIONS === 'true') {
  // Initialize Live Studio Tables & Sample Batches
  const { initLiveTables } = require('./db/initLiveTables');
  initLiveTables().catch(err => console.warn('[LIVE STUDIO] Init warning:', err.message));

  // Initialize Meeting System Tables (JaaS Production System)
  const { initMeetingTables } = require('./db/initMeetingTables');
  initMeetingTables().catch(err => console.warn('[MEETINGS] Init warning:', err.message));

  // Initialize Book-Based Quiz System Tables
  const { initQuizTables } = require('./db/initQuizTables');
  initQuizTables().catch(err => console.warn('[QUIZ] Init warning:', err.message));

  // Initialize Librarian Relational Tables
  const { initLibrarianTables } = require('./db/initLibrarianTables');
  initLibrarianTables().catch(err => console.warn('[LIBRARIAN] Init warning:', err.message));

  // Initialize Countries & Dial Codes Table
  const { initCountriesTable } = require('./db/initCountriesTable');
  initCountriesTable().catch(err => console.warn('[COUNTRIES] Init warning:', err.message));

  // Initialize Push Notification Subscriptions & Device Session Migration
  const { initPushSubscriptionsTable } = require('./db/initPushSubscriptionsTable');
  initPushSubscriptionsTable().catch(err => console.warn('[PUSH SUBSCRIPTIONS] Init warning:', err.message));

  const { migrateDeviceSessionIdFix } = require('./db/migrateDeviceSessionIdFix');
  migrateDeviceSessionIdFix().catch(err => console.warn('[DEVICE SESSION MIGRATION] Init warning:', err.message));

  // Initialize Support Tickets Table & Auto-Migration
  const { initSupportTickets } = require('./db/initSupportTickets');
  initSupportTickets().catch(err => console.warn('[SUPPORT TICKETS] Init warning:', err.message));

  const { initPrompt2faTables } = require('./db/initPrompt2faTables');
  initPrompt2faTables().catch(err => console.warn('[PROMPT 2FA] Init warning:', err.message));
}

// Public Trust & Legal Routes (/terms, /privacy, /security, /about, /contact, /pricing, /status, /accessibility)
app.use('/', require('./routes/publicRoutes'));

// Auth routes
app.use('/', require('./routes/authRoutes'));

// Admin & Primary Librarian 9-Module routes
app.use('/admin', require('./routes/admin'));
app.use('/school-admin', require('./routes/admin'));
app.use('/catalog', (req, res) => res.redirect('/admin/catalog'));
app.use('/members', (req, res) => res.redirect('/admin/members'));
app.use('/circulation', (req, res) => res.redirect('/admin/circulation'));
app.use('/requests', (req, res) => res.redirect('/admin/requests'));
app.get('/e-library', (req, res) => {
  if (req.session && req.session.role === 'student') return res.redirect('/student?module=elibrary');
  if (req.session && req.session.role === 'personal') return res.redirect('/personal/elibrary');
  return res.redirect('/admin/e-library');
});
app.get(['/saves', '/wishlist'], (req, res) => {
  const tab = req.query.tab || 'wishlist';
  return res.redirect(`/student?module=saved&tab=${tab}`);
});
app.use('/analytics', (req, res) => res.redirect('/admin/analytics'));
app.use('/settings', (req, res) => res.redirect('/admin/settings'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/edu', require('./routes/eduRoutes'));

app.use('/api', require('./routes/apiRoutes'));
app.use('/', require('./routes/idCardRoutes'));



// Data Hub routes (Import / Export)
app.use('/data', require('./routes/dataRoutes'));

// Student & Parent routes
app.use('/student', require('./routes/student'));
app.use('/parent', require('./routes/student'));

// Student Portal routes (goals, analytics, assignments, security, AI, etc.)
app.use('/student', require('./routes/student_portal'));
app.use('/parent', require('./routes/student_portal'));

// Super-admin routes
app.get('/superadmin', (req, res) => res.redirect('/super-admin'));
app.use('/super-admin', require('./routes/superAdmin'));

// Digital library routes
const digitalRoutes = require('./routes/digital');
app.use('/', digitalRoutes);
app.use('/digital-library', digitalRoutes);
app.use('/e-library', digitalRoutes);
app.use('/author', digitalRoutes);
app.use('/leaderboard', digitalRoutes);

// Book-Based Quiz System routes (Student & Admin)
app.use('/', require('./routes/quizRoutes'));

// Community Hub & 5-Tick AI Moderation routes
app.use('/community', require('./routes/communityRoutes'));

// Moderator Workspace routes
app.use('/moderator', require('./routes/moderatorRoutes'));

// Public Advertisement & E-Library Ticker API Endpoints
const handleGetAdvertisements = async (req, res) => {
  const section = req.query.section || 'all';
  const schoolCode = (req.session && req.session.school_code) || req.query.school_code || 'GLOBAL';
  try {
    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const queryStr = `
      SELECT id, title, subtitle, description, 
             COALESCE(type, 'BANNER') as type, 
             media_url, thumbnail_url,
             COALESCE(target_url, '#') as target_url,
             COALESCE(target_url, '#') as destination_url,
             COALESCE(cta_text, 'Explore Now') as cta_text,
             content_text, category, source, 
             COALESCE(target_type, 'ALL_SCHOOLS') as target_type, 
             school_code,
             COALESCE(display_order, 0) as display_order, 
             bg_gradient, impressions, clicks
      FROM advertisements 
      WHERE (is_active IS NULL OR is_active = 1)
        AND (status IS NULL OR (status != 'PAUSED' AND status != 'inactive' AND status != 'draft' AND status != 'DRAFT'))
        AND (start_time IS NULL OR start_time <= $1)
        AND (end_time IS NULL OR end_time >= $1)
        AND (target_section IS NULL OR target_section = 'all' OR target_section = $2)
        AND (target_type IS NULL OR target_type = 'ALL_SCHOOLS' OR school_code = $3 OR school_code = 'GLOBAL' OR school_code IS NULL OR school_code = '')
      ORDER BY display_order ASC, priority DESC, created_at DESC
    `;
    const result = await db.query(queryStr, [nowStr, section, schoolCode]);
    const ads = result.rows || [];

    if (ads.length > 0) {
      const ids = ads.map(a => a.id).filter(id => id !== null && id !== undefined);
      if (ids.length > 0) {
        db.query(`UPDATE advertisements SET impressions = impressions + 1 WHERE id IN (${ids.join(',')})`).catch(() => {});
      }
    }

    res.json({ status: 'success', advertisements: ads, count: ads.length });
  } catch (err) {
    console.error('Fetch Ads Error:', err);
    res.json({ status: 'error', advertisements: [], count: 0 });
  }
};

app.get('/api/ads', handleGetAdvertisements);
app.get('/api/elibrary/advertisements', handleGetAdvertisements);

app.post(['/api/ads/:id/click', '/api/elibrary/advertisements/:id/click'], adClickRateLimiter, async (req, res) => {
  const adId = parseInt(req.params.id, 10);
  if (!adId || isNaN(adId)) return res.json({ status: 'error', message: 'Invalid ID' });
  try {
    await db.query('UPDATE advertisements SET clicks = clicks + 1 WHERE id = $1', [adId]);
    res.json({ status: 'success' });
  } catch (err) {
    res.status(500).json({ status: 'error' });
  }
});

// Personal library routes
const personalRoutes = require('./routes/personal');

app.use('/personal', async (req, res, next) => {
  res.locals.personal_my_libraries = [];
  res.locals.personal_shared_libraries = [];
  res.locals.personal_active_library = null;
  if (req.session && req.session.user_id && req.session.role === 'personal') {
    try {
      const myLibs = await db.query(
        `SELECT pl.*, COUNT(pb.id) as book_count FROM personal_libraries pl
         LEFT JOIN personal_books pb ON pl.id = pb.library_id
         WHERE pl.owner_id = $1 GROUP BY pl.id ORDER BY pl.id ASC`,
        [req.session.user_id]
      );
      res.locals.personal_my_libraries = myLibs.rows;

      const sharedLibs = await db.query(
        `SELECT pl.*, COUNT(pb.id) as book_count, u.name as owner_name FROM personal_libraries pl
         JOIN personal_library_shares pls ON pl.id = pls.library_id
         JOIN users u ON pl.owner_id = u.id
         LEFT JOIN personal_books pb ON pl.id = pb.library_id
         WHERE pls.shared_with_user_id = $1 GROUP BY pl.id ORDER BY pl.id ASC`,
        [req.session.user_id]
      );
      res.locals.personal_shared_libraries = sharedLibs.rows;

      if (req.session.active_library_id) {
        const active = await db.query('SELECT * FROM personal_libraries WHERE id = $1', [req.session.active_library_id]);
        if (active.rows.length > 0) {
          res.locals.personal_active_library = active.rows[0];
        }
      }
    } catch (err) {
      console.error('Personal library context error:', err);
    }
  }
  next();
});
app.use('/personal', personalRoutes);

// Billing routes
app.use('/billing', require('./routes/billing'));

// ── Background Jobs ────────────────────────────────────────────
const { startJobs } = require('./jobs');

// ── Global Error Handlers ──────────────────────────────────────

app.use((req, res) => {
  if (req.path.startsWith('/api/') || (req.accepts('json') && !req.accepts('html'))) {
    return res.status(404).json({ success: false, message: 'Endpoint not found' });
  }
  res.status(404).render('404', {
    title: 'Page Not Found - Librika',
    path: req.originalUrl,
    user: (req.session && req.session.user_id) ? req.session : null
  });
});

app.use((err, req, res, next) => {
  console.error('Unhandled server error:', err.stack || err);
  try {
    const { logSystemError } = require('./services/securityIncidentLogger');
    logSystemError(err, req, { context: 'express_unhandled_route_error' });
  } catch (logErr) {}

  if (res.headersSent) return next(err);
  if (req.path.startsWith('/api/') || (req.accepts('json') && !req.accepts('html'))) {
    return res.status(500).json({
      success: false,
      message: 'Internal Server Error',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  }
  res.status(500).render('500', {
    title: 'Internal Server Error - Librika',
    message: process.env.NODE_ENV === 'development' ? err.message : 'An unexpected error occurred. Please try again.',
    user: (req.session && req.session.user_id) ? req.session : null
  });
});

process.on('unhandledRejection', (reason) => {
  console.error('[Process Unhandled Rejection]:', reason);
  try {
    const { logSystemError } = require('./services/securityIncidentLogger');
    logSystemError(reason instanceof Error ? reason : new Error(String(reason)), null, { context: 'unhandled_promise_rejection' });
  } catch (e) {}
});

// ── Server Startup ────────────────────────────────────────────────
server.listen(PORT, () => {
  console.log(`Librika server & Live Meeting WebRTC engine running on http://localhost:${PORT}`);
  startJobs(io);
});


module.exports = { app, server };