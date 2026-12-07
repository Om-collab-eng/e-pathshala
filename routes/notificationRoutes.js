/**
 * Librika Notification API Routes V2
 * Handles cross-device push subscriptions, preferences, real-time polling,
 * inbox management, and school-wide announcement publishing with strict RBAC isolation.
 */

const express = require('express');
const router = express.Router();
const db = require('../db');
const pushService = require('../services/pushNotificationService');
const notifService = require('../services/notificationService');

// Helper to get session user
function getAuthUser(req) {
  const session = req.session || {};
  const userId = session.user_id || session.id || 0;
  const schoolCode = session.school_code || 'GLOBAL';
  const role = session.role || 'student';
  const name = session.name || 'User';
  return { userId, schoolCode, role, name };
}

// ── 1. VAPID Public Key ───────────────────────────────────────────────────────
router.get('/vapid-public-key', (req, res) => {
  res.json({
    status: 'success',
    publicKey: pushService.getVapidPublicKey()
  });
});

// ── 2. Register Web Push Subscription ─────────────────────────────────────────
router.post('/push-subscribe', async (req, res) => {
  try {
    const { userId, schoolCode } = getAuthUser(req);
    const { subscription, deviceType, userAgent, deviceSessionId } = req.body;

    if (!subscription || !subscription.endpoint || !subscription.keys) {
      return res.status(400).json({ status: 'error', message: 'Invalid subscription object.' });
    }

    const result = await pushService.subscribeDevice({
      userId,
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
      deviceType: deviceType || 'browser',
      userAgent: userAgent || req.headers['user-agent'] || '',
      deviceSessionId: deviceSessionId || null
    });

    // Ensure default notification preferences exist for this user
    if (userId > 0) {
      if (db.mysqlPool) {
        await db.query(`
          INSERT INTO notification_preferences (user_id, school_code, push_enabled, in_app_enabled)
          VALUES ($1, $2, 1, 1)
          ON DUPLICATE KEY UPDATE updated_at = CURRENT_TIMESTAMP
        `, [userId, schoolCode]).catch(() => {});
      } else {
        await db.query(`
          INSERT OR IGNORE INTO notification_preferences (user_id, school_code, push_enabled, in_app_enabled)
          VALUES ($1, $2, 1, 1)
        `, [userId, schoolCode]).catch(() => {});
      }
    }

    res.json({
      status: 'success',
      message: 'Device push notification registered successfully.',
      action: result.action
    });
  } catch (err) {
    console.error('Error in /push-subscribe:', err);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── 2b. Native Device Token (Capacitor FCM / APNs) ───────────────────────────
router.post('/native-token', async (req, res) => {
  try {
    const { userId } = getAuthUser(req);
    const { fcmToken, deviceType = 'android_app' } = req.body;

    if (!userId) {
      return res.status(401).json({ status: 'error', message: 'Authentication required' });
    }
    if (!fcmToken) {
      return res.status(400).json({ status: 'error', message: 'FCM device token is required' });
    }

    await notifService.registerDeviceToken(userId, fcmToken, deviceType);
    res.json({ status: 'success', message: 'Native mobile device token registered.' });
  } catch (err) {
    console.error('Error in /native-token:', err);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── 2c. Register active device session for live target routing ─────────────────
router.post('/register-session', (req, res) => {
  const { userId, role } = getAuthUser(req);
  const { deviceSessionId, deviceType, userAgent } = req.body;
  if (!deviceSessionId) {
    return res.status(400).json({ status: 'error', message: 'deviceSessionId is required' });
  }
  try {
    const deviceEngine = require('../services/deviceNotificationEngine');
    deviceEngine.registerSession({
      socketId: `http_${deviceSessionId}`,
      userId,
      role,
      deviceSessionId,
      deviceType: deviceType || 'laptop',
      userAgent: userAgent || req.headers['user-agent'] || ''
    });
    res.json({ status: 'success', message: 'Session registered', deviceSessionId, role });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── 3. Unsubscribe device endpoint ────────────────────────────────────────────
router.post('/push-unsubscribe', async (req, res) => {
  try {
    const { endpoint } = req.body;
    if (endpoint) {
      await pushService.unsubscribeDevice(endpoint);
    }
    res.json({ status: 'success', message: 'Device unsubscribed.' });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── 4. Test Notification Trigger ──────────────────────────────────────────────
router.post('/test', async (req, res) => {
  try {
    const { userId, schoolCode, name } = getAuthUser(req);
    if (!userId) {
      return res.status(401).json({ status: 'error', message: 'Please log in to test notifications.' });
    }

    const io = req.app.get('io');
    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

    await notifService.notifyUser({
      io,
      userId,
      schoolCode,
      title: '🔔 Librika Alert',
      message: `Hello ${name}! Cross-device notification received at ${timestamp}.`,
      type: 'test',
      category: 'general',
      priority: 'NORMAL',
      url: '/student',
      data: { test: true, timestamp }
    });

    res.json({
      status: 'success',
      message: 'Test notification triggered across your phone, laptop, and connected devices!'
    });
  } catch (err) {
    console.error('Error in /test notification:', err);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── 5. User Notification Inbox List & Filtering (Strictly Isolated) ───────────
router.get('/', async (req, res) => {
  try {
    const { userId, schoolCode } = getAuthUser(req);
    if (!userId) {
      return res.status(401).json({ status: 'error', message: 'Unauthorized' });
    }

    const filter = (req.query.filter || 'all').toLowerCase();
    const limit = Math.min(parseInt(req.query.limit || '30', 10), 100);
    const offset = Math.max(parseInt(req.query.offset || '0', 10), 0);

    let filterSql = '';
    const params = [userId, schoolCode];

    if (filter === 'unread') {
      filterSql = ' AND (is_read = 0 OR is_read = false OR is_read IS NULL)';
    } else if (filter === 'books') {
      filterSql = ` AND (category = 'books' OR type LIKE 'book%' OR type = 'reservation_available' OR type = 'fine')`;
    } else if (filter === 'academic') {
      filterSql = ` AND (category = 'academic' OR category = 'quizzes' OR category = 'live_class' OR type LIKE 'quiz%' OR type LIKE 'live%' OR type LIKE 'assignment%')`;
    } else if (filter === 'announcements') {
      filterSql = ` AND (category = 'announcements' OR type LIKE 'announcement%' OR type LIKE 'platform%')`;
    }

    // Strict Recipient Isolation: user_id = $1 AND (school_code = $2 OR school_code = 'GLOBAL') AND dismissed = 0
    let listRes = { rows: [] };
    let unreadCount = 0;
    try {
      listRes = await db.query(
        `SELECT * FROM notifications 
         WHERE user_id = $1 
           AND (school_code = $2 OR school_code = 'GLOBAL')
           AND (dismissed IS NULL OR dismissed = 0)
           ${filterSql}
         ORDER BY id DESC LIMIT ${limit} OFFSET ${offset}`,
        params
      );
      const unreadRes = await db.query(
        `SELECT COUNT(*) as c FROM notifications 
         WHERE user_id = $1 
           AND (school_code = $2 OR school_code = 'GLOBAL')
           AND (dismissed IS NULL OR dismissed = 0)
           AND (is_read = 0 OR is_read = false OR is_read IS NULL)`,
        [userId, schoolCode]
      );
      unreadCount = parseInt(unreadRes.rows[0]?.c, 10) || 0;
    } catch (inboxErr) {
      listRes = await db.query(
        `SELECT * FROM notifications 
         WHERE user_id = $1 
         ORDER BY id DESC LIMIT ${limit} OFFSET ${offset}`,
        [userId]
      ).catch(() => ({ rows: [] }));
    }

    res.json({
      status: 'success',
      unreadCount,
      notifications: listRes.rows || [],
      filter,
      limit,
      offset
    });
  } catch (err) {
    console.error('Error fetching notifications inbox:', err);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── 6. Lightweight Polling Endpoint (Strictly Isolated) ──────────────────────
router.get('/poll', async (req, res) => {
  try {
    const { userId, schoolCode } = getAuthUser(req);
    if (!userId) {
      return res.json({ status: 'success', unreadCount: 0, newNotifications: [], maxId: 0 });
    }

    const sinceId = parseInt(req.query.since_id || '0', 10);

    // Unread count strictly for this user
    let unreadCount = 0;
    try {
      const countRes = await db.query(
        `SELECT COUNT(*) as c FROM notifications 
         WHERE user_id = $1 
           AND (school_code = $2 OR school_code = 'GLOBAL')
           AND (dismissed IS NULL OR dismissed = 0)
           AND (is_read = 0 OR is_read = false OR is_read IS NULL)`,
        [userId, schoolCode]
      );
      unreadCount = parseInt(countRes.rows[0]?.c, 10) || 0;
    } catch (e1) {
      try {
        const fallbackCount = await db.query(
          `SELECT COUNT(*) as c FROM notifications 
           WHERE user_id = $1 
             AND (school_code = $2 OR school_code = 'GLOBAL')`,
          [userId, schoolCode]
        );
        unreadCount = parseInt(fallbackCount.rows[0]?.c, 10) || 0;
      } catch (e2) {
        unreadCount = 0;
      }
    }

    let newNotifs = [];
    try {
      if (sinceId > 0) {
        const newRes = await db.query(
          `SELECT id, title, message, type, priority, category, action_url, is_read, created_at 
           FROM notifications 
           WHERE user_id = $1 
             AND (school_code = $2 OR school_code = 'GLOBAL')
             AND (dismissed IS NULL OR dismissed = 0)
             AND id > $3 
           ORDER BY id ASC LIMIT 5`,
          [userId, schoolCode, sinceId]
        );
        newNotifs = newRes.rows || [];
      } else {
        const initRes = await db.query(
          `SELECT id, title, message, type, priority, category, action_url, is_read, created_at 
           FROM notifications 
           WHERE user_id = $1 
             AND (school_code = $2 OR school_code = 'GLOBAL')
             AND (dismissed IS NULL OR dismissed = 0)
           ORDER BY id DESC LIMIT 5`,
          [userId, schoolCode]
        );
        newNotifs = initRes.rows || [];
      }
    } catch (errQ) {
      try {
        const simpleRes = await db.query(
          sinceId > 0
            ? `SELECT id, message, type, is_read, created_at FROM notifications WHERE user_id = $1 AND id > $2 ORDER BY id ASC LIMIT 5`
            : `SELECT id, message, type, is_read, created_at FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 5`,
          sinceId > 0 ? [userId, sinceId] : [userId]
        );
        newNotifs = (simpleRes.rows || []).map(r => ({
          ...r,
          title: r.title || 'Notification',
          priority: 'NORMAL',
          category: 'general',
          action_url: '/student'
        }));
      } catch (errQ2) {
        newNotifs = [];
      }
    }

    const maxRes = await db.query(
      `SELECT MAX(id) as m FROM notifications WHERE user_id = $1`,
      [userId]
    ).catch(() => ({ rows: [{ m: 0 }] }));
    const maxId = parseInt(maxRes.rows[0]?.m, 10) || 0;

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

// ── 7. Mark Single Notification Read (User Isolated) ─────────────────────────
router.post('/:id/read', async (req, res) => {
  try {
    const { userId } = getAuthUser(req);
    const notifId = parseInt(req.params.id, 10);

    if (!userId || !notifId) {
      return res.status(400).json({ status: 'error', message: 'Invalid request' });
    }

    await db.query(
      'UPDATE notifications SET is_read = 1 WHERE id = $1 AND user_id = $2',
      [notifId, userId]
    );

    res.json({ status: 'success', message: 'Notification marked as read.' });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── 8. Mark All Notifications Read (Strictly for Current User) ────────────────
router.post('/read-all', async (req, res) => {
  try {
    const { userId, schoolCode } = getAuthUser(req);
    if (!userId) {
      return res.status(401).json({ status: 'error', message: 'Unauthorized' });
    }

    // ONLY mark read for this specific user in this school
    await db.query(
      `UPDATE notifications SET is_read = 1 
       WHERE user_id = $1 AND (school_code = $2 OR school_code = 'GLOBAL')`,
      [userId, schoolCode]
    );

    res.json({ status: 'success', message: 'All your notifications have been marked as read.' });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── 9. Dismiss / Delete Single Notification ───────────────────────────────────
router.delete('/:id', async (req, res) => {
  try {
    const { userId } = getAuthUser(req);
    const notifId = parseInt(req.params.id, 10);

    if (!userId || !notifId) {
      return res.status(400).json({ status: 'error', message: 'Invalid request' });
    }

    // Soft dismiss for user
    await db.query(
      'UPDATE notifications SET dismissed = 1 WHERE id = $1 AND user_id = $2',
      [notifId, userId]
    );

    res.json({ status: 'success', message: 'Notification dismissed.' });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── 10. Get User Notification Preferences ─────────────────────────────────────
router.get('/preferences', async (req, res) => {
  try {
    const { userId, schoolCode } = getAuthUser(req);
    if (!userId) {
      return res.status(401).json({ status: 'error', message: 'Unauthorized' });
    }

    let prefs = null;
    try {
      const prefRes = await db.query(
        'SELECT * FROM notification_preferences WHERE user_id = $1 LIMIT 1',
        [userId]
      );
      if (prefRes.rows && prefRes.rows.length > 0) {
        prefs = prefRes.rows[0];
      }
    } catch (e) {
      prefs = null;
    }

    if (!prefs) {
      // Default preferences
      prefs = {
        user_id: userId,
        school_code: schoolCode,
        push_enabled: 1,
        in_app_enabled: 1,
        email_enabled: 0,
        quiet_hours_enabled: 0,
        quiet_hours_start: '22:00',
        quiet_hours_end: '07:00',
        category_books: 1,
        category_academic: 1,
        category_announcements: 1,
        category_live_class: 1,
        category_quizzes: 1,
        category_promotional: 0
      };
    }

    // Also get list of user's registered devices
    const devicesRes = await db.query(
      'SELECT id, device_type, user_agent, updated_at FROM push_subscriptions WHERE user_id = $1 ORDER BY updated_at DESC',
      [userId]
    ).catch(() => ({ rows: [] }));

    res.json({
      status: 'success',
      preferences: prefs,
      registeredDevices: devicesRes.rows || []
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── 11. Update User Notification Preferences ─────────────────────────────────
router.post('/preferences', async (req, res) => {
  try {
    const { userId, schoolCode } = getAuthUser(req);
    if (!userId) {
      return res.status(401).json({ status: 'error', message: 'Unauthorized' });
    }

    const {
      push_enabled = 1,
      in_app_enabled = 1,
      email_enabled = 0,
      quiet_hours_enabled = 0,
      quiet_hours_start = '22:00',
      quiet_hours_end = '07:00',
      category_books = 1,
      category_academic = 1,
      category_announcements = 1,
      category_live_class = 1,
      category_quizzes = 1,
      category_promotional = 0
    } = req.body;

    const existing = await db.query(
      'SELECT id FROM notification_preferences WHERE user_id = $1 LIMIT 1',
      [userId]
    );

    if (existing.rows && existing.rows.length > 0) {
      await db.query(`
        UPDATE notification_preferences
        SET push_enabled = $1, in_app_enabled = $2, email_enabled = $3,
            quiet_hours_enabled = $4, quiet_hours_start = $5, quiet_hours_end = $6,
            category_books = $7, category_academic = $8, category_announcements = $9,
            category_live_class = $10, category_quizzes = $11, category_promotional = $12,
            updated_at = CURRENT_TIMESTAMP
        WHERE user_id = $13
      `, [
        push_enabled ? 1 : 0,
        in_app_enabled ? 1 : 0,
        email_enabled ? 1 : 0,
        quiet_hours_enabled ? 1 : 0,
        quiet_hours_start,
        quiet_hours_end,
        category_books ? 1 : 0,
        category_academic ? 1 : 0,
        category_announcements ? 1 : 0,
        category_live_class ? 1 : 0,
        category_quizzes ? 1 : 0,
        category_promotional ? 1 : 0,
        userId
      ]);
    } else {
      await db.query(`
        INSERT INTO notification_preferences (
          user_id, school_code, push_enabled, in_app_enabled, email_enabled,
          quiet_hours_enabled, quiet_hours_start, quiet_hours_end,
          category_books, category_academic, category_announcements,
          category_live_class, category_quizzes, category_promotional,
          created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8,
          $9, $10, $11,
          $12, $13, $14,
          CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
        )
      `, [
        userId,
        schoolCode,
        push_enabled ? 1 : 0,
        in_app_enabled ? 1 : 0,
        email_enabled ? 1 : 0,
        quiet_hours_enabled ? 1 : 0,
        quiet_hours_start,
        quiet_hours_end,
        category_books ? 1 : 0,
        category_academic ? 1 : 0,
        category_announcements ? 1 : 0,
        category_live_class ? 1 : 0,
        category_quizzes ? 1 : 0,
        category_promotional ? 1 : 0
      ]);
    }

    res.json({ status: 'success', message: 'Notification preferences updated successfully.' });
  } catch (err) {
    console.error('Error updating preferences:', err);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── 12. School Admin Announcement Desk (Strict Tenant Boundary) ───────────────
router.post('/announcements', async (req, res) => {
  try {
    const { userId, schoolCode, role } = getAuthUser(req);

    // Only school admins, librarians, or superadmins can compose announcements
    if (role !== 'admin' && role !== 'librarian' && role !== 'superadmin') {
      return res.status(403).json({ status: 'error', message: 'Only authorized administrators can publish announcements.' });
    }

    const {
      title,
      message,
      audience = 'all', // 'all', 'students', 'teachers', 'librarians', 'parents', 'class'
      targetClass = null,
      targetSection = null,
      priority = 'NORMAL',
      actionUrl = '/student',
      isPlatform = false
    } = req.body;

    if (!message || !message.trim()) {
      return res.status(400).json({ status: 'error', message: 'Announcement message is required.' });
    }

    // Tenant check: Standard school admins CANNOT publish platform-wide
    if (isPlatform && role !== 'superadmin') {
      return res.status(403).json({ status: 'error', message: 'Only Super Administrators can publish platform-wide announcements.' });
    }

    const io = req.app.get('io');
    let scope = 'SCHOOL';
    let targetRoles = 'all';

    if (isPlatform && role === 'superadmin') {
      scope = 'PLATFORM';
    } else if (audience === 'class' && targetClass) {
      scope = 'CLASS';
    } else if (audience !== 'all') {
      targetRoles = [audience];
    }

    const result = await notifService.dispatchNotification({
      scope,
      senderId: userId,
      senderRole: role,
      schoolCode: isPlatform ? 'GLOBAL' : schoolCode,
      targetClass,
      targetSection,
      targetRoles,
      title: title || '📢 School Announcement',
      message: message.trim(),
      type: 'announcement',
      category: 'announcements',
      priority: priority.toUpperCase(),
      actionUrl: actionUrl || '/student',
      io
    });

    res.json({
      status: 'success',
      message: `Announcement published successfully to ${result.recipientsCount} recipient(s).`,
      recipientsCount: result.recipientsCount
    });
  } catch (err) {
    console.error('Error in /announcements:', err);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── 13. Delivery Statistics & Monitoring ──────────────────────────────────────
router.get('/stats', async (req, res) => {
  try {
    const { schoolCode, role } = getAuthUser(req);
    if (role !== 'admin' && role !== 'librarian' && role !== 'superadmin') {
      return res.status(403).json({ status: 'error', message: 'Unauthorized' });
    }

    const isSuper = role === 'superadmin';
    const whereClause = isSuper ? 'WHERE 1=1' : `WHERE school_code = '${schoolCode}'`;

    const totalNotifs = await db.query(`SELECT COUNT(*) as c FROM notifications ${whereClause}`);
    const unreadNotifs = await db.query(`SELECT COUNT(*) as c FROM notifications ${whereClause} AND (is_read = 0 OR is_read IS NULL)`);
    const activeSubs = await db.query(`SELECT COUNT(*) as c FROM push_subscriptions`);
    const categoryCounts = await db.query(`SELECT category, COUNT(*) as c FROM notifications ${whereClause} GROUP BY category`);

    res.json({
      status: 'success',
      totalNotifications: parseInt(totalNotifs.rows[0].c, 10) || 0,
      unreadNotifications: parseInt(unreadNotifs.rows[0].c, 10) || 0,
      registeredPushEndpoints: parseInt(activeSubs.rows[0].c, 10) || 0,
      categories: categoryCounts.rows || []
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

module.exports = router;
