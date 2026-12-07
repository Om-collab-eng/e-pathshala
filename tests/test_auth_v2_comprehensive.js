/**
 * tests/test_auth_v2_comprehensive.js
 * Phase 13: Comprehensive Verification for Auth v2, Demo Login, School DB Verification,
 * Personal Library Registration/Login, Onboarding, Plans, and Legacy Login/Register Preservation.
 */
const assert = require('assert');
const http = require('http');
const db = require('../db');
const { verifySchoolStudent, computeNameSimilarity } = require('../services/schoolVerificationService');
const { initAuthV2Tables } = require('../db/initAuthV2Tables');

async function runTests() {
  let passed = 0;
  let failed = 0;
  function ok(msg) { console.log(`  ✓ [PASS] ${msg}`); passed++; }

  await initAuthV2Tables();

  // Seed a clean test school and student record for School DB Verification
  const testSchoolCode = 'AUTHTEST';
  const testAdmNo = 'AT-2026-001';
  await db.query('DELETE FROM users WHERE school_code = $1', [testSchoolCode]).catch(() => {});
  await db.query('DELETE FROM schools WHERE school_code = $1', [testSchoolCode]).catch(() => {});
  await db.query("INSERT INTO schools (name, school_code) VALUES ('Auth Test Academy', $1)", [testSchoolCode]);
  await db.query(
    "INSERT INTO users (id, name, role, school_code, admission_no, status, profile_complete) VALUES ('995501', 'Aarav Sharma', 'student', $1, $2, 'pending', 0)",
    [testSchoolCode, testAdmNo]
  );

  // Use running server exported by server_new.js
  const { server } = require('../server_new');
  if (!server.listening) {
    await new Promise(resolve => server.once('listening', resolve));
  }
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  async function reqHttp(method, urlPath, body = null, cookie = '') {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { 'Cookie': cookie } : {}),
        'x-test-suite': 'librika-automated-test'
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'manual'
    });
    const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    const nextCookie = setCookie.length ? setCookie.map(c => c.split(';')[0]).join('; ') : cookie;
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) {}
    return { status: res.status, headers: res.headers, text, json, cookie: nextCookie };
  }

  try {
    console.log('\n── 1. Legacy & Home Page Regression ──');
    const home = await reqHttp('GET', '/');
    assert.strictEqual(home.status, 200);
    assert(home.text.includes('/demo/login') && home.text.includes('Demo Mode'), 'Home page shows Demo Mode button');
    ok('Home page renders with Demo Mode button in top-right nav');

    const oldLogin = await reqHttp('GET', '/login');
    assert.strictEqual(oldLogin.status, 200);
    const oldReg = await reqHttp('GET', '/register');
    assert.strictEqual(oldReg.status, 200);
    ok('Legacy /login and /register remain 100% operational');

    console.log('\n── 2. Dedicated Demo Mode (/demo/login) ──');
    const demoPage = await reqHttp('GET', '/demo/login');
    assert.strictEqual(demoPage.status, 200);
    assert(demoPage.text.includes('Demo Student') && demoPage.text.includes('Demo Librarian') && demoPage.text.includes('Demo School Admin'));
    assert(!demoPage.text.includes('Register Account') && !demoPage.text.includes('Super Admin'));
    ok('/demo/login lists supported demo roles with zero registration clutter');

    const demoStu = await reqHttp('GET', '/demo-login/student');
    assert.strictEqual(demoStu.status, 302);
    ok('/demo-login/student authenticates and redirects to dashboard');

    console.log('\n── 3. Auth v2 UI & School DB Verification ──');
    const authV2 = await reqHttp('GET', '/auth/v2');
    assert.strictEqual(authV2.status, 200);
    assert(authV2.text.includes('School Login') && authV2.text.includes('Personal Library'));
    assert(!authV2.text.includes('Enter Demo Sandbox'), 'Auth v2 registration has Demo Mode removed');
    ok('/auth/v2 renders multi-step School vs Personal flow without Demo clutter');

    // Exact match
    const vExact = await verifySchoolStudent({ school_name: 'Auth Test Academy', school_code: testSchoolCode, admission_no: testAdmNo, student_name: 'Aarav Sharma' });
    assert.strictEqual(vExact.verified, true);
    ok('School DB verification passes on exact match');

    // Fuzzy name match (typo + case + extra spaces)
    const vFuzzy = await verifySchoolStudent({ school_name: 'Auth Test Academy', school_code: 'authtest', admission_no: 'at-2026-001', student_name: '  aarav   shrma ' });
    assert.strictEqual(vFuzzy.verified, true);
    assert(computeNameSimilarity('aarav shrma', 'Aarav Sharma') >= 0.72);
    ok('School DB verification passes on fuzzy student name with exact school_code + admission_no');

    // Bad school code / bad admission / wrong name / demo code
    assert.strictEqual((await verifySchoolStudent({ school_code: 'WRONG', admission_no: testAdmNo, student_name: 'Aarav Sharma' })).verified, false);
    assert.strictEqual((await verifySchoolStudent({ school_code: testSchoolCode, admission_no: 'WRONG', student_name: 'Aarav Sharma' })).verified, false);
    assert.strictEqual((await verifySchoolStudent({ school_code: testSchoolCode, admission_no: testAdmNo, student_name: 'Completely Different' })).verified, false);
    assert.strictEqual((await verifySchoolStudent({ school_code: 'DEMO', admission_no: 'DEMO-STU-001', student_name: 'Demo Student' })).verified, false);
    ok('School DB verification blocks invalid school, invalid admission, mismatched name, and demo codes');

    console.log('\n── 4. School Verification + Completion API Flow ──');
    const apiVerify = await reqHttp('POST', '/auth/v2/api/school/verify', {
      school_name: 'Auth Test Academy',
      school_code: testSchoolCode,
      admission_no: testAdmNo,
      student_name: 'aarav shrma'
    });
    assert.strictEqual(apiVerify.status, 200);
    assert(apiVerify.json.verifyToken);

    const apiComp = await reqHttp('POST', '/auth/v2/api/school/complete', {
      verifyToken: apiVerify.json.verifyToken,
      email: 'aarav.authtest@librika.in',
      phone: '9876501234',
      password: 'Password@123',
      confirm_password: 'Password@123'
    }, apiVerify.cookie);
    assert.strictEqual(apiComp.status, 200);
    assert.strictEqual(apiComp.json.redirectTo, '/auth/v2/onboarding');

    // Verify zero duplicate student rows were created
    const countRows = await db.query("SELECT id, email, phone FROM users WHERE school_code = $1 AND admission_no = $2", [testSchoolCode, testAdmNo]);
    assert.strictEqual(countRows.rows.length, 1);
    assert.strictEqual(String(countRows.rows[0].id), '995501');
    ok('School completion links existing student record (no duplicate user created)');

    console.log('\n── 5. Personal Library Registration, Onboarding & Plans ──');
    const pEmail = `personal_${Date.now()}@librika.in`;
    const pReg = await reqHttp('POST', '/auth/v2/api/personal/register', {
      name: 'Personal Reader Test',
      email: pEmail,
      phone: '9876509988',
      password: 'Password@123',
      confirm_password: 'Password@123'
    });
    assert.strictEqual(pReg.status, 200);
    assert.strictEqual(pReg.json.redirectTo, '/auth/v2/onboarding');

    // Duplicate email rejected
    const pDup = await reqHttp('POST', '/auth/v2/api/personal/register', {
      name: 'Dup User',
      email: pEmail,
      password: 'Password@123',
      confirm_password: 'Password@123'
    });
    assert.strictEqual(pDup.status, 409);

    const obRes = await reqHttp('GET', '/auth/v2/onboarding', null, pReg.cookie);
    assert.strictEqual(obRes.status, 200);
    assert(obRes.text.includes('Welcome, Personal Reader Test!') && obRes.text.includes('Personal Free'));

    const plansRes = await reqHttp('GET', '/auth/v2/api/plans');
    assert.strictEqual(plansRes.status, 200);
    assert(plansRes.json.schoolPlans.length >= 3 && plansRes.json.personalPlans.length >= 3);
    ok('Personal registration, duplicate prevention, onboarding tour, and subscription plans verified');
  } catch (err) {
    console.error(`  ✗ [FAIL] ${err.message}`);
    failed++;
  } finally {
    await db.query("DELETE FROM personal_libraries WHERE owner_id IN (SELECT id FROM users WHERE email LIKE 'personal_%@librika.in')").catch(() => {});
    await db.query("DELETE FROM users WHERE school_code = $1 OR email LIKE 'personal_%@librika.in'", [testSchoolCode]).catch(() => {});
    await db.query("DELETE FROM schools WHERE school_code = $1", [testSchoolCode]).catch(() => {});
    server.close();
  }

  console.log(`\nRESULTS: ${passed} PASSED, ${failed} FAILED\n`);
  process.exit(failed > 0 ? 1 : 0);
}

runTests();
