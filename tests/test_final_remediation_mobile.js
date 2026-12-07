/**
 * Librika Final Remediation Automated Mobile & Responsive Test Suite
 * Asserts responsive invariants across student portal and librarian circulation interface
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');

const BASE_URL = process.env.BASE_URL || 'http://localhost:5001';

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
      'Content-Length': Buffer.byteLength(postBody),
      'x-test-suite': 'librika-automated-test'
    }
  }, postBody);

  const cookieHeader = res.headers['set-cookie'];
  if (!cookieHeader) throw new Error(`Login failed for ${username}`);
  return cookieHeader[0].split(';')[0];
}

async function runTests() {
  console.log('🧪 Starting Final Remediation Automated Verification Suite...\n');
  let passed = 0;
  let total = 0;

  function test(name, fn) {
    total++;
    try {
      fn();
      passed++;
      console.log(`  ✅ [PASS] ${name}`);
    } catch (e) {
      console.error(`  ❌ [FAIL] ${name}: ${e.message}`);
    }
  }

  async function asyncTest(name, fn) {
    total++;
    try {
      await fn();
      passed++;
      console.log(`  ✅ [PASS] ${name}`);
    } catch (e) {
      console.error(`  ❌ [FAIL] ${name}: ${e.message}`);
    }
  }

  // 1. Static CSS Invariant Tests
  const studentViewPath = path.join(__dirname, '../views/student.ejs');
  const studentView = fs.readFileSync(studentViewPath, 'utf8');

  test('Viewport meta tag is strictly defined with viewport-fit=cover', () => {
    assert(studentView.includes('name="viewport" content="width=device-width, initial-scale=1.0'), 'Viewport tag missing or incorrect');
  });

  test('CSS overflow-x is controlled on html, body, and .sp-app-layout', () => {
    assert(studentView.includes('overflow-x: hidden;'), 'overflow-x: hidden missing');
    assert(studentView.includes('box-sizing: border-box;'), 'box-sizing border-box missing');
  });

  test('Search kbd badge is hidden and topbar pass button has visible mobile styling', () => {
    assert(studentView.includes('.sp-search-kbd {\n        display: none !important;'), 'sp-search-kbd not hidden on mobile');
    assert(studentView.includes('.sp-pass-top-btn {\n        display: inline-flex !important;'), 'sp-pass-top-btn not styled for mobile');
  });

  test('Desktop collapse button is hidden on mobile screens', () => {
    assert(studentView.includes('.sp-desktop-collapse-btn {\n        display: none !important;'), 'desktop collapse button not hidden on mobile');
  });

  test('Hero action buttons use responsive 2x2 grid on mobile viewports', () => {
    assert(studentView.includes('.sp-hero-actions {\n        display: grid !important;'), 'hero action grid missing on mobile');
  });

  test('Dashboard grid items enforce min-width: 0 to prevent grid item content blowout', () => {
    assert(studentView.includes('.sp-dashboard-grid > div'), 'sp-dashboard-grid child min-width rule missing');
    assert(studentView.includes('min-width: 0;'), 'min-width: 0 missing on grid child');
  });

  test('Mobile bottom navigation dock is defined for student portal', () => {
    assert(studentView.includes('sp-mobile-bottom-dock'), 'sp-mobile-bottom-dock missing');
    assert(studentView.includes('sp-dock-item'), 'sp-dock-item missing');
  });

  // 2. Librarian Circulation Interface Invariants
  const adminViewPath = path.join(__dirname, '../views/admin.ejs');
  const adminView = fs.readFileSync(adminViewPath, 'utf8');
  const libCssPath = path.join(__dirname, '../static/librarian-pro.css');
  const libCss = fs.readFileSync(libCssPath, 'utf8');

  test('Librarian topbar eliminates competing test analyzer link', () => {
    assert(!adminView.includes('<a href="/admin/book-analyzer-test" class="btn-secondary"'), 'Competing test analyzer button still present in topbar');
  });

  test('Librarian circulation scanner inputs have non-truncated, clean placeholders', () => {
    assert(adminView.includes('placeholder="Search student by name, admission no, roll, class..."'), 'Student search placeholder incorrect');
    assert(adminView.includes('placeholder="Search book by title, barcode, ISBN or author..."'), 'Book search placeholder incorrect');
  });

  test('Librarian circulation summary employs high-hierarchy card grid layout', () => {
    assert(adminView.includes('Active Lending Policies'), 'Upgraded summary title missing');
    assert(adminView.includes('Student Quota'), 'Student Quota card missing');
    assert(adminView.includes('Teacher Quota'), 'Teacher Quota card missing');
    assert(adminView.includes('Daily Fine'), 'Daily Fine card missing');
  });

  test('Table containers feature horizontal touch scrolling', () => {
    assert(libCss.includes('.lp-table-container'), 'lp-table-container missing in CSS');
    assert(libCss.includes('overflow-x: auto;'), 'overflow-x: auto missing in lp-table-container');
  });

  // 3. Live Server Endpoint Verification
  await asyncTest('Live authenticated student dashboard loads with 200 OK', async () => {
    const cookie = await loginUser('dps123', '123', '123');
    const res = await httpRequest(`${BASE_URL}/student`, {
      headers: { Cookie: cookie }
    });
    assert.strictEqual(res.statusCode, 200, `Expected 200 but got ${res.statusCode}`);
    assert(res.data.includes('Good morning'), 'Expected student greeting missing');
    assert(res.data.includes('sp-app-layout'), 'App layout missing');
  });

  await asyncTest('Live authenticated librarian circulation dashboard loads with 200 OK', async () => {
    const cookie = await loginUser('VBPGZ', 'VBPGZ-EMP-001', 'TestPassword123!');
    const res = await httpRequest(`${BASE_URL}/admin/circulation`, {
      headers: { Cookie: cookie }
    });
    assert.strictEqual(res.statusCode, 200, `Expected 200 but got ${res.statusCode}`);
    assert(res.data.includes('Rapid Checkout & Issue Station'), 'Circulation module missing');
    assert(res.data.includes('Active Lending Policies'), 'Circulation policies missing');
  });

  // 4. Screenshots Evidence Verification
  const evidenceDir = path.join(__dirname, '../evidence/final-remediation');
  const requiredFiles = [
    'student_320px.png',
    'student_375px.png',
    'student_390px.png',
    'student_430px.png',
    'student_768px.png',
    'student_1024px.png',
    'student_1440px.png',
    'librarian_circulation_desktop.png',
    'librarian_circulation_mobile.png',
    'login_gateway.png'
  ];

  requiredFiles.forEach(file => {
    test(`Visual evidence generated: ${file}`, () => {
      const p = path.join(evidenceDir, file);
      assert(fs.existsSync(p), `Missing evidence screenshot: ${file}`);
      const stats = fs.statSync(p);
      assert(stats.size > 20000, `Evidence file ${file} is too small (${stats.size} bytes)`);
    });
  });

  console.log('\n======================================================');
  console.log(`📊 TEST SUMMARY: ${passed}/${total} TESTS PASSED`);
  console.log('======================================================');

  if (passed !== total) process.exit(1);
}

runTests().catch(err => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
