const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { query } = require('../db');
const authMiddleware = require('../middleware/authMiddleware');
const { registerDeviceToken, unregisterDeviceToken, sendNotificationToUser } = require('../services/notificationService');
const aiService = require('../services/aiService');
const { recordDevice, logActivity, getClientIp } = require('../services/auditLogger');

const JWT_SECRET = process.env.JWT_SECRET || 'librika_jwt_secret';
const uploadDir = path.join(__dirname, '..', 'static', 'uploads');
try { fs.mkdirSync(uploadDir, { recursive: true }); } catch (_) {}

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
      const ext = (path.extname(file.originalname || '') || '.jpg').toLowerCase();
      const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.jpg';
      cb(null, `pfp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${safeExt}`);
    }
  }),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (req, file, cb) => {
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only JPEG, PNG, WEBP, and GIF images are permitted.'));
    }
  }
});

const { aiChatRateLimiter } = require('../middleware/securityRateLimiter');

// Helper: get user ID from JWT or session
const getUserId = (req) => req.userId || (req.session && req.session.user_id);

// ── Public "Libra" AI Engine Endpoints (Accessible to All Users) ───
router.post('/libra/chat', aiChatRateLimiter, async (req, res) => {
  const { message, history } = req.body;
  if (!message || !String(message).trim()) {
    return res.status(400).json({ status: 'error', message: 'Query message is required' });
  }

  try {
    const trimmedMessage = String(message).trim();
    const reply = await aiService.chatWithLibra(trimmedMessage, Array.isArray(history) ? history : []);
    
    // Optional logging of usage
    const userId = getUserId(req) || null;
    if (userId) {
      query('INSERT INTO ai_usage_log (user_id, tool, prompt, created_at) VALUES ($1, $2, $3, NOW())',
        [userId, 'libra_homepage', trimmedMessage.slice(0, 500)]).catch(() => {});
    }

    res.json({
      status: 'success',
      reply: reply,
      sender: 'Libra AI',
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    console.error('Libra AI endpoint error:', err);
    res.json({
      status: 'success',
      reply: `I am **Libra**, your Librika AI assistant. I can guide you through our 10,000+ free e-books, open courses, and platform features. How can I help you learn today?`,
      sender: 'Libra AI',
      timestamp: new Date().toISOString()
    });
  }
});

router.get('/libra/suggestions', (req, res) => {
  res.json({
    status: 'success',
    suggestions: [
      { text: "How do I publish a digital book (up to 27MB) in E-Library?", icon: "✍️", category: "publishing" },
      { text: "How do I join live interactive video classes on Jitsi?", icon: "🎥", category: "live_classes" },
      { text: "Explain how borrowing, barcodes, and due date fines work", icon: "📚", category: "borrowing" },
      { text: "Create a 5-question practice quiz on Photosynthesis", icon: "🧠", category: "quiz" },
      { text: "What are the features of Free, Basic, and Pro plans?", icon: "💳", category: "pricing" },
      { text: "How do I use the in-browser reader and audio TTS?", icon: "📖", category: "reader" }
    ]
  });
});

// Fast Public Catalog Search Endpoint
router.get('/catalog/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  try {
    let results = [];
    if (q.length > 0) {
      const bookRes = await query(
        `SELECT id, title, author, category, 'book' as type, cover_image 
         FROM books 
         WHERE title ILIKE $1 OR author ILIKE $1 OR category ILIKE $1 
         LIMIT 6`,
        [`%${q}%`]
      ).catch(() => ({ rows: [] }));
      
      const digRes = await query(
        `SELECT id, title, author, category, 'ebook' as type, cover_image 
         FROM digital_content 
         WHERE status = 'Published' AND (title ILIKE $1 OR author ILIKE $1 OR category ILIKE $1 OR subject ILIKE $1) 
         LIMIT 6`,
        [`%${q}%`]
      ).catch(() => ({ rows: [] }));

      results = [...(bookRes.rows || []), ...(digRes.rows || [])];
    }
    res.json({ status: 'success', results });
  } catch (err) {
    res.json({ status: 'success', results: [] });
  }
});

// 1. Mobile & Web Unified API Login (Returns JWT token)
router.post('/v1/auth/login', async (req, res) => {
  const { login, password, device_type, fcm_token } = req.body;
  if (!login || !password) {
    return res.status(400).json({ success: false, message: 'Login and password are required' });
  }

  try {
    let userResult = await query('SELECT * FROM users WHERE phone = $1', [login]);
    if (userResult.rowCount === 0) {
      userResult = await query('SELECT * FROM users WHERE admission_no = $1', [login]);
    }
    if (userResult.rowCount === 0) {
      userResult = await query('SELECT * FROM users WHERE email = $1', [login]);
    }

    if (userResult.rowCount === 0) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    const user = userResult.rows[0];

    // Check password (strictly require bcrypt verification)
    let passwordMatches = false;
    if (user.password && (user.password.startsWith('$2a$') || user.password.startsWith('$2b$'))) {
      try {
        passwordMatches = await bcrypt.compare(password, user.password);
      } catch (cmpErr) {
        passwordMatches = false;
      }
    } else {
      passwordMatches = false;
    }

    if (!passwordMatches) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    const isBanned = user.is_banned === 1 || user.is_banned === '1' || user.is_banned === true || user.is_banned === 'true';
    if (isBanned) {
      return res.status(403).json({ success: false, message: 'Account has been banned' });
    }

    // Generate JWT Token
    const payload = {
      user_id: user.id,
      name: user.name,
      role: user.role,
      school_code: user.school_code
    };

    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '60d' });

    // Register FCM Device Token if provided during login
    if (fcm_token) {
      await registerDeviceToken(user.id, fcm_token, device_type || 'android');
    }

    return res.json({
      success: true,
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        school_code: user.school_code,
        plan_name: user.plan_name
      }
    });
  } catch (err) {
    console.error('API Login Error:', err);
    return res.status(500).json({ success: false, message: 'Server error during authentication' });
  }
});

// 2. Register Device Token (Requires Auth)
router.post('/v1/devices/register', authMiddleware, async (req, res) => {
  const { fcm_token, device_type } = req.body;
  const userId = getUserId(req);

  if (!fcm_token) {
    return res.status(400).json({ success: false, message: 'fcm_token is required' });
  }

  try {
    await registerDeviceToken(userId, fcm_token, device_type || 'web');
    return res.json({ success: true, message: 'Device registered successfully' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to register device' });
  }
});

// 3. Unregister Device Token (Logout)
router.post('/v1/devices/unregister', authMiddleware, async (req, res) => {
  const { fcm_token } = req.body;
  if (!fcm_token) {
    return res.status(400).json({ success: false, message: 'fcm_token is required' });
  }

  try {
    await unregisterDeviceToken(fcm_token);
    return res.json({ success: true, message: 'Device unregistered successfully' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to unregister device' });
  }
});

// 4. Send Test Notification to Current User's Devices
router.post('/v1/notifications/send-test', authMiddleware, async (req, res) => {
  const userId = getUserId(req);
  const { title, body } = req.body;

  const result = await sendNotificationToUser(userId, {
    title: title || 'Librika Alert 🔔',
    body: body || 'Your Web App and Android App are now linked seamlessly!',
    data: { timestamp: new Date().toISOString() }
  });

  return res.json(result);
});

// ── AI Chat Endpoints ──────────────────────────────────────────────

// 5. AI Library Assistant Chat
router.post('/chat', authMiddleware, async (req, res) => {
  try {
    const { messages, context } = req.body;
    const userId = getUserId(req);

    // Build library context from user's school
    let libraryContext = context || '';
    const schoolCode = req.school_code || (req.session && req.session.school_code);
    if (schoolCode) {
      const schoolResult = await query('SELECT name FROM schools WHERE school_code = $1', [schoolCode]);
      if (schoolResult.rows.length > 0) {
        libraryContext += ` Library: ${schoolResult.rows[0].name}.`;
      }
    }

    const response = await aiService.chatWithAssistant(messages || [], libraryContext);
    res.json({ status: 'success', response });
  } catch (err) {
    console.error('AI Chat error:', err);
    res.status(500).json({ status: 'error', message: 'AI service unavailable' });
  }
});

// 6. AI Chat Action (quick actions like "find book", "check availability")
router.post('/chat-action', authMiddleware, async (req, res) => {
  try {
    const { action, query: searchQuery } = req.body;
    const schoolCode = req.school_code || (req.session && req.session.school_code);
    let result = null;

    if (action === 'find_book') {
      const books = await query(
        `SELECT id, title, author, isbn, available_copies FROM books 
         WHERE school_code = $1 AND (LOWER(title) LIKE $2 OR LOWER(author) LIKE $2)
         LIMIT 10`,
        [schoolCode, `%${(searchQuery || '').toLowerCase()}%`]
      );
      result = books.rows;
    } else if (action === 'check_availability') {
      const books = await query(
        `SELECT title, available_copies, total_copies FROM books 
         WHERE school_code = $1 AND LOWER(title) LIKE $2`,
        [schoolCode, `%${(searchQuery || '').toLowerCase()}%`]
      );
      result = books.rows;
    }

    res.json({ status: 'success', action, result });
  } catch (err) {
    console.error('Chat action error:', err);
    res.status(500).json({ status: 'error', message: 'Action failed' });
  }
});

// ── Scanner Vision & OCR Endpoints ─────────────────────────────────

// 7. Scan book cover and extract details using AI Vision
router.post('/scan-ocr-text', authMiddleware, upload.single('image'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ status: 'error', message: 'No image uploaded' });
    const imageBase64 = fs.readFileSync(req.file.path).toString('base64');
    const bookDetails = await aiService.analyzeBookCover(imageBase64);
    // Clean up uploaded temp file
    try { fs.unlinkSync(req.file.path); } catch (e) { /* ignore cleanup errors */ }
    res.json({ status: 'success', ...bookDetails });
  } catch (err) {
    console.error('Scanner vision error:', err);
    res.status(500).json({ status: 'error', message: 'Vision analysis failed' });
  }
});

// 8. OCR text extraction from image
router.post('/ocr-extract', authMiddleware, upload.single('image'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ status: 'error', message: 'No image uploaded' });
    const imageBase64 = fs.readFileSync(req.file.path).toString('base64');
    const text = await aiService.extractTextOCR(imageBase64);
    try { fs.unlinkSync(req.file.path); } catch (e) { /* ignore cleanup errors */ }
    res.json({ status: 'success', text });
  } catch (err) {
    console.error('OCR extraction error:', err);
    res.status(500).json({ status: 'error', message: 'OCR extraction failed' });
  }
});

// ── Mobile API Endpoints ───────────────────────────────────────────

// 9. Mobile Dashboard
router.get('/mobile/dashboard', authMiddleware, async (req, res) => {
  try {
    const userId = getUserId(req);

    // Current borrowings
    const borrowings = await query(
      `SELECT t.*, b.title, b.author, b.cover_image FROM transactions t 
       JOIN books b ON t.book_id = b.id 
       WHERE t.user_id = $1 AND t.status = 'issued' ORDER BY t.due_date ASC`,
      [userId]
    );

    // Recent notifications
    const notifications = await query(
      `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 10`,
      [userId]
    );

    // User stats
    const user = await query(
      `SELECT name, role, physical_score, digital_score, overall_score, badges, reading_streak FROM users WHERE id = $1`,
      [userId]
    );

    res.json({
      status: 'success',
      user: user.rows[0] || {},
      borrowings: borrowings.rows,
      notifications: notifications.rows
    });
  } catch (err) {
    console.error('Mobile dashboard error:', err);
    res.status(500).json({ status: 'error', message: 'Failed to load dashboard' });
  }
});

// 10. Mobile Book Search/Browse
router.get('/mobile/books', authMiddleware, async (req, res) => {
  try {
    const { q, genre, page = 1, limit = 20 } = req.query;
    const schoolCode = req.school_code || (req.session && req.session.school_code);
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let sql = `SELECT id, title, author, isbn, genre, cover_image, available_copies, total_copies 
               FROM books WHERE school_code = $1`;
    const params = [schoolCode];
    let paramIdx = 2;

    if (q) {
      sql += ` AND (LOWER(title) LIKE $${paramIdx} OR LOWER(author) LIKE $${paramIdx} OR isbn LIKE $${paramIdx})`;
      params.push(`%${q.toLowerCase()}%`);
      paramIdx++;
    }
    if (genre) {
      sql += ` AND LOWER(genre) = $${paramIdx}`;
      params.push(genre.toLowerCase());
      paramIdx++;
    }

    sql += ` ORDER BY title ASC LIMIT $${paramIdx} OFFSET $${paramIdx + 1}`;
    params.push(parseInt(limit), offset);

    const books = await query(sql, params);
    res.json({ status: 'success', books: books.rows, page: parseInt(page) });
  } catch (err) {
    console.error('Mobile books error:', err);
    res.status(500).json({ status: 'error', message: 'Failed to load books' });
  }
});

// 11. Mobile Borrowings History
router.get('/mobile/borrowings', authMiddleware, async (req, res) => {
  try {
    const userId = getUserId(req);
    const result = await query(
      `SELECT t.*, b.title, b.author, b.cover_image FROM transactions t 
       JOIN books b ON t.book_id = b.id 
       WHERE t.user_id = $1 ORDER BY t.created_at DESC LIMIT 50`,
      [userId]
    );
    res.json({ status: 'success', borrowings: result.rows });
  } catch (err) {
    console.error('Mobile borrowings error:', err);
    res.status(500).json({ status: 'error', message: 'Failed to load borrowings' });
  }
});

// 12. Mobile Reserve Book
router.post('/mobile/reserve', authMiddleware, async (req, res) => {
  try {
    const userId = getUserId(req);
    const schoolCode = req.school_code || (req.session && req.session.school_code);
    const { book_id } = req.body;
    if (!book_id) return res.status(400).json({ status: 'error', message: 'Book ID required' });

    // Check book exists in school
    const book = await query('SELECT available_copies FROM books WHERE id = $1 AND school_code = $2',
      [book_id, schoolCode]);
    if (book.rows.length === 0) return res.status(404).json({ status: 'error', message: 'Book not found' });

    // Check existing reservation
    const existing = await query(
      `SELECT id FROM reservations WHERE user_id = $1 AND book_id = $2 AND status = 'active'`,
      [userId, book_id]
    );
    if (existing.rows.length > 0) return res.json({ status: 'error', message: 'Already reserved' });

    await query(
      `INSERT INTO reservations (user_id, book_id, school_code, status, created_at) VALUES ($1, $2, $3, 'active', NOW())`,
      [userId, book_id, schoolCode]
    );

    res.json({ status: 'success', message: 'Book reserved successfully' });
  } catch (err) {
    console.error('Mobile reserve error:', err);
    res.status(500).json({ status: 'error', message: 'Reservation failed' });
  }
});

// Real-time Notification Polling Endpoint
// Real-time 1-Second Top-Down Notification Polling Endpoint
// Real-time Top-Down Notification Polling Endpoint (Admin & Student)
// Real-time Top-Down Notification Polling Endpoint (Role-Aware Admin & Student)
// Real-time Notification Polling Endpoint (Guaranteed Admin & Student Coverage)
router.get('/notifications/poll', async (req, res) => {
  try {
    const userId = req.session ? (req.session.user_id || req.session.id || 0) : 0;
    const sCode  = req.session ? (req.session.school_code || 'GLOBAL') : 'GLOBAL';
    const db     = require('../db');
    const sinceId = parseInt(req.query.since_id || '0', 10);

    if (!userId) {
      return res.json({ status: 'success', unreadCount: 0, newNotifications: [], maxId: 0 });
    }

    // Fetch unread count strictly for this authenticated user
    const countRes = await db.query(
      `SELECT COUNT(*) as c FROM notifications 
       WHERE user_id = $1 
         AND (school_code = $2 OR school_code = 'GLOBAL')
         AND (dismissed IS NULL OR dismissed = 0)
         AND (is_read = 0 OR is_read = false OR is_read IS NULL)`,
      [userId, sCode]
    ).catch(() => ({ rows: [{ c: 0 }] }));
    const unreadCount = parseInt(countRes.rows[0].c, 10) || 0;

    let newNotifs = [];
    if (sinceId === 0) {
      const initRes = await db.query(
        `SELECT id, title, message, type, priority, category, action_url, is_read, created_at 
         FROM notifications 
         WHERE user_id = $1 
           AND (school_code = $2 OR school_code = 'GLOBAL')
           AND (dismissed IS NULL OR dismissed = 0)
           AND (is_read = 0 OR is_read = false OR is_read IS NULL) 
         ORDER BY id DESC LIMIT 5`,
        [userId, sCode]
      ).catch(() => ({ rows: [] }));
      newNotifs = initRes.rows || [];
    } else {
      const newRes = await db.query(
        `SELECT id, title, message, type, priority, category, action_url, is_read, created_at 
         FROM notifications 
         WHERE user_id = $1 
           AND (school_code = $2 OR school_code = 'GLOBAL')
           AND (dismissed IS NULL OR dismissed = 0)
           AND id > $3 
         ORDER BY id ASC LIMIT 5`,
        [userId, sCode, sinceId]
      ).catch(() => ({ rows: [] }));
      newNotifs = newRes.rows || [];
    }

    const maxRes = await db.query(`SELECT MAX(id) as m FROM notifications WHERE user_id = $1`, [userId]).catch(() => ({ rows: [{ m: 0 }] }));
    const maxId = parseInt(maxRes.rows[0].m, 10) || 0;

    res.json({
      status: 'success',
      unreadCount,
      newNotifications: newNotifs,
      maxId
    });
  } catch (err) {
    res.json({ status: 'success', unreadCount: 0, newNotifications: [], maxId: 0 });
  }
});

router.post('/notifications/read-all', async (req, res) => {
  try {
    const userId = req.session ? (req.session.user_id || req.session.id || 0) : 0;
    const sCode  = req.session ? (req.session.school_code || 'GLOBAL') : 'GLOBAL';
    const db     = require('../db');

    if (!userId) {
      return res.status(401).json({ status: 'error', message: 'Unauthorized' });
    }

    // STRICT RECIPIENT ISOLATION: Only mark read for this specific user
    await db.query(
      `UPDATE notifications SET is_read = 1 
       WHERE user_id = $1 AND (school_code = $2 OR school_code = 'GLOBAL')`,
      [userId, sCode]
    );
    res.json({ status: 'success', message: 'All notifications marked as read' });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── Real-Time Online Presence & Heartbeat ─────────────────────────────
router.post('/presence/heartbeat', async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.json({ status: 'unauthenticated', online: false });
    }
    const db = require('../db');
    await db.query(
      `UPDATE users SET last_active_at = CURRENT_TIMESTAMP, is_online = 1 WHERE id = $1`,
      [userId]
    ).catch(() => {});

    res.json({ status: 'success', online: true, timestamp: Date.now() });
  } catch (err) {
    res.json({ status: 'error', message: err.message });
  }
});

router.post('/presence/offline', async (req, res) => {
  try {
    const userId = getUserId(req) || (req.body && req.body.userId);
    if (userId) {
      const db = require('../db');
      await db.query(`UPDATE users SET is_online = 0 WHERE id = $1`, [userId]).catch(() => {});
    }
    res.json({ status: 'success', online: false });
  } catch (err) {
    res.json({ status: 'error', message: err.message });
  }
});

router.get('/presence/online-users', async (req, res) => {
  try {
    const sCode = (req.session && req.session.school_code) || null;
    const db = require('../db');
    // Active within last 3 minutes
    const result = await db.query(
      `SELECT id, name, role, class, last_active_at, is_online,
              CASE WHEN last_active_at >= NOW() - INTERVAL 3 MINUTE THEN 1 ELSE 0 END as is_active_now
       FROM users
       WHERE LOWER(school_code) = LOWER($1)
       ORDER BY last_active_at DESC`,
      [sCode]
    ).catch(async () => {
      // SQLite fallback
      return await db.query(
        `SELECT id, name, role, class, last_active_at, is_online,
                CASE WHEN datetime(last_active_at) >= datetime('now', '-3 minutes') THEN 1 ELSE 0 END as is_active_now
         FROM users
         WHERE school_code = $1 OR school_code = 'GLOBAL'
         ORDER BY last_active_at DESC`,
        [sCode]
      ).catch(() => ({ rows: [] }));
    });

    res.json({ status: 'success', users: result.rows || [] });
  } catch (err) {
    res.json({ status: 'error', users: [] });
  }
});

// Universal User Avatar Picker API (Students, Librarians, Teachers, Admins)
router.post('/user/avatar', async (req, res) => {
  const userId = getUserId(req);
  if (!userId) return res.status(401).json({ status: 'error', message: 'Authentication required' });
  const { avatar_id, profile_picture } = req.body;
  try {
    const db = require('../db');
    await db.query('UPDATE users SET avatar_id = $1, profile_picture = $2 WHERE id = $3', [avatar_id || 'avatar_01', profile_picture || null, userId]);
    if (req.session) {
      req.session.avatar_id = avatar_id || 'avatar_01';
      if (profile_picture) req.session.profile_picture = profile_picture;
    }
    res.json({ status: 'success', message: 'Avatar updated successfully', avatar_id, profile_picture });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// Universal User Profile Picture Upload API
router.post('/user/upload-picture', authMiddleware, upload.single('picture'), async (req, res) => {
  const userId = getUserId(req);
  if (!userId) return res.status(401).json({ status: 'error', message: 'Authentication required' });
  if (!req.file) return res.status(400).json({ status: 'error', message: 'No image uploaded' });
  try {
    const db = require('../db');
    const pictureUrl = `/uploads/${req.file.filename}`;
    await db.query('UPDATE users SET profile_picture = $1 WHERE id = $2', [pictureUrl, userId]);
    await db.query('UPDATE student_profiles SET profile_photo = $1 WHERE user_id = $2', [pictureUrl, String(userId)]).catch(() => {});
    if (req.session) req.session.profile_picture = pictureUrl;
    res.json({ status: 'success', message: 'Profile picture uploaded', profile_picture: pictureUrl });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// Canonical User Profile API (Single Source of Truth, Passwords Never Returned, Server-Side Scoped)
router.get(['/user/:id/profile', '/users/:id/profile'], authMiddleware, async (req, res) => {
  const targetId = String(req.params.id);
  const currentUserId = String(getUserId(req) || '');
  const currentUserRole = String((req.session && req.session.role) || req.userRole || '').toLowerCase();
  const currentUserSchool = String((req.session && req.session.school_code) || req.userSchool || '').trim();

  try {
    const userService = require('../services/userService');
    const profile = await userService.getUserProfile(targetId);
    if (!profile) return res.status(404).json({ status: 'error', success: false, message: 'User not found' });

    // Authorization check: Self, Super Admin, School Staff within same school, or Verified Parent
    const isSelf = (targetId === currentUserId);
    const isSuper = (currentUserRole === 'super_admin' || currentUserRole === 'superadmin');
    const isSameSchoolStaff = ['admin', 'librarian', 'school_admin', 'teacher'].includes(currentUserRole) && 
                              (currentUserSchool && profile.school_code && currentUserSchool.toLowerCase() === profile.school_code.toLowerCase());

    let isAuthorizedParent = false;
    if (currentUserRole === 'parent' && !isSelf) {
      const parentLink = await query(
        `SELECT id FROM parent_student_relationships WHERE parent_user_id = $1 AND student_user_id = $2`,
        [currentUserId, targetId]
      ).catch(() => ({ rows: [] }));
      if (parentLink.rows && parentLink.rows.length > 0) {
        isAuthorizedParent = true;
      }
    }

    if (!isSelf && !isSuper && !isSameSchoolStaff && !isAuthorizedParent) {
      return res.status(403).json({
        status: 'error',
        success: false,
        message: 'Access Denied: You do not have authorization to view this user profile.'
      });
    }

    return res.json({ status: 'success', success: true, profile });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── DPDP Act 2023 & GDPR Right to Data Portability ("Download My Data") ──
router.get(['/user/export-data', '/export-my-data'], async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({
        status: 'error',
        message: 'Authentication required. Please log in to download your data archive.'
      });
    }

    // 1. User Profile
    const userRes = await query(
      `SELECT id, name, username, email, phone, role, school_code, class, section, admission_no,
              status, physical_reader_score, digital_reader_score, overall_reader_score,
              reading_streak, longest_streak, badges, profile_picture, avatar_id, created_at
       FROM users WHERE id = $1`,
      [userId]
    );
    if (!userRes.rows || userRes.rows.length === 0) {
      return res.status(404).json({ status: 'error', message: 'User record not found.' });
    }
    const user = userRes.rows[0];

    // 2. Circulation / Loans
    let loans = [];
    try {
      const loansRes = await query(
        `SELECT l.id, l.barcode, l.issued_at, l.due_at, l.returned_at, l.status, l.renewal_count, l.fine_amount,
                b.title, b.author, b.isbn, b.publisher
         FROM loans l
         LEFT JOIN books b ON l.book_id = b.id
         WHERE l.member_id = $1
         ORDER BY l.issued_at DESC`,
        [userId]
      );
      loans = loansRes.rows || [];
    } catch (e) {}

    // 3. Reading Progress & Verification
    let readingProgress = [];
    try {
      const rpRes = await query(
        `SELECT * FROM reading_progress WHERE user_id = $1 ORDER BY updated_at DESC`,
        [userId]
      );
      readingProgress = rpRes.rows || [];
    } catch (e) {}

    // 4. Quiz Attempts & Badges
    let quizzes = [];
    try {
      const qRes = await query(
        `SELECT id, book_id, score, total_marks, percentage, passed, attempted_at, status
         FROM quiz_attempts
         WHERE user_id = $1 OR student_id = $1
         ORDER BY attempted_at DESC`,
        [userId]
      );
      quizzes = qRes.rows || [];
    } catch (e) {}

    // 5. Support Tickets
    let tickets = [];
    try {
      const tRes = await query(
        `SELECT id, user_role, user_name, category, subject, message, priority, status, reply, school_code, created_at, updated_at
         FROM support_tickets
         WHERE user_id = $1
         ORDER BY created_at DESC`,
        [userId]
      );
      tickets = tRes.rows || [];
    } catch (e) {}

    // 6. Registered Devices & Active Sessions
    let devices = [];
    try {
      const dRes = await query(
        `SELECT id, device_name, device_type, ip_address, user_agent, last_active, is_current, created_at
         FROM student_devices
         WHERE user_id = $1
         ORDER BY last_active DESC`,
        [userId]
      );
      devices = dRes.rows || [];
    } catch (e) {}

    // 7. Personal Library Data (if personal role)
    let personalData = null;
    if (user.role === 'personal') {
      try {
        const pb = await query(`SELECT id, title, author, isbn, publisher, year, status, created_at FROM personal_books WHERE user_id = $1`, [userId]);
        const pbor = await query(`SELECT * FROM personal_borrowings WHERE user_id = $1`, [userId]);
        const pf = await query(`SELECT * FROM personal_favorites WHERE user_id = $1`, [userId]);
        const pw = await query(`SELECT * FROM personal_wishlist WHERE user_id = $1`, [userId]);
        personalData = {
          books: pb.rows || [],
          borrowings: pbor.rows || [],
          favorites: pf.rows || [],
          wishlist: pw.rows || []
        };
      } catch (e) {}
    }

    // 8. Parent Linked Children (if parent role)
    let linkedChildren = [];
    if (user.role === 'parent') {
      try {
        const cRes = await query(
          `SELECT u.id, u.name, u.admission_no, u.class, u.section, u.school_code
           FROM parent_student_relationships r
           JOIN users u ON r.student_id = u.id
           WHERE r.parent_id = $1`,
          [userId]
        );
        linkedChildren = cRes.rows || [];
      } catch (e) {}
    }

    const payload = {
      compliance_metadata: {
        platform: 'Librika Education & Library SaaS',
        platform_url: 'https://librika.in',
        legal_basis: [
          'Digital Personal Data Protection (DPDP) Act 2023 (India) - Section 12 (Right to Access & Data Portability)',
          'General Data Protection Regulation (GDPR) - Article 20 (Right to Data Portability)',
          'Children Online Privacy Protection Act (COPPA)'
        ],
        export_generated_at: new Date().toISOString(),
        exported_by_user_id: user.id,
        user_role: user.role,
        institution_tenant: user.school_code || 'GLOBAL',
        statutory_grievance_officer: {
          name: 'Ashish Kumar Gupta',
          email: 'grievance@librika.in',
          address: 'Plot No. 12, Tech Boulevard, Sector 62, Noida, Uttar Pradesh 201309, India'
        }
      },
      user_profile: user,
      library_circulation: loans,
      reading_progress: readingProgress,
      assessment_quizzes: quizzes,
      support_tickets: tickets,
      session_devices: devices,
      linked_children: linkedChildren.length > 0 ? linkedChildren : undefined,
      personal_library: personalData || undefined
    };

    // Log the data export action for audit compliance
    if (logActivity) {
      logActivity(req, {
        userId: user.id,
        action: 'DATA_PORTABILITY_EXPORT',
        module: 'privacy',
        schoolCode: user.school_code,
        details: { reason: 'DPDP Section 12 User Export Requested' }
      }).catch(() => {});
    }

    const safeName = (user.username || 'patron_' + user.id).replace(/[^a-zA-Z0-9_-]/g, '');
    const filename = `librika-data-export-${safeName}-${Date.now()}.json`;

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.status(200).send(JSON.stringify(payload, null, 2));
  } catch (err) {
    console.error('Data export error:', err);
    return res.status(500).json({ status: 'error', message: 'Failed to generate data export archive: ' + err.message });
  }
});

// ── Session & Device Management ("Where You're Logged In") ──
router.get('/user/active-devices', async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ status: 'error', message: 'Authentication required.' });
    }

    // Refresh current device entry
    if (recordDevice) {
      await recordDevice({ userId, req }).catch(() => {});
    }

    const devRes = await query(
      `SELECT id, device_name, device_type, ip_address, session_token, user_agent, last_active, is_current, created_at
       FROM student_devices
       WHERE user_id = $1
       ORDER BY last_active DESC
       LIMIT 15`,
      [userId]
    );

    const clientIp = getClientIp ? getClientIp(req) : '127.0.0.1';
    const currentToken = req.sessionID || '';

    const devices = (devRes.rows || []).map(d => {
      const isCurrent = (currentToken && d.session_token === currentToken) || (d.ip_address === clientIp && d.is_current === 1);
      return {
        id: d.id,
        device_name: d.device_name || 'Web Browser',
        device_type: d.device_type || 'Desktop',
        ip_address: d.ip_address,
        last_active: d.last_active,
        is_current_session: !!isCurrent,
        created_at: d.created_at
      };
    });

    const hasCurrent = devices.some(d => d.is_current_session);
    if (!hasCurrent && devices.length > 0) {
      devices[0].is_current_session = true;
    }

    return res.json({
      status: 'success',
      devices: devices,
      total_active: devices.length
    });
  } catch (err) {
    console.error('Active devices error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

router.post('/user/revoke-sessions', async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ status: 'error', message: 'Authentication required.' });
    }

    const currentToken = req.sessionID || '';
    const clientIp = getClientIp ? getClientIp(req) : '127.0.0.1';

    // Mark other devices as inactive
    await query(
      `UPDATE student_devices
       SET is_current = 0
       WHERE user_id = $1 AND (session_token != $2 OR session_token IS NULL)`,
      [userId, currentToken]
    );

    if (logActivity) {
      logActivity(req, {
        userId,
        action: 'REVOKE_SESSIONS',
        module: 'security',
        details: { ip: clientIp, token: currentToken }
      }).catch(() => {});
    }

    return res.json({
      status: 'success',
      message: 'All other active sessions and devices have been successfully signed out.'
    });
  } catch (err) {
    console.error('Revoke sessions error:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

function parseDeviceFromUserAgent(ua) {
  if (!ua) return 'Web Browser (Direct Session)';
  const uaLower = ua.toLowerCase();
  let browser = 'Web Browser';
  if (uaLower.includes('edg/')) browser = 'Microsoft Edge';
  else if (uaLower.includes('chrome/')) browser = 'Google Chrome';
  else if (uaLower.includes('firefox/')) browser = 'Mozilla Firefox';
  else if (uaLower.includes('safari/') && !uaLower.includes('chrome/')) browser = 'Apple Safari';
  else if (uaLower.includes('opera/') || uaLower.includes('opr/')) browser = 'Opera';

  let os = 'Desktop';
  if (uaLower.includes('macintosh') || uaLower.includes('mac os')) os = 'macOS';
  else if (uaLower.includes('windows')) os = 'Windows';
  else if (uaLower.includes('android')) os = 'Android';
  else if (uaLower.includes('iphone') || uaLower.includes('ipad')) os = 'iOS';
  else if (uaLower.includes('linux')) os = 'Linux';

  return `${browser} on ${os}`;
}

// ── User Security & Real Login History Endpoints ──
router.get('/user/security', async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ status: 'error', message: 'Authentication required.' });
    }

    const uRes = await query('SELECT id, name, email, phone, role, two_factor_enabled FROM users WHERE id = $1', [userId]);
    const user = uRes.rows[0];
    if (!user) {
      return res.status(404).json({ status: 'error', message: 'User not found.' });
    }

    const lhRes = await query(
      `SELECT id, ip_address, user_agent, success, failure_reason, school_code, created_at 
       FROM login_history 
       WHERE user_id = $1 OR (email = $2 AND email IS NOT NULL AND email != '') OR (phone = $3 AND phone IS NOT NULL AND phone != '')
       ORDER BY id DESC LIMIT 20`,
      [userId, user.email || '', user.phone || '']
    ).catch(() => ({ rows: [] }));

    const formattedHistory = (lhRes.rows || []).map(r => ({
      id: r.id,
      ip_address: (r.ip_address === '::1' || r.ip_address === '127.0.0.1') ? '127.0.0.1 (Local)' : (r.ip_address || '127.0.0.1'),
      device_name: parseDeviceFromUserAgent(r.user_agent),
      success: Boolean(r.success === 1 || r.success === '1' || r.success === true),
      failure_reason: r.failure_reason,
      school_code: r.school_code || 'GLOBAL',
      created_at: r.created_at
    }));

    return res.json({
      status: 'success',
      two_factor_enabled: Boolean(user.two_factor_enabled === 1 || user.two_factor_enabled === '1' || user.two_factor_enabled === true),
      login_history: formattedHistory
    });
  } catch (err) {
    console.error('[API User Security Error]:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

router.post('/user/2fa/toggle', async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ status: 'error', message: 'Authentication required.' });
    }

    const uRes = await query('SELECT id, two_factor_enabled, two_factor_secret FROM users WHERE id = $1', [userId]);
    const user = uRes.rows[0];
    if (!user) {
      return res.status(404).json({ status: 'error', message: 'User not found.' });
    }

    const currentlyEnabled = Boolean(user.two_factor_enabled === 1 || user.two_factor_enabled === '1' || user.two_factor_enabled === true);
    const nextState = currentlyEnabled ? 0 : 1;

    let secret = user.two_factor_secret;
    if (nextState === 1 && !secret) {
      secret = Math.random().toString(36).slice(2, 10).toUpperCase() + '-' + Math.random().toString(36).slice(2, 10).toUpperCase();
    }

    await query('UPDATE users SET two_factor_enabled = $1, two_factor_secret = $2 WHERE id = $3', [nextState, secret, userId]);
    
    if (req.session) {
      req.session.two_factor_enabled = nextState;
    }

    if (logActivity) {
      logActivity(req, {
        userId,
        action: nextState === 1 ? 'ENABLE_2FA' : 'DISABLE_2FA',
        module: 'security',
        details: { state: nextState === 1 ? 'enabled' : 'disabled' }
      }).catch(() => {});
    }

    return res.json({
      status: 'success',
      two_factor_enabled: nextState === 1,
      message: nextState === 1 ? 'Two-Factor Authentication (2FA) is now enabled.' : 'Two-Factor Authentication (2FA) has been disabled.'
    });
  } catch (err) {
    console.error('[API 2FA Toggle Error]:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

// User Self-Service Password Change API
router.post('/user/change-password', async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ status: 'error', message: 'Authentication required. Please log in.' });
    }

    const { current_password, new_password, confirm_password } = req.body;
    if (!current_password || !new_password) {
      return res.status(400).json({ status: 'error', message: 'Current password and new password are required.' });
    }

    if (confirm_password !== undefined && new_password !== confirm_password) {
      return res.status(400).json({ status: 'error', message: 'New password and confirm password do not match.' });
    }

    const userService = require('../services/userService');
    const result = await userService.changeUserPassword(userId, current_password, new_password);

    if (logActivity) {
      logActivity(req, {
        userId,
        action: 'CHANGE_PASSWORD',
        module: 'security',
        details: { success: true }
      }).catch(() => {});
    }

    return res.json({ status: 'success', message: result.message || 'Password changed successfully!' });
  } catch (err) {
    console.error('[API Change Password Error]:', err);
    return res.status(400).json({ status: 'error', message: err.message || 'Failed to update password.' });
  }
});

router.get('/user/login-history', async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ status: 'error', message: 'Authentication required.' });
    }

    const lhRes = await query(
      `SELECT id, ip_address, user_agent, success, failure_reason, school_code, created_at 
       FROM login_history 
       WHERE user_id = $1 
       ORDER BY id DESC LIMIT 20`,
      [userId]
    ).catch(() => ({ rows: [] }));

    return res.json({
      status: 'success',
      history: lhRes.rows || []
    });
  } catch (err) {
    console.error('[API Login History Error]:', err);
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── Advertisements & E-Library Highlights Delivery API ──
async function getAdvertisementsHandler(req, res) {
  try {
    const section = req.query.section || 'all';
    const schoolCode = req.session && req.session.school_code ? req.session.school_code : null;

    let queryText = `
      SELECT * FROM advertisements 
      WHERE (status = 'active' OR status = 'ACTIVE' OR status IS NULL) 
        AND (is_active = 1 OR is_active IS NULL)
    `;
    const params = [];

    if (section && section !== 'all') {
      params.push(section);
      queryText += ` AND (target_section = 'all' OR target_section = $${params.length})`;
    }

    if (schoolCode && schoolCode !== 'GLOBAL') {
      params.push(schoolCode);
      queryText += ` AND (target_type = 'ALL_SCHOOLS' OR school_code = 'GLOBAL' OR school_code IS NULL OR school_code = $${params.length})`;
    }

    queryText += ` ORDER BY display_order ASC, priority DESC, id DESC LIMIT 20`;

    const result = await query(queryText, params);
    const advertisements = result.rows || [];

    // Increment impressions in background
    if (advertisements.length > 0) {
      const ids = advertisements.map(a => a.id).filter(id => typeof id === 'number' && id > 0);
      if (ids.length > 0) {
        query(`UPDATE advertisements SET impressions = impressions + 1 WHERE id IN (${ids.join(',')})`).catch(() => {});
      }
    }

    res.json({
      status: 'success',
      success: true,
      count: advertisements.length,
      advertisements
    });
  } catch (err) {
    console.error('Error fetching advertisements:', err);
    res.status(500).json({ status: 'error', success: false, message: 'Failed to fetch advertisements', advertisements: [] });
  }
}

async function postAdvertisementClickHandler(req, res) {
  try {
    const adId = parseInt(req.params.id, 10);
    if (adId) {
      await query(`UPDATE advertisements SET clicks = clicks + 1 WHERE id = $1`, [adId]);
    }
    res.json({ status: 'success', success: true });
  } catch (err) {
    res.status(500).json({ status: 'error', success: false });
  }
}

router.get('/elibrary/advertisements', getAdvertisementsHandler);
router.get('/ads', getAdvertisementsHandler);
router.post('/elibrary/advertisements/:id/click', postAdvertisementClickHandler);
router.post('/ads/:id/click', postAdvertisementClickHandler);

module.exports = router;
