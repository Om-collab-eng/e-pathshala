const db = require('../db');
const path = require('path');
const fs = require('fs');
const pushService = require('./pushNotificationService');
const { emitLiveNotification } = require('./liveSocket');
const notificationEngine = require('./notificationEngine');

let admin = null;
try {
  admin = require('firebase-admin');
  const serviceAccountPath = path.join(__dirname, '../firebase-key.json');
  if (fs.existsSync(serviceAccountPath)) {
    const serviceAccount = require(serviceAccountPath);
    if (admin && admin.apps && admin.apps.length === 0) {
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
      });
      console.log('✅ Firebase Admin SDK initialized for Push Notifications.');
    }
  }
} catch (e) {
  // Ignored
}

/**
 * Send push notification to all devices registered to a specific user (FCM legacy)
 */
async function sendNotificationToUser(userId, { title, body, data = {} }) {
  try {
    const result = await db.query(
      'SELECT fcm_token, device_type FROM user_devices WHERE user_id = $1',
      [userId]
    ).catch(() => ({ rows: [] }));
    const rows = result.rows || [];

    if (rows.length === 0) {
      return { success: true, count: 0 };
    }

    const tokens = rows.map(r => r.fcm_token).filter(Boolean);
    if (tokens.length === 0) {
      return { success: true, count: 0 };
    }

    if (admin && admin.apps && admin.apps.length > 0) {
      const payload = {
        tokens: tokens,
        notification: { title, body },
        data: { click_action: 'FLUTTER_NOTIFICATION_CLICK', ...data }
      };
      const response = await admin.messaging().sendMulticast(payload);
      return { success: true, response };
    } else {
      return { success: true, simulated: true, count: tokens.length };
    }
  } catch (err) {
    console.error('Error sending legacy FCM push notification:', err);
    return { success: false, error: err.message };
  }
}

/**
 * Universal Multi-Device Notification Dispatcher
 * Bridges to notificationEngine for strict RBAC, deduplication, preferences, and multi-channel delivery.
 */
async function notifyUser({ io, userId, schoolCode = 'GLOBAL', title, message, type = 'info', url = '/student', data = {}, category = 'general', priority = 'NORMAL', idempotencyKey = null }) {
  return notificationEngine.dispatchNotification({
    scope: 'PERSONAL',
    targetUserId: userId,
    schoolCode,
    title: title || 'Librika Notification',
    message: message || '',
    type,
    category,
    priority,
    actionUrl: url,
    idempotencyKey,
    io,
    data
  });
}

/**
 * Broadcast notification to all students/staff in a specific school (Strict Tenant Isolation)
 */
async function notifySchool({ io, schoolCode, title, message, type = 'info', url = '/student', data = {}, targetRoles = 'all', priority = 'NORMAL' }) {
  if (!schoolCode || schoolCode === 'GLOBAL') {
    console.warn('[NOTIFY] notifySchool called without valid schoolCode. Defaulting to GLOBAL tenant check.');
  }
  return notificationEngine.dispatchNotification({
    scope: 'SCHOOL',
    schoolCode: schoolCode || 'GLOBAL',
    targetRoles,
    title: title || 'Librika Announcement',
    message: message || '',
    type,
    category: 'announcements',
    priority,
    actionUrl: url,
    io,
    data
  });
}

/**
 * Broadcast notification to all users matching a role
 */
async function notifyRole({ io, role, schoolCode = null, title, message, type = 'info', url = '/student', data = {}, priority = 'NORMAL' }) {
  const scope = schoolCode && schoolCode !== 'GLOBAL' ? 'SCHOOL' : 'PLATFORM';
  return notificationEngine.dispatchNotification({
    scope,
    schoolCode,
    targetRoles: [role],
    senderRole: 'superadmin',
    title: title || 'Librika Announcement',
    message: message || '',
    type,
    category: 'announcements',
    priority,
    actionUrl: url,
    io,
    data
  });
}

/**
 * Broadcast notification to all users on the platform (Super Admin only)
 */
async function notifyAll({ io, title, message, type = 'info', url = '/student', data = {}, priority = 'HIGH' }) {
  return notificationEngine.dispatchNotification({
    scope: 'PLATFORM',
    senderRole: 'superadmin',
    title: title || 'Librika Platform Announcement',
    message: message || '',
    type,
    category: 'announcements',
    priority,
    actionUrl: url,
    io,
    data
  });
}

async function registerDeviceToken(userId, fcmToken, deviceType = 'web') {
  try {
    await db.query(
      `INSERT INTO user_devices (user_id, fcm_token, device_type, last_active)
       VALUES ($1, $2, $3, CURRENT_TIMESTAMP)`,
      [userId, fcmToken, deviceType]
    );
    return { success: true };
  } catch (err) {
    console.error('Error registering device token:', err);
    throw err;
  }
}

async function unregisterDeviceToken(fcmToken) {
  try {
    await db.query('DELETE FROM user_devices WHERE fcm_token = $1', [fcmToken]);
    return { success: true };
  } catch (err) {
    console.error('Error unregistering device token:', err);
    throw err;
  }
}

module.exports = {
  notifyUser,
  notifySchool,
  notifyRole,
  notifyAll,
  sendNotificationToUser,
  registerDeviceToken,
  unregisterDeviceToken,
  // Re-export full engine capabilities
  ...notificationEngine
};
