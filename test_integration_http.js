const http = require('http');
const assert = require('assert');
const db = require('./db');
const subscriptionService = require('./services/subscriptionService');

async function testHttpFlow() {
  console.log('====================================================');
  console.log('🧪 RUNNING HTTP SUBSCRIPTION & RBAC INTEGRATION TESTS');
  console.log('====================================================\n');

  // 1. Create a Freemium School & a Plantinium School in DB for testing
  const freeSchool = 'TEST_FREE_HTTP';
  const plantSchool = 'TEST_PLANT_HTTP';

  await db.query(`
    INSERT OR REPLACE INTO schools (school_code, name, activePlan, status, due_days)
    VALUES ($1, 'Free Academy', 'FREEMIUM', 'active', 14)
  `, [freeSchool]);

  await db.query(`
    INSERT OR REPLACE INTO schools (school_code, name, activePlan, status, due_days)
    VALUES ($1, 'Plantinium Institute', 'PLANTINIUM', 'active', 14)
  `, [plantSchool]);

  // Create a librarian user for each school
  const bcrypt = require('bcrypt');
  const hash = await bcrypt.hash('password123', 10);

  await db.query(`
    INSERT OR REPLACE INTO users (id, name, email, password, role, school_code)
    VALUES (99881, 'Free Librarian', 'free_lib@test.com', $1, 'librarian', $2)
  `, [hash, freeSchool]);

  await db.query(`
    INSERT OR REPLACE INTO users (id, name, email, password, role, school_code)
    VALUES (99882, 'Plant Librarian', 'plant_lib@test.com', $1, 'librarian', $2)
  `, [hash, plantSchool]);

  // Helper function to send HTTP requests with cookie handling
  function request(options, data) {
    return new Promise((resolve, reject) => {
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
      if (data) req.write(data);
      req.end();
    });
  }

  // 2. Login as Freemium Librarian
  console.log('  Logging in as Freemium Librarian...');
  const loginFree = await request({
    hostname: 'localhost',
    port: 3000,
    path: '/login',
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
  }, 'email=free_lib%40test.com&password=password123');

  const freeCookie = loginFree.headers['set-cookie'] ? loginFree.headers['set-cookie'][0].split(';')[0] : '';
  assert(freeCookie, 'Freemium librarian logged in and received session cookie');
  console.log('  ✅ Freemium Librarian session established.');

  // 3. Test Freemium accessing Acquisitions API (should return HTTP 403 PLAN_UPGRADE_REQUIRED)
  console.log('  Testing Freemium access to Acquisitions API...');
  const freeAcqApi = await request({
    hostname: 'localhost',
    port: 3000,
    path: '/admin/api/non-acquisition-books',
    method: 'GET',
    headers: {
      'Cookie': freeCookie,
      'X-Requested-With': 'XMLHttpRequest',
      'Accept': 'application/json'
    }
  });

  assert.strictEqual(freeAcqApi.statusCode, 403, 'Freemium must be rejected with 403 on Acquisitions API');
  const freeAcqJson = JSON.parse(freeAcqApi.body);
  assert.strictEqual(freeAcqJson.code, 'PLAN_UPGRADE_REQUIRED');
  console.log('  ✅ Freemium Acquisitions API access correctly blocked with HTTP 403 PLAN_UPGRADE_REQUIRED.');

  // 4. Test Freemium accessing Acquisitions Web Route (should render upgrade required or redirect)
  console.log('  Testing Freemium access to Acquisitions Web Route...');
  const freeAcqWeb = await request({
    hostname: 'localhost',
    port: 3000,
    path: '/admin/acquisitions',
    method: 'GET',
    headers: { 'Cookie': freeCookie }
  });

  assert.strictEqual(freeAcqWeb.statusCode, 403, 'Freemium must be returned 403 for Acquisitions Web view');
  assert(freeAcqWeb.body.includes('Upgrade Required') || freeAcqWeb.body.includes('Plan Upgrade Required') || freeAcqWeb.body.includes('Plantinium'), 'Shows upgrade required view');
  console.log('  ✅ Freemium Acquisitions Web Route correctly blocked with plan upgrade prompt.');

  // 5. Login as Plantinium Librarian
  console.log('  Logging in as Plantinium Librarian...');
  const loginPlant = await request({
    hostname: 'localhost',
    port: 3000,
    path: '/login',
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
  }, 'email=plant_lib%40test.com&password=password123');

  const plantCookie = loginPlant.headers['set-cookie'] ? loginPlant.headers['set-cookie'][0].split(';')[0] : '';
  assert(plantCookie, 'Plantinium librarian logged in and received session cookie');
  console.log('  ✅ Plantinium Librarian session established.');

  // 6. Test Plantinium accessing Acquisitions API (should return HTTP 200 OK)
  console.log('  Testing Plantinium access to Acquisitions API...');
  const plantAcqApi = await request({
    hostname: 'localhost',
    port: 3000,
    path: '/admin/api/non-acquisition-books',
    method: 'GET',
    headers: {
      'Cookie': plantCookie,
      'X-Requested-With': 'XMLHttpRequest',
      'Accept': 'application/json'
    }
  });

  assert.strictEqual(plantAcqApi.statusCode, 200, 'Plantinium must receive 200 OK on Acquisitions API');
  const plantAcqJson = JSON.parse(plantAcqApi.body);
  assert.strictEqual(plantAcqJson.status, 'success');
  console.log('  ✅ Plantinium Acquisitions API successfully accessed with HTTP 200 OK.');

  // 7. Test Plantinium accessing Acquisitions Web View (should return HTTP 200 OK)
  console.log('  Testing Plantinium access to Acquisitions Web View...');
  const plantAcqWeb = await request({
    hostname: 'localhost',
    port: 3000,
    path: '/admin/acquisitions',
    method: 'GET',
    headers: { 'Cookie': plantCookie }
  });

  assert.strictEqual(plantAcqWeb.statusCode, 200, 'Plantinium must receive 200 OK on Acquisitions Web view');
  assert(plantAcqWeb.body.includes('Acquisitions') || plantAcqWeb.body.includes('Procurement'), 'Shows acquisitions screen');
  console.log('  ✅ Plantinium Acquisitions Web View successfully loaded with HTTP 200 OK.');

  // Clean up
  await db.query('DELETE FROM users WHERE id IN (99881, 99882)');
  await db.query('DELETE FROM schools WHERE school_code IN ($1, $2)', [freeSchool, plantSchool]);

  console.log('\n🎉 ALL HTTP INTEGRATION TESTS PASSED WITH 100% SUCCESS!');
}

testHttpFlow().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
