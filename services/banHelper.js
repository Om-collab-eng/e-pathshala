/**
 * services/banHelper.js
 * Shared helper for Timed & Permanent User Bans and Auto-Expiry across SQLite, MySQL/MariaDB, and PostgreSQL.
 */
const { query } = require('../db');

let _banColsChecked = false;

async function ensureBanColumns() {
  if (_banColsChecked) return;
  _banColsChecked = true;
  try {
    await query('ALTER TABLE users ADD COLUMN ban_expires_at DATETIME NULL').catch(async () => {
      await query('ALTER TABLE users ADD COLUMN ban_expires_at TIMESTAMP NULL').catch(() => {});
    });
    await query('ALTER TABLE users ADD COLUMN ban_reason TEXT NULL').catch(() => {});
  } catch (e) {
    // Columns likely already exist
  }
}

/**
 * Format a Date as UTC 'YYYY-MM-DD HH:MM:SS' (universally compatible with SQLite, MariaDB/MySQL, PostgreSQL)
 */
function formatSqlUtc(date) {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

/**
 * Parse a SQLite/MySQL/JS date string safely as UTC Date
 */
function parseSqlUtc(val) {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  const s = String(val).trim();
  if (!s) return null;
  // If formatted like 'YYYY-MM-DD HH:MM:SS' without timezone, treat as UTC
  const normalized = (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(s) && !s.endsWith('Z'))
    ? s.replace(' ', 'T') + 'Z'
    : s;
  const d = new Date(normalized);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Compute ban_expires_at SQL UTC string or null (for permanent ban)
 */
function computeBanExpiry({ ban_type = 'permanent', duration_value = 0, duration_unit = 'hours' } = {}) {
  if (String(ban_type).toLowerCase() === 'permanent' || String(duration_unit).toLowerCase() === 'permanent') {
    return null;
  }
  const val = parseFloat(duration_value);
  if (!val || val <= 0 || isNaN(val)) {
    return null;
  }
  const unit = String(duration_unit || 'hours').toLowerCase();
  let ms = 0;
  if (unit.startsWith('min')) ms = val * 60 * 1000;
  else if (unit.startsWith('hour') || unit === 'h') ms = val * 3600 * 1000;
  else if (unit.startsWith('day') || unit === 'd') ms = val * 86400 * 1000;
  else if (unit.startsWith('week') || unit === 'w') ms = val * 7 * 86400 * 1000;
  else if (unit.startsWith('month') || unit === 'm') ms = val * 30 * 86400 * 1000;
  else ms = val * 3600 * 1000;

  return formatSqlUtc(new Date(Date.now() + ms));
}

/**
 * Check if a user is currently banned; if a timed ban has expired, auto-unban them in DB!
 */
async function checkAndResolveUserBan(user) {
  if (!user) return { isBanned: false };
  const rawBanned = user.is_banned === 1 || user.is_banned === '1' || user.is_banned === true || user.is_banned === 'true';
  const rawStatus = String(user.status || '').toLowerCase();
  const flagged = rawBanned || rawStatus === 'suspended' || rawStatus === 'banned';

  if (!flagged) {
    return { isBanned: false };
  }

  const expiresAt = parseSqlUtc(user.ban_expires_at);
  if (expiresAt) {
    if (expiresAt.getTime() <= Date.now()) {
      // Timed ban has expired -> auto-unban immediately
      await query(
        "UPDATE users SET is_banned = '0', status = 'active', ban_expires_at = NULL, ban_reason = NULL WHERE id = $1",
        [user.id]
      ).catch(() => {});
      return { isBanned: false, autoUnbanned: true };
    }
    const untilStr = expiresAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
    const reasonSuffix = user.ban_reason ? ` Reason: ${user.ban_reason}` : '';
    return {
      isBanned: true,
      isPermanent: false,
      expiresAt: expiresAt.toISOString(),
      reason: user.ban_reason || null,
      message: `Your account is temporarily banned until ${untilStr} IST.${reasonSuffix}`
    };
  }

  const reasonSuffix = user.ban_reason ? ` Reason: ${user.ban_reason}` : '';
  return {
    isBanned: true,
    isPermanent: true,
    expiresAt: null,
    reason: user.ban_reason || null,
    message: `Your account has been permanently banned. Please contact your Super Admin or Librarian.${reasonSuffix}`
  };
}

module.exports = {
  ensureBanColumns,
  formatSqlUtc,
  parseSqlUtc,
  computeBanExpiry,
  checkAndResolveUserBan
};
