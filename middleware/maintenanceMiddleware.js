const db = require('../db');
const { getClientIp } = require('../services/auditLogger');

let cachedMaintenanceMode = null;
let cachedMaintenanceMessage = null;
let cachedMaintenanceExceptions = [];
const cachedAllowedUserIds = new Set();
const cachedAllowedIdentifiers = new Set();
const cachedAllowedRoles = new Set();
let cachedIpRules = null;
let lastCheckTime = 0;
const CACHE_TTL = 5000; // 5 seconds background refresh

async function fetchMaintenanceSettingsFromDb() {
  try {
    let modeResult = null;
    let msgResult = null;
    try {
      modeResult = await db.query('SELECT `value` as val FROM system_settings WHERE `key` = $1', ['maintenance_mode']);
      msgResult = await db.query('SELECT `value` as val FROM system_settings WHERE `key` = $1', ['maintenance_message']);
    } catch (e1) {
      try {
        modeResult = await db.query('SELECT setting_value as val FROM system_settings WHERE setting_key = $1', ['maintenance_mode']);
        msgResult = await db.query('SELECT setting_value as val FROM system_settings WHERE setting_key = $1', ['maintenance_message']);
      } catch (e2) {
        modeResult = { rows: [] };
        msgResult = { rows: [] };
      }
    }

    if (modeResult && modeResult.rows && modeResult.rows.length > 0) {
      const v = String(modeResult.rows[0].val || '').toLowerCase().trim();
      cachedMaintenanceMode = (v === 'true' || v === '1');
    } else {
      cachedMaintenanceMode = false;
    }

    if (msgResult && msgResult.rows && msgResult.rows.length > 0) {
      cachedMaintenanceMessage = String(msgResult.rows[0].val || '').trim();
    } else {
      cachedMaintenanceMessage = '';
    }

    // Load exceptions from maintenance_exceptions table
    try {
      const excRes = await db.query('SELECT * FROM maintenance_exceptions ORDER BY id DESC');
      cachedMaintenanceExceptions = excRes.rows || [];
    } catch (e) {
      cachedMaintenanceExceptions = [];
    }

    // Rebuild lookup sets
    cachedAllowedUserIds.clear();
    cachedAllowedIdentifiers.clear();
    cachedAllowedRoles.clear();

    for (const exc of cachedMaintenanceExceptions) {
      if (exc.user_id) cachedAllowedUserIds.add(String(exc.user_id).trim());
      if (exc.identifier) cachedAllowedIdentifiers.add(String(exc.identifier).toLowerCase().trim());
      if (exc.role && String(exc.role).startsWith('ROLE:')) {
        cachedAllowedRoles.add(String(exc.role).replace('ROLE:', '').toLowerCase().trim());
      }
    }

    // IP allowlist rules
    try {
      const ipRes = await db.query('SELECT cidr, enabled FROM ip_allowlist WHERE enabled = 1');
      cachedIpRules = ipRes.rows || [];
    } catch (e) {
      cachedIpRules = [];
    }

    lastCheckTime = Date.now();
  } catch (err) {
    console.error('[MAINTENANCE] Error fetching settings:', err.message);
    cachedMaintenanceMode = false;
    lastCheckTime = Date.now();
  }
}

function isUserAllowedDuringMaintenance(entity) {
  if (!entity) return false;

  // 1. Super Admins are ALWAYS exempt from maintenance restrictions
  const role = String(entity.role || '').toLowerCase().trim();
  if (role === 'super_admin' || role === 'superadmin' || role.includes('super')) {
    return true;
  }

  // 2. Impersonated sessions initiated by super admin
  if (entity.impersonator_role && String(entity.impersonator_role).toLowerCase().includes('super')) {
    return true;
  }

  // 3. User ID match against exception whitelist
  const uid = entity.id !== undefined ? String(entity.id).trim()
    : (entity.user_id !== undefined ? String(entity.user_id).trim()
    : (entity.userDbId !== undefined ? String(entity.userDbId).trim() : null));

  if (uid && cachedAllowedUserIds.has(uid)) {
    return true;
  }

  // 4. Identifier match (email, phone, username, admission_no, user_name)
  const candidateIdentifiers = [
    entity.email,
    entity.phone,
    entity.username,
    entity.admission_no,
    entity.employee_id,
    entity.user_name,
    entity.name,
    entity.identifier
  ].filter(Boolean).map(s => String(s).toLowerCase().trim());

  for (const idf of candidateIdentifiers) {
    if (cachedAllowedIdentifiers.has(idf)) {
      return true;
    }
  }

  // 5. Role match if any specific role was granted maintenance access
  if (role && cachedAllowedRoles.has(role)) {
    return true;
  }

  return false;
}

function setMaintenanceCache(enabled, message = null, exceptions = null) {
  if (enabled !== null && enabled !== undefined) {
    cachedMaintenanceMode = Boolean(enabled === true || enabled === 'true' || enabled === 1 || enabled === '1');
  }
  if (message !== null && message !== undefined) {
    cachedMaintenanceMessage = String(message);
  }
  if (Array.isArray(exceptions)) {
    cachedMaintenanceExceptions = exceptions;
    cachedAllowedUserIds.clear();
    cachedAllowedIdentifiers.clear();
    cachedAllowedRoles.clear();
    for (const exc of exceptions) {
      if (exc.user_id) cachedAllowedUserIds.add(String(exc.user_id).trim());
      if (exc.identifier) cachedAllowedIdentifiers.add(String(exc.identifier).toLowerCase().trim());
      if (exc.role && String(exc.role).startsWith('ROLE:')) {
        cachedAllowedRoles.add(String(exc.role).replace('ROLE:', '').toLowerCase().trim());
      }
    }
  }
  lastCheckTime = Date.now();
}

function addMaintenanceException(exc) {
  if (!exc) return;
  if (!cachedMaintenanceExceptions) cachedMaintenanceExceptions = [];
  cachedMaintenanceExceptions.unshift(exc);
  if (exc.user_id) cachedAllowedUserIds.add(String(exc.user_id).trim());
  if (exc.identifier) cachedAllowedIdentifiers.add(String(exc.identifier).toLowerCase().trim());
  if (exc.role && String(exc.role).startsWith('ROLE:')) {
    cachedAllowedRoles.add(String(exc.role).replace('ROLE:', '').toLowerCase().trim());
  }
}

function removeMaintenanceException(idOrUserId) {
  const matchStr = String(idOrUserId).trim();
  if (cachedMaintenanceExceptions) {
    cachedMaintenanceExceptions = cachedMaintenanceExceptions.filter(e =>
      String(e.id) !== matchStr && String(e.user_id) !== matchStr && String(e.identifier) !== matchStr
    );
  }
  cachedAllowedUserIds.clear();
  cachedAllowedIdentifiers.clear();
  cachedAllowedRoles.clear();
  for (const exc of (cachedMaintenanceExceptions || [])) {
    if (exc.user_id) cachedAllowedUserIds.add(String(exc.user_id).trim());
    if (exc.identifier) cachedAllowedIdentifiers.add(String(exc.identifier).toLowerCase().trim());
    if (exc.role && String(exc.role).startsWith('ROLE:')) {
      cachedAllowedRoles.add(String(exc.role).replace('ROLE:', '').toLowerCase().trim());
    }
  }
}

function invalidateMaintenanceCache() {
  lastCheckTime = 0;
  cachedMaintenanceMode = null;
}

async function isMaintenanceModeActive() {
  const now = Date.now();
  if (cachedMaintenanceMode === null || (now - lastCheckTime > CACHE_TTL)) {
    await fetchMaintenanceSettingsFromDb();
  }
  return Boolean(cachedMaintenanceMode);
}

async function getMaintenanceMessage() {
  const now = Date.now();
  if (cachedMaintenanceMessage === null || (now - lastCheckTime > CACHE_TTL)) {
    await fetchMaintenanceSettingsFromDb();
  }
  return cachedMaintenanceMessage || 'Librika Integrated Library & ERP is currently undergoing scheduled database maintenance and security upgrades. All catalog loans, patron records, and transactions remain completely secure. Normal operations will resume shortly.';
}

async function getMaintenanceExceptions() {
  const now = Date.now();
  if (cachedMaintenanceMode === null || (now - lastCheckTime > CACHE_TTL)) {
    await fetchMaintenanceSettingsFromDb();
  }
  return cachedMaintenanceExceptions || [];
}

async function maintenanceMiddleware(req, res, next) {
  const now = Date.now();
  if (cachedMaintenanceMode === null || (now - lastCheckTime > CACHE_TTL)) {
    await fetchMaintenanceSettingsFromDb();
  }

  const clientIp = getClientIp(req);

  // 1. IP Allowlist Enforcement
  if (cachedIpRules && cachedIpRules.length > 0) {
    const isSuper = req.session && (req.session.role === 'super_admin' || req.session.role === 'superadmin');
    if (!isSuper) {
      const allowed = cachedIpRules.some(r => {
        const cleanCidr = String(r.cidr || '').trim();
        if (cleanCidr === '*' || cleanCidr === '0.0.0.0/0') return true;
        if (cleanCidr === clientIp) return true;
        if (clientIp.startsWith(cleanCidr.replace(/\/[0-9]+$/, ''))) return true;
        return false;
      });

      if (!allowed) {
        return res.status(403).send('Access denied: IP restriction active on this network.');
      }
    }
  }

  // 2. Maintenance Mode Enforcement
  if (cachedMaintenanceMode) {
    // Check if current authenticated session is allowed (Super Admin or Exception Whitelist)
    const isAllowed = isUserAllowedDuringMaintenance(req.session);
    if (isAllowed) {
      return next();
    }

    const path = req.path || '';

    // Exempt static assets and service workers
    if (
      path.startsWith('/static/') ||
      path.startsWith('/uploads/') ||
      path.startsWith('/favicon') ||
      path === '/sw.js' ||
      path === '/robots.txt' ||
      path === '/sitemap.xml' ||
      path.endsWith('.css') ||
      path.endsWith('.js') ||
      path.endsWith('.png') ||
      path.endsWith('.jpg') ||
      path.endsWith('.svg') ||
      path.endsWith('.ico') ||
      path.endsWith('.woff2') ||
      path.endsWith('.ttf')
    ) {
      return next();
    }

    // Exempt login pathways so authorized personnel (Super Admins and Whitelisted Exceptions) can submit credentials
    if (path === '/login') {
      if (req.method === 'POST') {
        // Allow POST /login to proceed to authController.postLogin where credentials are authenticated
        // and non-whitelisted users are strictly rejected with an explicit error
        return next();
      }
      // For GET /login:
      // If user ALREADY had an active session from before maintenance mode, but is NOT allowed,
      // destroy their session so they cannot bypass maintenance via existing cookies!
      if (req.session && req.session.user_id && !isAllowed) {
        try {
          req.session.destroy(() => {});
          res.clearCookie('connect.sid', { path: '/' });
        } catch (e) {}
      }
      return next();
    }

    if (path === '/logout') {
      return next();
    }

    // Allow /demo-login/ routes to reach authController.demoLogin where maintenance mode restriction
    // strictly validates user role and rejects non-superadmins/non-whitelisted users
    if (path.startsWith('/demo-login/')) {
      return next();
    }

    // 2FA challenge routes: allow only if the pending 2FA user is authorized
    if (path === '/login/2fa' || path === '/api/login/2fa/check' || path.startsWith('/api/2fa/check/')) {
      if (req.session && req.session.pending_2fa) {
        if (isUserAllowedDuringMaintenance(req.session.pending_2fa)) {
          return next();
        }
      }
    }

    // BLOCK ALL OTHER REQUESTS with HTTP 503 Service Unavailable
    res.status(503);
    res.setHeader('Retry-After', '30');

    const isApi = req.xhr ||
      (req.headers.accept && req.headers.accept.includes('application/json')) ||
      path.startsWith('/api/') ||
      path.startsWith('/super-admin/api/') ||
      path.startsWith('/student/api/') ||
      path.startsWith('/admin/api/');

    if (isApi) {
      return res.json({
        success: false,
        error: cachedMaintenanceMessage || 'Librika is currently undergoing scheduled database maintenance. Only authorized maintenance accounts may access.',
        maintenance_mode: true
      });
    }

    return res.render('maintenance', {
      layout: false,
      title: 'Scheduled Maintenance - Librika',
      message: cachedMaintenanceMessage
    });
  }

  next();
}

module.exports = maintenanceMiddleware;
module.exports.maintenanceMiddleware = maintenanceMiddleware;
module.exports.isMaintenanceModeActive = isMaintenanceModeActive;
module.exports.isUserAllowedDuringMaintenance = isUserAllowedDuringMaintenance;
module.exports.getMaintenanceMessage = getMaintenanceMessage;
module.exports.getMaintenanceExceptions = getMaintenanceExceptions;
module.exports.setMaintenanceCache = setMaintenanceCache;
module.exports.addMaintenanceException = addMaintenanceException;
module.exports.removeMaintenanceException = removeMaintenanceException;
module.exports.invalidateMaintenanceCache = invalidateMaintenanceCache;
