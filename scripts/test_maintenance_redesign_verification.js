const assert = require('assert');
const http = require('http');
const db = require('../db');
const {
  isMaintenanceModeActive,
  isUserAllowedDuringMaintenance,
  getMaintenanceMessage,
  getMaintenanceExceptions,
  setMaintenanceCache,
  addMaintenanceException,
  removeMaintenanceException
} = require('../middleware/maintenanceMiddleware');

async function runTests() {
  console.log('═══════════════════════════════════════════════════════════════════');
  console.log('  TESTING MAINTENANCE MODE REDESIGN & EXCEPTION WHITELIST SYSTEM');
  console.log('═══════════════════════════════════════════════════════════════════\n');

  // Test Entities
  const superAdminUser = { id: '10', phone: '8527198907', role: 'super_admin', name: 'Super Admin' };
  const studentUser = { id: '175', phone: '9999999999', role: 'student', name: 'Test Student' };
  const librarianUser = { id: '48', email: 'guptaashish123@gmail.com', phone: '1', role: 'admin', name: 'Test Librarian' };

  console.log('1. Testing Core Middleware Authorization Rules...');
  // Super admin must ALWAYS be allowed
  assert.strictEqual(isUserAllowedDuringMaintenance(superAdminUser), true, 'Super Admin must always be allowed');
  console.log('  ✓ Super Admin is always allowed');

  // Non-superadmin without whitelist must be DENIED
  setMaintenanceCache(true, 'Test maintenance message', []);
  assert.strictEqual(isUserAllowedDuringMaintenance(studentUser), false, 'Non-whitelisted student must be denied');
  assert.strictEqual(isUserAllowedDuringMaintenance(librarianUser), false, 'Non-whitelisted librarian must be denied');
  console.log('  ✓ Non-superadmin patrons are strictly denied by default');

  console.log('\n2. Testing Exception Whitelist by User ID and Phone/Email...');
  // Add student exception
  const studentException = {
    id: 99991,
    user_id: '175',
    identifier: '9999999999',
    user_name: 'Test Student',
    role: 'student',
    school_code: 'DPS123',
    added_by: 'Super Admin'
  };
  addMaintenanceException(studentException);

  assert.strictEqual(isUserAllowedDuringMaintenance(studentUser), true, 'Whitelisted student must now be allowed');
  assert.strictEqual(isUserAllowedDuringMaintenance(librarianUser), false, 'Librarian is still denied');
  console.log('  ✓ Whitelisted student is successfully allowed through');

  // Remove student exception
  removeMaintenanceException(99991);
  assert.strictEqual(isUserAllowedDuringMaintenance(studentUser), false, 'Student is denied after removal from whitelist');
  console.log('  ✓ Revoked user is immediately restricted again');

  console.log('\n3. Testing Exception Whitelist by Role (ROLE:admin)...');
  const roleException = {
    id: 99992,
    role: 'ROLE:admin',
    identifier: 'ROLE:admin',
    user_name: 'All admin Users'
  };
  addMaintenanceException(roleException);
  assert.strictEqual(isUserAllowedDuringMaintenance(librarianUser), true, 'Librarian with role admin is allowed when ROLE:admin is whitelisted');
  assert.strictEqual(isUserAllowedDuringMaintenance(studentUser), false, 'Student is still denied');
  console.log('  ✓ Role-based exception (ROLE:admin) correctly permits only matching role');

  removeMaintenanceException(99992);
  assert.strictEqual(isUserAllowedDuringMaintenance(librarianUser), false, 'Librarian is denied after role exception removed');
  console.log('  ✓ Role exception revocation works as expected');

  // Reset maintenance mode cache for clean test environment
  setMaintenanceCache(false, '', []);

  console.log('\n4. Testing Super Admin Maintenance API Endpoints...');
  const { app, server } = require('../server_new');
  const testPort = process.env.PORT || 3000;
  console.log(`  ✓ Server already listening on port ${testPort}`);

  function makeRequest(method, path, body, headers = {}) {
    return new Promise((resolve, reject) => {
      const dataStr = body ? JSON.stringify(body) : null;
      const opts = {
        hostname: '127.0.0.1',
        port: testPort,
        path,
        method,
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          ...headers
        }
      };
      if (dataStr) {
        opts.headers['Content-Length'] = Buffer.byteLength(dataStr);
      }
      const req = http.request(opts, (res) => {
        let raw = '';
        res.on('data', chunk => raw += chunk);
        res.on('end', () => {
          let parsed = null;
          try { parsed = JSON.parse(raw); } catch (e) { parsed = raw; }
          resolve({ status: res.statusCode, headers: res.headers, data: parsed });
        });
      });
      req.on('error', reject);
      if (dataStr) req.write(dataStr);
      req.end();
    });
  }

  // 4a. Authenticate as Super Admin session
  console.log('  Testing super admin session authentication...');
  const sessionCookieRes = await new Promise((resolve, reject) => {
    const postData = 'login_type=school&username=8527198907&password=password123';
    const req = http.request({
      hostname: '127.0.0.1',
      port: testPort,
      path: '/demo-login/superadmin',
      method: 'GET'
    }, (res) => {
      const setCookie = res.headers['set-cookie'];
      resolve(setCookie ? setCookie[0].split(';')[0] : null);
    });
    req.on('error', reject);
    req.end();
  });

  const saCookieHeader = { 'Cookie': sessionCookieRes };
  console.log('  ✓ Super Admin session established:', !!sessionCookieRes);

  // 4b. GET /super-admin/api/maintenance/status
  const statusRes = await makeRequest('GET', '/super-admin/api/maintenance/status', null, saCookieHeader);
  assert.strictEqual(statusRes.status, 200);
  assert.strictEqual(statusRes.data.success, true);
  console.log('  ✓ GET /super-admin/api/maintenance/status responded 200 with:', statusRes.data);

  // 4c. POST /super-admin/api/maintenance/notice
  const newNotice = 'Platform upgrade underway until 14:00 IST.';
  const noticeRes = await makeRequest('POST', '/super-admin/api/maintenance/notice', { message: newNotice }, saCookieHeader);
  assert.strictEqual(noticeRes.status, 200);
  assert.strictEqual(noticeRes.data.success, true);
  console.log('  ✓ POST /super-admin/api/maintenance/notice updated message successfully');

  // 4d. POST /super-admin/api/maintenance/exceptions/add
  const addExcRes = await makeRequest('POST', '/super-admin/api/maintenance/exceptions/add', {
    user_id: '175',
    notes: 'Integration test exception for Student 175'
  }, saCookieHeader);
  assert.strictEqual(addExcRes.status, 200);
  assert.strictEqual(addExcRes.data.success, true);
  const insertedExcId = addExcRes.data.exception.id;
  console.log('  ✓ POST /super-admin/api/maintenance/exceptions/add added exception ID:', insertedExcId);

  // 4e. Verify exception exists in list
  const listRes = await makeRequest('GET', '/super-admin/api/maintenance/exceptions', null, saCookieHeader);
  assert.strictEqual(listRes.status, 200);
  const found = (listRes.data.exceptions || []).some(e => String(e.user_id) === '175');
  assert.strictEqual(found, true, 'Student 175 must be present in exceptions list');
  console.log('  ✓ Verified exception present in /super-admin/api/maintenance/exceptions');

  // 4f. POST /super-admin/api/maintenance/exceptions/remove
  const remExcRes = await makeRequest('POST', '/super-admin/api/maintenance/exceptions/remove', {
    id: insertedExcId
  }, saCookieHeader);
  assert.strictEqual(remExcRes.status, 200);
  assert.strictEqual(remExcRes.data.success, true);
  console.log('  ✓ POST /super-admin/api/maintenance/exceptions/remove removed exception successfully');

  // 5. Test Maintenance Mode HTTP Lockout on Patron Routes
  console.log('\n5. Testing HTTP 503 Maintenance Lockout on Patron Routes...');
  // Activate maintenance mode
  await makeRequest('POST', '/super-admin/toggle-maintenance', { enabled: true }, saCookieHeader);

  // Attempt to access /student without whitelisted session
  const patronRouteRes = await makeRequest('GET', '/student', null, { 'Accept': 'application/json' });
  assert.strictEqual(patronRouteRes.status, 503, 'Must return HTTP 503 Service Unavailable when maintenance is active');
  assert.strictEqual(patronRouteRes.data.maintenance_mode, true);
  console.log('  ✓ Patron route /student returned HTTP 503 Service Unavailable with maintenance JSON payload');

  // Super Admin accessing /super-admin must be 200 OK
  const saRouteRes = await makeRequest('GET', '/super-admin', null, saCookieHeader);
  assert.strictEqual(saRouteRes.status, 200, 'Super admin must be allowed in during maintenance');
  console.log('  ✓ Super admin /super-admin returned HTTP 200 OK during active maintenance mode');

  // 6. Test Login Lockout for Non-Superadmins
  console.log('\n6. Testing Login Lockout during Maintenance Mode...');
  // Attempt demo login as student while maintenance mode is active
  const studentLoginRes = await new Promise((resolve) => {
    http.get(`http://127.0.0.1:${testPort}/demo-login/student`, (res) => {
      resolve({ status: res.statusCode, headers: res.headers });
    });
  });
  // Must redirect to /login with flash error
  assert.strictEqual(studentLoginRes.status, 302);
  assert.strictEqual(studentLoginRes.headers.location, '/login');
  console.log('  ✓ Student login attempt was blocked and redirected to /login');

  // Reset maintenance mode to false
  await makeRequest('POST', '/super-admin/toggle-maintenance', { enabled: false }, saCookieHeader);
  console.log('  ✓ Maintenance mode reset back to false (online)');

  console.log('\n═══════════════════════════════════════════════════════════════════');
  console.log('  ALL MAINTENANCE MODE & EXCEPTION WHITELIST TESTS PASSED! (100%)');
  console.log('═══════════════════════════════════════════════════════════════════');

  server.close(() => {
    process.exit(0);
  });
}

runTests().catch(err => {
  console.error('\n❌ Test failed with error:', err);
  process.exit(1);
});
