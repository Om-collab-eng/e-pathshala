const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { getRoleDashboard } = require('../middleware/roleHome');

// /home — single front door that always routes to the correct dashboard
// based on the current session role. Used by every Home button in every
// view. If the user isn't logged in, fall through to /login.
router.get('/home', async (req, res) => {
  if (req.session && req.session.user_id) {
    if (!req.session.impersonating_from) {
      try {
        const db = require('../db');
        const uRes = await db.query('SELECT role FROM users WHERE id = $1', [req.session.user_id]);
        if (uRes && uRes.rows && uRes.rows[0]) req.session.role = uRes.rows[0].role;
      } catch (e) {}
    }
    // If the session is currently impersonating a non-super_admin user,
    // honor the impersonated role for the Home button.
    const effectiveRole = req.session.impersonating_from
      ? req.session.impersonated_role
      : req.session.role;
    return res.redirect(getRoleDashboard(effectiveRole));
  }
  res.redirect('/login');
});

// Login routes
router.get('/login', authController.getLogin);
router.post('/login', authController.postLogin);

// QR Code / ID Card Sign-In
router.post('/auth/qr-login', async (req, res) => {
  const wantsJson = req.xhr || (req.headers.accept && req.headers.accept.includes('application/json')) || req.is('application/json');
  const sendErr = (status, message) => {
    if (wantsJson) return res.status(status).json({ success: false, message });
    if (req.flash) req.flash('error', message);
    return res.redirect('/login');
  };

  try {
    const rawToken = (req.body && (req.body.qr_token || req.body.token || req.body.pass_token || req.body.badge_number || req.body.code)) || '';
    const trimmed = String(rawToken).trim();
    if (!trimmed) {
      return sendErr(400, 'Please scan your ID Card QR code or enter your Badge # / Pass Token.');
    }

    const { findUserByPassTokenOrBadge, ensurePassToken } = require('./idCardRoutes');
    const user = await findUserByPassTokenOrBadge(trimmed, { allowNumericId: false });
    if (!user) {
      return sendErr(401, 'Invalid or unrecognized ID Card QR / Badge token.');
    }

    const isBanned = user.is_banned === 1 || user.is_banned === '1' || user.is_banned === true || String(user.status || '').toLowerCase() === 'suspended';
    if (isBanned) {
      return sendErr(403, 'This account is suspended. Please contact your administrator.');
    }

    try {
      const { isMaintenanceModeActive, isUserAllowedDuringMaintenance, getMaintenanceMessage } = require('../middleware/maintenanceMiddleware');
      if (await isMaintenanceModeActive()) {
        if (!isUserAllowedDuringMaintenance(user)) {
          const maintMsg = await getMaintenanceMessage();
          return sendErr(403, maintMsg || 'Librika is currently undergoing maintenance.');
        }
      }
    } catch (mErr) {}

    // Ensure digital_pass_token is persisted for this user
    await ensurePassToken(user).catch(() => {});

    const roleStr = String(user.role || 'student').toLowerCase().trim();
    const isSuper = roleStr.includes('super');
    const finalRole = isSuper ? 'super_admin' : (user.role || 'student');

    if (req.session && typeof req.session.regenerate === 'function') {
      await new Promise((resolve) => {
        req.session.regenerate(() => resolve());
      });
    }

    req.session.user_id = user.id;
    req.session.username = user.phone || user.email || user.username || user.name;
    req.session.name = user.name;
    req.session.user_name = user.name;
    req.session.role = finalRole;
    req.session.school_code = user.school_code || null;
    req.session.demo_mode = false;

    if (user.school_code) {
      try {
        const db = require('../db');
        const schoolRes = await db.query('SELECT name FROM schools WHERE school_code = $1', [user.school_code]);
        if (schoolRes && schoolRes.rows && schoolRes.rows[0] && schoolRes.rows[0].name) {
          req.session.school_name = schoolRes.rows[0].name;
        }
      } catch (e) {}
    }

    const redirectUrl = getRoleDashboard(finalRole);
    await new Promise((resolve) => {
      req.session.save((err) => {
        if (err) console.error('[QR-LOGIN] Session save error:', err);
        resolve();
      });
    });

    if (wantsJson) {
      return res.json({
        success: true,
        redirect: redirectUrl,
        user: { id: user.id, name: user.name, role: finalRole }
      });
    }
    return res.redirect(redirectUrl);
  } catch (err) {
    console.error('[QR-LOGIN] Error:', err);
    return sendErr(500, 'QR Sign-In failed. Please try again.');
  }
});

// 2FA Verification & Prompt-Based Realtime Approval routes
router.get('/login/2fa', authController.getLogin2fa);
router.post('/login/2fa', authController.postLogin2fa);
router.get('/api/2fa/check/:token', authController.getLogin2faCheck);
router.get('/api/2fa/pending-prompts', authController.getPending2faPrompts);
router.post('/api/2fa/respond', authController.postRespond2fa);

// Password recovery routes
router.get('/forgot-password', authController.getForgotPassword);
router.post('/forgot-password', authController.postForgotPassword);
router.get('/reset-password', authController.getResetPassword);
router.post('/reset-password', authController.postResetPassword);

// Demo sandbox instant access routes
router.get('/demo', authController.getDemoPage);
router.get('/demo-login/:role', authController.demoLogin);
router.get('/demo-login', authController.demoLogin);

// Logout route
router.get('/logout', authController.getLogout);

// Registration routes (placeholder)
router.get('/register', authController.getRegister);
router.post('/register', authController.postRegister);

module.exports = router;