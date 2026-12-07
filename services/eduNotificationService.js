const { query } = require('../db');

/**
 * Format YYYY-MM-DD in a given IANA timezone (fallback Asia/Kolkata)
 */
function getLocalDateKey(timezone = 'Asia/Kolkata', dateObj = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(dateObj);
    const y = parts.find(p => p.type === 'year')?.value;
    const m = parts.find(p => p.type === 'month')?.value;
    const d = parts.find(p => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch (_) {}
  return new Date(dateObj).toISOString().slice(0, 10);
}

/**
 * Get current HH:MM (00:00-23:59) in the student's local timezone
 */
function getLocalTimeHHMM(timezone = 'Asia/Kolkata', dateObj = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone || 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(dateObj);
    const hh = parts.find(p => p.type === 'hour')?.value || '12';
    const mm = parts.find(p => p.type === 'minute')?.value || '00';
    return `${hh}:${mm}`;
  } catch (_) {
    return '12:00';
  }
}

/**
 * Check if the current local time falls inside quiet hours (supports overnight ranges like 22:00 - 07:00)
 */
function isWithinQuietHours(startHHMM = '22:00', endHHMM = '07:00', timezone = 'Asia/Kolkata', dateObj = new Date()) {
  if (!startHHMM || !endHHMM || startHHMM === endHHMM) return false;
  const now = getLocalTimeHHMM(timezone, dateObj);
  if (startHHMM < endHHMM) {
    return now >= startHHMM && now < endHHMM;
  }
  // Overnight quiet hours (e.g. 22:00 -> 07:00)
  return now >= startHHMM || now < endHHMM;
}

async function getNotificationPreferences(userId) {
  const defaults = {
    user_id: userId,
    daily_quiz: 1,
    daily_battleground: 1,
    streak_status: 1,
    loss_streak_support: 1,
    class_updates: 1,
    quiet_hours_start: '22:00',
    quiet_hours_end: '07:00',
    timezone: 'Asia/Kolkata'
  };
  try {
    const res = await query('SELECT * FROM notification_preferences WHERE user_id = $1', [userId]);
    if (res.rows && res.rows[0]) {
      return { ...defaults, ...res.rows[0] };
    }
  } catch (_) {}
  return defaults;
}

async function saveNotificationPreferences(userId, prefs = {}) {
  const cur = await getNotificationPreferences(userId);
  const next = {
    daily_quiz: prefs.daily_quiz !== undefined ? (prefs.daily_quiz ? 1 : 0) : cur.daily_quiz,
    daily_battleground: prefs.daily_battleground !== undefined ? (prefs.daily_battleground ? 1 : 0) : cur.daily_battleground,
    streak_status: prefs.streak_status !== undefined ? (prefs.streak_status ? 1 : 0) : cur.streak_status,
    loss_streak_support: prefs.loss_streak_support !== undefined ? (prefs.loss_streak_support ? 1 : 0) : cur.loss_streak_support,
    class_updates: prefs.class_updates !== undefined ? (prefs.class_updates ? 1 : 0) : cur.class_updates,
    quiet_hours_start: /^\d{2}:\d{2}$/.test(String(prefs.quiet_hours_start || '')) ? prefs.quiet_hours_start : cur.quiet_hours_start,
    quiet_hours_end: /^\d{2}:\d{2}$/.test(String(prefs.quiet_hours_end || '')) ? prefs.quiet_hours_end : cur.quiet_hours_end,
    timezone: (prefs.timezone && String(prefs.timezone).trim()) ? String(prefs.timezone).trim() : cur.timezone
  };

  const existing = await query('SELECT user_id FROM notification_preferences WHERE user_id = $1', [userId]).catch(() => ({ rows: [] }));
  if (existing.rows && existing.rows.length > 0) {
    await query(
      `UPDATE notification_preferences
       SET daily_quiz = $1, daily_battleground = $2, streak_status = $3,
           loss_streak_support = $4, class_updates = $5,
           quiet_hours_start = $6, quiet_hours_end = $7, timezone = $8, updated_at = CURRENT_TIMESTAMP
       WHERE user_id = $9`,
      [next.daily_quiz, next.daily_battleground, next.streak_status, next.loss_streak_support, next.class_updates, next.quiet_hours_start, next.quiet_hours_end, next.timezone, userId]
    );
  } else {
    await query(
      `INSERT INTO notification_preferences
       (user_id, daily_quiz, daily_battleground, streak_status, loss_streak_support, class_updates, quiet_hours_start, quiet_hours_end, timezone)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [userId, next.daily_quiz, next.daily_battleground, next.streak_status, next.loss_streak_support, next.class_updates, next.quiet_hours_start, next.quiet_hours_end, next.timezone]
    );
  }
  return await getNotificationPreferences(userId);
}

/**
 * Dispatch an educational notification while strictly respecting:
 * - User preference toggles
 * - Quiet hours in the student's local timezone
 * - Deduplication key (never sends repetitive notifications)
 */
async function dispatchEduNotification(userId, notifType, { title, message, dedupeKey, link = '/student' }) {
  if (!userId || !notifType || !dedupeKey) return { sent: false, reason: 'invalid_args' };
  const prefs = await getNotificationPreferences(userId);

  const typeMap = {
    daily_quiz: prefs.daily_quiz,
    daily_battleground: prefs.daily_battleground,
    streak_status: prefs.streak_status,
    loss_streak_support: prefs.loss_streak_support,
    class_updates: prefs.class_updates
  };
  if (typeMap[notifType] !== undefined && !Number(typeMap[notifType])) {
    return { sent: false, reason: 'disabled_by_user' };
  }

  if (isWithinQuietHours(prefs.quiet_hours_start, prefs.quiet_hours_end, prefs.timezone)) {
    return { sent: false, reason: 'quiet_hours' };
  }

  try {
    const dup = await query(
      'SELECT id FROM notification_delivery_log WHERE user_id = $1 AND dedupe_key = $2 LIMIT 1',
      [userId, dedupeKey]
    );
    if (dup.rows && dup.rows.length > 0) {
      return { sent: false, reason: 'deduplicated' };
    }
  } catch (_) {}

  try {
    await query(
      'INSERT INTO notification_delivery_log (user_id, notif_type, dedupe_key) VALUES ($1, $2, $3)',
      [userId, notifType, dedupeKey]
    );
  } catch (_) {
    return { sent: false, reason: 'deduplicated' };
  }

  try {
    await query(
      `INSERT INTO notifications (user_id, title, message, type, link, is_read, created_at)
       VALUES ($1, $2, $3, $4, $5, 0, CURRENT_TIMESTAMP)`,
      [userId, title, message, notifType, link]
    );
  } catch (_) {
    // Fallback if notifications table has different columns
    await query(
      `INSERT INTO notifications (user_id, title, message, is_read) VALUES ($1, $2, $3, 0)`,
      [userId, title, message]
    ).catch(() => {});
  }

  return { sent: true };
}

/**
 * Trigger daily educational nudges on student portal load (respecting preferences, quiet hours, and once-per-day dedupe)
 */
async function checkAndSendDailyNudges(userId) {
  const prefs = await getNotificationPreferences(userId);
  const todayKey = getLocalDateKey(prefs.timezone);

  // 1. Daily Quiz available
  const dqAttempt = await query(
    'SELECT id FROM daily_quiz_attempts WHERE user_id = $1 AND quiz_date = $2 LIMIT 1',
    [userId, todayKey]
  ).catch(() => ({ rows: [] }));
  if (!dqAttempt.rows || dqAttempt.rows.length === 0) {
    await dispatchEduNotification(userId, 'daily_quiz', {
      title: 'Daily Quiz Ready!',
      message: 'A fresh set of 5 educational questions is waiting for you today.',
      dedupeKey: `daily_quiz_${todayKey}`,
      link: '/student?module=learn'
    });
  }

  // 2. Daily Battleground available
  await dispatchEduNotification(userId, 'daily_battleground', {
    title: 'Learning Battleground Open',
    message: 'Challenge a Librika peer or friend in today\'s featured topic 1v1 match!',
    dedupeKey: `daily_bg_${todayKey}`,
    link: '/student?module=battlegrounds'
  });

  // 3. Streak at risk check (if active streak > 0 and last_attempt_date was yesterday)
  const stRes = await query('SELECT * FROM student_streaks WHERE user_id = $1', [userId]).catch(() => ({ rows: [] }));
  const st = stRes.rows && stRes.rows[0];
  if (st && Number(st.current_streak) > 0 && st.last_attempt_date && st.last_attempt_date !== todayKey) {
    await dispatchEduNotification(userId, 'streak_status', {
      title: `Keep your ${st.current_streak}-day streak alive!`,
      message: 'Complete a Battleground match or Daily Quiz today to continue your learning streak.',
      dedupeKey: `streak_risk_${todayKey}`,
      link: '/student?module=battlegrounds'
    });
  }
}

module.exports = {
  getLocalDateKey,
  getLocalTimeHHMM,
  isWithinQuietHours,
  getNotificationPreferences,
  saveNotificationPreferences,
  dispatchEduNotification,
  checkAndSendDailyNudges
};
