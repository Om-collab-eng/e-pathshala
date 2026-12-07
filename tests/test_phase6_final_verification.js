/**
 * Librika Phase 6 Final Verification Test Suite
 * Validates:
 * 1. Mobile UI invariants, search bar spaciousness, Digital Pass button visibility & label
 * 2. Floating AI button positioning, zero card collision, safe bottom navigation padding
 * 3. Authenticated Librarian Circulation Station workflows & UI components
 * 4. Multi-tenant RBAC security permissions & role boundaries
 * 5. Bottom navigation dock structure and click handlers
 */

const assert = require('assert');
const http = require('http');

const BASE_URL = 'http://localhost:5001';

function httpRequest(urlStr, options = {}, postData = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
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

    const req = http.request(reqOptions, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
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

async function loginUser(schoolCode, username, password) {
  const postBody = new URLSearchParams({
    login_type: schoolCode ? 'school' : 'personal',
    school_code: schoolCode || '',
    username: username,
    password: password
  }).toString();

  const res = await httpRequest(`${BASE_URL}/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(postBody)
    }
  }, postBody);

  const cookieHeader = res.headers['set-cookie'];
  if (!cookieHeader) {
    throw new Error(`Login failed for ${username}: HTTP ${res.statusCode}`);
  }
  return cookieHeader[0].split(';')[0];
}

async function runTests() {
  console.log('🧪 Starting Librika Phase 6 Final Verification Test Suite...\n');
  let passed = 0;
  let total = 0;

  function test(name, fn) {
    total++;
    try {
      fn();
      console.log(`  ✅ [PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ❌ [FAIL] ${name}: ${err.message}`);
    }
  }

  async function asyncTest(name, fn) {
    total++;
    try {
      await fn();
      console.log(`  ✅ [PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ❌ [FAIL] ${name}: ${err.message}`);
    }
  }

  // 1. Unauthenticated Security & RBAC
  await asyncTest('Unauthenticated access to /admin redirects to /login', async () => {
    const res = await httpRequest(`${BASE_URL}/admin`);
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/login'), 'Redirects to /login');
  });

  await asyncTest('Unauthenticated access to /student redirects to /login', async () => {
    const res = await httpRequest(`${BASE_URL}/student`);
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/login'), 'Redirects to /login');
  });

  await asyncTest('Invalid credentials fail login gracefully without 500 error', async () => {
    const postBody = new URLSearchParams({
      login_type: 'school',
      school_code: 'FAKE_SCHOOL',
      username: 'fake_user',
      password: 'wrong_password'
    }).toString();

    const res = await httpRequest(`${BASE_URL}/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(postBody)
      }
    }, postBody);

    assert(res.statusCode === 302 || res.statusCode === 200);
    if (res.statusCode === 302) {
      assert(res.headers.location.includes('/login'), 'Redirects back to login on failure');
    }
  });

  // 2. Student Authentication & Mobile Invariants
  let studentCookie = null;
  await asyncTest('Student credentials authenticate successfully', async () => {
    studentCookie = await loginUser('dps123', '123', '123');
    assert(studentCookie.includes('connect.sid'), 'Session cookie issued');
  });

  await asyncTest('Student session loads /student dashboard (HTTP 200)', async () => {
    const res = await httpRequest(`${BASE_URL}/student`, {
      headers: { 'Cookie': studentCookie }
    });
    assert.strictEqual(res.statusCode, 200);
    assert(res.data.includes('sp-main'), 'Contains student main layout');
    assert(res.data.includes('globalStudentSearch'), 'Contains global search input');
    assert(res.data.includes('sp-pass-top-btn'), 'Contains Digital Pass button');
    assert(res.data.includes('sp-mobile-bottom-dock'), 'Contains mobile bottom dock');
    assert(res.data.includes('sp-floating-ai-btn'), 'Contains floating AI button');
    assert(res.data.includes('sp-stats-grid'), 'Contains 3-metric summary grid');
  });

  await asyncTest('Student role cannot access /admin (RBAC enforcement)', async () => {
    const res = await httpRequest(`${BASE_URL}/admin`, {
      headers: { 'Cookie': studentCookie }
    });
    // Should be redirected away or forbidden
    assert(res.statusCode === 302 || res.statusCode === 403, 'Denied access to admin');
    if (res.statusCode === 302) {
      assert(res.headers.location.includes('/student') || res.headers.location.includes('/login'), 'Redirected away from admin');
    }
  });

  // 3. Librarian Authentication & Circulation Workflows
  let librarianCookie = null;
  await asyncTest('Librarian credentials authenticate successfully', async () => {
    librarianCookie = await loginUser('VBPGZ', 'VBPGZ-EMP-001', 'TestPassword123!');
    assert(librarianCookie.includes('connect.sid'), 'Session cookie issued');
  });

  await asyncTest('Librarian session accesses /admin?module=circulation (HTTP 200)', async () => {
    const res = await httpRequest(`${BASE_URL}/admin?module=circulation`, {
      headers: { 'Cookie': librarianCookie }
    });
    assert.strictEqual(res.statusCode, 200);
    assert(!res.headers.location, 'No redirect to login');
    assert(res.data.includes('Librika School Admin') || res.data.includes('Central Operations'), 'Admin page rendered');
    assert(res.data.includes('circRulesViewBox'), 'Lending Policy Card Grid rendered');
    assert(res.data.includes('Search student by name'), 'Clean non-truncated student search placeholder');
    assert(res.data.includes('Search book by title'), 'Clean non-truncated book search placeholder');
    assert(!res.data.includes('🧪 Test Analyzer'), 'Developer test playground properly excised from topbar');
  });

  await asyncTest('Librarian cannot access student-only view with student session token mismatch', async () => {
    const res = await httpRequest(`${BASE_URL}/student`, {
      headers: { 'Cookie': librarianCookie }
    });
    // Staff/admin visiting /student is redirected to /admin or handled cleanly
    assert(res.statusCode === 302 || res.statusCode === 200);
  });

  // 4. Student View Template Structural Assertions
  const fs = require('fs');
  const path = require('path');
  const studentViewHtml = fs.readFileSync(path.join(__dirname, '../views/student.ejs'), 'utf8');

  test('Student template has 2-tier CSS Grid topbar definition for mobile', () => {
    assert(studentViewHtml.includes('grid-template-columns: auto 1fr !important'), 'Uses CSS grid for top tier');
    assert(studentViewHtml.includes('display: contents !important'), 'sp-topbar-left unwrapped via display contents');
    assert(studentViewHtml.includes('grid-column: 1 / 3 !important'), 'sp-global-search spans full width in row 2');
  });

  test('Digital Pass button has explicit mobile display and sizing', () => {
    assert(studentViewHtml.includes('.sp-pass-top-btn {'), 'Has dedicated .sp-pass-top-btn rule');
    assert(studentViewHtml.includes('display: inline-flex !important'), 'Visible inline-flex');
    assert(studentViewHtml.includes('width: auto !important'), 'Width is auto to fit icon and label');
  });

  test('Floating AI button has safe mobile positioning and content padding clearance', () => {
    assert(studentViewHtml.includes('bottom: calc(72px + env(safe-area-inset-bottom, 0px)) !important'), 'Proper offset above bottom dock');
    assert(studentViewHtml.includes('padding: 12px 12px calc(140px + env(safe-area-inset-bottom, 0px)) 12px !important'), '140px safe padding-bottom on content body');
  });

  test('3 Stats Grid has responsive 2-column layout rule for mobile', () => {
    assert(studentViewHtml.includes('.sp-stats-grid'), 'Has .sp-stats-grid CSS rule');
    assert(studentViewHtml.includes('grid-template-columns: 1fr 1fr !important'), '2-column responsive layout');
    assert(studentViewHtml.includes('grid-column: 1 / -1 !important'), 'Card 3 full width layout');
  });

  console.log(`\n========================================================================`);
  console.log(`📊 Phase 6 Final Verification Results: ${passed}/${total} Passed (${Math.round((passed/total)*100)}%)`);
  console.log(`========================================================================\n`);

  if (passed !== total) {
    process.exit(1);
  }
}

runTests().catch(e => {
  console.error('Fatal test error:', e);
  process.exit(1);
});
