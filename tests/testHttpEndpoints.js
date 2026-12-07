const assert = require('assert');
const db = require('../db');
const bcrypt = require('bcryptjs');

async function testHttpEndpoints() {
  console.log('Testing HTTP endpoints for Member CSV Import & Export...\n');

  // Set a known password for VBPGZ-EMP-001
  const testPassword = 'TestPassword123!';
  const hashed = await bcrypt.hash(testPassword, 10);
  await db.query("UPDATE users SET password = ? WHERE username = 'VBPGZ-EMP-001'", [hashed]);

  const PORT = 5001;
  const BASE_URL = `http://127.0.0.1:${PORT}`;

  // 1. Log in via POST /login
  const loginRes = await fetch(`${BASE_URL}/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Accept': 'text/html'
    },
    body: new URLSearchParams({
      login_type: 'school',
      username: 'VBPGZ-EMP-001',
      password: testPassword,
      school_code: 'VBPGZ'
    }),
    redirect: 'manual'
  });

  const cookie = loginRes.headers.get('set-cookie');
  console.log('Login Response Status:', loginRes.status);
  assert(cookie, 'Must receive session cookie upon login');

  // 2. Test GET /admin/api/members/template
  const templateRes = await fetch(`${BASE_URL}/admin/api/members/template`, {
    headers: { 'Cookie': cookie }
  });
  console.log('Template Download Status:', templateRes.status);
  assert.strictEqual(templateRes.status, 200, 'Template download must return 200');
  const templateText = await templateRes.text();
  assert(templateText.includes('Member ID,Full Name,Gender,Role'), 'Template must include canonical columns');

  // 3. Test GET /admin/api/members/export
  const exportRes = await fetch(`${BASE_URL}/admin/api/members/export`, {
    headers: { 'Cookie': cookie }
  });
  console.log('Export Download Status:', exportRes.status);
  assert.strictEqual(exportRes.status, 200, 'Export download must return 200');
  const exportText = await exportRes.text();
  assert(!exportText.includes('password'), 'Export must NOT contain password');

  // 4. Test POST /admin/api/members/import/preview via multipart/form-data
  const boundary = '----WebKitFormBoundary7MA4YWxkTrZu0gW';
  const csvData = [
    'Member ID,Full Name,Gender,Role,Admission Number,Roll Number,Employee ID,Class,Section,Academic Year,Father Name,Mother Name,DOB,Mobile,Email,Address,School Code,Username',
    ',HTTP Student Test,Male,Student,HTTP-STU-01,1,,Class 8,A,2026-2027,Papa Test,Mama Test,2012-01-01,9877112233,http.test@example.com,Campus Block,VBPGZ,http_stu_test'
  ].join('\r\n');

  const multipartBody = [
    `--${boundary}`,
    'Content-Disposition: form-data; name="file"; filename="test_upload.csv"',
    'Content-Type: text/csv',
    '',
    csvData,
    `--${boundary}--`
  ].join('\r\n');

  const previewRes = await fetch(`${BASE_URL}/admin/api/members/import/preview`, {
    method: 'POST',
    headers: {
      'Cookie': cookie,
      'Content-Type': `multipart/form-data; boundary=${boundary}`
    },
    body: multipartBody
  });

  const previewJson = await previewRes.json();
  console.log('Preview Response:', previewJson);
  assert.strictEqual(previewJson.success, true, 'Preview should succeed');
  assert.strictEqual(previewJson.summary.toCreate, 1, 'Should detect 1 student to create');
  assert(previewJson.batchId, 'Should return batchId');

  // 5. Test POST /admin/api/members/import/commit
  const commitRes = await fetch(`${BASE_URL}/admin/api/members/import/commit`, {
    method: 'POST',
    headers: {
      'Cookie': cookie,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      batchId: previewJson.batchId,
      options: { skipErrors: true, updateExisting: true }
    })
  });

  const commitJson = await commitRes.json();
  console.log('Commit Response:', commitJson);
  assert.strictEqual(commitJson.success, true, 'Commit should succeed');
  assert.strictEqual(commitJson.results.created, 1, 'Should create 1 member');

  // Cleanup test member
  await db.query("DELETE FROM users WHERE admission_no = 'HTTP-STU-01'");
  await db.query("DELETE FROM student_profiles WHERE admission_no = 'HTTP-STU-01'");

  console.log('\n✅ All HTTP endpoints verified successfully!');
  process.exit(0);
}

testHttpEndpoints().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
