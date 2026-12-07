const jwt = require('jsonwebtoken');
const { query } = require('../db');
const { checkAndResolveUserBan, ensureBanColumns } = require('../services/banHelper');

const isProduction = process.env.NODE_ENV === 'production';
let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  if (isProduction) {
    console.error('FATAL SECURITY ERROR: JWT_SECRET must be explicitly set to a custom strong secret in production mode!');
    process.exit(1);
  } else {
    JWT_SECRET = 'librika_dev_fallback_jwt_secret_do_not_use_in_prod';
  }
}

// Middleware to check if the user is authenticated (via session or JWT token)
const authMiddleware = async (req, res, next) => {
  // 1. Check Session Auth
  if (req.session && req.session.user_id) {
    try {
      await ensureBanColumns();
      const uRes = await query(
        'SELECT id, is_banned, status, ban_expires_at, ban_reason FROM users WHERE id = $1 LIMIT 1',
        [req.session.user_id]
      );
      if (uRes && uRes.rows && uRes.rows.length > 0) {
        const banStatus = await checkAndResolveUserBan(uRes.rows[0]);
        if (banStatus.isBanned) {
          if (req.session.destroy) req.session.destroy(() => {});
          if (req.path.startsWith('/api/') || req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
            return res.status(403).json({ success: false, message: banStatus.message });
          }
          return res.redirect('/login?error=account_suspended');
        }
      }
    } catch (e) {}
    req.userId = req.session.user_id;
    return next();
  }

  // 2. Check Bearer Token (JWT for Mobile APK / REST API)
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      const decoded = jwt.verify(token, JWT_SECRET);

      // Enforce active status & ban check on Bearer tokens (AUDIT-VULN-05 Fix)
      try {
        await ensureBanColumns();
        const uRes = await query(
          'SELECT id, is_banned, status, ban_expires_at, ban_reason FROM users WHERE id = $1 LIMIT 1',
          [decoded.user_id]
        );
        if (uRes && uRes.rows && uRes.rows.length > 0) {
          const banStatus = await checkAndResolveUserBan(uRes.rows[0]);
          if (banStatus.isBanned) {
            return res.status(403).json({ success: false, message: banStatus.message });
          }
        } else {
          return res.status(401).json({ success: false, message: 'User account not found.' });
        }
      } catch (dbErr) {
        // Fallback gracefully if database transiently unavailable
      }

      req.userId = decoded.user_id;
      req.userRole = decoded.role;
      req.userSchool = decoded.school_code;
      // Synthesize session-like object for compatibility
      if (!req.session) req.session = {};
      req.session.user_id = decoded.user_id;
      req.session.role = decoded.role;
      req.session.school_code = decoded.school_code;
      return next();
    } catch (err) {
      if (req.path.startsWith('/api/')) {
        return res.status(401).json({ success: false, message: 'Invalid or expired token' });
      }
    }
  }

  // 3. Handle Unauthorized access
  if (req.path.startsWith('/api/')) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }

  // Standard web redirect to login
  if (req.flash) req.flash('error_msg', 'Please log in to access this page');
  res.redirect('/login');
};

module.exports = authMiddleware;