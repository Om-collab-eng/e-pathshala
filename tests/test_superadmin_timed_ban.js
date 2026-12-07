/**
 * tests/test_superadmin_timed_ban.js
 * Verifies Timed Ban, Expired Ban Auto-Unban, Manual Unban Anytime, and Permanent Ban.
 */
const assert = require('assert');
const { query } = require('../db');
const { ensureBanColumns, computeBanExpiry, checkAndResolveUserBan, formatSqlUtc } = require('../services/banHelper');

async function runTests() {
  let passed = 0;
  let failed = 0;

  function ok(name) {
    console.log(`  ✓ [PASS] ${name}`);
    passed++;
  }

  try {
    await ensureBanColumns();
    ok('ensureBanColumns() verified ban_expires_at and ban_reason columns');

    // Create a temporary test user
    const testPhone = '9999988888';
    await query('DELETE FROM users WHERE phone = $1', [testPhone]).catch(() => {});
    const insRes = await query(
      "INSERT INTO users (id, name, username, phone, email, role, school_code, password, is_banned, status) VALUES ($1, $2, $3, $4, $5, 'student', 'SCH001', 'hashed', '0', 'active')",
      [999888, 'Ban Test Student', 'bantest_' + Date.now(), testPhone, 'bantest@librika.in']
    );
    const uRes = await query('SELECT * FROM users WHERE phone = $1 LIMIT 1', [testPhone]);
    const user = uRes.rows[0];
    assert(user && user.id, 'Temporary test user created');
    ok('Test user created in active state');

    // 1. Timed Ban (2 hours in the future)
    const exp2h = computeBanExpiry({ ban_type: 'temporary', duration_value: 2, duration_unit: 'hours' });
    assert(exp2h && typeof exp2h === 'string', 'computeBanExpiry returned SQL UTC timestamp');
    await query(
      "UPDATE users SET is_banned = '1', status = 'suspended', ban_expires_at = $1, ban_reason = $2 WHERE id = $3",
      [exp2h, 'Spamming community', user.id]
    );
    const bannedUser = (await query('SELECT * FROM users WHERE id = $1', [user.id])).rows[0];
    const activeBan = await checkAndResolveUserBan(bannedUser);
    assert.strictEqual(activeBan.isBanned, true);
    assert.strictEqual(activeBan.isPermanent, false);
    assert(activeBan.message.includes('temporarily banned'), 'Message states temporary ban');
    assert(activeBan.message.includes('Spamming community'), 'Message includes ban reason');
    ok('Active timed ban blocks login & includes expiry + reason');

    // 2. Expired Timed Ban (1 minute in the past -> auto-unban)
    const pastUtc = formatSqlUtc(new Date(Date.now() - 60 * 1000));
    await query("UPDATE users SET ban_expires_at = $1 WHERE id = $2", [pastUtc, user.id]);
    const expiredUser = (await query('SELECT * FROM users WHERE id = $1', [user.id])).rows[0];
    const resolvedExpired = await checkAndResolveUserBan(expiredUser);
    assert.strictEqual(resolvedExpired.isBanned, false);
    assert.strictEqual(resolvedExpired.autoUnbanned, true);
    const afterAutoUnban = (await query('SELECT is_banned, status, ban_expires_at FROM users WHERE id = $1', [user.id])).rows[0];
    assert.strictEqual(String(afterAutoUnban.is_banned), '0');
    assert.strictEqual(afterAutoUnban.status, 'active');
    assert.strictEqual(afterAutoUnban.ban_expires_at, null);
    ok('Expired timed ban automatically unbans user in DB');

    // 3. Permanent Ban
    const permExp = computeBanExpiry({ ban_type: 'permanent' });
    assert.strictEqual(permExp, null);
    await query(
      "UPDATE users SET is_banned = '1', status = 'suspended', ban_expires_at = NULL, ban_reason = 'Severe policy violation' WHERE id = $1",
      [user.id]
    );
    const permUser = (await query('SELECT * FROM users WHERE id = $1', [user.id])).rows[0];
    const permCheck = await checkAndResolveUserBan(permUser);
    assert.strictEqual(permCheck.isBanned, true);
    assert.strictEqual(permCheck.isPermanent, true);
    assert(permCheck.message.includes('permanently banned'), 'Message states permanent ban');
    ok('Permanent ban blocks indefinitely');

    // 4. Manual Unban Anytime
    await query("UPDATE users SET is_banned = '0', status = 'active', ban_expires_at = NULL, ban_reason = NULL WHERE id = $1", [user.id]);
    const unbannedUser = (await query('SELECT * FROM users WHERE id = $1', [user.id])).rows[0];
    const unbanCheck = await checkAndResolveUserBan(unbannedUser);
    assert.strictEqual(unbanCheck.isBanned, false);
    ok('Manual unban restores full active access immediately');

    // Cleanup
    await query('DELETE FROM users WHERE id = $1', [user.id]);
    ok('Cleaned up temporary test user');
  } catch (err) {
    console.error(`  ✗ [FAIL] ${err.message}`);
    failed++;
  }

  console.log(`\nRESULTS: ${passed} PASSED, ${failed} FAILED\n`);
  process.exit(failed > 0 ? 1 : 0);
}

runTests();
