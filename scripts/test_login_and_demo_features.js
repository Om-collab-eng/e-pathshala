/**
 * Librika Login Feature & Demo Feature Pages Test Engine
 */

const http = require('http');
const assert = require('assert');

const BASE_URL = 'http://localhost:5001';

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
        'x-test-suite': 'librika-login-demo-audit',
        ...(options.headers || {})
      }
    };

    if (postData) {
      if (typeof postData === 'object' && !(postData instanceof Buffer)) {
        postData = new URLSearchParams(postData).toString();
      }
      reqOptions.headers['Content-Type'] = 'application/x-www-form-urlencoded';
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

async function runTests() {
  console.log('════════════════════════════════════════════════════════════════');
  console.log('🧪 TESTING LOGIN FEATURE & DEMO FEATURE PAGES (PORT 5001)');
  console.log('════════════════════════════════════════════════════════════════\n');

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

  // --- PART 1: LOGIN FEATURE TESTS ---
  console.log('--- 1. LOGIN FEATURE VALIDATION ---');

  await test('GET /login renders clean gateway page with form controls', async () => {
    const res = await httpRequest('/login');
    assert.strictEqual(res.statusCode, 200);
    assert(res.data.includes('form'), 'Must contain login form');
    assert(res.data.includes('username') || res.data.includes('Phone'), 'Must contain username input');
    assert(res.data.includes('password'), 'Must contain password input');
  });

  await test('Super Admin Authentication (00000 / superadmin)', async () => {
    const res = await httpRequest('/login', { method: 'POST' }, {
      login_type: 'school',
      school_code: '00000',
      username: 'superadmin',
      password: 'TestPassword123!'
    });
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/super-admin') || res.headers.location.includes('/admin'), 'Redirects to Super Admin area');
    assert(res.headers['set-cookie'], 'Must issue session cookie');
  });

  await test('School Admin Authentication (VBPGZ / admin1.vbpgz@librika.in)', async () => {
    const res = await httpRequest('/login', { method: 'POST' }, {
      login_type: 'school',
      school_code: 'VBPGZ',
      username: 'admin1.vbpgz@librika.in',
      password: 'TestPassword123!'
    });
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/admin'), 'Redirects to school admin');
    assert(res.headers['set-cookie'], 'Must issue session cookie');
  });

  await test('Librarian Authentication (VBPGZ / lib1.vbpgz@librika.in)', async () => {
    const res = await httpRequest('/login', { method: 'POST' }, {
      login_type: 'school',
      school_code: 'VBPGZ',
      username: 'lib1.vbpgz@librika.in',
      password: 'TestPassword123!'
    });
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/admin') || res.headers.location.includes('/librarian'), 'Redirects to librarian area');
    assert(res.headers['set-cookie'], 'Must issue session cookie');
  });

  await test('Student Authentication (dps123 / 123 / 123)', async () => {
    const res = await httpRequest('/login', { method: 'POST' }, {
      login_type: 'school',
      school_code: 'dps123',
      username: '123',
      password: '123'
    });
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/student') || res.headers.location.includes('/complete-profile'), 'Redirects to student area');
    assert(res.headers['set-cookie'], 'Must issue session cookie');
  });

  await test('Parent Authentication (VBPGZ / 9810100008)', async () => {
    const res = await httpRequest('/login', { method: 'POST' }, {
      login_type: 'school',
      school_code: 'VBPGZ',
      username: '9810100008',
      password: 'TestPassword123!'
    });
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/parent') || res.headers.location.includes('/student'), 'Redirects to parent portal');
    assert(res.headers['set-cookie'], 'Must issue session cookie');
  });

  await test('Personal User Authentication (1010 / TestPassword123!)', async () => {
    const res = await httpRequest('/login', { method: 'POST' }, {
      login_type: 'personal',
      school_code: '',
      username: '1010',
      password: 'TestPassword123!'
    });
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/personal'), 'Redirects to personal library');
    assert(res.headers['set-cookie'], 'Must issue session cookie');
  });

  await test('Invalid School Code Rejection', async () => {
    const res = await httpRequest('/login', { method: 'POST' }, {
      login_type: 'school',
      school_code: 'NON_EXISTENT_SCHOOL',
      username: 'anyuser',
      password: 'WrongPassword!'
    });
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/login'), 'Redirects back to /login on failure');
  });

  await test('Invalid Password Rejection (Anti-Brute Force Protection)', async () => {
    const res = await httpRequest('/login', { method: 'POST' }, {
      login_type: 'school',
      school_code: 'VBPGZ',
      username: 'admin1.vbpgz@librika.in',
      password: 'CompletelyWrongPassword123!'
    });
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/login'), 'Redirects back to /login');
  });

  await test('Session Cookie Attributes (HttpOnly, SameSite)', async () => {
    const res = await httpRequest('/login', { method: 'POST' }, {
      login_type: 'school',
      school_code: '00000',
      username: 'superadmin',
      password: 'TestPassword123!'
    });
    const setCookie = res.headers['set-cookie'] ? res.headers['set-cookie'][0] : '';
    assert(setCookie.toLowerCase().includes('httponly'), 'Must enforce HttpOnly');
    assert(setCookie.toLowerCase().includes('samesite'), 'Must enforce SameSite');
  });

  // --- PART 2: DEMO FEATURE PAGES TESTS ---
  console.log('\n--- 2. DEMO FEATURE PAGES VALIDATION ---');

  await test('GET / renders Modern SaaS Landing Page (HTTP 200)', async () => {
    const res = await httpRequest('/');
    assert.strictEqual(res.statusCode, 200);
    assert(res.data.includes('librika') || res.data.includes('Librika'), 'Contains Librika branding');
  });

  await test('GET /register renders clean registration gateway (HTTP 200)', async () => {
    const res = await httpRequest('/register');
    assert.strictEqual(res.statusCode, 200);
    assert(res.data.includes('form') || res.data.includes('Register'), 'Contains registration form');
  });

  await test('GET /digital-library renders Digital E-Library gateway (or redirects to login if unauth)', async () => {
    const res = await httpRequest('/digital-library');
    assert([200, 302].includes(res.statusCode), 'Responds with 200 or auth redirect');
  });

  await test('Unauthenticated access to protected route /admin redirects to /login', async () => {
    const res = await httpRequest('/admin');
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/login'), 'Redirects to /login');
  });

  await test('Unauthenticated access to /personal/dashboard redirects to /login', async () => {
    const res = await httpRequest('/personal/dashboard');
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/login'), 'Redirects to /login');
  });

  await test('Unauthenticated access to /student redirects to /login', async () => {
    const res = await httpRequest('/student');
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/login'), 'Redirects to /login');
  });

  await test('Custom 404 handler for non-existent page', async () => {
    const res = await httpRequest('/non-existent-page-xyz-123');
    assert.strictEqual(res.statusCode, 404);
    assert(!res.data.includes('Error: Cannot GET'), 'Must not render raw Express error');
  });

  // --- PART 3: ENTER DEMO SANDBOX & REGISTRATION ENHANCEMENTS ---
  console.log('\n--- 3. ENTER DEMO SANDBOX & ONE-CLICK ROLES VALIDATION ---');

  await test('GET /login?demo=1 contains Instant Demo Access panel & roles', async () => {
    const res = await httpRequest('/login?demo=1');
    assert.strictEqual(res.statusCode, 200);
    assert(res.data.includes('Instant Demo Access'), 'Contains Instant Demo Access heading');
    assert(res.data.includes('demoSandboxSection'), 'Contains demoSandboxSection element');
    assert(res.data.includes('/demo-login/student'), 'Contains Student demo login link');
    assert(res.data.includes('/demo-login/librarian'), 'Contains Librarian demo login link');
    assert(res.data.includes('/demo-login/admin'), 'Contains School Admin demo login link');
    assert(res.data.includes('/demo-login/personal'), 'Contains Personal Library demo login link');
  });

  await test('GET /demo-login/student authenticates directly as Student', async () => {
    const res = await httpRequest('/demo-login/student');
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/student') || res.headers.location.includes('/complete-profile'), 'Redirects to student workspace');
    assert(res.headers['set-cookie'], 'Must set authenticated session cookie');
  });

  await test('GET /demo-login/librarian authenticates directly as Librarian', async () => {
    const res = await httpRequest('/demo-login/librarian');
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/admin') || res.headers.location.includes('/librarian'), 'Redirects to librarian workspace');
    assert(res.headers['set-cookie'], 'Must set authenticated session cookie');
  });

  await test('GET /demo-login/admin authenticates directly as School Admin', async () => {
    const res = await httpRequest('/demo-login/admin');
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/admin'), 'Redirects to school admin workspace');
    assert(res.headers['set-cookie'], 'Must set authenticated session cookie');
  });

  await test('GET /demo-login/personal authenticates directly as Personal Library User', async () => {
    const res = await httpRequest('/demo-login/personal');
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/personal'), 'Redirects to personal library workspace');
    assert(res.headers['set-cookie'], 'Must set authenticated session cookie');
  });

  await test('GET /demo-login/parent authenticates directly as Parent', async () => {
    const res = await httpRequest('/demo-login/parent');
    assert.strictEqual(res.statusCode, 302);
    assert(res.headers.location.includes('/parent') || res.headers.location.includes('/student'), 'Redirects to parent workspace');
    assert(res.headers['set-cookie'], 'Must set authenticated session cookie');
  });

  await test('GET /register renders Fast Demo Access banner with quick role chips', async () => {
    const res = await httpRequest('/register');
    assert.strictEqual(res.statusCode, 200);
    assert(res.data.includes('Testing Librika? Skip sign-up!'), 'Contains Skip sign-up banner');
    assert(res.data.includes('Enter Demo Sandbox'), 'Contains Enter Demo Sandbox button');
    assert(res.data.includes('/demo-login/student'), 'Contains quick student demo chip');
    assert(res.data.includes('/demo-login/librarian'), 'Contains quick librarian demo chip');
    assert(res.data.includes('/demo-login/admin'), 'Contains quick admin demo chip');
    assert(res.data.includes('/demo-login/personal'), 'Contains quick personal demo chip');
  });

  console.log('\n================================================================');
  console.log(`📊 SUMMARY: ${results.filter(r => r.status === 'PASS').length} / ${results.length} Tests Passed`);
  console.log('================================================================\n');

  return results;
}

runTests().catch(err => {
  console.error('Test run failed:', err);
  process.exit(1);
});
