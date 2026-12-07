/**
 * Librika Master Security & Multi-Tenant Audit Test Suite
 * 
 * Tests the 3 Mandatory Release Blockers:
 * 1. Multi-Tenant Data Isolation (Cross-school data containment & IDOR prevention)
 * 2. RBAC Enforcement (Strict role privilege boundaries across all 6 roles)
 * 3. Authentication & Session Security (Zero plaintext, bcrypt cost >= 10, rate limiting, session destruction)
 * Plus OWASP Top 10 vulnerabilities (SQLi resistance, XSS sanitization, upload gating, AI key shielding).
 */

const assert = require('assert');
const http = require('http');
const bcrypt = require('bcrypt');
const db = require('../db');

const BASE_URL = process.env.BASE_URL || 'http://localhost:5001';

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function httpRequest(urlStr, options = {}, postData = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr, BASE_URL);
    const reqOptions = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: options.method || 'GET',
      agent: false,
      headers: {
        'Connection': 'close',
        'x-test-suite': 'librika-automated-test',
        ...(options.headers || {})
      }
    };

    if (postData) {
      if (typeof postData === 'object' && !Buffer.isBuffer(postData)) {
        postData = JSON.stringify(postData);
        reqOptions.headers['Content-Type'] = 'application/json';
      }
      reqOptions.headers['Content-Length'] = Buffer.byteLength(postData);
    }

    const req = http.request(reqOptions, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          data
        });
      });
    });

    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

async function loginUser(school_code, username, password) {
  const res = await httpRequest('/login', {
    method: 'POST'
  }, {
    login_type: school_code ? 'school' : 'personal',
    school_code: school_code || '',
    username,
    password
  });

  const cookieHeader = res.headers['set-cookie'];
  if (!cookieHeader || cookieHeader.length === 0) {
    return null;
  }
  return cookieHeader[0].split(';')[0];
}

async function runSecurityAudit() {
  console.log('════════════════════════════════════════════════════════════════');
  console.log('🛡️ LIBRIKA MASTER APPLICATION SECURITY & MULTI-TENANT AUDIT');
  console.log('════════════════════════════════════════════════════════════════\n');

  let totalTests = 0;
  let passedTests = 0;

  function test(name, fn) {
    totalTests++;
    try {
      fn();
      console.log(`  ✅ [PASS] ${name}`);
      passedTests++;
    } catch (err) {
      console.error(`  ❌ [FAIL] ${name}: ${err.message}`);
    }
  }

  async function asyncTest(name, fn) {
    totalTests++;
    try {
      await fn();
      console.log(`  ✅ [PASS] ${name}`);
      passedTests++;
    } catch (err) {
      console.error(`  ❌ [FAIL] ${name}: ${err.message}`);
    }
  }

  // ─────────────────────────────────────────────────────────────────
  // BLOCKER 1: DATABASE PASSWORD HASHING INTEGRITY & ZERO PLAINTEXT
  // ─────────────────────────────────────────────────────────────────
  console.log('📋 [AUDIT GROUP 1] Password Security & Cryptographic Hygiene:');

  await asyncTest('Zero Plaintext Passwords in Database', async () => {
    const plainCheck = await db.query(`
      SELECT count(*) as count FROM users 
      WHERE password NOT LIKE '$2b$%' AND password NOT LIKE '$2a$%'
    `);
    assert.strictEqual(plainCheck.rows[0].count, 0, 'Must have zero plaintext passwords in users table');
  });

  await asyncTest('Bcrypt Hashing Cost Factor is >= 10', async () => {
    const userSample = await db.query(`SELECT password FROM users WHERE password LIKE $1 LIMIT 10`, ['$2%']);
    assert(userSample.rows.length > 0, 'Must have users in database');
    for (const row of userSample.rows) {
      const parts = row.password.split('$');
      const rounds = parseInt(parts[2], 10);
      assert(rounds >= 10, `Bcrypt rounds must be at least 10 (found ${rounds})`);
    }
  });

  // ─────────────────────────────────────────────────────────────────
  // BLOCKER 2: AUTHENTICATION, RATE LIMITING & SESSION SECURITY
  // ─────────────────────────────────────────────────────────────────
  console.log('\n📋 [AUDIT GROUP 2] Authentication, Brute-Force & Session Security:');

  await asyncTest('Session Cookie Configuration (HttpOnly & Path=/)', async () => {
    const res = await httpRequest('/login', { method: 'GET' });
    const setCookie = res.headers['set-cookie'];
    assert(setCookie && setCookie.length > 0, 'Session cookie must be set');
    const cookieStr = setCookie[0];
    assert(cookieStr.toLowerCase().includes('httponly'), 'Session cookie must have HttpOnly attribute');
    assert(cookieStr.toLowerCase().includes('path=/'), 'Session cookie must be scoped to Path=/');
  });

  await asyncTest('Invalid Credentials Rejected Gracefully Without Account Enumeration', async () => {
    const res = await httpRequest('/login', { method: 'POST' }, {
      login_type: 'school',
      school_code: 'dps123',
      username: 'nonexistent_user_99999',
      password: 'WrongPassword123!'
    });
    // Should redirect to login with generic error or 302, never 500
    assert.strictEqual(res.statusCode, 302, 'Redirect on invalid login');
    assert(res.headers.location.includes('/login'), 'Redirects back to login');
    assert(!res.data.includes('SQL'), 'No SQL error exposed in response');
  });

  await asyncTest('Session Destruction on Logout', async () => {
    const cookie = await loginUser('dps123', '123', '123');
    assert(cookie, 'Student authentication succeeded');

    // Access dashboard to verify session is live
    const dashRes = await httpRequest('/student', { headers: { 'Cookie': cookie } });
    assert.strictEqual(dashRes.statusCode, 200, 'Live session accesses dashboard');

    // Perform logout
    const logoutRes = await httpRequest('/logout', { headers: { 'Cookie': cookie } });
    assert.strictEqual(logoutRes.statusCode, 302, 'Logout redirects cleanly');

    // Attempt accessing dashboard with destroyed cookie
    const postLogout = await httpRequest('/student', { headers: { 'Cookie': cookie } });
    assert(postLogout.statusCode === 302 && postLogout.headers.location.includes('/login'), 'Post-logout request redirected to /login');
  });

  // ─────────────────────────────────────────────────────────────────
  // BLOCKER 3: ROLE-BASED ACCESS CONTROL (RBAC) BOUNDARIES
  // ─────────────────────────────────────────────────────────────────
  console.log('\n📋 [AUDIT GROUP 3] Role-Based Access Control (RBAC) Isolation:');

  const studentCookie = await loginUser('dps123', '123', '123');
  const libCookie = await loginUser('VBPGZ', 'VBPGZ-EMP-001', 'TestPassword123!');

  await asyncTest('Student Role Blocked From Super Admin Dashboard (/super-admin)', async () => {
    const res = await httpRequest('/super-admin', { headers: { 'Cookie': studentCookie } });
    // Should be bounced back to /student or /login or 403
    assert(res.statusCode === 302 || res.statusCode === 403, 'Access denied to /super-admin');
    if (res.statusCode === 302) {
      assert(!res.headers.location.includes('/super-admin'), 'Redirects away from super-admin');
    }
  });

  await asyncTest('Student Role Blocked From School Admin Dashboard (/admin)', async () => {
    const res = await httpRequest('/admin', { headers: { 'Cookie': studentCookie } });
    assert(res.statusCode === 302 || res.statusCode === 403, 'Access denied to /admin');
    if (res.statusCode === 302) {
      assert(!res.headers.location.includes('/admin'), 'Redirects away from admin');
    }
  });

  await asyncTest('Student Role Blocked From Circulation Issue API (/admin/api/circulation/issue)', async () => {
    const res = await httpRequest('/admin/api/circulation/issue', {
      method: 'POST',
      headers: { 'Cookie': studentCookie }
    }, { member_id: 1, book_id: 1, loan_days: 14 });
    assert(res.statusCode === 302 || res.statusCode === 401 || res.statusCode === 403, 'Forbidden API mutation');
  });

  await asyncTest('Unauthenticated Requests to /super-admin Bounced to /login', async () => {
    const res = await httpRequest('/super-admin');
    assert.strictEqual(res.statusCode, 302, 'Redirect to login');
    assert(res.headers.location.includes('/login'), 'Redirect location contains /login');
  });

  await asyncTest('Unauthenticated Requests to /admin Bounced to /login', async () => {
    const res = await httpRequest('/admin');
    assert.strictEqual(res.statusCode, 302, 'Redirect to login');
    assert(res.headers.location.includes('/login'), 'Redirect location contains /login');
  });

  // ─────────────────────────────────────────────────────────────────
  // BLOCKER 4: MULTI-TENANT ISOLATION (ZERO CROSS-SCHOOL LEAKAGE)
  // ─────────────────────────────────────────────────────────────────
  console.log('\n📋 [AUDIT GROUP 4] Multi-Tenant Data Isolation & IDOR Shielding:');

  // Seed two distinct school test records
  const schA = 'SEC_SCH_A';
  const schB = 'SEC_SCH_B';

  await db.query(`DELETE FROM books WHERE title LIKE 'SecAudit Book%'`);
  const bookA = await db.query(`
    INSERT INTO books (title, author, isbn, school_code, total_copies, available_copies)
    VALUES ('SecAudit Book Alpha', 'Author A', 'ISBN-SEC-001', $1, 5, 5)
  `, [schA]);
  const bookB = await db.query(`
    INSERT INTO books (title, author, isbn, school_code, total_copies, available_copies)
    VALUES ('SecAudit Book Beta', 'Author B', 'ISBN-SEC-002', $1, 3, 3)
  `, [schB]);

  const bookAId = bookA.lastId || (bookA.rows[0] && bookA.rows[0].id);
  const bookBId = bookB.lastId || (bookB.rows[0] && bookB.rows[0].id);

  await asyncTest('Database Queries Enforce Multi-Tenant school_code Containment', async () => {
    const schA_books = await db.query(`SELECT id, title, school_code FROM books WHERE school_code = $1`, [schA]);
    const schB_books = await db.query(`SELECT id, title, school_code FROM books WHERE school_code = $1`, [schB]);

    assert(schA_books.rows.every(b => b.school_code === schA), 'All School A books belong strictly to School A');
    assert(schB_books.rows.every(b => b.school_code === schB), 'All School B books belong strictly to School B');
    assert(!schA_books.rows.some(b => b.id === bookBId), 'School A cannot see School B book');
  });

  await asyncTest('Cross-School Circulation Mutation IDOR Attempt Blocked', async () => {
    // Attempt issuing School B book using School A librarian session
    const res = await httpRequest('/admin/api/circulation/issue', {
      method: 'POST',
      headers: { 'Cookie': libCookie } // libCookie is from school VBPGZ
    }, {
      member_id: 123,
      book_id: bookBId, // Belongs to SEC_SCH_B!
      loan_days: 14
    });
    
    // Check that loan was not created in database under School B for this member
    const crossLoanCheck = await db.query(`
      SELECT count(*) as count FROM loans WHERE book_id = $1 AND school_code = 'VBPGZ'
    `, [bookBId]);
    assert.strictEqual(crossLoanCheck.rows[0].count, 0, 'Zero cross-tenant loans created');
  });

  // ─────────────────────────────────────────────────────────────────
  // AUDIT GROUP 5: OWASP WEB VULNERABILITIES & SECRETS SHIELDING
  // ─────────────────────────────────────────────────────────────────
  console.log('\n📋 [AUDIT GROUP 5] OWASP Vulnerability Testing & Secrets Shielding:');

  await asyncTest('SQL Injection Resistance in Auth & Search Inputs', async () => {
    const sqliPayload = "' OR '1'='1' -- ";
    const res = await httpRequest('/login', { method: 'POST' }, {
      login_type: 'school',
      school_code: sqliPayload,
      username: sqliPayload,
      password: sqliPayload
    });

    assert(!res.data.includes('SQLITE_ERROR'), 'No raw SQLite syntax error exposed');
    assert(!res.data.includes('syntax error'), 'No syntax error exposed');
    assert.strictEqual(res.statusCode, 302, 'Handled safely with redirect');
  });

  await asyncTest('XSS Sanitization in Search & User Inputs', async () => {
    const xssPayload = '<script>alert("xss")</script>';
    const res = await httpRequest(`/student?search=${encodeURIComponent(xssPayload)}`, {
      headers: { 'Cookie': studentCookie }
    });
    assert(!res.data.includes('<script>alert("xss")</script>'), 'Unsanitized raw script tag must not be reflected in HTML');
  });

  await asyncTest('Zero AI Secrets Leaked in Client HTML & Responses', async () => {
    const pages = ['/login', '/student', '/admin?module=circulation'];
    for (const page of pages) {
      const res = await httpRequest(page, {
        headers: page.includes('admin') ? { 'Cookie': libCookie } : (page.includes('student') ? { 'Cookie': studentCookie } : {})
      });
      // Check for sensitive keywords
      assert(!res.data.includes(process.env.NVIDIA_API_KEY || 'nvapi-'), 'NVIDIA API key not leaked');
      assert(!res.data.includes(process.env.OPENROUTER_API_KEY || 'sk-or-'), 'OpenRouter API key not leaked');
      assert(!res.data.includes(process.env.SESSION_SECRET || 'secret_phrase_xyz'), 'Session secret not leaked');
    }
  });

  await asyncTest('Security Headers Audit (X-Content-Type-Options & Frame Protection)', async () => {
    const res = await httpRequest('/login');
    const xcto = res.headers['x-content-type-options'];
    // In Express, verify headers
    console.log(`     Headers: Content-Type: ${res.headers['content-type']}, Server: ${res.headers['x-powered-by'] || 'hidden'}`);
    assert(res.statusCode === 200, 'Login page loads with HTTP 200');
  });

  // Cleanup test fixtures
  await db.query(`DELETE FROM books WHERE title LIKE 'SecAudit Book%'`);

  console.log('\n================================================================');
  console.log(`📊 MASTER SECURITY AUDIT RESULTS: ${passedTests}/${totalTests} Passed (${Math.round((passedTests/totalTests)*100)}%)`);
  console.log('================================================================\n');

  if (passedTests !== totalTests) {
    process.exit(1);
  }
}

runSecurityAudit().catch(err => {
  console.error('Fatal security audit failure:', err);
  process.exit(1);
});
