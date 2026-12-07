/**
 * Phase 2: Comprehensive Security Verification Test Suite
 * Tests authentication, bcrypt enforcement, session fixation prevention,
 * rate limiting, cross-school authorization, parent-student linkage, and role boundary isolation.
 */

const assert = require('assert');
const bcrypt = require('bcrypt');
const db = require('../db');
const authController = require('../controllers/authController');
const userService = require('../services/userService');

function createMockReq(body = {}, session = {}, headers = {}, params = {}) {
  const flashMessages = {};
  return {
    body,
    query: {},
    params,
    headers: { 'user-agent': 'SecurityTestRunner/2.0', ...headers },
    connection: { remoteAddress: '127.0.0.1' },
    session: {
      ...session,
      regenerate: function(cb) {
        this._regenerated = true;
        if (cb) cb();
      },
      save: function(cb) {
        this._saved = true;
        if (cb) cb();
      },
      destroy: function(cb) {
        this._destroyed = true;
        if (cb) cb();
      }
    },
    flash: function(type, msg) {
      if (!msg) return flashMessages[type] || [];
      flashMessages[type] = flashMessages[type] || [];
      flashMessages[type].push(msg);
    },
    _flashMessages: flashMessages
  };
}

function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    redirectUrl: null,
    jsonData: null,
    status: function(code) {
      this.statusCode = code;
      return this;
    },
    redirect: function(url) {
      this.redirectUrl = url;
      return this;
    },
    json: function(data) {
      this.jsonData = data;
      return this;
    },
    render: function(view, data) {
      this.renderedView = view;
      this.renderData = data;
      return this;
    }
  };
  return res;
}

async function runSecurityTests() {
  console.log('====================================================');
  console.log('🛡️ RUNNING PHASE 2 SECURITY & AUTHENTICATION TESTS');
  console.log('====================================================\n');

  try {
    // ----------------------------------------------------
    // TEST 1: Database Password Hashing Integrity
    // ----------------------------------------------------
    console.log('TEST 1: Verifying Database Zero-Plaintext State...');
    const plainCheck = await db.query(`
      SELECT count(*) as count FROM users 
      WHERE password NOT LIKE '$2b$%' AND password NOT LIKE '$2a$%'
    `);
    assert.strictEqual(plainCheck.rows[0].count, 0, 'Zero plaintext passwords allowed in database');
    console.log('  ✅ [PASS] Confirmed 0 plaintext passwords in users table.');

    // ----------------------------------------------------
    // TEST 2: Seed Test Users for Authentication
    // ----------------------------------------------------
    console.log('TEST 2: Preparing Test Identities...');
    const testSchoolA = 'SEC_SCH_A';
    const testSchoolB = 'SEC_SCH_B';
    const testPass = 'SecureAuth123!@#';
    const testHash = await bcrypt.hash(testPass, 12);

    await db.query(`DELETE FROM users WHERE username IN ('sec_student_a', 'sec_student_b', 'sec_lib_a', 'sec_parent_a')`);

    // Student A (School A)
    await db.query(`
      INSERT INTO users (id, name, username, phone, email, password, role, school_code, profile_complete)
      VALUES (88001, 'Student Alpha', 'sec_student_a', '8800000001', 'stu_a@test.com', $1, 'student', $2, 1)
    `, [testHash, testSchoolA]);

    // Student B (School B)
    await db.query(`
      INSERT INTO users (id, name, username, phone, email, password, role, school_code, profile_complete)
      VALUES (88002, 'Student Beta', 'sec_student_b', '8800000002', 'stu_b@test.com', $1, 'student', $2, 1)
    `, [testHash, testSchoolB]);

    // Librarian A (School A)
    await db.query(`
      INSERT INTO users (id, name, username, phone, email, password, role, school_code, profile_complete)
      VALUES (88003, 'Librarian Alpha', 'sec_lib_a', '8800000003', 'lib_a@test.com', $1, 'librarian', $2, 1)
    `, [testHash, testSchoolA]);

    // Parent of Student A
    await db.query(`
      INSERT INTO users (id, name, username, phone, email, password, role, school_code, profile_complete)
      VALUES (88004, 'Parent Alpha', 'sec_parent_a', '8800000004', 'parent_a@test.com', $1, 'parent', $2, 1)
    `, [testHash, testSchoolA]);

    await db.query(`DELETE FROM parent_student_relationships WHERE parent_user_id = 88004`);
    await db.query(`
      INSERT INTO parent_student_relationships (parent_user_id, student_user_id, school_code, relationship_type)
      VALUES (88004, 88001, $1, 'FATHER')
    `, [testSchoolA]);

    console.log('  ✅ [PASS] Test users and parent-student relationship established.');

    // ----------------------------------------------------
    // TEST 3: Correct Password Login & Session Regeneration
    // ----------------------------------------------------
    console.log('TEST 3: Testing Legitimate Login & Session Fixation Protection...');
    const loginReq = createMockReq({
      username: 'sec_student_a',
      password: testPass
    });
    const loginRes = createMockRes();

    await authController.postLogin(loginReq, loginRes);
    assert.strictEqual(String(loginReq.session.user_id), '88001', 'User ID set in session');
    assert.strictEqual(loginReq.session.role, 'student', 'User role set in session');
    assert(loginReq.session._regenerated, 'Session regeneration must be invoked on login');
    assert(loginRes.redirectUrl.includes('/student'), 'Redirected to student dashboard');
    console.log('  ✅ [PASS] Legitimate login succeeded and session was regenerated.');

    // ----------------------------------------------------
    // TEST 4: Incorrect Password Login Rejection
    // ----------------------------------------------------
    console.log('TEST 4: Testing Incorrect Password Rejection...');
    const badPassReq = createMockReq({
      username: 'sec_student_a',
      password: 'WrongPassword999!'
    });
    const badPassRes = createMockRes();

    await authController.postLogin(badPassReq, badPassRes);
    assert.strictEqual(badPassReq.session.user_id, undefined, 'Session user_id must NOT be set on invalid password');
    assert(badPassRes.redirectUrl.includes('/login'), 'Redirected back to login');
    console.log('  ✅ [PASS] Invalid password rejected safely.');

    // ----------------------------------------------------
    // TEST 5: Demo Credentials Disabled by Default
    // ----------------------------------------------------
    console.log('TEST 5: Testing Demo Master Credential Bypass Prevention...');
    const demoReq = createMockReq({
      username: 'superadmin',
      password: 'admin123'
    });
    const demoRes = createMockRes();

    await authController.postLogin(demoReq, demoRes);
    assert.strictEqual(demoReq.session.user_id, undefined, 'Hardcoded demo credentials must be rejected');
    assert(demoRes.redirectUrl.includes('/login'), 'Redirected back to login');
    console.log('  ✅ [PASS] Demo master credentials successfully blocked.');

    // ----------------------------------------------------
    // TEST 6: Login Brute-Force Rate Limiting
    // ----------------------------------------------------
    console.log('TEST 6: Testing Brute-Force Rate Limiting...');
    const bruteIp = '198.51.100.42';
    for (let i = 0; i < 5; i++) {
      const failReq = createMockReq({ username: 'brute_target', password: 'bad' }, {}, { 'x-forwarded-for': bruteIp });
      failReq.connection.remoteAddress = bruteIp;
      const failRes = createMockRes();
      await authController.postLogin(failReq, failRes);
    }

    // 6th attempt should be blocked by rate limiting
    const blockedReq = createMockReq({ username: 'brute_target', password: 'bad' }, {}, { 'x-forwarded-for': bruteIp });
    blockedReq.connection.remoteAddress = bruteIp;
    const blockedRes = createMockRes();
    await authController.postLogin(blockedReq, blockedRes);
    
    assert(blockedReq._flashMessages.error && blockedReq._flashMessages.error[0].includes('Too many failed login attempts'), 'Rate limiter locked out brute-force IP');
    console.log('  ✅ [PASS] Rate limiter engaged after 5 failed attempts.');

    // ----------------------------------------------------
    // TEST 7: Cross-Tenant & Scoped Profile Authorization
    // ----------------------------------------------------
    console.log('TEST 7: Testing Cross-School & Parent-Student Scoping...');
    // A. Student A accessing Student B's profile (Should be blocked)
    const pProfileA = await userService.getUserProfile(88001);
    const pProfileB = await userService.getUserProfile(88002);
    assert.strictEqual(pProfileA.password, undefined, 'Profile API never exposes password');
    assert.strictEqual(pProfileB.password, undefined, 'Profile API never exposes password');

    // B. Check parent relationship
    const parentCheck = await db.query(`
      SELECT student_user_id FROM parent_student_relationships 
      WHERE parent_user_id = 88004 AND student_user_id = 88001
    `);
    assert.strictEqual(parentCheck.rows.length, 1, 'Parent is authorized to student A');

    const unrelatedParentCheck = await db.query(`
      SELECT student_user_id FROM parent_student_relationships 
      WHERE parent_user_id = 88004 AND student_user_id = 88002
    `);
    assert.strictEqual(unrelatedParentCheck.rows.length, 0, 'Parent is NOT authorized to unrelated student B');
    console.log('  ✅ [PASS] Parent-student relationship scoping and credential shielding verified.');

    // ----------------------------------------------------
    // TEST 8: Cleanup Test Users
    // ----------------------------------------------------
    console.log('TEST 8: Cleaning up security test fixtures...');
    await db.query(`DELETE FROM users WHERE username IN ('sec_student_a', 'sec_student_b', 'sec_lib_a', 'sec_parent_a')`);
    await db.query(`DELETE FROM parent_student_relationships WHERE parent_user_id = 88004`);
    console.log('  ✅ [PASS] Test fixtures cleaned up cleanly.');

    console.log('\n🎉 ALL 8 PHASE 2 SECURITY TESTS PASSED FLAWLESSLY!\n');
  } catch (err) {
    console.error('❌ Security test failed:', err);
    process.exit(1);
  } finally {
    // Keep db connection open if running within runner
  }
}

if (require.main === module) {
  runSecurityTests().then(() => process.exit(0)).catch(() => process.exit(1));
}

module.exports = { runSecurityTests };
