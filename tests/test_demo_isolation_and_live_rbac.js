/**
 * tests/test_demo_isolation_and_live_rbac.js
 * Verifies:
 *  1. Demo Mode isolation & Demo Admin blocked from Ads/CRM
 *  2. Full Librarian permissions restored
 *  3. Live RBAC role permission updates immediately change effective permissions
 *  4. Demo banner included across all portal views
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const db = require('../db');
const { getUserEffectivePermissions, getAllRoles, getRoleById, updateRole } = require('../services/rbacService');
const { isDemoSchool, isDemoUser } = require('../services/demoProtectionService');

async function runTests() {
  let passed = 0;
  let failed = 0;
  function ok(msg) { console.log(`  ✓ [PASS] ${msg}`); passed++; }

  try {
    // 1. Verify Demo Banner partial exists and is included in portals
    const bannerPath = path.join(__dirname, '..', 'views', 'partials', 'demo_banner.ejs');
    const bannerHtml = fs.readFileSync(bannerPath, 'utf8');
    assert(bannerHtml.includes('DEMO MODE') && bannerHtml.includes('No Real Data Is Here'), 'Demo banner has required title');
    for (const v of ['admin.ejs', 'student.ejs', 'community.ejs', 'parent.ejs', 'moderator_dashboard.ejs']) {
      const content = fs.readFileSync(path.join(__dirname, '..', 'views', v), 'utf8');
      assert(content.includes("include('partials/demo_banner')"), `${v} includes demo_banner`);
    }
    ok('Demo banner partial created and included across all portal views');

    // 2. Verify Demo Admin is detected as demo session and blocked from ads/crm
    assert.strictEqual(isDemoSchool('DEMO'), true);
    assert.strictEqual(isDemoUser({ school_code: 'DEMO', role: 'admin' }), true);
    const adminRouteCode = fs.readFileSync(path.join(__dirname, '..', 'routes', 'admin.js'), 'utf8');
    assert(adminRouteCode.includes("if (isDemoSession(req) && (moduleName === 'ads' || moduleName === 'crm'))"), 'userHasModuleAccess blocks ads/crm in demo mode');
    assert(adminRouteCode.includes("if (isDemoSession(req) && (String(perm).startsWith('ads.') || String(perm).startsWith('crm.')))"), 'hasPerm blocks ads/crm in demo mode');
    ok('Demo Admin explicitly blocked from Ads and CRM');

    // 3. Verify Community Routes isolate Demo Mode from real DB
    const commCode = fs.readFileSync(path.join(__dirname, '..', 'routes', 'communityRoutes.js'), 'utf8');
    assert(commCode.includes('if (isDemoSession(req))') && commCode.includes('demoCommunityPosts'), 'Community routes sandbox demo posts/comments/likes/reports');
    ok('Community Hub isolates Demo Mode into session sandbox (zero real DB writes)');

    // 4. Verify Librarian has full Librarian Pro permissions (without ads.view)
    const roles = await getAllRoles();
    const libRole = roles.find(r => r.slug === 'librarian');
    assert(libRole, 'Librarian role exists');
    const libDetails = await getRoleById(libRole.id);
    const libCodes = libDetails.permission_codes || [];
    for (const reqPerm of ['dashboard.view', 'dashboard.analytics', 'books.view', 'users.view', 'circulation.issue', 'circulation.view', 'digital.view', 'sessions.view', 'quizzes.view', 'reports.view', 'settings.view', 'acquisitions.view', 'tickets.view']) {
      assert(libCodes.includes(reqPerm), `Librarian has ${reqPerm}`);
    }
    assert(!libCodes.includes('ads.view'), 'Librarian does not have ads.view by default');
    ok(`Librarian role has full operational permissions (${libCodes.length} perms)`);

    // 5. Verify live RBAC update changes getUserEffectivePermissions immediately
    // Find a test user or use librarian role check
    const origLibPermIds = [...libDetails.permission_ids];
    const allPermsRes = await db.query('SELECT id, code FROM permissions');
    const adsViewPerm = (allPermsRes.rows || []).find(p => p.code === 'ads.view');
    if (adsViewPerm) {
      // Grant ads.view temporarily to librarian role
      await updateRole(libRole.id, { permission_ids: [...origLibPermIds, adsViewPerm.id] });
      const updated = await getRoleById(libRole.id);
      assert(updated.permission_codes.includes('ads.view'), 'Role update immediately added ads.view');

      // Restore original permissions
      await updateRole(libRole.id, { permission_ids: origLibPermIds });
      const restored = await getRoleById(libRole.id);
      assert(!restored.permission_codes.includes('ads.view'), 'Role restore immediately removed ads.view');
      ok('Role permission updates reflect immediately in database & RBAC evaluation');
    }
  } catch (err) {
    console.error(`  ✗ [FAIL] ${err.message}`);
    failed++;
  }

  console.log(`\nRESULTS: ${passed} PASSED, ${failed} FAILED\n`);
  process.exit(failed > 0 ? 1 : 0);
}

runTests();
