/**
 * middleware/rbacMiddleware.js
 * Enforces Role-Based Access Control (RBAC) at the route and API level.
 */

const { getUserEffectivePermissions } = require('../services/rbacService');
const { isSuperAdmin } = require('./roleHome');

function isApiRequest(req) {
  return Boolean(
    (req.path && req.path.startsWith('/api/')) ||
    (req.originalUrl && req.originalUrl.includes('/api/')) ||
    req.xhr ||
    (req.headers.accept && req.headers.accept.includes('json'))
  );
}

/**
 * Resolve the authenticated user's tenant school_code.
 */
function getTenantSchoolCode(req) {
  return String((req.session && req.session.school_code) || '').trim();
}

/**
 * Middleware requiring authenticated session (returns 401 JSON for APIs).
 */
function requireAuthApi(req, res, next) {
  if (!req.session || !req.session.user_id) {
    if (isApiRequest(req)) {
      return res.status(401).json({ success: false, status: 'error', error: 'Authentication required. Please log in.', message: 'Authentication required. Please log in.' });
    }
    if (req.flash) req.flash('error_msg', 'Please log in to access this page');
    return res.redirect('/login');
  }
  return next();
}

/**
 * Middleware enforcing strict school_code tenant isolation on requests.
 * Rejects attempts by non-super-admin users to target another school_code via query/body.
 */
function enforceTenantIsolation(req, res, next) {
  if (!req.session || !req.session.user_id) {
    return res.status(401).json({ success: false, status: 'error', error: 'Authentication required.' });
  }
  if (isSuperAdmin(req.session.role)) {
    return next();
  }
  const sessionSchool = getTenantSchoolCode(req);
  if (!sessionSchool) {
    return res.status(403).json({ success: false, status: 'error', error: 'Access Denied: Missing school_code tenant context.' });
  }
  const requestedSchool = (req.body && req.body.school_code) || (req.query && req.query.school_code);
  if (requestedSchool && String(requestedSchool).trim().toUpperCase() !== sessionSchool.toUpperCase()) {
    return res.status(403).json({
      success: false,
      status: 'error',
      error: 'Tenant Isolation Violation: Cross-school access is forbidden.'
    });
  }
  req.tenantSchoolCode = sessionSchool;
  return next();
}

/**
 * Middleware factory requiring a specific permission code or any of an array of permission codes.
 * Example: router.post('/users/create', requirePermission('users.create'), handler);
 * Example: router.post('/books/:id/edit', requirePermission(['books.edit', 'books.copies']), handler);
 */
function requirePermission(permissionCodeOrList) {
  const requiredList = Array.isArray(permissionCodeOrList) ? permissionCodeOrList : [permissionCodeOrList];
  return async (req, res, next) => {
    // 1. Check Authentication (401)
    if (!req.session || !req.session.user_id) {
      if (isApiRequest(req)) {
        return res.status(401).json({ success: false, status: 'error', error: 'Authentication required. Please log in.', message: 'Authentication required. Please log in.' });
      }
      if (req.flash) req.flash('error_msg', 'Please log in to access this page');
      return res.redirect('/login');
    }

    const role = req.session.role;

    // 2. Super Admin always bypasses all permission checks
    if (isSuperAdmin(role)) {
      return next();
    }

    // 3. Compute User Effective Permissions
    try {
      const userPerms = await getUserEffectivePermissions(req.session.user_id, role);
      const permCodes = (userPerms || []).map(p => typeof p === 'string' ? p : p.code);
      req.userPermissions = permCodes;
      req.session.permissions = permCodes;
      if (res.locals) res.locals.userPermissions = permCodes;

      const allowed = permCodes.includes('*') || requiredList.some(code => permCodes.includes(code));
      if (allowed) {
        return next();
      }

      // 4. Access Denied (403)
      const permLabel = requiredList.join(' or ');
      if (isApiRequest(req)) {
        return res.status(403).json({
          success: false,
          status: 'error',
          requiredPermission: requiredList,
          error: `Access Denied: You lack the required permission (${permLabel}) to perform this action.`,
          message: `Access Denied: You lack the required permission (${permLabel}) to perform this action.`
        });
      }

      if (req.flash) req.flash('error_msg', `You do not have permission (${permLabel}) to access that resource.`);
      return res.redirect('/admin');
    } catch (err) {
      console.error('RBAC Middleware error:', err);
      return res.status(500).json({ success: false, status: 'error', error: 'Internal server error evaluating permissions.' });
    }
  };
}

module.exports = {
  requirePermission,
  requireAnyPermission: requirePermission,
  requireAuthApi,
  enforceTenantIsolation,
  getTenantSchoolCode
};
