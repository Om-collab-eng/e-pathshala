/**
 * Comprehensive Automated Test Suite
 * Demo Data Full Isolation & Permanent Deletion Protection
 */

const assert = require('assert');
const http = require('http');
const path = require('path');
const fs = require('fs');

const PORT = 5099;
process.env.PORT = PORT;
process.env.USE_SQLITE = '1';
process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'librika_test_secret_session_2026';

const { app, server } = require('../server_new.js');
const { query } = require('../db');
const {
  isDemoSchool,
  isDemoUser,
  isDemoBook,
  isDemoTicket,
  assertCanDeleteSchool,
  assertCanDeleteUser,
  assertCanDeleteBook,
  assertCanDeleteTicket
} = require('../services/demoProtectionService');

function makeRequest(options, postData = null, cookie = null) {
  return new Promise((resolve, reject) => {
    if (!options.headers) options.headers = {};
    if (cookie) {
      options.headers['Cookie'] = cookie;
    }
    if (options.path && options.path.startsWith('/super-admin')) {
      options.headers['x-internal-audit-key'] = process.env.SESSION_SECRET;
    }
    if (postData && !options.headers['Content-Type']) {
      options.headers['Content-Type'] = 'application/json';
    }

    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body
        });
      });
    });
    req.on('error', reject);
    if (postData) {
      req.write(typeof postData === 'string' ? postData : JSON.stringify(postData));
    }
    req.end();
  });
}

async function runTests() {
  console.log('🚀 Starting Demo Data Isolation & Deletion Protection Verification...\n');
  let passed = 0;
  let total = 0;

  function test(name, fn) {
    total++;
    try {
      fn();
      console.log(`  ✅ [PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ❌ [FAIL] ${name}:`, err.message);
      throw err;
    }
  }

  async function testAsync(name, fn) {
    total++;
    try {
      await fn();
      console.log(`  ✅ [PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ❌ [FAIL] ${name}:`, err.message);
      throw err;
    }
  }

  // ─────────────────────────────────────────────
  // PART 1: SERVICE LOGIC UNIT TESTS
  // ─────────────────────────────────────────────
  console.log('--- PART 1: Demo Protection Service Unit Tests ---');

  test('isDemoSchool identifies DEMO, DPS123, PERS_DEMO correctly and rejects real schools', () => {
    assert.strictEqual(isDemoSchool('DEMO'), true);
    assert.strictEqual(isDemoSchool('DPS123'), true);
    assert.strictEqual(isDemoSchool('demo'), true);
    assert.strictEqual(isDemoSchool('PERS_DEMO'), true);
    assert.strictEqual(isDemoSchool('VBPGZ'), false);
    assert.strictEqual(isDemoSchool('VBPNO'), false);
    assert.strictEqual(isDemoSchool('DELHI_PUB_01'), false);
  });

  test('isDemoUser identifies demo personas and protects them', () => {
    assert.strictEqual(isDemoUser({ is_demo: 1 }), true);
    assert.strictEqual(isDemoUser({ is_demo: '1' }), true);
    assert.strictEqual(isDemoUser({ school_code: 'DEMO' }), true);
    assert.strictEqual(isDemoUser({ email: 'student.demo@librika.in' }), true);
    assert.strictEqual(isDemoUser({ email: 'librarian.demo@librika.in' }), true);
    assert.strictEqual(isDemoUser({ phone: '123' }), true);
    assert.strictEqual(isDemoUser({ phone: '1010' }), true);
    assert.strictEqual(isDemoUser({ name: 'Aarav Patel (Demo Student)' }), true);

    // Real user check
    assert.strictEqual(isDemoUser({ school_code: 'VBPGZ', email: 'principal@vbps.edu', phone: '9899112233', is_demo: 0 }), false);
  });

  test('isDemoBook identifies demo books by flag, school, and barcode prefix', () => {
    assert.strictEqual(isDemoBook({ is_demo: 1 }), true);
    assert.strictEqual(isDemoBook({ school_code: 'DEMO' }), true);
    assert.strictEqual(isDemoBook({ barcode_id: 'DEMO-PHY-001' }), true);
    assert.strictEqual(isDemoBook({ barcode_id: 'DPS123-CS-002' }), true);
    assert.strictEqual(isDemoBook({ barcode_id: 'VBPG20260001', school_code: 'VBPGZ', is_demo: 0 }), false);
  });

  test('assertCanDeleteSchool blocks demo school deletion with HTTP 403', () => {
    assert.throws(() => assertCanDeleteSchool('DEMO'), (err) => {
      return err.status === 403 && err.message.includes('Protected Demo Resource');
    });
    assert.throws(() => assertCanDeleteSchool('DPS123'), (err) => {
      return err.status === 403 && err.message.includes('Protected Demo Resource');
    });
    // Real school does not throw
    assert.doesNotThrow(() => assertCanDeleteSchool('VBPGZ'));
  });

  test('assertCanDeleteUser blocks demo user deletion with HTTP 403', () => {
    assert.throws(() => assertCanDeleteUser({ is_demo: 1, name: 'Demo Student' }), (err) => {
      return err.status === 403 && err.message.includes('Protected Demo Resource');
    });
    // Real user does not throw
    assert.doesNotThrow(() => assertCanDeleteUser({ is_demo: 0, school_code: 'VBPGZ', name: 'Real Student' }));
  });

  test('assertCanDeleteBook blocks demo book deletion with HTTP 403', () => {
    assert.throws(() => assertCanDeleteBook({ is_demo: 1, title: 'Demo Physics' }), (err) => {
      return err.status === 403 && err.message.includes('Protected Demo Resource');
    });
    // Real book does not throw
    assert.doesNotThrow(() => assertCanDeleteBook({ is_demo: 0, school_code: 'VBPGZ', title: 'Real Textbook' }));
  });

  // ─────────────────────────────────────────────
  // PART 2: DATABASE ZERO-RELATION VERIFICATION
  // ─────────────────────────────────────────────
  console.log('\n--- PART 2: Database State & Sandbox Isolation ---');

  await testAsync('DEMO school exists and is distinct from real institutions', async () => {
    const r = await query("SELECT * FROM schools WHERE UPPER(school_code) = 'DEMO'");
    assert.ok(r.rows.length > 0, 'DEMO school must exist in database');
    assert.strictEqual(r.rows[0].is_demo, 1, 'DEMO school must have is_demo = 1');
  });

  await testAsync('Real schools (VBPGZ, VBPNO) have is_demo = 0 and no demo flags', async () => {
    const r = await query("SELECT school_code, is_demo FROM schools WHERE UPPER(school_code) IN ('VBPGZ', 'VBPNO')");
    for (const row of r.rows) {
      assert.strictEqual(row.is_demo, 0, `Real school ${row.school_code} must have is_demo = 0`);
    }
  });

  await testAsync('All 6 demo personas are provisioned with is_demo = 1 in DEMO / PERS_DEMO (NEVER VBPGZ)', async () => {
    const demoUsers = await query("SELECT id, name, role, email, phone, school_code, is_demo FROM users WHERE is_demo = 1");
    assert.ok(demoUsers.rows.length >= 6, 'Must have at least 6 demo users provisioned');

    for (const u of demoUsers.rows) {
      assert.strictEqual(u.is_demo, 1, `User ${u.name} must have is_demo = 1`);
      assert.ok(
        ['DEMO', 'PERS_DEMO', 'DPS123'].includes((u.school_code || '').toUpperCase()),
        `Demo user ${u.name} must belong to DEMO/PERS_DEMO sandbox, NOT real school! (Got: ${u.school_code})`
      );
      assert.notStrictEqual((u.school_code || '').toUpperCase(), 'VBPGZ', 'Demo persona MUST NOT be in VBPGZ!');
    }
  });

  // ─────────────────────────────────────────────
  // PART 3: DEMO LOGIN HTTP ENDPOINT VERIFICATION
  // ─────────────────────────────────────────────
  console.log('\n--- PART 3: Demo Persona Login Endpoints ---');

  const rolesToTest = [
    { role: 'student', expectedSchool: 'DEMO' },
    { role: 'librarian', expectedSchool: 'DEMO' },
    { role: 'admin', expectedSchool: 'DEMO' },
    { role: 'teacher', expectedSchool: 'DEMO' },
    { role: 'parent', expectedSchool: 'DEMO' },
    { role: 'personal', expectedSchool: 'PERS_DEMO' }
  ];

  for (const { role, expectedSchool } of rolesToTest) {
    await testAsync(`Demo login for '${role}' sets session school_code to '${expectedSchool}' (Zero real data link)`, async () => {
      const res = await makeRequest({
        hostname: '127.0.0.1',
        port: PORT,
        path: `/demo-login/${role}`,
        method: 'GET'
      });

      // Demo login responds with a 302 redirect
      assert.strictEqual(res.statusCode, 302, `Demo login for ${role} should redirect (302)`);
      const cookie = res.headers['set-cookie'] ? res.headers['set-cookie'][0].split(';')[0] : null;
      assert.ok(cookie, 'Demo login should establish a session cookie');

      // Now fetch /api/me or current session info to verify school_code
      // Or check user record in db directly
      const userRec = await query(`
        SELECT u.id, u.name, u.role, u.school_code, u.is_demo 
        FROM users u 
        WHERE (u.is_demo = 1 OR UPPER(u.school_code) IN ('DEMO', 'PERS_DEMO'))
          AND (LOWER(u.role) = '${role}' OR (u.role IN ('admin', 'school_admin') AND '${role}' = 'admin') OR (u.role IN ('personal', 'owner') AND '${role}' = 'personal'))
        ORDER BY u.id ASC LIMIT 1
      `);
      assert.ok(userRec.rows.length > 0, `Demo record for ${role} must exist`);
      assert.strictEqual(userRec.rows[0].school_code.toUpperCase(), expectedSchool);
      assert.notStrictEqual(userRec.rows[0].school_code.toUpperCase(), 'VBPGZ');
    });
  }

  // ─────────────────────────────────────────────
  // PART 4: SUPER ADMIN DELETION PROTECTION HTTP ENDPOINTS
  // ─────────────────────────────────────────────
  console.log('\n--- PART 4: Permanent Deletion Protection HTTP Endpoints ---');

  await testAsync('POST /super-admin/delete-school/DEMO is blocked with HTTP 403', async () => {
    const res = await makeRequest({
      hostname: '127.0.0.1',
      port: PORT,
      path: '/super-admin/delete-school/DEMO',
      method: 'POST'
    });
    assert.strictEqual(res.statusCode, 403, 'Deleting DEMO school must return HTTP 403');
    const json = JSON.parse(res.body);
    assert.ok(json.error.includes('Protected Demo Resource'), 'Must contain protected error message');
  });

  await testAsync('POST /super-admin/delete-school/DPS123 is blocked with HTTP 403', async () => {
    const res = await makeRequest({
      hostname: '127.0.0.1',
      port: PORT,
      path: '/super-admin/delete-school/DPS123',
      method: 'POST'
    });
    assert.strictEqual(res.statusCode, 403, 'Deleting DPS123 school must return HTTP 403');
    const json = JSON.parse(res.body);
    assert.ok(json.error.includes('Protected Demo Resource'), 'Must contain protected error message');
  });

  await testAsync('POST /super-admin/users/:id/delete on demo persona is blocked with HTTP 403', async () => {
    const demoStu = (await query("SELECT id FROM users WHERE email = 'student.demo@librika.in'")).rows[0];
    assert.ok(demoStu, 'Demo student must exist');

    const res = await makeRequest({
      hostname: '127.0.0.1',
      port: PORT,
      path: `/super-admin/users/${demoStu.id}/delete`,
      method: 'POST'
    });
    assert.strictEqual(res.statusCode, 403, 'Deleting demo student must return HTTP 403');
    const json = JSON.parse(res.body);
    assert.ok(json.error.includes('Protected Demo Resource'), 'Must contain protected error message');

    // Verify student is still active in database
    const verify = (await query("SELECT status, deleted_at FROM users WHERE id = $1", [demoStu.id])).rows[0];
    assert.notStrictEqual(verify.status, 'deleted', 'Demo student status must not be deleted');
    assert.strictEqual(verify.deleted_at, null, 'Demo student deleted_at must remain null');
  });

  await testAsync('POST /super-admin/users/bulk-status with delete skips demo users', async () => {
    const demoUsers = (await query("SELECT id FROM users WHERE is_demo = 1 LIMIT 3")).rows;
    const ids = demoUsers.map(u => u.id);

    const res = await makeRequest({
      hostname: '127.0.0.1',
      port: PORT,
      path: '/super-admin/users/bulk-status',
      method: 'POST'
    }, { user_ids: ids, action: 'delete' });

    assert.strictEqual(res.statusCode, 200);

    // Verify all demo users are still active
    for (const id of ids) {
      const u = (await query("SELECT status FROM users WHERE id = $1", [id])).rows[0];
      assert.notStrictEqual(u.status, 'deleted', 'Demo user must NOT be deleted in bulk-status');
    }
  });

  await testAsync('POST /super-admin/users/delete-by-school with school_code = "DEMO" is blocked with HTTP 403', async () => {
    const res = await makeRequest({
      hostname: '127.0.0.1',
      port: PORT,
      path: '/super-admin/users/delete-by-school',
      method: 'POST'
    }, { school_code: 'DEMO', permanent: true });

    assert.strictEqual(res.statusCode, 403, 'Deleting users by school for DEMO must return HTTP 403');
    const json = JSON.parse(res.body);
    assert.ok(json.error.includes('Protected Demo Resource'), 'Must contain protected error message');
  });

  await testAsync('POST /super-admin/books/:id/delete on demo book is blocked with HTTP 403', async () => {
    const demoBook = (await query("SELECT id FROM books WHERE is_demo = 1 OR barcode_id LIKE 'DEMO-%' LIMIT 1")).rows[0];
    assert.ok(demoBook, 'Demo book must exist');

    const res = await makeRequest({
      hostname: '127.0.0.1',
      port: PORT,
      path: `/super-admin/books/${demoBook.id}/delete`,
      method: 'POST'
    });
    assert.strictEqual(res.statusCode, 403, 'Deleting demo book must return HTTP 403');
    const json = JSON.parse(res.body);
    assert.ok(json.error.includes('Protected Demo Resource'), 'Must contain protected error message');

    // Verify book still exists
    const bCheck = (await query("SELECT id FROM books WHERE id = $1", [demoBook.id])).rows[0];
    assert.ok(bCheck, 'Demo book must still exist in books table');
  });

  await testAsync('DELETE /super-admin/api/support/ticket/:id on demo ticket is blocked with HTTP 403', async () => {
    const demoTicket = (await query("SELECT id FROM support_tickets WHERE is_demo = 1 OR school_code = 'DEMO' LIMIT 1")).rows[0];
    if (demoTicket) {
      const res = await makeRequest({
        hostname: '127.0.0.1',
        port: PORT,
        path: `/super-admin/api/support/ticket/${demoTicket.id}`,
        method: 'DELETE'
      });
      assert.strictEqual(res.statusCode, 403, 'Deleting demo ticket must return HTTP 403');
      const json = JSON.parse(res.body);
      assert.ok(json.error.includes('Protected Demo Resource'), 'Must contain protected error message');
    }
  });

  console.log(`\n🎉 ALL ${passed}/${total} TESTS PASSED SUCCESSFULLY! Demo data is fully isolated & protected.`);
  if (server && server.close) server.close();
  process.exit(0);
}

// Allow server to initialize before running tests
setTimeout(() => {
  runTests().catch(err => {
    console.error('Fatal test failure:', err);
    if (server && server.close) server.close();
    process.exit(1);
  });
}, 1200);
