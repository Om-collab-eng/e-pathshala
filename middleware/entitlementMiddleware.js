/**
 * middleware/entitlementMiddleware.js
 * Enforces Role-Based Access Control (RBAC) and Subscription Plan Entitlements.
 *
 * Validates:
 * 1. Active subscription and feature entitlement (School/Tenant level)
 * 2. User role and specific permissions (User level)
 * 3. School and tenant scope
 */

const subscriptionService = require('../services/subscriptionService');

/**
 * Middleware to require a specific feature entitlement under the school's active plan.
 * Super Admins bypass plan restrictions to allow global system administration.
 */
function requireEntitlement(featureKey) {
  return async (req, res, next) => {
    try {
      const userRole = String(
        req.session?.role ||
        req.session?.user?.role ||
        req.user?.role ||
        ''
      ).toLowerCase().trim();

      // Super Admin bypass: Global administrator has unrestricted access
      if (userRole === 'super_admin' || userRole === 'superadmin') {
        return next();
      }

      const schoolCode = req.session?.school_code ||
                         req.session?.user?.school_code ||
                         req.user?.school_code ||
                         'GLOBAL';

      const isEntitled = await subscriptionService.isFeatureEntitled(schoolCode, featureKey);
      if (isEntitled) {
        return next();
      }

      const requiredPlanId = subscriptionService.getRequiredPlanForFeature(featureKey);
      const requiredPlan = subscriptionService.PLANS[requiredPlanId] || { name: requiredPlanId };
      const sub = await subscriptionService.getSchoolSubscription(schoolCode);
      const curPlanName = (sub && sub.plan && sub.plan.name) || (sub && sub.plan_id) || 'Freemium';

      const pathStr = req.path || req.originalUrl || req.url || '';
      const isApi = req.xhr ||
                    pathStr.startsWith('/api') ||
                    pathStr.includes('/api/') ||
                    Boolean(req.headers && req.headers.accept && req.headers.accept.includes('application/json'));

      if (isApi) {
        return res.status(403).json({
          status: 'error',
          code: 'PLAN_UPGRADE_REQUIRED',
          error: 'PLAN_UPGRADE_REQUIRED',
          message: `The '${featureKey}' feature is not included in your current ${curPlanName} plan. Upgrade to ${requiredPlan.name} to unlock this capability.`,
          feature: featureKey,
          required_tier: requiredPlanId,
          requiredPlan: requiredPlan.name,
          currentPlan: curPlanName,
          schoolCode: schoolCode
        });
      }

      // Web view: render plan upgrade required screen
      return res.status(403).render('plan_upgrade_required', {
        title: 'Upgrade Required — Librika',
        feature: featureKey,
        requiredPlan: requiredPlan,
        currentPlan: (sub && sub.plan) || { name: curPlanName },
        schoolCode: schoolCode,
        user: req.session?.user || { role: userRole }
      });
    } catch (err) {
      console.error('[entitlementMiddleware] Error:', err);
      return next(err);
    }
  };
}

/**
 * Middleware verifying both user role AND subscription entitlement
 */
function requireRoleAndEntitlement(allowedRoles = [], featureKey = null) {
  return async (req, res, next) => {
    try {
      const userRole = String(
        req.session?.role ||
        req.session?.user?.role ||
        req.user?.role ||
        ''
      ).toLowerCase().trim();

      // 1. Super Admin bypass
      if (userRole === 'super_admin' || userRole === 'superadmin') {
        return next();
      }

      // 2. Role Check
      const normalizedAllowed = allowedRoles.map(r => String(r).toLowerCase().trim());
      if (normalizedAllowed.length > 0 && !normalizedAllowed.includes(userRole)) {
        const isApi = req.xhr ||
                      req.path.startsWith('/api') ||
                      req.path.includes('/api/') ||
                      (req.headers.accept && req.headers.accept.includes('application/json'));
        if (isApi) {
          return res.status(403).json({
            error: 'PERMISSION_DENIED',
            message: `User role '${userRole}' is not permitted to perform this action.`
          });
        }
        return res.status(403).render('404', {
          title: 'Access Restricted',
          message: `Your account role (${userRole}) is not authorized for this resource.`
        });
      }

      // 3. Entitlement Check if featureKey provided
      if (featureKey) {
        const schoolCode = req.session?.school_code ||
                           req.session?.user?.school_code ||
                           req.user?.school_code ||
                           'GLOBAL';

        const isEntitled = await subscriptionService.isFeatureEntitled(schoolCode, featureKey);
        if (!isEntitled) {
          const requiredPlanId = subscriptionService.getRequiredPlanForFeature(featureKey);
          const requiredPlan = subscriptionService.PLANS[requiredPlanId] || { name: requiredPlanId };
          const sub = await subscriptionService.getSchoolSubscription(schoolCode);

          const curPlanName = (sub && sub.plan && sub.plan.name) || (sub && sub.plan_id) || 'Freemium';
          const pathStr = req.path || req.originalUrl || req.url || '';
          const isApi = req.xhr ||
                        pathStr.startsWith('/api') ||
                        pathStr.includes('/api/') ||
                        Boolean(req.headers && req.headers.accept && req.headers.accept.includes('application/json'));

          if (isApi) {
            return res.status(403).json({
              status: 'error',
              code: 'PLAN_UPGRADE_REQUIRED',
              error: 'PLAN_UPGRADE_REQUIRED',
              message: `The '${featureKey}' feature requires the ${requiredPlan.name} plan.`,
              feature: featureKey,
              required_tier: requiredPlanId,
              requiredPlan: requiredPlan.name,
              currentPlan: curPlanName
            });
          }

          return res.status(403).render('plan_upgrade_required', {
            title: 'Upgrade Required — Librika',
            feature: featureKey,
            requiredPlan: requiredPlan,
            currentPlan: (sub && sub.plan) || { name: curPlanName },
            schoolCode: schoolCode,
            user: req.session?.user || { role: userRole }
          });
        }
      }

      return next();
    } catch (err) {
      console.error('[requireRoleAndEntitlement] Error:', err);
      return next(err);
    }
  };
}

module.exports = {
  requireEntitlement,
  requireRoleAndEntitlement
};
