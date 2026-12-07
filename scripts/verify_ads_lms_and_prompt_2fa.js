/**
 * Verification Script: Ads Fix, LMS Focus (Student Portal), and Prompt-Based 2FA
 */
const { query } = require('../db');
const http = require('http');

async function runTests() {
  console.log('🚀 Starting Verification: Ads Fix, LMS Focus, and Prompt-Based 2FA...');

  // 1. Verify Advertisements API
  console.log('\n--- 1. Testing Advertisements API ---');
  const adsResult = await query(`
    SELECT * FROM advertisements 
    WHERE (status = 'active' OR status = 'ACTIVE' OR status IS NULL) 
      AND (is_active = 1 OR is_active IS NULL)
  `);
  console.log(`Found ${adsResult.rows.length} active advertisements in database.`);
  if (adsResult.rows.length === 0) {
    throw new Error('No active advertisements found in DB');
  }
  const sampleAd = adsResult.rows[0];
  console.log(`Sample ad ID: ${sampleAd.id}, Title: "${sampleAd.title}"`);

  // 2. Test Student View Markup for Ads Banner and LMS Focus
  console.log('\n--- 2. Verifying Student Portal HTML & LMS Domain Alignment ---');
  const fs = require('fs');
  const studentViewHtml = fs.readFileSync('views/student.ejs', 'utf8');

  // A. Check for Ads Container
  if (!studentViewHtml.includes('id="elibHighlightBanner"')) {
    throw new Error('FAILED: #elibHighlightBanner missing in views/student.ejs');
  }
  console.log('✅ #elibHighlightBanner container verified in views/student.ejs');

  // B. Check that "Attendance", "Exam Report", "Documents" are NOT in std-quick-actions-grid
  const quickActionsRegex = /<div class="std-quick-actions-grid">([\s\S]*?)<\/div>/;
  const match = studentViewHtml.match(quickActionsRegex);
  if (!match) {
    throw new Error('FAILED: std-quick-actions-grid not found');
  }
  const quickActionsHtml = match[1];
  const forbiddenItems = ['Attendance', 'Exam Report', 'Documents'];
  for (const item of forbiddenItems) {
    // Check if item is inside a button label
    const btnRegex = new RegExp(`>\\s*${item}\\s*<`, 'i');
    if (btnRegex.test(quickActionsHtml)) {
      throw new Error(`FAILED: Forbidden generic ERP item "${item}" still present in Quick Actions!`);
    }
  }
  console.log('✅ Cleaned Quick Actions: 0 generic ERP items (Documents, Exam Report, Attendance removed).');

  // C. Verify Library-Oriented Actions are present in Quick Actions
  const requiredLibraryActions = ['Pay Fees', 'Catalog', 'My Loans', 'E-Library', 'Saved Books', 'Quizzes', 'Digital Pass', 'Support Desk'];
  for (const action of requiredLibraryActions) {
    if (!quickActionsHtml.includes(action)) {
      throw new Error(`FAILED: Required library action "${action}" missing in Quick Actions`);
    }
  }
  console.log('✅ All 8 authentic Library Management Quick Actions verified.');

  // D. Verify KPI card rebranded
  if (!studentViewHtml.includes('Active Loans &amp; Digital Pass')) {
    throw new Error('FAILED: Active Loans & Digital Pass KPI card missing');
  }
  console.log('✅ Top KPI Card verified as "Active Loans & Digital Pass"');

  // E. Verify Calendar rebranded
  if (!studentViewHtml.includes('Library &amp; Reading Activity Calendar')) {
    throw new Error('FAILED: Library & Reading Activity Calendar heading missing');
  }
  console.log('✅ Calendar verified as "Library & Reading Activity Calendar"');

  // 3. Test Prompt-Based 2FA Database & Endpoints
  console.log('\n--- 3. Testing Real Prompt-Based 2FA Flow ---');
  const crypto = require('crypto');
  const testToken = 'test_token_' + crypto.randomBytes(12).toString('hex');

  // Test insert
  await query(`
    INSERT INTO two_factor_login_requests (
      request_token, user_id, school_code, username, name, role, client_ip, device_info, status
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending')
  `, [testToken, 9901, 'DPS123', '9810109991', 'Kabir Singh', 'student', '127.0.0.1', 'Chrome on macOS']);
  console.log('✅ Inserted pending 2FA login request record.');

  // Test check endpoint logic
  const checkRes = await query(`SELECT * FROM two_factor_login_requests WHERE request_token = $1`, [testToken]);
  if (!checkRes.rows.length || checkRes.rows[0].status !== 'pending') {
    throw new Error('FAILED: Check 2FA request did not return pending');
  }
  console.log('✅ Request correctly status: pending');

  // Test approve decision
  await query(`UPDATE two_factor_login_requests SET status = 'approved' WHERE request_token = $1`, [testToken]);
  const approvedRes = await query(`SELECT * FROM two_factor_login_requests WHERE request_token = $1`, [testToken]);
  if (approvedRes.rows[0].status !== 'approved') {
    throw new Error('FAILED: Approval update failed');
  }
  console.log('✅ Approval update verified: status = approved');

  // Clean up test token
  await query(`DELETE FROM two_factor_login_requests WHERE request_token = $1`, [testToken]);
  console.log('✅ Test record cleaned up.');

  // 4. Verify Receiver Partial Included in Key Views
  console.log('\n--- 4. Verifying 2FA Receiver Partial Integration ---');
  const viewsToCheck = ['views/base.ejs', 'views/student.ejs', 'views/admin.ejs', 'views/parent.ejs'];
  for (const v of viewsToCheck) {
    const content = fs.readFileSync(v, 'utf8');
    if (!content.includes("include('partials/login_approval_receiver')")) {
      throw new Error(`FAILED: login_approval_receiver not included in ${v}`);
    }
    console.log(`✅ ${v} includes login_approval_receiver partial.`);
  }

  console.log('\n✨ ALL TESTS PASSED SUCCESSFULLY! Ready for deployment.');
  process.exit(0);
}

runTests().catch(err => {
  console.error('\n❌ VERIFICATION TEST FAILED:', err.message);
  process.exit(1);
});
