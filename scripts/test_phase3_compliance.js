/**
 * =========================================================================
 * LIBRIKA PHASE 3 AUTOMATED COMPLIANCE & PRIVACY TEST SUITE
 * Tests:
 * 1. Cookie & Privacy Consent Banner across landing & public trust pages
 * 2. Granular cookie preferences modal & footer settings triggers
 * 3. Statutory Grievance Redressal disclosures on /privacy and /contact
 * 4. User Data Portability API (GET /api/user/export-data)
 * 5. Active Session & Device Management API (GET /active-devices & POST /revoke-sessions)
 * 6. UI Presence in Student, Librarian, Parent, and Personal portals
 * =========================================================================
 */

const http = require('http');
const https = require('https');
const assert = require('assert');

const BASE_URL = process.env.TEST_URL || 'http://localhost:5001';
console.log(`[TEST] Targeting server: ${BASE_URL}\n`);

function httpRequest(urlStr, options = {}, postData = null) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const client = parsed.protocol === 'https:' ? https : http;
    const reqOptions = {
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
      path: parsed.pathname + parsed.search,
      method: options.method || 'GET',
      headers: {
        'User-Agent': 'Librika-Phase3-TestAgent/1.0',
        ...(options.headers || {})
      }
    };

    const req = client.request(reqOptions, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: data
        });
      });
    });

    req.on('error', reject);
    if (postData) {
      req.write(postData);
    }
    req.end();
  });
}

function parseCookies(resHeaders) {
  const raw = resHeaders['set-cookie'];
  if (!raw) return '';
  const cookies = Array.isArray(raw) ? raw : [raw];
  return cookies.map(c => c.split(';')[0]).join('; ');
}

async function runPhase3Tests() {
  let passed = 0;
  let total = 0;

  function test(name, fn) {
    total++;
    return fn()
      .then(() => {
        console.log(`  ✅ PASS: ${name}`);
        passed++;
      })
      .catch(err => {
        console.error(`  ❌ FAIL: ${name}\n     Error: ${err.message}`);
      });
  }

  console.log('--- TEST GROUP 1: COOKIE BANNER & PREFERENCES MODAL ---');

  await test('Landing page (/) renders Cookie Consent Banner and Preferences Modal', async () => {
    const res = await httpRequest(`${BASE_URL}/`);
    assert.strictEqual(res.statusCode, 200);
    assert.ok(res.body.includes('id="librikaCookieBanner"'), 'Missing #librikaCookieBanner');
    assert.ok(res.body.includes('id="cookiePreferencesModal"'), 'Missing #cookiePreferencesModal');
    assert.ok(res.body.includes('Accept All Cookies'), 'Missing Accept All Cookies button');
    assert.ok(res.body.includes('Essential Only'), 'Missing Essential Only button');
    assert.ok(res.body.includes('openCookiePreferences'), 'Missing openCookiePreferences handler');
  });

  await test('Public Terms page (/terms) renders Cookie Banner and Cookie Preferences footer link', async () => {
    const res = await httpRequest(`${BASE_URL}/terms`);
    assert.strictEqual(res.statusCode, 200);
    assert.ok(res.body.includes('id="librikaCookieBanner"'), 'Missing #librikaCookieBanner on /terms');
    assert.ok(res.body.includes('Cookie Preferences'), 'Missing Cookie Preferences footer link on /terms');
  });

  await test('Public Security page (/security) renders Cookie Banner and Preferences', async () => {
    const res = await httpRequest(`${BASE_URL}/security`);
    assert.strictEqual(res.statusCode, 200);
    assert.ok(res.body.includes('id="librikaCookieBanner"'), 'Missing #librikaCookieBanner on /security');
  });

  console.log('\n--- TEST GROUP 2: STATUTORY GRIEVANCE REDRESSAL DISCLOSURES ---');

  await test('Privacy Policy (/privacy) discloses statutory Grievance Officer and SLA', async () => {
    const res = await httpRequest(`${BASE_URL}/privacy`);
    assert.strictEqual(res.statusCode, 200);
    assert.ok(res.body.includes('Ashish Kumar Gupta'), 'Missing Grievance Officer name on /privacy');
    assert.ok(res.body.includes('grievance@librika.in'), 'Missing grievance@librika.in on /privacy');
    assert.ok(res.body.includes('Sector 62, Noida'), 'Missing physical address on /privacy');
    assert.ok(res.body.includes('24 to 48 hours'), 'Missing statutory acknowledgment SLA on /privacy');
    assert.ok(res.body.includes('15 calendar days'), 'Missing resolution SLA on /privacy');
    assert.ok(res.body.includes('DPDP Act 2023'), 'Missing DPDP Act reference on /privacy');
  });

  await test('Contact page (/contact) displays designated Grievance Officer card', async () => {
    const res = await httpRequest(`${BASE_URL}/contact`);
    assert.strictEqual(res.statusCode, 200);
    assert.ok(res.body.includes('Ashish Kumar Gupta'), 'Missing Grievance Officer name on /contact');
    assert.ok(res.body.includes('grievance@librika.in'), 'Missing grievance@librika.in on /contact');
    assert.ok(res.body.includes('Sector 62, Noida'), 'Missing physical address on /contact');
  });

  console.log('\n--- TEST GROUP 3: DATA PORTABILITY & ACTIVE SESSIONS API ---');

  await test('GET /api/user/export-data blocks unauthenticated requests with 401', async () => {
    const res = await httpRequest(`${BASE_URL}/api/user/export-data`);
    assert.strictEqual(res.statusCode, 401);
    const json = JSON.parse(res.body);
    assert.strictEqual(json.status, 'error');
  });

  // Login as student
  let sessionCookie = '';
  await test('Authenticate demo Student for Data Portability & Session testing', async () => {
    const postBody = 'school_code=VBPGZ&phone=9810100007&password=TestPassword123!';
    const res = await httpRequest(`${BASE_URL}/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(postBody)
      }
    }, postBody);
    
    assert.ok([200, 302].includes(res.statusCode));
    sessionCookie = parseCookies(res.headers);
    assert.ok(sessionCookie.includes('connect.sid'), 'Expected connect.sid cookie in response');
  });

  await test('GET /api/user/export-data returns compliant JSON archive with user records', async () => {
    const res = await httpRequest(`${BASE_URL}/api/user/export-data`, {
      headers: { Cookie: sessionCookie }
    });
    assert.strictEqual(res.statusCode, 200);
    assert.ok(res.headers['content-disposition']?.includes('attachment'), 'Missing attachment content-disposition');
    
    const json = JSON.parse(res.body);
    assert.ok(json.compliance_metadata, 'Missing compliance_metadata');
    assert.strictEqual(json.compliance_metadata.platform, 'Librika Education & Library SaaS');
    assert.strictEqual(json.compliance_metadata.statutory_grievance_officer.name, 'Ashish Kumar Gupta');
    assert.ok(json.user_profile, 'Missing user_profile');
    assert.strictEqual(json.user_profile.username, '9810100007');
    assert.ok(Array.isArray(json.library_circulation), 'Expected library_circulation array');
    assert.ok(Array.isArray(json.assessment_quizzes), 'Expected assessment_quizzes array');
    assert.ok(Array.isArray(json.session_devices), 'Expected session_devices array');
  });

  await test('GET /api/user/active-devices returns registered devices list', async () => {
    const res = await httpRequest(`${BASE_URL}/api/user/active-devices`, {
      headers: { Cookie: sessionCookie }
    });
    assert.strictEqual(res.statusCode, 200);
    const json = JSON.parse(res.body);
    assert.strictEqual(json.status, 'success');
    assert.ok(Array.isArray(json.devices), 'Expected devices array');
    assert.ok(json.devices.length >= 1, 'Expected at least 1 recorded device');
    assert.ok(json.devices.some(d => d.is_current_session), 'Expected at least 1 current device');
  });

  await test('POST /api/user/revoke-sessions revokes other active sessions', async () => {
    const res = await httpRequest(`${BASE_URL}/api/user/revoke-sessions`, {
      method: 'POST',
      headers: {
        'Cookie': sessionCookie,
        'Content-Type': 'application/json'
      }
    }, JSON.stringify({}));
    assert.strictEqual(res.statusCode, 200);
    const json = JSON.parse(res.body);
    assert.strictEqual(json.status, 'success');
    assert.ok(json.message.includes('signed out') || json.message.includes('revoked'));
  });

  console.log('\n--- TEST GROUP 4: PORTAL UI CONTROLS VERIFICATION ---');

  await test('Student portal (/student) renders Data Download button and Active Sessions', async () => {
    const res = await httpRequest(`${BASE_URL}/student?module=profile`, {
      headers: { Cookie: sessionCookie }
    });
    assert.strictEqual(res.statusCode, 200);
    assert.ok(res.body.includes('/api/user/export-data'), 'Missing /api/user/export-data link in student view');
    assert.ok(res.body.includes('studentActiveDevicesList'), 'Missing studentActiveDevicesList in student view');
    assert.ok(res.body.includes('revokeStudentOtherSessions'), 'Missing revokeStudentOtherSessions in student view');
  });

  console.log(`\n=======================================================`);
  console.log(`PHASE 3 TEST SUMMARY: ${passed}/${total} TESTS PASSED`);
  console.log(`=======================================================`);

  if (passed !== total) {
    process.exit(1);
  }
}

runPhase3Tests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
