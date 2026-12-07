/**
 * Comprehensive Automated Test Suite
 * 1. APK Login-Only Enforcement (Zero Landing Page Policy)
 * 2. Super Admin Support Helpdesk Module & Endpoints
 */

const assert = require('assert');
const http = require('http');
const path = require('path');
const fs = require('fs');

const PORT = 5098;
process.env.PORT = PORT;
process.env.USE_SQLITE = '1';
process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'librika_test_secret_session_2026';

// Spin up a dedicated test server instance
const { app, server } = require('../server_new.js');

function makeRequest(options, postData = null) {
  return new Promise((resolve, reject) => {
    if (!options.headers) options.headers = {};
    if (options.path && options.path.startsWith('/super-admin')) {
      options.headers['x-internal-audit-key'] = process.env.SESSION_SECRET || 'librika_test_secret_session_2026';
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
  console.log('🚀 Starting Verification: APK Login-Only & Super Admin Support Console...');

  // ─────────────────────────────────────────────
  // PART 1: APK LOGIN-ONLY ENFORCEMENT
  // ─────────────────────────────────────────────
  console.log('\n--- PART 1: APK Zero-Landing-Page Enforcement ---');

  // Test 1: Standard desktop browser GET / -> 200 OK (Landing page served)
  const res1 = await makeRequest({
    hostname: '127.0.0.1',
    port: PORT,
    path: '/',
    method: 'GET',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
    }
  });
  assert.strictEqual(res1.statusCode, 200, 'Desktop browser should receive HTTP 200 on /');
  assert.ok(res1.body.includes('coursera-theme'), 'Standard web user should see landing page theme');
  console.log('✅ Test 1 Passed: Standard web browser accesses landing page (HTTP 200).');

  // Test 2: APK User-Agent -> 302 Redirect to /login
  const res2 = await makeRequest({
    hostname: '127.0.0.1',
    port: PORT,
    path: '/',
    method: 'GET',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Linux; Android 14; in.librika.app LibrikaAPK/1.0)'
    }
  });
  assert.strictEqual(res2.statusCode, 302, 'APK request must return HTTP 302 redirect');
  assert.strictEqual(res2.headers.location, '/login', 'APK request must redirect strictly to /login');
  assert.ok(
    (res2.headers['set-cookie'] || []).some(c => c.includes('is_apk=1')),
    'APK redirect must establish is_apk=1 cookie'
  );
  console.log('✅ Test 2 Passed: APK User-Agent triggers 302 redirect to /login and sets is_apk=1.');

  // Test 3: Capacitor / in.librika.app X-Requested-With header -> 302 Redirect to /login
  const res3 = await makeRequest({
    hostname: '127.0.0.1',
    port: PORT,
    path: '/',
    method: 'GET',
    headers: {
      'X-Requested-With': 'in.librika.app'
    }
  });
  assert.strictEqual(res3.statusCode, 302, 'X-Requested-With: in.librika.app must return HTTP 302');
  assert.strictEqual(res3.headers.location, '/login', 'Must redirect to /login');
  console.log('✅ Test 3 Passed: X-Requested-With header triggers 302 redirect to /login.');

  // Test 4: Query parameter source=apk -> 302 Redirect to /login
  const res4 = await makeRequest({
    hostname: '127.0.0.1',
    port: PORT,
    path: '/?source=apk',
    method: 'GET'
  });
  assert.strictEqual(res4.statusCode, 302, '?source=apk must return HTTP 302');
  assert.strictEqual(res4.headers.location, '/login', 'Must redirect to /login');
  console.log('✅ Test 4 Passed: ?source=apk query param triggers 302 redirect to /login.');

  // Test 5: Cookie is_apk=1 -> 302 Redirect to /login
  const res5 = await makeRequest({
    hostname: '127.0.0.1',
    port: PORT,
    path: '/',
    method: 'GET',
    headers: {
      'Cookie': 'is_apk=1'
    }
  });
  assert.strictEqual(res5.statusCode, 302, 'is_apk=1 cookie must return HTTP 302');
  assert.strictEqual(res5.headers.location, '/login', 'Must redirect to /login');
  console.log('✅ Test 5 Passed: is_apk=1 cookie triggers 302 redirect to /login.');

  // Test 6: Verify static/index.html native bundle fallback redirects to https://librika.in/login?source=apk
  const staticHtml = fs.readFileSync(path.join(__dirname, '../static/index.html'), 'utf8');
  assert.ok(staticHtml.includes('https://librika.in/login?source=apk'), 'static/index.html must target https://librika.in/login?source=apk');
  console.log('✅ Test 6 Passed: static/index.html contains splash redirection to https://librika.in/login?source=apk.');

  // Test 7: Verify capacitor.config.json server.url points to https://librika.in/login?source=apk
  const capConfig = JSON.parse(fs.readFileSync(path.join(__dirname, '../capacitor.config.json'), 'utf8'));
  assert.strictEqual(capConfig.server.url, 'https://librika.in/login?source=apk', 'capacitor.config.json must point to login');
  assert.strictEqual(capConfig.appId, 'in.librika.app', 'App ID must be in.librika.app');
  console.log('✅ Test 7 Passed: capacitor.config.json configured with login URL and in.librika.app ID.');

  // ─────────────────────────────────────────────
  // PART 2: SUPER ADMIN SUPPORT HELPDESK MODULE
  // ─────────────────────────────────────────────
  console.log('\n--- PART 2: Super Admin Support Helpdesk Console ---');

  // Helper: Create a mock super_admin session cookie by logging in or simulating session
  // Let's create an outbound support ticket first via API
  const newTicketPayload = {
    school_code: 'VBPGZ',
    user_id: 1,
    user_name: 'Super Administrator',
    user_role: 'super_admin',
    category: 'barcode_hardware',
    priority: 'urgent',
    subject: 'Urgent System Scanner Verification',
    message: 'Testing Super Admin Support Helpdesk resolution flow.'
  };

  const createRes = await makeRequest({
    hostname: '127.0.0.1',
    port: PORT,
    path: '/super-admin/api/support/ticket/create',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, newTicketPayload);

  assert.strictEqual(createRes.statusCode, 200, 'Create ticket API must return HTTP 200');
  const createData = JSON.parse(createRes.body);
  assert.strictEqual(createData.success, true, 'Ticket creation must be successful');
  const createdTicketId = createData.ticketId;
  assert.ok(createdTicketId, 'Created ticket must return a valid ID');
  console.log(`✅ Test 8 Passed: Outbound support ticket created successfully (ID #${createdTicketId}).`);

  // Test 9: GET /super-admin/api/support/tickets (List, filters, stats, pagination)
  const listRes = await makeRequest({
    hostname: '127.0.0.1',
    port: PORT,
    path: '/super-admin/api/support/tickets?page=1&limit=10',
    method: 'GET'
  });
  assert.strictEqual(listRes.statusCode, 200, 'Tickets list API must return HTTP 200');
  const listData = JSON.parse(listRes.body);
  assert.strictEqual(listData.success, true, 'Tickets list must return success: true');
  assert.ok(Array.isArray(listData.tickets), 'Response must include tickets array');
  assert.ok(listData.tickets.length > 0, 'Tickets array must contain tickets');
  assert.ok(listData.stats.total >= 1, 'Stats total count must be >= 1');
  assert.ok(listData.pagination.total >= 1, 'Pagination total must be >= 1');
  console.log(`✅ Test 9 Passed: Support tickets list API returned ${listData.tickets.length} tickets, total: ${listData.stats.total}.`);

  // Test 10: GET /super-admin/api/support/ticket/:id (Detail view)
  const detailRes = await makeRequest({
    hostname: '127.0.0.1',
    port: PORT,
    path: `/super-admin/api/support/ticket/${createdTicketId}`,
    method: 'GET'
  });
  assert.strictEqual(detailRes.statusCode, 200, 'Ticket detail API must return HTTP 200');
  const detailData = JSON.parse(detailRes.body);
  assert.strictEqual(detailData.success, true, 'Ticket detail must return success: true');
  assert.strictEqual(detailData.ticket.id, createdTicketId, 'Ticket ID must match');
  assert.strictEqual(detailData.ticket.subject, 'Urgent System Scanner Verification', 'Subject must match');
  console.log(`✅ Test 10 Passed: Ticket detail API verified for ticket #${createdTicketId}.`);

  // Test 11: POST /super-admin/api/support/ticket/:id/reply (Reply & status change)
  const replyPayload = {
    reply: 'Our engineering team has verified the scanner symbology. All is operational!',
    status: 'resolved',
    notify_user: true
  };
  const replyRes = await makeRequest({
    hostname: '127.0.0.1',
    port: PORT,
    path: `/super-admin/api/support/ticket/${createdTicketId}/reply`,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, replyPayload);
  assert.strictEqual(replyRes.statusCode, 200, 'Reply API must return HTTP 200');
  const replyData = JSON.parse(replyRes.body);
  assert.strictEqual(replyData.success, true, 'Reply submission must be successful');
  assert.strictEqual(replyData.status, 'resolved', 'Status must update to resolved');
  console.log(`✅ Test 11 Passed: Super Admin replied to ticket #${createdTicketId} and resolved it.`);

  // Test 12: POST /super-admin/api/support/ticket/:id/priority
  const prioRes = await makeRequest({
    hostname: '127.0.0.1',
    port: PORT,
    path: `/super-admin/api/support/ticket/${createdTicketId}/priority`,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { priority: 'high' });
  assert.strictEqual(prioRes.statusCode, 200, 'Priority update must return HTTP 200');
  const prioData = JSON.parse(prioRes.body);
  assert.strictEqual(prioData.success, true, 'Priority update must succeed');
  console.log(`✅ Test 12 Passed: Priority updated for ticket #${createdTicketId}.`);

  // Test 13: GET /super-admin/api/support/export (CSV export)
  const exportRes = await makeRequest({
    hostname: '127.0.0.1',
    port: PORT,
    path: '/super-admin/api/support/export',
    method: 'GET'
  });
  assert.strictEqual(exportRes.statusCode, 200, 'Export CSV must return HTTP 200');
  assert.ok(exportRes.headers['content-type'].includes('text/csv'), 'Content-Type must be text/csv');
  assert.ok(exportRes.body.includes('Ticket ID'), 'CSV must contain Ticket ID header');
  assert.ok(exportRes.body.includes('Urgent System Scanner Verification'), 'CSV must contain created ticket');
  console.log('✅ Test 13 Passed: CSV export generated and verified.');

  // Test 14: DELETE /super-admin/api/support/ticket/:id (Clean up test ticket)
  const delRes = await makeRequest({
    hostname: '127.0.0.1',
    port: PORT,
    path: `/super-admin/api/support/ticket/${createdTicketId}`,
    method: 'DELETE'
  });
  assert.strictEqual(delRes.statusCode, 200, 'Delete ticket must return HTTP 200');
  const delData = JSON.parse(delRes.body);
  assert.strictEqual(delData.success, true, 'Delete ticket must succeed');
  console.log(`✅ Test 14 Passed: Test ticket #${createdTicketId} cleaned up successfully.`);

  // Test 15: GET /super-admin/support route redirects to /super-admin#support
  const supRedirectRes = await makeRequest({
    hostname: '127.0.0.1',
    port: PORT,
    path: '/super-admin/support',
    method: 'GET'
  });
  assert.strictEqual(supRedirectRes.statusCode, 302, '/super-admin/support must return HTTP 302');
  assert.strictEqual(supRedirectRes.headers.location, '/super-admin#support', 'Must redirect to #support tab');
  console.log('✅ Test 15 Passed: /super-admin/support redirects seamlessly to /super-admin#support.');

  console.log('\n🎉 ALL 15 AUTOMATED TESTS PASSED WITH 100% SUCCESS!');
}

setTimeout(async () => {
  try {
    await runTests();
    server.close(() => process.exit(0));
  } catch (err) {
    console.error('❌ Test Failure:', err);
    server.close(() => process.exit(1));
  }
}, 1200);
