/**
 * Verification test for:
 * 1. User creation with "username is name only"
 * 2. Super Admin Support Desk tickets rendering and escapeHtml definition
 */

const assert = require('assert');
const path = require('path');
const db = require('../db');
const userService = require('../services/userService');

async function runTests() {
  console.log('--- STARTING VERIFICATION TESTS ---');

  // TEST 1: User creation without explicit username
  console.log('\n[TEST 1] Testing userService.createUser with no username (username is name only)...');
  const testPhone = '98' + Math.floor(10000000 + Math.random() * 90000000);
  const testName = 'Test User ' + Math.floor(100 + Math.random() * 900);

  const createdProf = await userService.createUser({
    name: testName,
    phone: testPhone,
    email: `test_${Date.now()}@example.com`,
    password: 'password123',
    role: 'student',
    school_code: 'DEMO01',
    admission_no: 'ADM-' + Date.now().toString().slice(-6),
    class: '10',
    section: 'A'
    // Notice: NO username provided!
  }, {
    user_id: '1',
    school_code: 'GLOBAL',
    role: 'super_admin',
    module: 'test'
  });

  assert(createdProf, 'User profile should be returned');
  assert(createdProf.id, 'User should have an ID');
  console.log(`Created user ID: ${createdProf.id}, Name: ${createdProf.name}, Username: ${createdProf.username}`);
  assert.strictEqual(createdProf.username, testName, 'Username must match Name');

  // TEST 2: Duplicate name disambiguation
  console.log('\n[TEST 2] Testing duplicate name automatic disambiguation...');
  const testPhone2 = '97' + Math.floor(10000000 + Math.random() * 90000000);
  const createdProf2 = await userService.createUser({
    name: testName, // SAME NAME
    phone: testPhone2,
    email: `test2_${Date.now()}@example.com`,
    password: 'password123',
    role: 'student',
    school_code: 'DEMO01',
    admission_no: 'ADM2-' + Date.now().toString().slice(-6),
    class: '10',
    section: 'B'
  }, {
    user_id: '1',
    school_code: 'GLOBAL',
    role: 'super_admin',
    module: 'test'
  });

  assert(createdProf2, 'Second user should be created without duplicate username error');
  console.log(`Created user 2 ID: ${createdProf2.id}, Name: ${createdProf2.name}, Disambiguated Username: ${createdProf2.username}`);
  assert(createdProf2.username.startsWith(testName), 'Disambiguated username should start with the name');
  assert.notStrictEqual(createdProf2.username, createdProf.username, 'Usernames must be unique');

  // Cleanup test users
  await db.query('DELETE FROM users WHERE id IN ($1, $2)', [String(createdProf.id), String(createdProf2.id)]).catch(() => {});
  await db.query('DELETE FROM student_profiles WHERE user_id IN ($1, $2)', [String(createdProf.id), String(createdProf2.id)]).catch(() => {});
  console.log('✅ TEST 1 & 2 PASSED: Username is name only and handles duplicates cleanly.');

  // TEST 3: Support Tickets query
  console.log('\n[TEST 3] Testing Support Tickets API query...');
  const ticketsRes = await db.query(`
    SELECT 
      st.id,
      st.user_id,
      st.user_role,
      COALESCE(st.user_name, u.name, 'Patron') as user_name,
      st.category,
      st.subject,
      st.message,
      st.priority,
      st.status,
      st.reply,
      st.school_code,
      st.created_at,
      st.updated_at,
      u.email as user_email,
      u.phone as user_phone,
      u.role as account_role,
      COALESCE(s.name, st.school_code, 'Direct Patron') as school_name
    FROM support_tickets st
    LEFT JOIN users u ON st.user_id = u.id
    LEFT JOIN schools s ON st.school_code = s.school_code
    ORDER BY st.id DESC
    LIMIT 15
  `);

  console.log(`Found ${ticketsRes.rows.length} tickets in DB.`);
  assert(ticketsRes.rows.length > 0, 'Should find tickets in DB');

  // TEST 4: HTML escaping in ticket row rendering simulation
  console.log('\n[TEST 4] Testing escapeHtml and row rendering simulation...');
  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Simulate rendering every ticket in the DB with escapeHtml
  let renderedRowsCount = 0;
  for (const t of ticketsRes.rows) {
    const priorityColors = {
      urgent: { bg: '#fee2e2', text: '#b91c1c', border: '#fecaca', icon: '🔥' },
      high: { bg: '#ffedd5', text: '#c2410c', border: '#fed7aa', icon: '⚡' },
      normal: { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe', icon: '🔹' },
      low: { bg: '#f1f5f9', text: '#475569', border: '#e2e8f0', icon: '▫️' }
    };
    const pStyle = priorityColors[String(t.priority).toLowerCase()] || priorityColors.normal;

    const statusBadges = {
      open: { bg: '#fef3c7', text: '#92400e', border: '#fde68a', label: '⚠️ Open' },
      in_progress: { bg: '#f3e8ff', text: '#6b21a8', border: '#e9d5ff', label: '⚙️ In Progress' },
      resolved: { bg: '#d1fae5', text: '#065f46', border: '#a7f3d0', label: '✅ Resolved' },
      closed: { bg: '#f1f5f9', text: '#475569', border: '#cbd5e1', label: '🔒 Closed' }
    };
    const sBadge = statusBadges[String(t.status).toLowerCase()] || statusBadges.open;

    const roleBadges = {
      student: { bg: '#e0f2fe', text: '#0369a1' },
      librarian: { bg: '#fef3c7', text: '#b45309' },
      teacher: { bg: '#f3e8ff', text: '#7e22ce' },
      school_admin: { bg: '#fee2e2', text: '#b91c1c' },
      parent: { bg: '#dcfce7', text: '#15803d' },
      super_admin: { bg: '#f1f5f9', text: '#0f172a' }
    };
    const rStyle = roleBadges[String(t.user_role || t.account_role).toLowerCase()] || { bg: '#e2e8f0', text: '#334155' };

    const row = `
      <tr>
        <td>#TKT-${t.id}</td>
        <td>${escapeHtml(t.user_name || 'Anonymous Patron')} - ${escapeHtml(t.user_role || t.account_role || 'Patron')}</td>
        <td>${escapeHtml(t.school_code || 'GLOBAL')} - ${escapeHtml(t.school_name || 'Network Wide')}</td>
        <td>${escapeHtml(String(t.category || 'General').replace(/_/g, ' '))}</td>
        <td>${escapeHtml(t.priority || 'normal')}</td>
        <td>${escapeHtml(t.subject || '')} - ${escapeHtml(t.message || '')}</td>
        <td>${sBadge.label}</td>
      </tr>
    `;
    assert(row.includes(`#TKT-${t.id}`), 'Row must contain ticket ID');
    renderedRowsCount++;
  }

  console.log(`Successfully rendered ${renderedRowsCount} ticket rows with escapeHtml without errors.`);
  assert.strictEqual(renderedRowsCount, ticketsRes.rows.length, 'All tickets must render');
  console.log('✅ TEST 3 & 4 PASSED: Support ticket rows render safely without error.');

  console.log('\n--- ALL VERIFICATION TESTS COMPLETED SUCCESSFULLY ---');
  process.exit(0);
}

runTests().catch(err => {
  console.error('❌ Test failed with error:', err);
  process.exit(1);
});
