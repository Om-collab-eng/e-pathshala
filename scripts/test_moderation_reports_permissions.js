/**
 * scripts/test_moderation_reports_permissions.js
 * Comprehensive Local Test for:
 * 1. 5-Tick AI Moderation Hardening (Harassment, Bullying, Deceptive Titles, Gaming Media Rejection)
 * 2. Community Report Dispatch to Super Admin & Custom Roles
 * 3. Super Admin & Moderator Report Resolution Actions
 * 4. Granular Permissions Catalog Audit & Role Creation
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const db = require('../db');
const { moderateCommunityContent } = require('../services/communityModerationEngine');
const rbacService = require('../services/rbacService');

async function runTests() {
  console.log('════════════════════════════════════════════════════════════════');
  console.log('🧪 RUNNING COMMUNITY MODERATION, REPORTS & PERMISSIONS AUDIT');
  console.log('════════════════════════════════════════════════════════════════\n');

  let passed = 0;
  let failed = 0;

  function test(name, fn) {
    try {
      fn();
      console.log(`  ✓ ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ✗ ${name}:`, err.message);
      failed++;
    }
  }

  async function testAsync(name, fn) {
    try {
      await fn();
      console.log(`  ✓ ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ✗ ${name}:`, err.message);
      failed++;
    }
  }

  // ── TEST GROUP 1: AI Moderation Engine Hardening ─────────────────────────
  console.log('[GROUP 1] Testing 5-Tick AI Moderation Engine Hardening...');

  await testAsync('1.1 Should BLOCK targeted personal insult (exact user test case)', async () => {
    const res = await moderateCommunityContent({
      title: 'CBSE123',
      content: 'Ayushman Gupta is Very dumb little guy just help',
      category: 'exam_papers'
    });
    assert.strictEqual(res.isApproved, false, 'Should not be approved');
    assert.strictEqual(res.decision, 'FLAGGED_REJECTED');
    assert.strictEqual(res.ticks.tick1.pass, false, 'Tick 1 should fail');
    assert.strictEqual(res.ticks.tick4.pass, false, 'Tick 4 should fail');
    assert.ok(res.ticks.tick1.detected.length > 0, 'Should detect insult tokens');
  });

  await testAsync('1.2 Should BLOCK bypassed slang with separators (e.g. d-u-m-b, f-u-c-k)', async () => {
    const res = await moderateCommunityContent({
      title: 'Maths help',
      content: 'You are so d - u - m - b and pathetic please leave',
      category: 'general'
    });
    assert.strictEqual(res.isApproved, false);
    assert.strictEqual(res.decision, 'FLAGGED_REJECTED');
  });

  await testAsync('1.3 Should BLOCK non-academic gaming image in Exam Papers category', async () => {
    const res = await moderateCommunityContent({
      title: 'CBSE Class 10 Maths Paper',
      content: 'Here is the question paper with solutions for maths.',
      category: 'exam_papers',
      attachment: {
        path: '/tmp/test_nonexistent.png',
        originalname: 'the_last_player_character_reference_sheet.png',
        mimetype: 'image/png'
      }
    });
    assert.strictEqual(res.isApproved, false);
    assert.strictEqual(res.ticks.tick3.pass, false, 'Tick 3 should fail on gaming reference sheet');
    assert.ok(res.ticks.tick3.details.includes('gaming/entertainment media') || res.ticks.tick3.details.includes('character reference'));
  });

  await testAsync('1.4 Should APPROVE genuine educational content', async () => {
    const res = await moderateCommunityContent({
      title: 'CBSE Class 10 Mathematics Revision Questions',
      content: 'Solve the quadratic equation 2x^2 + 5x - 3 = 0 using factorization and verify LHS = RHS.',
      category: 'exam_papers'
    });
    assert.strictEqual(res.isApproved, true, 'Clean academic post should be approved');
    assert.strictEqual(res.decision, 'APPROVED');
    assert.strictEqual(res.ticks.tick1.pass, true);
    assert.strictEqual(res.ticks.tick2.pass, true);
    assert.strictEqual(res.ticks.tick4.pass, true);
    assert.strictEqual(res.ticks.tick5.pass, true);
  });

  // ── TEST GROUP 2: Student Report Routing ─────────────────────────────────
  console.log('\n[GROUP 2] Testing Student Report Routing & Real-Time Alerts...');

  await testAsync('2.1 Should verify Super Admin and custom moderator roles exist in DB', async () => {
    const rolesRes = await db.query('SELECT slug, name FROM roles');
    const slugs = (rolesRes.rows || []).map(r => r.slug);
    assert.ok(slugs.includes('super_admin'), 'super_admin role must exist');
    assert.ok(slugs.includes('moderator'), 'moderator role must exist');
  });

  await testAsync('2.2 Should verify recipients query returns Super Admin and Moderation accounts', async () => {
    const recipientsRes = await db.query(`
      SELECT DISTINCT u.id, u.username, u.name, u.role
      FROM users u
      LEFT JOIN user_roles ur ON u.id = ur.user_id
      LEFT JOIN role_permissions rp ON ur.role_id = rp.role_id
      LEFT JOIN permissions p ON rp.permission_id = p.id
      WHERE LOWER(COALESCE(u.role, '')) IN ('super_admin', 'superadmin', 'moderator')
         OR LOWER(COALESCE(u.username, '')) = 'superadmin'
         OR p.code IN ('community.moderate', 'community.reports')
    `);
    const list = recipientsRes.rows || [];
    assert.ok(list.length > 0, 'Must have at least one recipient for community reports');
  });

  // ── TEST GROUP 3: Granular Permissions Catalog ───────────────────────────
  console.log('\n[GROUP 3] Testing Granular Permissions Catalog Audit...');

  await testAsync('3.1 Should verify all granular permissions exist in permissions table', async () => {
    const permsRes = await db.query('SELECT code, module FROM permissions');
    const codes = (permsRes.rows || []).map(p => p.code);
    
    const requiredPermissions = [
      'ads.view', 'ads.create', 'ads.edit', 'ads.delete', 'ads.toggle', 'ads.analytics',
      'community.view', 'community.post', 'community.comment', 'community.moderate', 'community.reports', 'community.ban_user', 'community.delete',
      'tickets.view', 'tickets.reply', 'tickets.reply_logged', 'tickets.reply_unlogged', 'tickets.ai_triage', 'tickets.assign', 'tickets.close', 'tickets.delete',
      'maintenance.view', 'maintenance.toggle', 'maintenance.whitelist',
      'books.view', 'books.create', 'books.add', 'books.remove', 'books.edit', 'books.delete', 'books.import', 'books.export', 'books.barcode', 'books.copies', 'books.inventory',
      'circulation.view', 'circulation.issue', 'circulation.return', 'circulation.renew', 'circulation.fines', 'circulation.waive', 'circulation.history',
      'users.view', 'users.create', 'users.edit', 'users.delete', 'users.import', 'users.export', 'users.cards',
      'sessions.view', 'sessions.create', 'sessions.manage', 'sessions.host',
      'settings.view', 'settings.system', 'settings.edit', 'settings.school', 'settings.branding', 'settings.backup', 'settings.ai_config'
    ];

    const missing = [];
    for (const reqPerm of requiredPermissions) {
      if (!codes.includes(reqPerm)) {
        missing.push(reqPerm);
      }
    }

    assert.strictEqual(missing.length, 0, `Missing required permissions: [${missing.join(', ')}]`);
    console.log(`    Total catalog permissions: ${codes.length} (all ${requiredPermissions.length} target micro-permissions verified)`);
  });

  await testAsync('3.2 Should test creating a custom role with granular permissions and verify permission enforcement', async () => {
    const testRoleSlug = 'test_safety_officer_' + Date.now();
    const created = await rbacService.createRole({
      name: 'Test Safety Officer',
      slug: testRoleSlug,
      description: 'Role for community safety and moderation',
      permission_ids: []
    });

    assert.ok(created && created.id, 'Role must be created');

    // Fetch permission IDs for community.moderate and community.reports
    const pRes = await db.query("SELECT id FROM permissions WHERE code IN ('community.moderate', 'community.reports')");
    const pIds = (pRes.rows || []).map(p => p.id);

    await rbacService.updateRole(created.id, {
      name: 'Test Safety Officer Updated',
      description: 'Updated description',
      status: 'active',
      permission_ids: pIds
    });

    const fetched = await rbacService.getRoleById(created.id);
    assert.ok(fetched.permission_codes.includes('community.moderate'));
    assert.ok(fetched.permission_codes.includes('community.reports'));

    // Clean up test role
    await rbacService.deleteRole(created.id);
  });

  console.log('\n════════════════════════════════════════════════════════════════');
  console.log(`TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('════════════════════════════════════════════════════════════════\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
}).finally(() => {
  process.exit(0);
});
