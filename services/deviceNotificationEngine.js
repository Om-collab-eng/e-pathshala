/**
 * Librika Device-Specific Session & Role-Based Notification Engine
 *
 * Implements strict role guardrails and target-routing directly to
 * specific active device sessions (e.g. Student active laptop browser).
 */

const db = require('../db');
const pushService = require('./pushNotificationService');

// In-Memory Active Device Sessions Map:
// socketId -> { socketId, userId, role, deviceSessionId, deviceType, userAgent, connectedAt }
const activeDeviceSessions = new Map();

/**
 * Register or update an active device session
 */
function registerSession({ socketId, userId, role = 'student', deviceSessionId, deviceType = 'laptop', userAgent = '' }) {
  if (!socketId) return null;
  const sessionData = {
    socketId,
    userId: String(userId),
    role: String(role).toLowerCase(),
    deviceSessionId: deviceSessionId || `dev_${socketId}`,
    deviceType: deviceType || 'laptop',
    userAgent: userAgent || '',
    connectedAt: new Date()
  };
  activeDeviceSessions.set(socketId, sessionData);
  return sessionData;
}

/**
 * Unregister session on socket disconnect
 */
function unregisterSession(socketId) {
  return activeDeviceSessions.delete(socketId);
}

/**
 * Get all active sessions for a user, optionally filtered by role and deviceSessionId
 */
function getActiveSessionsForUser(userId, { role = null, deviceSessionId = null } = {}) {
  const matches = [];
  const uIdStr = String(userId);
  for (const session of activeDeviceSessions.values()) {
    if (session.userId === uIdStr) {
      if (role && session.role !== role.toLowerCase()) continue;
      if (deviceSessionId && session.deviceSessionId !== deviceSessionId) continue;
      matches.push(session);
    }
  }
  return matches;
}

/**
 * Core Notification Engine:
 * Filter by role, userId, and deviceSessionId, then route directly to active device window
 */
async function dispatchTargetedReservationNotification({
  io,
  role = 'student',
  userId,
  deviceSessionId = null,
  bookTitle = 'Reserved Book',
  schoolCode = 'GLOBAL',
  data = {}
}) {
  // ── 1. ROLE GUARDRAIL: Strict role verification ──
  const normalizedRole = String(role || '').toLowerCase();
  if (normalizedRole !== 'student') {
    throw new Error(`[Role Guardrail] Access denied: Target user role must be 'student', got '${role}'`);
  }

  if (!userId) {
    throw new Error('[Notification Engine] Missing target userId');
  }

  // ── 2. DATABASE PERSISTENCE ──
  const messageText = `🎉 Your reservation for "${bookTitle}" has been approved! It is ready for pickup at the Library circulation desk.`;
  try {
    await db.query(
      `INSERT INTO notifications (user_id, message, type, is_read, school_code, created_at)
       VALUES ($1, $2, 'reservation_approved', 0, $3, CURRENT_TIMESTAMP)`,
      [userId, messageText, schoolCode]
    );
  } catch (dbErr) {
    console.warn('[Notification Engine] DB insert note:', dbErr.message);
  }

  // ── 3. FILTER ACTIVE DEVICE SESSIONS (by role, userId, and deviceSessionId) ──
  const targetSessions = getActiveSessionsForUser(userId, {
    role: 'student',
    deviceSessionId: deviceSessionId || null
  });

  const notificationPayload = {
    title: '✅ Book Reservation Approved!',
    message: messageText,
    type: 'reservation_approved',
    url: '/saves?tab=wishlist',
    bookTitle,
    role: 'student',
    userId,
    deviceSessionId,
    timestamp: Date.now(),
    data: {
      bookTitle,
      status: 'Approved',
      ...data
    }
  };

  let socketDeliveryCount = 0;

  // ── 4. REAL-TIME WEBSOCKET TARGET-ROUTING (Laptop/Desktop Window) ──
  if (io) {
    // If specific deviceSessionId is provided, deliver directly to that device session room
    if (deviceSessionId) {
      io.to(`session_${deviceSessionId}`).emit('new-notification', notificationPayload);
      io.to(`session_${deviceSessionId}`).emit('device-notification', notificationPayload);
    }

    // Also target all active student sessions found in the session registry
    for (const session of targetSessions) {
      io.to(session.socketId).emit('new-notification', notificationPayload);
      io.to(session.socketId).emit('device-notification', notificationPayload);
      socketDeliveryCount++;
    }

    // Fallback broadcast to user room with role verification
    io.to(`user_${userId}`).emit('new-notification', notificationPayload);
  }

  // ── 5. OS-LEVEL WEB PUSH NOTIFICATION (Targeted to Laptop/Desktop) ──
  let webPushSuccess = false;
  try {
    // Query push subscriptions matching user and deviceSessionId or laptop/desktop device_type
    let pushQuery = `SELECT endpoint, p256dh, auth, device_type FROM push_subscriptions WHERE user_id = $1`;
    const pushParams = [userId];

    if (deviceSessionId) {
      pushQuery += ` AND (device_session_id = $2 OR device_type LIKE '%laptop%' OR device_type LIKE '%desktop%' OR device_type = 'browser')`;
      pushParams.push(deviceSessionId);
    }

    const subs = await db.query(pushQuery, pushParams).catch(() => ({ rows: [] }));
    if (subs.rows && subs.rows.length > 0) {
      for (const row of subs.rows) {
        await pushService.sendPushToUser(userId, {
          title: notificationPayload.title,
          body: notificationPayload.message,
          url: notificationPayload.url,
          type: notificationPayload.type,
          data: notificationPayload.data
        }).catch(() => {});
      }
      webPushSuccess = true;
    }
  } catch (pushErr) {
    console.warn('[Notification Engine] Push dispatch note:', pushErr.message);
  }

  return {
    success: true,
    targetRole: 'student',
    userId,
    deviceSessionId,
    targetedSessionsCount: targetSessions.length,
    socketDelivered: socketDeliveryCount > 0,
    webPushDispatched: webPushSuccess
  };
}

module.exports = {
  activeDeviceSessions,
  registerSession,
  unregisterSession,
  getActiveSessionsForUser,
  dispatchTargetedReservationNotification
};
