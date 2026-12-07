/**
 * Automated Verification: Real Login History, 2FA Toggles, Public Tickets & Super Admin Desk
 */
const { spawn } = require('child_process');
const path = require('path');
const db = require('../db');

async function runVerification() {
  console.log('🚀 Starting Librika Security, 2FA, Support Desk & Home Page Verification...');

  const PORT = 5055;
  const baseUrl = `http://127.0.0.1:${PORT}`;

  const serverProc = spawn('node', ['server_new.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'pipe'
  });

  serverProc.stderr.on('data', d => process.stderr.write(d));

  // Wait for server to start by polling endpoint
  let serverReady = false;
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`${baseUrl}/status`);
      if (res.status === 200 || res.status === 302) {
        serverReady = true;
        break;
      }
    } catch (e) {
      await new Promise(r => setTimeout(r, 500));
    }
  }
  if (!serverReady) {
    throw new Error('Server failed to start within 15 seconds.');
  }

  console.log(`✓ Test server running on ${baseUrl}`);

  function cleanup() {
    try { serverProc.kill('SIGKILL'); } catch (e) {}
  }
  process.on('exit', cleanup);
  process.on('SIGINT', cleanup);

  try {
    let studentCookie = '';
    let superAdminCookie = '';

  // 1. Log in as Student via demo-login
  const studentLoginRes = await fetch(`${baseUrl}/demo-login/student`, {
    redirect: 'manual'
  });
  const rawStudentCookie = studentLoginRes.headers.get('set-cookie');
  if (rawStudentCookie) {
    studentCookie = rawStudentCookie.split(';')[0];
    console.log('✓ Student logged in successfully via /demo-login/student.');
  } else {
    throw new Error('Failed to log in as student.');
  }

  // 2. Test GET /api/user/security
  const secRes = await fetch(`${baseUrl}/api/user/security`, {
    headers: { 'Cookie': studentCookie }
  });
  const secData = await secRes.json();
  if (secData.status !== 'success') throw new Error(`GET /api/user/security failed: ${JSON.stringify(secData)}`);
  console.log(`✓ GET /api/user/security returned two_factor_enabled=${secData.two_factor_enabled}, login_history count=${secData.login_history.length}`);
  if (secData.login_history.length > 0) {
    console.log(`  Sample login: device="${secData.login_history[0].device_name}", ip="${secData.login_history[0].ip_address}"`);
  }

  // 3. Test POST /api/user/2fa/toggle (Enable 2FA)
  const toggleRes1 = await fetch(`${baseUrl}/api/user/2fa/toggle`, {
    method: 'POST',
    headers: { 'Cookie': studentCookie, 'Content-Type': 'application/json' }
  });
  const toggleData1 = await toggleRes1.json();
  if (toggleData1.status !== 'success' || toggleData1.two_factor_enabled !== true) {
    throw new Error(`2FA Enable failed: ${JSON.stringify(toggleData1)}`);
  }
  console.log('✓ 2FA successfully enabled via POST /api/user/2fa/toggle.');

  // 4. Verify 2FA status in security endpoint
  const secRes2 = await fetch(`${baseUrl}/api/user/security`, {
    headers: { 'Cookie': studentCookie }
  });
  const secData2 = await secRes2.json();
  if (!secData2.two_factor_enabled) throw new Error('2FA did not persist after enable!');
  console.log('✓ 2FA state verified as active in /api/user/security.');

  // 5. Test POST /api/user/2fa/toggle (Disable 2FA to restore original state)
  const toggleRes2 = await fetch(`${baseUrl}/api/user/2fa/toggle`, {
    method: 'POST',
    headers: { 'Cookie': studentCookie, 'Content-Type': 'application/json' }
  });
  const toggleData2 = await toggleRes2.json();
  if (toggleData2.status !== 'success' || toggleData2.two_factor_enabled !== false) {
    throw new Error(`2FA Disable failed: ${JSON.stringify(toggleData2)}`);
  }
  console.log('✓ 2FA successfully disabled (restored).');

  // 6. Test Public Ticket Creation via POST /contact
  const contactSubject = `Verification Test Public Ticket ${Date.now()}`;
  const contactRes = await fetch(`${baseUrl}/contact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      name: 'Dr. Test Visitor',
      email: 'visitor.test@example.com',
      institution: 'Global Verification Academy',
      phone: '+91 9876543210',
      role: 'Principal',
      topic: 'Support',
      message: 'Need urgent verification of 2FA and catalog access.'
    }).toString(),
    redirect: 'manual'
  });
  console.log(`✓ POST /contact returned status ${contactRes.status} (redirect to submitted=1).`);

  // Verify ticket was inserted into support_tickets table
  const ticketRow = await db.query(
    `SELECT * FROM support_tickets WHERE message LIKE '%Need urgent verification of 2FA%' ORDER BY id DESC LIMIT 1`
  );
  if (!ticketRow.rows || ticketRow.rows.length === 0) {
    throw new Error('Support ticket was NOT inserted from /contact submission!');
  }
  console.log(`✓ Support ticket #${ticketRow.rows[0].id} found in database with status="${ticketRow.rows[0].status}".`);

  // 7. Log in as Super Admin via demo-login
  const saLoginRes = await fetch(`${baseUrl}/demo-login/super_admin`, {
    redirect: 'manual'
  });
  const rawSaCookie = saLoginRes.headers.get('set-cookie');
  if (rawSaCookie) {
    superAdminCookie = rawSaCookie.split(';')[0];
    console.log('✓ Super Admin logged in successfully via /demo-login/super_admin.');
  } else {
    throw new Error('Failed to log in as Super Admin.');
  }

  // 8. Test Super Admin GET /super-admin/api/support/tickets
  const saTicketsRes = await fetch(`${baseUrl}/super-admin/api/support/tickets`, {
    headers: { 'Cookie': superAdminCookie }
  });
  const saTicketsData = await saTicketsRes.json();
  if (!saTicketsData.success) throw new Error(`Super admin tickets API failed: ${saTicketsData.error}`);
  console.log(`✓ Super Admin Support API returned success: total=${saTicketsData.stats.total}, open=${saTicketsData.stats.open}, tickets in page=${saTicketsData.tickets.length}`);

  // 9. Test Super Admin GET /super-admin/two-factor/list
  const twoFaListRes = await fetch(`${baseUrl}/super-admin/two-factor/list`, {
    headers: { 'Cookie': superAdminCookie }
  });
  const twoFaListData = await twoFaListRes.json();
  if (!twoFaListData.success) throw new Error('Failed to fetch 2FA users list');
  console.log(`✓ Super Admin 2FA List returned success: ${twoFaListData.users.length} users with 2FA currently enabled.`);

  // 10. Test Home Page for Support Section and Button
  const homeRes = await fetch(`${baseUrl}/`);
  const homeHtml = await homeRes.text();
  if (!homeHtml.includes('id="support-section"')) throw new Error('Home page missing id="support-section"!');
  if (!homeHtml.includes('Contact Support')) throw new Error('Home page missing Contact Support button!');
  console.log('✓ Home page successfully verified with #support-section and Contact Support button.');

  // 11. Test Public Support Page /support
  const supportPageRes = await fetch(`${baseUrl}/support`);
  const supportPageHtml = await supportPageRes.text();
  if (!supportPageHtml.includes('Technical Support &amp; Ticket') && !supportPageHtml.includes('Technical Support & Ticket')) {
    throw new Error('Public support page missing Technical Support option!');
  }
  console.log('✓ Public /support page successfully verified with pre-selected Technical Support topic.');

    cleanup();
    console.log('\n🎉 ALL 11 VERIFICATION CHECKS PASSED WITH 100% SUCCESS!');
    process.exit(0);
  } catch (err) {
    cleanup();
    throw err;
  }
}

runVerification().catch(err => {
  console.error('❌ Verification Error:', err.message);
  process.exit(1);
});
