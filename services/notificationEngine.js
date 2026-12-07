/**
 * Librika Universal Notification Engine V2
 * Centralized, Multi-Tenant, RBAC-Isolated, Event-Driven Notification & Delivery Architecture.
 *
 * Supported Scopes:
 * - PERSONAL: Target single user (or child + linked parents). Zero cross-user or cross-school leakage.
 * - CLASS: Target specific class & section enrolled students, assigned teachers, and linked parents.
 * - SCHOOL: Target users within a specific school with role filtering. Strict tenant firewall.
 * - PLATFORM: Super Admin only platform-wide or role-wide broadcasts.
 *
 * Supported Delivery Channels:
 * - Persistent In-App Database Inbox
 * - Socket.IO Real-Time Dispatch (live toasts, unread badges, audio chimes)
 * - Standards-based Web Push (VAPID / Service Worker background notifications for Mac, Windows, Linux, Android, iOS PWA)
 * - Native Mobile Push (FCM for Android APK, APNs for iOS)
 */

const db = require('../db');
const pushService = require('./pushNotificationService');
const { emitLiveNotification } = require('./liveSocket');

let firebaseAdmin = null;
try {
  const admin = require('firebase-admin');
  const path = require('path');
  const fs = require('fs');
  const serviceAccountPath = path.join(__dirname, '../firebase-key.json');
  if (fs.existsSync(serviceAccountPath)) {
    const serviceAccount = require(serviceAccountPath);
    if (admin && admin.apps && admin.apps.length === 0) {
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
      });
      firebaseAdmin = admin;
    } else if (admin && admin.apps && admin.apps.length > 0) {
      firebaseAdmin = admin;
    }
  }
} catch (e) {
  // Silent in dev/unconfigured
}

/**
 * Check if current time is within user quiet hours
 */
function isQuietHours(startTimeStr = '22:00', endTimeStr = '07:00') {
  if (!startTimeStr || !endTimeStr) return false;
  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  const [startH, startM] = startTimeStr.split(':').map(Number);
  const [endH, endM] = endTimeStr.split(':').map(Number);
  const startMinutes = (startH || 0) * 60 + (startM || 0);
  const endMinutes = (endH || 0) * 60 + (endM || 0);

  if (startMinutes <= endMinutes) {
    return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
  } else {
    // Overnights e.g. 22:00 to 07:00
    return currentMinutes >= startMinutes || currentMinutes <= endMinutes;
  }
}

/**
 * Main Universal Notification Dispatcher
 */
async function dispatchNotification(opts = {}) {
  const {
    scope = 'PERSONAL',
    senderId = null,
    senderRole = 'system',
    schoolCode = null,
    targetUserId = null,
    targetClass = null,
    targetSection = null,
    targetRoles = 'all',
    includeParents = false,
    title = 'Librika Alert',
    message = '',
    type = 'general',
    category = 'general',
    priority = 'NORMAL',
    actionUrl = '/student',
    resourceType = null,
    resourceId = null,
    idempotencyKey = null,
    scheduledAt = null,
    bypassPreferences = false,
    io = null,
    data = {}
  } = opts;

  if (!message || !message.trim()) {
    throw new Error('Notification message cannot be empty.');
  }

  // 1. Idempotency Check (Duplicate prevention)
  if (idempotencyKey) {
    try {
      const existing = await db.query(
        'SELECT id FROM notifications WHERE idempotency_key = $1 LIMIT 1',
        [idempotencyKey]
      );
      if (existing.rows && existing.rows.length > 0) {
        return {
          success: true,
          duplicate: true,
          notificationId: existing.rows[0].id,
          message: 'Notification already processed (idempotent skip).'
        };
      }
    } catch (idemErr) {
      console.warn('[NOTIF ENGINE] Idempotency check error:', idemErr.message);
    }
  }

  // 2. Strict RBAC & Tenant Verification
  if (scope === 'PLATFORM') {
    if (senderRole !== 'superadmin' && senderRole !== 'system') {
      throw new Error('Forbidden: Only Super Administrators may issue platform-wide notifications.');
    }
  } else if (!schoolCode || schoolCode === 'GLOBAL') {
    if (scope !== 'PERSONAL' && senderRole !== 'superadmin' && senderRole !== 'system') {
      throw new Error(`School code is required for ${scope} scope.`);
    }
  }

  // 3. Resolve Target Recipient User IDs
  const recipientIds = new Set();

  if (scope === 'PERSONAL') {
    const rawTargetIds = Array.isArray(targetUserId) ? targetUserId : [targetUserId];
    for (const tid of rawTargetIds) {
      if (tid) recipientIds.add(parseInt(tid, 10));
    }

    // Resolve linked parents if requested
    if (includeParents && recipientIds.size > 0) {
      try {
        const studentIdsArray = Array.from(recipientIds);
        const parentRes = await db.query(
          `SELECT parent_user_id FROM parent_student_relationships 
           WHERE student_user_id IN (${studentIdsArray.map((_, i) => `$${i + 1}`).join(',')})
           AND (school_code = $${studentIdsArray.length + 1} OR $${studentIdsArray.length + 1} = 'GLOBAL')`,
          [...studentIdsArray, schoolCode || 'GLOBAL']
        );
        if (parentRes.rows) {
          parentRes.rows.forEach(r => recipientIds.add(parseInt(r.parent_user_id, 10)));
        }
      } catch (parentErr) {
        console.warn('[NOTIF ENGINE] Error resolving linked parents:', parentErr.message);
      }
    }
  } else if (scope === 'CLASS') {
    if (!targetClass) {
      throw new Error('Target class is required for CLASS scope notification.');
    }

    try {
      // Resolve enrolled students for this class and optional section
      let studentSql = `
        SELECT u.id FROM users u
        WHERE u.school_code = $1 
          AND u.role = 'student' 
          AND (u.status IS NULL OR u.status != 'banned') 
          AND u.deleted_at IS NULL
          AND (
            u.class = $2 
            OR u.id IN (SELECT user_id FROM student_profiles WHERE class_name = $2)
          )
      `;
      const params = [schoolCode, targetClass];

      if (targetSection) {
        studentSql += ` AND (u.section = $3 OR u.id IN (SELECT user_id FROM student_profiles WHERE section = $3))`;
        params.push(targetSection);
      }

      const students = await db.query(studentSql, params);
      const classStudentIds = [];
      if (students.rows) {
        students.rows.forEach(s => {
          if (s && s.id) {
            const sid = parseInt(s.id, 10);
            recipientIds.add(sid);
            classStudentIds.push(sid);
          }
        });
      }

      // Resolve assigned teachers for this class
      const teacherRes = await db.query(
        `SELECT teacher_id FROM school_classes WHERE school_code = $1 AND class_name = $2`,
        [schoolCode, targetClass]
      );
      if (teacherRes.rows) {
        teacherRes.rows.forEach(t => {
          if (t && t.teacher_id) recipientIds.add(parseInt(t.teacher_id, 10));
        });
      }

      // Resolve linked parents if requested
      if (includeParents && classStudentIds.length > 0) {
        const parentRes = await db.query(
          `SELECT parent_user_id FROM parent_student_relationships 
           WHERE student_user_id IN (${classStudentIds.map((_, i) => `$${i + 1}`).join(',')})
           AND school_code = $${classStudentIds.length + 1}`,
          [...classStudentIds, schoolCode]
        );
        if (parentRes.rows) {
          parentRes.rows.forEach(r => {
            if (r && r.parent_user_id) recipientIds.add(parseInt(r.parent_user_id, 10));
          });
        }
      }
    } catch (classErr) {
      console.error('[NOTIF ENGINE] Error resolving CLASS recipients:', classErr);
    }
  } else if (scope === 'SCHOOL') {
    try {
      let roleFilterSql = '';
      const params = [schoolCode];

      if (Array.isArray(targetRoles) && targetRoles.length > 0 && !targetRoles.includes('all')) {
        roleFilterSql = ` AND u.role IN (${targetRoles.map((_, i) => `$${i + 2}`).join(',')})`;
        params.push(...targetRoles);
      } else if (typeof targetRoles === 'string' && targetRoles !== 'all') {
        roleFilterSql = ` AND u.role = $2`;
        params.push(targetRoles);
      }

      const usersRes = await db.query(
        `SELECT u.id FROM users u 
         WHERE u.school_code = $1 
           AND (u.status IS NULL OR u.status != 'banned') 
           AND u.deleted_at IS NULL
           ${roleFilterSql}`,
        params
      );
      if (usersRes.rows) {
        usersRes.rows.forEach(u => {
          if (u && u.id) recipientIds.add(parseInt(u.id, 10));
        });
      }
    } catch (schoolErr) {
      console.error('[NOTIF ENGINE] Error resolving SCHOOL recipients:', schoolErr);
    }
  } else if (scope === 'PLATFORM') {
    try {
      let roleFilterSql = '';
      const params = [];

      if (Array.isArray(targetRoles) && targetRoles.length > 0 && !targetRoles.includes('all')) {
        roleFilterSql = ` WHERE u.role IN (${targetRoles.map((_, i) => `$${i + 1}`).join(',')})`;
        params.push(...targetRoles);
      } else if (typeof targetRoles === 'string' && targetRoles !== 'all') {
        roleFilterSql = ` WHERE u.role = $1`;
        params.push(targetRoles);
      }

      const usersRes = await db.query(
        `SELECT u.id FROM users u 
         WHERE (u.status IS NULL OR u.status != 'banned') 
           AND u.deleted_at IS NULL
           ${roleFilterSql}`,
        params
      );
      if (usersRes.rows) {
        usersRes.rows.forEach(u => {
          if (u && u.id) recipientIds.add(parseInt(u.id, 10));
        });
      }
    } catch (platErr) {
      console.error('[NOTIF ENGINE] Error resolving PLATFORM recipients:', platErr);
    }
  }

  const finalRecipients = Array.from(recipientIds);
  if (finalRecipients.length === 0) {
    return { success: true, count: 0, message: 'No eligible recipients found.' };
  }

  // 4. Retrieve User Preferences
  const prefMap = new Map();
  try {
    const prefRes = await db.query(
      `SELECT * FROM notification_preferences WHERE user_id IN (${finalRecipients.map((_, i) => `$${i + 1}`).join(',')})`,
      finalRecipients
    );
    if (prefRes.rows) {
      prefRes.rows.forEach(p => prefMap.set(p.user_id, p));
    }
  } catch (prefErr) {
    console.warn('[NOTIF ENGINE] Could not load preferences:', prefErr.message);
  }

  // 5. Fan-out Delivery to Each Recipient
  const deliveryResults = [];

  for (const uid of finalRecipients) {
    const userPref = prefMap.get(uid) || {
      push_enabled: 1,
      in_app_enabled: 1,
      quiet_hours_enabled: 0,
      quiet_hours_start: '22:00',
      quiet_hours_end: '07:00',
      category_books: 1,
      category_academic: 1,
      category_announcements: 1,
      category_live_class: 1,
      category_quizzes: 1
    };

    // Category Preference Check
    let isCategoryMuted = false;
    if (category === 'books' && userPref.category_books === 0) isCategoryMuted = true;
    if (category === 'academic' && userPref.category_academic === 0) isCategoryMuted = true;
    if (category === 'announcements' && userPref.category_announcements === 0) isCategoryMuted = true;
    if (category === 'live_class' && userPref.category_live_class === 0) isCategoryMuted = true;
    if (category === 'quizzes' && userPref.category_quizzes === 0) isCategoryMuted = true;

    const isUrgent = priority === 'URGENT' || category === 'security' || bypassPreferences === true;
    const quietNow = userPref.quiet_hours_enabled ? isQuietHours(userPref.quiet_hours_start, userPref.quiet_hours_end) : false;

    // Suppress push if category is muted or during quiet hours (unless URGENT)
    const allowPush = !isCategoryMuted && (!quietNow || isUrgent) && (userPref.push_enabled !== 0);
    const allowInApp = userPref.in_app_enabled !== 0 || isUrgent;

    // A. Persistent Database Record Insertion
    let notifRowId = null;
    if (allowInApp) {
      try {
        const notifIns = await db.query(
          `INSERT INTO notifications (
            user_id, school_code, title, message, type, priority, category,
            target_role, target_class, target_section, resource_type, resource_id,
            action_url, idempotency_key, status, is_read, created_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7,
            $8, $9, $10, $11, $12,
            $13, $14, 'SENT', 0, CURRENT_TIMESTAMP
          )`,
          [
            uid,
            schoolCode || 'GLOBAL',
            title,
            message,
            type,
            priority,
            category,
            Array.isArray(targetRoles) ? targetRoles.join(',') : targetRoles,
            targetClass,
            targetSection,
            resourceType,
            resourceId ? String(resourceId) : null,
            actionUrl,
            idempotencyKey
          ]
        );
        notifRowId = notifIns.lastId || null;
      } catch (dbErr) {
        console.warn(`[NOTIF ENGINE] DB record insert failed for user #${uid}:`, dbErr.message);
      }
    }

    // B. Real-Time Socket.IO Emission
    if (io && allowInApp) {
      try {
        emitLiveNotification(io, {
          userId: uid,
          schoolCode: schoolCode || 'GLOBAL',
          title,
          message,
          type,
          priority,
          category,
          url: actionUrl,
          id: notifRowId,
          data
        });
      } catch (socketErr) {
        console.warn(`[NOTIF ENGINE] Socket dispatch failed for user #${uid}:`, socketErr.message);
      }
    }

    // C. Web Push Notification Dispatch
    let webPushResult = null;
    if (allowPush) {
      try {
        webPushResult = await pushService.sendPushToUser(uid, {
          title,
          body: message,
          url: actionUrl,
          type,
          tag: `librika-${type}-${Date.now()}`,
          data: {
            ...data,
            notificationId: notifRowId,
            resourceType,
            resourceId
          }
        });

        // Record in delivery log
        if (notifRowId) {
          const status = webPushResult.delivered > 0 ? 'DELIVERED' : 'SENT_TO_PROVIDER';
          await db.query(
            `INSERT INTO notification_deliveries (
              notification_id, user_id, channel, endpoint, status, http_status, created_at
            ) VALUES ($1, $2, 'webpush', $3, $4, 200, CURRENT_TIMESTAMP)`,
            [notifRowId, uid, 'web_push_pool', status]
          ).catch(() => {});
        }
      } catch (pushErr) {
        if (notifRowId) {
          await db.query(
            `INSERT INTO notification_deliveries (
              notification_id, user_id, channel, status, error_message, created_at
            ) VALUES ($1, $2, 'webpush', 'FAILED', $3, CURRENT_TIMESTAMP)`,
            [notifRowId, uid, pushErr.message]
          ).catch(() => {});
        }
      }
    }

    // D. Native FCM Device Delivery
    if (firebaseAdmin && allowPush) {
      try {
        const userDevices = await db.query(
          'SELECT fcm_token, device_type FROM user_devices WHERE user_id = $1',
          [uid]
        ).catch(() => ({ rows: [] }));

        if (userDevices.rows && userDevices.rows.length > 0) {
          const tokens = userDevices.rows.map(d => d.fcm_token).filter(Boolean);
          if (tokens.length > 0) {
            const fcmPayload = {
              tokens,
              notification: { title, body: message },
              data: {
                click_action: 'FLUTTER_NOTIFICATION_CLICK',
                url: actionUrl,
                type,
                ...data
              }
            };
            const fcmResp = await firebaseAdmin.messaging().sendMulticast(fcmPayload);
            if (notifRowId) {
              await db.query(
                `INSERT INTO notification_deliveries (
                  notification_id, user_id, channel, status, created_at
                ) VALUES ($1, $2, 'native_fcm', $3, CURRENT_TIMESTAMP)`,
                [notifRowId, uid, fcmResp.successCount > 0 ? 'DELIVERED' : 'FAILED']
              ).catch(() => {});
            }
          }
        }
      } catch (fcmErr) {
        console.warn(`[NOTIF ENGINE] Native FCM send failed for user #${uid}:`, fcmErr.message);
      }
    }

    deliveryResults.push({
      userId: uid,
      notificationId: notifRowId,
      pushDelivered: webPushResult ? webPushResult.delivered : 0
    });
  }

  return {
    success: true,
    recipientsCount: finalRecipients.length,
    deliveryResults
  };
}

// ── Specific Workflow Helper Methods ─────────────────────────────────────────

async function notifyBookIssued({ io, borrowerId, schoolCode, bookTitle, barcode, dueDate, loanId }) {
  return dispatchNotification({
    scope: 'PERSONAL',
    targetUserId: borrowerId,
    schoolCode,
    title: '📚 Book Issued to You',
    message: `"${bookTitle}" (Barcode: ${barcode}) has been issued to you. Due date: ${dueDate}.`,
    type: 'book_issued',
    category: 'books',
    priority: 'NORMAL',
    actionUrl: '/student',
    resourceType: 'loan',
    resourceId: loanId,
    idempotencyKey: `issue_loan_${loanId}`,
    io
  });
}

async function notifyBookReturned({ io, borrowerId, schoolCode, bookTitle, fineAmount = 0, loanId }) {
  const fineMsg = fineAmount > 0 ? ` (Overdue fine accrued: ₹${fineAmount})` : '';
  return dispatchNotification({
    scope: 'PERSONAL',
    targetUserId: borrowerId,
    schoolCode,
    title: '✅ Book Return Recorded',
    message: `"${bookTitle}" has been successfully returned to the library.${fineMsg}`,
    type: 'book_returned',
    category: 'books',
    priority: 'NORMAL',
    actionUrl: '/student',
    resourceType: 'loan',
    resourceId: loanId,
    idempotencyKey: `return_loan_${loanId}`,
    io
  });
}

async function notifyBookDueTomorrow({ io, borrowerId, schoolCode, bookTitle, dueDate, loanId }) {
  const dateStr = new Date().toISOString().split('T')[0];
  return dispatchNotification({
    scope: 'PERSONAL',
    targetUserId: borrowerId,
    schoolCode,
    title: '⏳ Book Return Due Tomorrow',
    message: `Reminder: "${bookTitle}" is due for return tomorrow (${dueDate}). Please return or renew to avoid fines.`,
    type: 'book_due',
    category: 'books',
    priority: 'HIGH',
    actionUrl: '/student',
    resourceType: 'loan',
    resourceId: loanId,
    idempotencyKey: `due_tomorrow_${loanId}_${dateStr}`,
    io
  });
}

async function notifyBookOverdue({ io, borrowerId, schoolCode, bookTitle, daysOverdue, fineAmount, loanId }) {
  const dateStr = new Date().toISOString().split('T')[0];
  const fineStr = fineAmount > 0 ? ` Current fine: ₹${fineAmount}.` : '';
  return dispatchNotification({
    scope: 'PERSONAL',
    targetUserId: borrowerId,
    schoolCode,
    title: '🚨 Book Overdue Notice',
    message: `"${bookTitle}" is now ${daysOverdue} day(s) overdue.${fineStr} Please return it to the library immediately.`,
    type: 'book_overdue',
    category: 'books',
    priority: 'URGENT',
    actionUrl: '/student',
    resourceType: 'loan',
    resourceId: loanId,
    idempotencyKey: `overdue_loan_${loanId}_${dateStr}`,
    io
  });
}

async function notifyReservationAvailable({ io, reserverId, schoolCode, bookTitle, bookId }) {
  return dispatchNotification({
    scope: 'PERSONAL',
    targetUserId: reserverId,
    schoolCode,
    title: '🎉 Reserved Book Ready for Pickup',
    message: `Your reserved copy of "${bookTitle}" is now waiting for you at the library circulation desk!`,
    type: 'reservation_available',
    category: 'books',
    priority: 'HIGH',
    actionUrl: '/student',
    resourceType: 'book',
    resourceId: bookId,
    io
  });
}

async function notifyFineGenerated({ io, borrowerId, schoolCode, bookTitle, amount, reason, fineId }) {
  return dispatchNotification({
    scope: 'PERSONAL',
    targetUserId: borrowerId,
    schoolCode,
    title: '💳 Library Fine Generated',
    message: `A fine of ₹${amount} was incurred on "${bookTitle}" (${reason || 'Overdue'}).`,
    type: 'fine',
    category: 'books',
    priority: 'HIGH',
    actionUrl: '/student',
    resourceType: 'fine',
    resourceId: fineId,
    idempotencyKey: `fine_${fineId}`,
    io
  });
}

async function notifyLiveClassScheduled({ io, hostName, schoolCode, meetingUid, meetingTitle, targetClass, targetSection, startTime }) {
  return dispatchNotification({
    scope: targetClass ? 'CLASS' : 'SCHOOL',
    targetClass,
    targetSection,
    targetRoles: ['student', 'teacher'],
    schoolCode,
    title: '📅 Live Lecture Scheduled',
    message: `"${meetingTitle}" by ${hostName || 'Faculty'} is scheduled for ${startTime}.`,
    type: 'live_class',
    category: 'live_class',
    priority: 'NORMAL',
    actionUrl: `/meet/${meetingUid}`,
    resourceType: 'meeting',
    resourceId: meetingUid,
    idempotencyKey: `meeting_sched_${meetingUid}`,
    io
  });
}

async function notifyLiveClassStartingSoon({ io, meetingUid, meetingTitle, schoolCode, targetClass, targetSection, minutesUntil = 15 }) {
  return dispatchNotification({
    scope: targetClass ? 'CLASS' : 'SCHOOL',
    targetClass,
    targetSection,
    targetRoles: ['student'],
    schoolCode,
    title: `🔔 Live Class Starting in ${minutesUntil} Mins`,
    message: `"${meetingTitle}" is starting soon! Tap to join the live classroom lobby now.`,
    type: 'live_class',
    category: 'live_class',
    priority: 'HIGH',
    actionUrl: `/meet/${meetingUid}`,
    resourceType: 'meeting',
    resourceId: meetingUid,
    idempotencyKey: `meeting_start_${meetingUid}_${minutesUntil}m`,
    io
  });
}

async function notifyQuizPublished({ io, teacherName, schoolCode, quizId, quizTitle, targetClass, deadline }) {
  const deadlineStr = deadline ? ` Deadline: ${deadline}.` : '';
  return dispatchNotification({
    scope: targetClass ? 'CLASS' : 'SCHOOL',
    targetClass,
    targetRoles: ['student'],
    schoolCode,
    title: '📝 New Quiz Available',
    message: `"${quizTitle}" has been published by ${teacherName || 'your instructor'}.${deadlineStr}`,
    type: 'quiz',
    category: 'quizzes',
    priority: 'NORMAL',
    actionUrl: `/take-quiz/${quizId}`,
    resourceType: 'quiz',
    resourceId: quizId,
    idempotencyKey: `quiz_pub_${quizId}`,
    io
  });
}

async function notifyQuizResultPublished({ io, studentId, schoolCode, quizId, quizTitle, score, maxScore, passed }) {
  const passStr = passed ? 'Passed 🌟' : 'Completed';
  return dispatchNotification({
    scope: 'PERSONAL',
    targetUserId: studentId,
    schoolCode,
    title: `🏆 Quiz Results: ${passStr}`,
    message: `You scored ${score}/${maxScore} on "${quizTitle}". Check your report card and badge rewards!`,
    type: 'quiz_result',
    category: 'quizzes',
    priority: 'NORMAL',
    actionUrl: `/quiz-result/${quizId}`,
    resourceType: 'quiz',
    resourceId: quizId,
    io
  });
}

async function notifySchoolAnnouncement({ io, adminId, schoolCode, title, message, targetRoles = 'all', targetClass = null, actionUrl = '/student', priority = 'NORMAL' }) {
  return dispatchNotification({
    scope: targetClass ? 'CLASS' : 'SCHOOL',
    senderId: adminId,
    senderRole: 'admin',
    schoolCode,
    targetClass,
    targetRoles,
    title: title || '📢 School Announcement',
    message,
    type: 'announcement',
    category: 'announcements',
    priority,
    actionUrl,
    io
  });
}

async function notifyPlatformBroadcast({ io, adminId, title, message, actionUrl = '/student', priority = 'HIGH' }) {
  return dispatchNotification({
    scope: 'PLATFORM',
    senderId: adminId,
    senderRole: 'superadmin',
    title: title || 'Librika Platform Notice',
    message,
    type: 'platform_notice',
    category: 'announcements',
    priority,
    actionUrl,
    io
  });
}

async function notifySecurityAlert({ io, userId, schoolCode, title, message, actionUrl = '/student' }) {
  return dispatchNotification({
    scope: 'PERSONAL',
    targetUserId: userId,
    schoolCode,
    title: title || '🔒 Security Alert',
    message,
    type: 'security',
    category: 'security',
    priority: 'URGENT',
    actionUrl,
    bypassPreferences: true,
    io
  });
}

module.exports = {
  dispatchNotification,
  notifyBookIssued,
  notifyBookReturned,
  notifyBookDueTomorrow,
  notifyBookOverdue,
  notifyReservationAvailable,
  notifyFineGenerated,
  notifyLiveClassScheduled,
  notifyLiveClassStartingSoon,
  notifyQuizPublished,
  notifyQuizResultPublished,
  notifySchoolAnnouncement,
  notifyPlatformBroadcast,
  notifySecurityAlert
};
