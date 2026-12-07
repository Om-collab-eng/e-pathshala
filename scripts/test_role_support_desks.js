/**
 * Librika Phase 2 Support Desks End-to-End Test Engine
 * Verifies Student, Teacher, Parent, and Librarian Support Desks & Help Routing
 */

const http = require('http');
const https = require('https');
const assert = require('assert');

const BASE_URL = process.env.TEST_URL || ('http://localhost:' + (process.env.PORT || 5001));

function httpRequest(urlStr, options = {}, postData = null, cookie = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr, BASE_URL);
    const headers = {
      'Connection': 'close',
      'x-test-suite': 'librika-support-desks-audit',
      'x-forwarded-proto': 'https',
      ...(options.headers || {})
    };

    if (cookie) {
      headers['Cookie'] = cookie;
    }

    const reqOptions = {
      hostname: url.hostname,
      port: url.port || (url.protocol === 'https:' ? 443 : 80),
      path: url.pathname + url.search,
      method: options.method || 'GET',
      headers
    };

    if (postData) {
      if (typeof postData === 'object' && !(postData instanceof Buffer)) {
        postData = new URLSearchParams(postData).toString();
      }
      reqOptions.headers['Content-Type'] = 'application/x-www-form-urlencoded';
      reqOptions.headers['Content-Length'] = Buffer.byteLength(postData);
    }

    const client = url.protocol === 'https:' ? https : http;
    const req = client.request(reqOptions, res => {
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

function extractCookie(res) {
  const setCookie = res.headers['set-cookie'];
  if (!setCookie) return null;
  return Array.isArray(setCookie) ? setCookie.map(c => c.split(';')[0]).join('; ') : setCookie.split(';')[0];
}

async function loginUser(school_code, username, password) {
  const res = await httpRequest('/login', { method: 'POST' }, {
    login_type: 'school',
    school_code,
    username,
    password
  });
  assert(res.statusCode === 302 || res.statusCode === 200, `Login failed for ${username}: status ${res.statusCode}`);
  const cookie = extractCookie(res);
  assert(cookie, `No session cookie for ${username}`);
  return cookie;
}

async function run() {
  console.log('===============================================================');
  console.log('  LIBRIKA PHASE 2 SUPPORT DESKS VERIFICATION SUITE');
  console.log('===============================================================\n');

  const results = [];
  async function test(name, fn) {
    try {
      await fn();
      console.log(`  ✅ [PASS] ${name}`);
      results.push({ name, status: 'PASS' });
    } catch (err) {
      console.error(`  ❌ [FAIL] ${name}:`, err.message);
      results.push({ name, status: 'FAIL', error: err.message });
    }
  }

  // --- PART 1: SMART /help ROUTING ---
  console.log('--- 1. SMART /help ROUTING ---');
  await test('Anonymous visitor to /help redirects to /contact', async () => {
    const res = await httpRequest('/help');
    assert.strictEqual(res.statusCode, 302);
    assert.strictEqual(res.headers.location, '/contact');
  });

  // --- PART 2: STUDENT SUPPORT DESK ---
  console.log('\n--- 2. STUDENT SUPPORT DESK ---');
  let studentCookie;
  await test('Authenticate student (VBPGZ / 9810100007)', async () => {
    studentCookie = await loginUser('VBPGZ', '9810100007', 'TestPassword123!');
    assert(studentCookie, 'Student cookie obtained');
  });

  await test('Student smart /help routes to /student?module=support', async () => {
    const res = await httpRequest('/help', {}, null, studentCookie);
    assert.strictEqual(res.statusCode, 302);
    assert.strictEqual(res.headers.location, '/student?module=support');
  });

  await test('GET /student?module=support renders Help & Support Desk', async () => {
    const res = await httpRequest('/student?module=support', {}, null, studentCookie);
    assert.strictEqual(res.statusCode, 200);
    assert(res.data.includes('id="module-support"'), 'Must contain #module-support container');
    assert(res.data.includes('Student Learning') && res.data.includes('Support Desk'), 'Must contain student support header');
    assert(res.data.includes('action="/support/ticket"'), 'Must contain support ticket form');
    assert(res.data.includes('spnav-support'), 'Must contain sidebar button #spnav-support');
  });

  let studentTicketSubject = `Student Test Ticket ${Date.now()}`;
  await test('Student submits support ticket via POST /support/ticket', async () => {
    const res = await httpRequest('/support/ticket', { method: 'POST' }, {
      category: 'book_loan',
      subject: studentTicketSubject,
      message: 'Need help renewing physical copy of Computer Science textbook.',
      priority: 'high'
    }, studentCookie);
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/student?module=support'), 'Redirects back to support desk');
  });

  // --- PART 3: TEACHER SUPPORT DESK ---
  console.log('\n--- 3. TEACHER SUPPORT DESK ---');
  let teacherCookie;
  await test('Authenticate teacher (VBPGZ / 9810100005)', async () => {
    teacherCookie = await loginUser('VBPGZ', '9810100005', 'TestPassword123!');
    assert(teacherCookie, 'Teacher cookie obtained');
  });

  await test('GET /student?module=support as faculty adapts to Faculty Curriculum Support', async () => {
    const res = await httpRequest('/student?module=support', {}, null, teacherCookie);
    assert.strictEqual(res.statusCode, 200);
    assert(res.data.includes('id="module-support"'), 'Must contain #module-support container');
    assert(res.data.includes('Faculty Curriculum') && res.data.includes('Support'), 'Must dynamically adapt title for faculty');
    assert(res.data.includes('action="/support/ticket"'), 'Must contain ticket form');
  });

  let teacherTicketSubject = `Teacher Curriculum Request ${Date.now()}`;
  await test('Teacher submits curriculum support ticket', async () => {
    const res = await httpRequest('/support/ticket', { method: 'POST' }, {
      category: 'Curriculum Book Request',
      subject: teacherTicketSubject,
      message: 'Requesting 25 additional copies of Python for Class 9 curriculum.',
      priority: 'urgent'
    }, teacherCookie);
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/student?module=support'), 'Redirects back to teacher desk');
  });

  // --- PART 4: PARENT SUPPORT DESK ---
  console.log('\n--- 4. PARENT SUPPORT DESK ---');
  let parentCookie;
  await test('Authenticate parent (VBPGZ / 9810100008)', async () => {
    parentCookie = await loginUser('VBPGZ', '9810100008', 'TestPassword123!');
    assert(parentCookie, 'Parent cookie obtained');
  });

  await test('Parent smart /help routes to /parent?module=support', async () => {
    const res = await httpRequest('/help', {}, null, parentCookie);
    assert.strictEqual(res.statusCode, 302);
    assert.strictEqual(res.headers.location, '/parent?module=support');
  });

  await test('GET /parent?module=help renders Parent Support Desk', async () => {
    const res = await httpRequest('/parent?module=help', {}, null, parentCookie);
    assert.strictEqual(res.statusCode, 200);
    assert(res.data.includes('id="module-help"'), 'Must contain #module-help container');
    assert(res.data.includes('Parent Help') && res.data.includes('Support Centre'), 'Must contain Parent Help Centre header');
    assert(res.data.includes('Submit a Parent Inquiry'), 'Must contain inquiry form header');
    assert(res.data.includes('action="/support/ticket"'), 'Must contain ticket action');
    assert(res.data.includes('My Inquiries &amp; Responses') || res.data.includes('My Inquiries & Responses'), 'Must contain parent inquiry history table');
  });

  let parentTicketSubject = `Parent Inquiry on Due Dates ${Date.now()}`;
  await test('Parent submits support inquiry via POST /support/ticket', async () => {
    const res = await httpRequest('/support/ticket', { method: 'POST' }, {
      category: 'Loan & Renewal',
      subject: parentTicketSubject,
      message: 'Checking whether my child can get 7 days extension during examination week.',
      priority: 'normal'
    }, parentCookie);
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/parent?module=help'), 'Redirects back to parent help desk');
  });

  // --- PART 5: LIBRARIAN SUPPORT DESK & RESOLUTION ---
  console.log('\n--- 5. LIBRARIAN SUPPORT DESK & TICKET RESOLUTION ---');
  let adminCookie;
  await test('Authenticate librarian (VBPGZ / 9810100003)', async () => {
    adminCookie = await loginUser('VBPGZ', '9810100003', 'TestPassword123!');
    assert(adminCookie, 'Librarian cookie obtained');
  });

  await test('Librarian smart /help routes to /admin?module=support', async () => {
    const res = await httpRequest('/help', {}, null, adminCookie);
    assert.strictEqual(res.statusCode, 302);
    assert.strictEqual(res.headers.location, '/admin?module=support');
  });

  await test('GET /admin/support renders Librarian Support Desk with all 5 tabs', async () => {
    const res = await httpRequest('/admin/support', {}, null, adminCookie);
    assert.strictEqual(res.statusCode, 200);
    assert(res.data.includes('id="module-support"'), 'Must contain #module-support container');
    assert(res.data.includes('Patron Help Desk'), 'Must contain title');
    assert(res.data.includes('supportTab-patrons'), 'Must contain Patron Inquiries tab');
    assert(res.data.includes('supportTab-platform'), 'Must contain Platform Support tab');
    assert(res.data.includes('supportTab-policies'), 'Must contain Circulation Policies tab');
    assert(res.data.includes('supportTab-hardware'), 'Must contain Hardware Setup tab');
    assert(res.data.includes('supportTab-shortcuts'), 'Must contain Shortcuts tab');
    assert(res.data.includes('replyTicketModal'), 'Must contain replyTicketModal');
  });

  // Verify DB record and Reply
  const db = require('../db');
  let latestTicket;
  await test('Verify parent ticket exists in database and reply as Librarian', async () => {
    const ticketRes = await db.query('SELECT * FROM support_tickets WHERE subject = $1', [parentTicketSubject]);
    assert(ticketRes.rows && ticketRes.rows.length > 0, 'Ticket must exist in DB');
    latestTicket = ticketRes.rows[0];
    assert.strictEqual(latestTicket.status, 'open', 'Initial status must be open');

    // Librarian replies via POST /admin/support/ticket/:id/reply
    const replyRes = await httpRequest(`/admin/support/ticket/${latestTicket.id}/reply`, { method: 'POST' }, {
      reply: 'Extension approved! 7 additional days granted for exam week.',
      status: 'resolved'
    }, adminCookie);
    assert.strictEqual(replyRes.statusCode, 302);
    assert(replyRes.headers.location.includes('/admin/support'));

    // Check DB update
    const updatedRes = await db.query('SELECT * FROM support_tickets WHERE id = $1', [latestTicket.id]);
    assert.strictEqual(updatedRes.rows[0].status, 'resolved', 'Status must be updated to resolved');
    assert(updatedRes.rows[0].reply.includes('Extension approved'), 'Staff reply must be recorded');
  });

  await test('Librarian submits platform support ticket to Librika Engineering', async () => {
    const res = await httpRequest('/admin/support/ticket', { method: 'POST' }, {
      category: 'barcode_hardware',
      subject: `Scanner Configuration Request ${Date.now()}`,
      message: 'Need assistance setting up 2D QR Code scanner with Code 128 fallback.',
      priority: 'high'
    }, adminCookie);
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/admin/support'));
  });

  console.log('\n===============================================================');
  const passCount = results.filter(r => r.status === 'PASS').length;
  console.log(`  SUMMARY: ${passCount}/${results.length} TESTS PASSED`);
  console.log('===============================================================\n');

  if (passCount !== results.length) {
    process.exit(1);
  }
}

run().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
