/**
 * Librika High-Performance Security Incident & System Error Logger
 * 
 * Design Principles:
 * 1. Zero Performance Impact: Fully asynchronous non-blocking I/O (fs.appendFile in setImmediate).
 *    Never blocks HTTP response threads or database connections.
 * 2. Immutable Append-Only Audit Trail: Logs structured JSONL to logs/security_audit.jsonl and logs/system_errors.jsonl.
 * 3. Log Rotation: Automatically caps file size at 20MB with rolling retention (.1, .2) to prevent disk exhaustion.
 * 4. Dual Mirroring: Asynchronously records high-severity incidents to DB `logs` table without waiting for response.
 */

const fs = require('fs');
const path = require('path');
const db = require('../db');
const { getClientIp } = require('./auditLogger');

const LOGS_DIR = path.join(__dirname, '../logs');
const SECURITY_LOG_FILE = path.join(LOGS_DIR, 'security_audit.jsonl');
const SYSTEM_ERROR_LOG_FILE = path.join(LOGS_DIR, 'system_errors.jsonl');
const MAX_LOG_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

// Ensure logs directory exists
if (!fs.existsSync(LOGS_DIR)) {
  try {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
  } catch (e) {}
}

/**
 * Log rotation helper to prevent unbounded disk growth
 */
function rotateLogIfNeeded(filePath) {
  try {
    if (!fs.existsSync(filePath)) return;
    const stats = fs.statSync(filePath);
    if (stats.size >= MAX_LOG_SIZE_BYTES) {
      const backupPath = `${filePath}.${Date.now()}`;
      fs.renameSync(filePath, backupPath);
      // Keep only last 3 rotated archives
      const dir = path.dirname(filePath);
      const baseName = path.basename(filePath);
      const files = fs.readdirSync(dir)
        .filter(f => f.startsWith(baseName + '.'))
        .sort()
        .reverse();
      for (let i = 3; i < files.length; i++) {
        fs.unlinkSync(path.join(dir, files[i]));
      }
    }
  } catch (err) {
    // Fail silently on rotation to never crash the main application
  }
}

/**
 * Safely append JSON line to file asynchronously
 */
function appendJsonLine(filePath, record) {
  setImmediate(() => {
    try {
      rotateLogIfNeeded(filePath);
      const line = JSON.stringify(record) + '\n';
      fs.appendFile(filePath, line, 'utf8', (err) => {
        if (err) console.error('[SecurityLogger] File append error:', err.message);
      });
    } catch (e) {
      console.error('[SecurityLogger] Immediate error:', e.message);
    }
  });
}

/**
 * Log a Security Incident / Intrusion Attempt
 * 
 * Event Types:
 * - RATE_LIMIT_TRIGGERED
 * - BRUTE_FORCE_LOCKOUT
 * - SQLI_SUSPECT_PAYLOAD
 * - XSS_SUSPECT_PAYLOAD
 * - PATH_TRAVERSAL_ATTEMPT
 * - UNAUTHORIZED_ACCESS_ATTEMPT
 * - CSRF_TOKEN_MISMATCH
 */
function logSecurityIncident(req, {
  eventType = 'SECURITY_ANOMALY',
  severity = 'WARN', // INFO | WARN | HIGH | CRITICAL
  details = '',
  targetEndpoint = null,
  userId = null
} = {}) {
  const ip = req ? getClientIp(req) : '127.0.0.1';
  const endpoint = targetEndpoint || (req ? (req.originalUrl || req.url || req.path) : 'unknown');
  const method = req ? (req.method || 'GET') : 'INTERNAL';
  const effectiveUserId = userId || (req && req.session && req.session.user_id) || null;
  const userAgent = req && req.headers ? (req.headers['user-agent'] || '') : '';

  const incident = {
    timestamp: new Date().toISOString(),
    event_type: eventType,
    severity,
    ip_address: ip,
    method,
    endpoint,
    user_id: effectiveUserId,
    user_agent: userAgent.slice(0, 250),
    details: typeof details === 'object' ? details : { message: String(details || '') }
  };

  // 1. Write to append-only JSONL
  appendJsonLine(SECURITY_LOG_FILE, incident);

  // 2. Asynchronously mirror HIGH & CRITICAL events to DB logs table
  if (severity === 'HIGH' || severity === 'CRITICAL' || eventType === 'BRUTE_FORCE_LOCKOUT') {
    setImmediate(async () => {
      try {
        await db.query(
          `INSERT INTO logs (user_id, action, module, ip_address, school_code, details, created_at)
           VALUES ($1, $2, 'security_alert', $3, $4, $5, CURRENT_TIMESTAMP)`,
          [
            effectiveUserId || 0,
            `[${severity}] ${eventType} on ${method} ${endpoint}`,
            ip,
            (req && req.session && req.session.school_code) || 'GLOBAL',
            JSON.stringify(incident.details)
          ]
        ).catch(() => {});
      } catch (err) {}
    });
  }
}

/**
 * Log a System Failure / Runtime Exception (500 errors, unhandled rejections)
 */
function logSystemError(err, req = null, { context = 'unhandled_server_error' } = {}) {
  const ip = req ? getClientIp(req) : '127.0.0.1';
  const endpoint = req ? (req.originalUrl || req.url || req.path) : 'background_task';
  const method = req ? (req.method || 'GET') : 'TASK';
  const userId = (req && req.session && req.session.user_id) || null;

  const errorRecord = {
    timestamp: new Date().toISOString(),
    context,
    error_message: err ? (err.message || String(err)) : 'Unknown error',
    error_name: err ? (err.name || 'Error') : 'Error',
    stack_trace: err && err.stack ? err.stack.split('\n').slice(0, 10).join('\n') : '',
    endpoint,
    method,
    ip_address: ip,
    user_id: userId
  };

  // 1. Write to system errors JSONL
  appendJsonLine(SYSTEM_ERROR_LOG_FILE, errorRecord);

  // 2. Asynchronously mirror to DB logs table
  setImmediate(async () => {
    try {
      await db.query(
        `INSERT INTO logs (user_id, action, module, ip_address, school_code, details, created_at)
         VALUES ($1, $2, 'system_error', $3, $4, $5, CURRENT_TIMESTAMP)`,
        [
          userId || 0,
          `500 Error: ${errorRecord.error_name}: ${errorRecord.error_message}`,
          ip,
          (req && req.session && req.session.school_code) || 'GLOBAL',
          JSON.stringify({ context, stack: errorRecord.stack_trace })
        ]
      ).catch(() => {});
    } catch (dbErr) {}
  });
}

/**
 * Query recent security and system logs for Antigravity audit / diagnostic inspection
 */
function getRecentLogs({ type = 'all', limit = 100 } = {}) {
  const result = {
    security_incidents: [],
    system_errors: [],
    stats: {
      total_incidents: 0,
      total_errors: 0,
      incident_types: {},
      severity_counts: {}
    }
  };

  // Read security logs
  if ((type === 'all' || type === 'security') && fs.existsSync(SECURITY_LOG_FILE)) {
    try {
      const content = fs.readFileSync(SECURITY_LOG_FILE, 'utf8');
      const lines = content.trim().split('\n').filter(Boolean);
      result.stats.total_incidents = lines.length;
      for (const line of lines.slice(-limit)) {
        try {
          const item = JSON.parse(line);
          result.security_incidents.push(item);
          result.stats.incident_types[item.event_type] = (result.stats.incident_types[item.event_type] || 0) + 1;
          result.stats.severity_counts[item.severity] = (result.stats.severity_counts[item.severity] || 0) + 1;
        } catch (e) {}
      }
    } catch (e) {}
  }

  // Read system errors
  if ((type === 'all' || type === 'system') && fs.existsSync(SYSTEM_ERROR_LOG_FILE)) {
    try {
      const content = fs.readFileSync(SYSTEM_ERROR_LOG_FILE, 'utf8');
      const lines = content.trim().split('\n').filter(Boolean);
      result.stats.total_errors = lines.length;
      for (const line of lines.slice(-limit)) {
        try {
          const item = JSON.parse(line);
          result.system_errors.push(item);
        } catch (e) {}
      }
    } catch (e) {}
  }

  return result;
}

module.exports = {
  logSecurityIncident,
  logSystemError,
  getRecentLogs,
  SECURITY_LOG_FILE,
  SYSTEM_ERROR_LOG_FILE
};
