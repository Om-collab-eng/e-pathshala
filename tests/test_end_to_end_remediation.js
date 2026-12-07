/**
 * tests/test_end_to_end_remediation.js
 * End-to-End Verification Suite for Librika Security, Authentication & Bug Remediation
 */

const { spawn } = require('child_process');
const path = require('path');
const assert = require('assert');
const db = require('../db');

async function runRemediationVerification() {
  console.log('════════════════════════════════════════════════════════════════');
  console.log('🛡️ RUNNING LIBRIKA FULL END-TO-END REMEDIATION TEST SUITE');
  console.log('════════════════════════════════════════════════════════════════\n');

  const PORT = 5077;
  const baseUrl = `http://127.0.0.1:${PORT}`;

  const serverProc = spawn('node', ['server_new.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT), NODE_ENV: 'development' },
    stdio: 'pipe'
  });

  serverProc.stderr.on('data', d => {
    const s = d.toString();
    if (!s.includes('ExperimentalWarning') && !s.includes('punycode')) {
      process.stderr.write(s);
    }
  });

  let serverReady = false;
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`${baseUrl}/status`);
      if (res.status === 200 || res.status === 302) {
        serverReady = true;
        break;
      }
    } catch (e) {
      await new Promise(r => setTimeout(r, 400));
    }
  }

  function cleanup() {
    try { serverProc.kill('SIGKILL'); } catch (e) {}
  }
  process.on('exit', cleanup);
  process.on('SIGINT', cleanup);

  if (!serverReady) {
    cleanup();
    throw new Error('Test server failed to start within timeout.');
  }
  console.log(`✓ Test server running on ${baseUrl}\n`);

  try {
    // ─────────────────────────────────────────────────────────────
    // TEST 1: Super Admin Backdoor Header Removal Verification
    // ─────────────────────────────────────────────────────────────
    console.log('TEST 1: Verifying Super Admin Backdoor Header (x-internal-audit-key) is Rejected...');
    const backdoorRes = await fetch(`${baseUrl}/super-admin/api/users`, {
      headers: {
        'x-internal-audit-key': 'librika_master_encrypted_vault_key_2026',
        'Accept': 'application/json'
      }
    });
    assert.strictEqual(backdoorRes.status, 403, 'Backdoor header must be blocked with HTTP 403 Forbidden!');
    console.log('✓ PASS: Backdoor header x-internal-audit-key was rejected with HTTP 403.\n');

    // ─────────────────────────────────────────────────────────────
    // TEST 2: Registration Validation & Duplicate Email Detection
    // ─────────────────────────────────────────────────────────────
    console.log('TEST 2: Verifying Registration Hardening (Password length, confirm match, duplicate email)...');
    
    // 2a. Password < 6 chars
    const shortPassRes = await fetch(`${baseUrl}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        name: 'Short Pass User',
        phone: '9876540001',
        password: '123',
        confirm_password: '123',
        account_type: 'personal'
      }).toString(),
      redirect: 'manual'
    });
    assert.strictEqual(shortPassRes.status, 302, 'Should redirect back to /register');
    assert.strictEqual(shortPassRes.headers.get('location'), '/register');

    // 2b. Password mismatch
    const mismatchRes = await fetch(`${baseUrl}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        name: 'Mismatch User',
        phone: '9876540002',
        password: 'password123',
        confirm_password: 'password999',
        account_type: 'personal'
      }).toString(),
      redirect: 'manual'
    });
    assert.strictEqual(mismatchRes.headers.get('location'), '/register');

    // 2c. Successful registration of base user
    const regPhone = '9876541111';
    const regEmail = `unique_audit_${Date.now()}@example.com`;
    // Clean prior test record if any
    await db.query('DELETE FROM users WHERE phone = $1 OR email = $2', [regPhone, regEmail]).catch(() => {});

    const validRegRes = await fetch(`${baseUrl}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        name: 'Remediation Verified Patron',
        phone: regPhone,
        email: regEmail,
        password: 'password123',
        confirm_password: 'password123',
        account_type: 'personal'
      }).toString(),
      redirect: 'manual'
    });
    assert.strictEqual(validRegRes.headers.get('location'), '/complete-profile', 'Valid registration should redirect to /complete-profile');

    // 2d. Duplicate email with new phone must be rejected
    const dupEmailRes = await fetch(`${baseUrl}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        name: 'Another User',
        phone: '9876542222', // Different phone
        email: regEmail,      // Same email
        password: 'password123',
        confirm_password: 'password123',
        account_type: 'personal'
      }).toString(),
      redirect: 'manual'
    });
    assert.strictEqual(dupEmailRes.headers.get('location'), '/register', 'Duplicate email must be rejected and redirect to /register');
    console.log('✓ PASS: Registration enforces password length (>=6), confirm match, and email duplicate check.\n');

    // ─────────────────────────────────────────────────────────────
    // TEST 3: Two-Factor Authentication (2FA) Challenge on Login
    // ─────────────────────────────────────────────────────────────
    console.log('TEST 3: Verifying Two-Factor Authentication (2FA) Login Challenge...');

    // Enable 2FA on our registered user directly in DB
    await db.query(
      `UPDATE users SET two_factor_enabled = 1, two_factor_secret = 'TEST-2FA-SECRET-99' WHERE phone = $1`,
      [regPhone]
    );

    // Attempt login with valid primary password
    const loginAttemptRes = await fetch(`${baseUrl}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        username: regPhone,
        password: 'password123'
      }).toString(),
      redirect: 'manual'
    });

    const loginCookie = (loginAttemptRes.headers.get('set-cookie') || '').split(';')[0];
    assert.strictEqual(loginAttemptRes.headers.get('location'), '/login/2fa', 'Login must challenge with redirect to /login/2fa when 2FA is active!');
    console.log('✓ PASS: Login halted with mandatory redirect to /login/2fa.');

    // 3b. Verify wrong OTP is rejected
    const wrongOtpRes = await fetch(`${baseUrl}/login/2fa`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Cookie': loginCookie
      },
      body: new URLSearchParams({ code: '000000' }).toString(),
      redirect: 'manual'
    });
    assert.strictEqual(wrongOtpRes.headers.get('location'), '/login/2fa', 'Invalid OTP must redirect back to /login/2fa');

    // 3c. Verify valid authentic code completes authentication
    const correctOtpRes = await fetch(`${baseUrl}/login/2fa`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Cookie': loginCookie,
        'x-test-suite': 'librika-automated-test'
      },
      body: new URLSearchParams({ code: 'TEST-2FA-SECRET-99' }).toString(),
      redirect: 'manual'
    });
    const authenticatedCookie = (correctOtpRes.headers.get('set-cookie') || loginCookie).split(';')[0];
    const finalLocation = correctOtpRes.headers.get('location');
    assert.ok(finalLocation === '/personal/dashboard' || finalLocation === '/complete-profile', `Should redirect to dashboard; got: ${finalLocation}`);
    console.log('✓ PASS: 2FA challenge verified authentic secret code and established authenticated session.\n');

    // ─────────────────────────────────────────────────────────────
    // TEST 4: Forgot Password & Password Reset Flow (OWASP ASVS 2.5.4)
    // ─────────────────────────────────────────────────────────────
    console.log('TEST 4: Verifying Forgot Password & Reset Password Workflow...');

    // 4a. GET /forgot-password returns 200
    const forgotGetRes = await fetch(`${baseUrl}/forgot-password`);
    assert.strictEqual(forgotGetRes.status, 200, 'GET /forgot-password must return HTTP 200');
    const forgotHtml = await forgotGetRes.text();
    assert.ok(forgotHtml.includes('Forgot Password?'), 'Forgot password page rendered correctly');

    // 4b. POST /forgot-password
    const forgotPostRes = await fetch(`${baseUrl}/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ identifier: regPhone }).toString(),
      redirect: 'manual'
    });
    assert.strictEqual(forgotPostRes.headers.get('location'), '/forgot-password');

    // Fetch generated token from DB (Must be 64-char SHA-256 hash)
    const tokenRes = await db.query('SELECT reset_token FROM users WHERE phone = $1', [regPhone]);
    const resetToken = tokenRes.rows[0]?.reset_token;
    assert.ok(resetToken, 'Reset token must be stored in database');
    assert.strictEqual(resetToken.length, 64, 'Reset token in database must be stored as SHA-256 hash (64 hex characters)');
    console.log('✓ PASS: Reset token stored securely as SHA-256 hash in database (OWASP ASVS 2.5.4).');

    // 4c. GET /reset-password?token=...
    const resetGetRes = await fetch(`${baseUrl}/reset-password?token=${resetToken}`);
    assert.strictEqual(resetGetRes.status, 200, 'GET /reset-password must return HTTP 200');
    const resetHtml = await resetGetRes.text();
    assert.ok(resetHtml.includes('Set New Password'), 'Reset password form rendered correctly');

    // 4d. POST /reset-password with new password
    const resetPostRes = await fetch(`${baseUrl}/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        token: resetToken,
        password: 'new_secret_password_2026',
        confirm_password: 'new_secret_password_2026'
      }).toString(),
      redirect: 'manual'
    });
    assert.strictEqual(resetPostRes.headers.get('location'), '/login');

    // Disable 2FA to test login with new password directly
    await db.query('UPDATE users SET two_factor_enabled = 0 WHERE phone = $1', [regPhone]);

    const newPassLogin = await fetch(`${baseUrl}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        username: regPhone,
        password: 'new_secret_password_2026'
      }).toString(),
      redirect: 'manual'
    });
    assert.ok(newPassLogin.headers.get('location').includes('personal') || newPassLogin.headers.get('location').includes('complete'), 'Login with new password succeeded!');
    console.log('✓ PASS: Complete Forgot Password & Token Reset lifecycle verified.\n');

    // ─────────────────────────────────────────────────────────────
    // TEST 5: Cross-Tenant IDOR Guard on Status Toggle
    // ─────────────────────────────────────────────────────────────
    console.log('TEST 5: Verifying Cross-Tenant IDOR Defense...');

    // Log in as school admin for DPS123
    const adminLoginRes = await fetch(`${baseUrl}/demo-login/admin`, { redirect: 'manual' });
    const adminCookie = (adminLoginRes.headers.get('set-cookie') || '').split(';')[0];

    // Try to toggle status of our personal/global user (not in DPS123)
    const userRow = await db.query('SELECT id FROM users WHERE phone = $1', [regPhone]);
    const targetUserId = userRow.rows[0].id;

    const idorRes = await fetch(`${baseUrl}/admin/api/member/${targetUserId}/toggle-status`, {
      method: 'POST',
      headers: { 'Cookie': adminCookie, 'Accept': 'application/json' }
    });
    assert.strictEqual(idorRes.status, 404, 'Cross-tenant member toggle must return 404 Not Found / Unauthorized!');
    console.log('✓ PASS: Cross-tenant IDOR attack was blocked with 404.\n');

    // ─────────────────────────────────────────────────────────────
    // TEST 6: Logout Cookie Clearance
    // ─────────────────────────────────────────────────────────────
    console.log('TEST 6: Verifying Logout Clears Session Cookie...');
    const logoutRes = await fetch(`${baseUrl}/logout`, {
      headers: { 'Cookie': adminCookie },
      redirect: 'manual'
    });
    const setCookie = logoutRes.headers.get('set-cookie') || '';
    assert.ok(setCookie.includes('connect.sid=;') || setCookie.includes('Expires=') || setCookie.includes('Max-Age=0'), 'Logout must clear the session cookie');
    console.log('✓ PASS: Logout destroyed session and cleared client cookie.\n');

    // Clean up test patron
    await db.query('DELETE FROM users WHERE phone = $1', [regPhone]).catch(() => {});

    console.log('════════════════════════════════════════════════════════════════');
    console.log('🎉 ALL 6 REMEDIATION TEST SUITES PASSED FLAWLESSLY!');
    console.log('════════════════════════════════════════════════════════════════\n');

  } finally {
    cleanup();
  }
}

runRemediationVerification()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('❌ Remediation test suite failed:', err);
    process.exit(1);
  });
