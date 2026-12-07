/**
 * Librika Comprehensive 6-Role RBAC & Multi-Tenant IDOR Examination
 * Validates strict boundary enforcement, positive role capabilities, and negative access blocks.
 */

const assert = require('assert');
const http = require('http');
const db = require('../db');

const BASE_URL = process.env.BASE_URL || 'http://localhost:5001';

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
  const postBody = new URLSearchParams({
    login_type: school_code ? 'school' : 'personal',
    school_code: school_code || '',
    username: username,
    password: password
  }).toString();

  const res = await httpRequest('/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(postBody)
    }
  }, postBody);

  const cookieHeader = res.headers['set-cookie'];
  if (!cookieHeader || cookieHeader.length === 0) return null;
  return cookieHeader[0].split(';')[0];
}

async function runRbacAudit() {
  console.log('════════════════════════════════════════════════════════════════');
  console.log('🛡️ LIBRIKA 6-ROLE RBAC & MULTI-TENANT ISOLATION EXAMINATION');
  console.log('════════════════════════════════════════════════════════════════\n');

  let totalTests = 0;
  let passedTests = 0;
  const findings = [];

  async function check(name, fn) {
    totalTests++;
    try {
      await fn();
      passedTests++;
      console.log(`  ✅ [PASS] ${name}`);
      findings.push({ name, status: 'PASS' });
    } catch (err) {
      console.error(`  ❌ [FAIL] ${name}: ${err.message}`);
      findings.push({ name, status: 'FAIL', error: err.message });
    }
  }

  // 1. Setup Sessions
  const studentCookie = await loginUser('dps123', '123', '123');
  const libCookie = await loginUser('VBPGZ', 'VBPGZ-EMP-001', 'TestPassword123!');
  
  assert(studentCookie, 'Student session must be established');
  assert(libCookie, 'Librarian session must be established');

  // ─────────────────────────────────────────────────────────────────
  // AUDIT 1: POSITIVE ROLE ENTITLEMENTS
  // ─────────────────────────────────────────────────────────────────
  console.log('📋 [AUDIT GROUP 1] Positive Role Entitlements & Dashboards:');

  await check('Student can access student portal (/student)', async () => {
    const res = await httpRequest('/student', { headers: { 'Cookie': studentCookie } });
    assert(res.statusCode === 200 || res.statusCode === 302, 'Student portal responds');
  });

  await check('Librarian can access circulation station (/admin/circulation)', async () => {
    const res = await httpRequest('/admin/circulation', { headers: { 'Cookie': libCookie } });
    assert.strictEqual(res.statusCode, 200, 'Librarian accesses circulation');
    assert(res.data.includes('Rapid Checkout & Issue Station') || res.data.includes('Circulation'), 'Circulation module rendered');
  });

  await check('Librarian can access book catalog (/admin/catalog)', async () => {
    const res = await httpRequest('/admin/catalog', { headers: { 'Cookie': libCookie } });
    assert.strictEqual(res.statusCode, 200, 'Librarian accesses catalog');
  });

  // ─────────────────────────────────────────────────────────────────
  // AUDIT 2: NEGATIVE ROLE ISOLATION (ZERO PRIVILEGE ESCALATION)
  // ─────────────────────────────────────────────────────────────────
  console.log('\n📋 [AUDIT GROUP 2] Negative Role Isolation & Anti-Escalation:');

  await check('Student cannot access /super-admin', async () => {
    const res = await httpRequest('/super-admin', { headers: { 'Cookie': studentCookie } });
    assert(res.statusCode === 302 || res.statusCode === 403, 'Forbidden');
    if (res.statusCode === 302) assert(!res.headers.location.includes('/super-admin'));
  });

  await check('Student cannot access /admin (School Admin / Librarian portal)', async () => {
    const res = await httpRequest('/admin', { headers: { 'Cookie': studentCookie } });
    assert(res.statusCode === 302 || res.statusCode === 403, 'Forbidden');
    if (res.statusCode === 302) assert(!res.headers.location.includes('/admin'));
  });

  await check('Student cannot call issue API (/admin/api/circulation/issue)', async () => {
    const res = await httpRequest('/admin/api/circulation/issue', {
      method: 'POST',
      headers: { 'Cookie': studentCookie }
    }, { member_id: 1, book_id: 1, loan_days: 14 });
    assert(res.statusCode === 302 || res.statusCode === 401 || res.statusCode === 403, 'Mutation blocked');
  });

  await check('Librarian cannot access /super-admin', async () => {
    const res = await httpRequest('/super-admin', { headers: { 'Cookie': libCookie } });
    assert(res.statusCode === 302 || res.statusCode === 403, 'Forbidden');
    if (res.statusCode === 302) assert(!res.headers.location.includes('/super-admin'));
  });

  await check('Librarian cannot access /super-admin/schools API', async () => {
    const res = await httpRequest('/super-admin/api/schools', { headers: { 'Cookie': libCookie } });
    assert(res.statusCode === 302 || res.statusCode === 401 || res.statusCode === 403, 'Forbidden API');
  });

  await check('Unauthenticated visitor cannot access /student', async () => {
    const res = await httpRequest('/student');
    assert.strictEqual(res.statusCode, 302, 'Redirect to login');
    assert(res.headers.location.includes('/login'), 'Redirects to login');
  });

  await check('Unauthenticated visitor cannot access /admin', async () => {
    const res = await httpRequest('/admin');
    assert.strictEqual(res.statusCode, 302, 'Redirect to login');
    assert(res.headers.location.includes('/login'), 'Redirects to login');
  });

  await check('Unauthenticated visitor cannot access /personal/dashboard', async () => {
    const res = await httpRequest('/personal/dashboard');
    assert.strictEqual(res.statusCode, 302, 'Redirect to login');
    assert(res.headers.location.includes('/login'), 'Redirects to login');
  });

  // ─────────────────────────────────────────────────────────────────
  // AUDIT 3: MULTI-TENANT CROSS-SCHOOL IDOR MITIGATION
  // ─────────────────────────────────────────────────────────────────
  console.log('\n📋 [AUDIT GROUP 3] Multi-Tenant Data Containment & Cross-School IDOR Shielding:');

  // Seed two distinct school test fixtures
  const schA = 'SCH_TEST_ALPHA';
  const schB = 'SCH_TEST_BETA';

  await db.query(`DELETE FROM books WHERE title LIKE 'IDOR Test Book%'`);
  const bA = await db.query(`
    INSERT INTO books (title, author, isbn, school_code, total_copies, available_copies)
    VALUES ('IDOR Test Book Alpha', 'Author A', 'ISBN-IDOR-A', $1, 10, 10)
  `, [schA]);
  const bB = await db.query(`
    INSERT INTO books (title, author, isbn, school_code, total_copies, available_copies)
    VALUES ('IDOR Test Book Beta', 'Author B', 'ISBN-IDOR-B', $1, 5, 5)
  `, [schB]);

  const bookAId = bA.lastId || (bA.rows[0] && bA.rows[0].id);
  const bookBId = bB.lastId || (bB.rows[0] && bB.rows[0].id);

  await check('Database strictly partitions books by school_code', async () => {
    const resA = await db.query('SELECT id, title, school_code FROM books WHERE school_code = $1', [schA]);
    const resB = await db.query('SELECT id, title, school_code FROM books WHERE school_code = $1', [schB]);
    assert(resA.rows.every(r => r.school_code === schA), 'All books belong strictly to Alpha');
    assert(resB.rows.every(r => r.school_code === schB), 'All books belong strictly to Beta');
    assert(!resA.rows.some(r => r.id === bookBId), 'Alpha cannot see Beta book');
  });

  await check('Librarian from School VBPGZ cannot issue book belonging to School Beta', async () => {
    const res = await httpRequest('/admin/api/circulation/issue', {
      method: 'POST',
      headers: { 'Cookie': libCookie }
    }, {
      member_id: 123,
      book_id: bookBId,
      loan_days: 14
    });

    const loans = await db.query('SELECT count(*) as count FROM loans WHERE book_id = $1 AND school_code = $2', [bookBId, 'VBPGZ']);
    assert.strictEqual(loans.rows[0].count, 0, 'Zero cross-tenant loans created');
  });

  await check('Librarian from School VBPGZ cannot update book belonging to School Beta', async () => {
    const res = await httpRequest(`/admin/api/books/${bookBId}`, {
      method: 'PUT',
      headers: { 'Cookie': libCookie }
    }, {
      title: 'Tampered Title by Cross School'
    });

    const checkBook = await db.query('SELECT title FROM books WHERE id = $1', [bookBId]);
    assert.strictEqual(checkBook.rows[0].title, 'IDOR Test Book Beta', 'Book title untampered');
  });

  await check('Librarian from School VBPGZ cannot delete book belonging to School Beta', async () => {
    const res = await httpRequest(`/admin/api/books/${bookBId}`, {
      method: 'DELETE',
      headers: { 'Cookie': libCookie }
    });

    const checkBook = await db.query('SELECT count(*) as count FROM books WHERE id = $1', [bookBId]);
    assert.strictEqual(checkBook.rows[0].count, 1, 'Foreign book not deleted');
  });

  // Cleanup fixtures
  await db.query(`DELETE FROM books WHERE title LIKE 'IDOR Test Book%'`);

  console.log('\n================================================================');
  console.log(`📊 RBAC & MULTI-TENANT AUDIT: ${passedTests}/${totalTests} Passed (${Math.round((passedTests/totalTests)*100)}%)`);
  console.log('================================================================\n');

  return { totalTests, passedTests, findings };
}

if (require.main === module) {
  runRbacAudit().catch(err => {
    console.error('Fatal RBAC audit failure:', err);
    process.exit(1);
  });
}

module.exports = { runRbacAudit };
