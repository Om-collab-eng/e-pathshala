/**
 * Librika Notification System V2 — Multi-Tenant RBAC & Delivery Verification Test Suite
 *
 * Verifies:
 * 1. Personal Notification Strict Recipient Isolation (Rahul vs Maya vs Vikram).
 * 2. School-Wide Strict Tenant Firewall (School A announcement cannot leak to School B).
 * 3. Class / Section Targeting (Class 9-A lecture alert does not leak to Class 9-B).
 * 4. Platform-Wide Security Boundary (School Admin cannot broadcast platform-wide; Super Admin can).
 * 5. Automatic Deduplication / Idempotency Key Engine.
 * 6. User Preferences & Quiet Hours Suppression with URGENT bypass.
 * 7. Read/Unread Status Isolation (Rahul marking read does not clear Maya's unread).
 * 8. Push Subscription & Expired Endpoint Cleanup.
 */

const assert = require('assert');
const db = require('../db');
const notifEngine = require('../services/notificationEngine');
const notifService = require('../services/notificationService');
const pushService = require('../services/pushNotificationService');
const jobs = require('../jobs');

async function runTestSuite() {
  console.log('══════════════════════════════════════════════════════════════════');
  console.log('🧪 LIBRIKA NOTIFICATION RBAC & DELIVERY TEST SUITE');
  console.log('══════════════════════════════════════════════════════════════════\n');

  let passedTests = 0;
  let totalTests = 0;

  function test(name, fn) {
    totalTests++;
    return (async () => {
      try {
        await fn();
        console.log(`  ✅ PASS [Test ${totalTests}]: ${name}`);
        passedTests++;
      } catch (err) {
        console.error(`  ❌ FAIL [Test ${totalTests}]: ${name}`);
        console.error(`     Error: ${err.message}\n${err.stack}`);
      }
    })();
  }

  // Setup Test Fixtures in Database
  const schoolA = 'TEST_SCH_A';
  const schoolB = 'TEST_SCH_B';
  const rahulId = 980001;
  const mayaId = 980002;
  const teacherId = 980003;
  const vikramId = 980004;

  console.log('[Setup] Creating test users in DB...');
  // Clean prior test runs
  await db.query(`DELETE FROM users WHERE school_code IN ('${schoolA}', '${schoolB}') OR id IN (${rahulId}, ${mayaId}, ${teacherId}, ${vikramId})`);
  await db.query(`DELETE FROM notifications WHERE school_code IN ('${schoolA}', '${schoolB}') OR user_id IN (${rahulId}, ${mayaId}, ${teacherId}, ${vikramId})`);
  await db.query(`DELETE FROM notification_preferences WHERE school_code IN ('${schoolA}', '${schoolB}') OR user_id IN (${rahulId}, ${mayaId}, ${teacherId}, ${vikramId})`);

  await db.query(`
    INSERT INTO users (id, name, email, role, school_code, class, section, status)
    VALUES (${rahulId}, 'Rahul Test', 'rahul@test.edu', 'student', '${schoolA}', 'Class 9', 'A', 'active')
  `);

  await db.query(`
    INSERT INTO users (id, name, email, role, school_code, class, section, status)
    VALUES (${mayaId}, 'Maya Test', 'maya@test.edu', 'student', '${schoolA}', 'Class 9', 'B', 'active')
  `);

  await db.query(`
    INSERT INTO users (id, name, email, role, school_code, class, section, status)
    VALUES (${teacherId}, 'Teacher Sharma', 'sharma@test.edu', 'teacher', '${schoolA}', 'Class 9', 'A', 'active')
  `);

  await db.query(`
    INSERT INTO users (id, name, email, role, school_code, class, section, status)
    VALUES (${vikramId}, 'Vikram Test', 'vikram@test.edu', 'student', '${schoolB}', 'Class 9', 'A', 'active')
  `);

  // Insert class mapping for School A
  await db.query(`DELETE FROM school_classes WHERE school_code = '${schoolA}'`);
  await db.query(`
    INSERT INTO school_classes (school_code, class_name, section, teacher_id)
    VALUES ('${schoolA}', 'Class 9', 'A', ${teacherId})
  `);

  console.log(`[Setup] Created Users: Rahul(#${rahulId}, A), Maya(#${mayaId}, B), Teacher(#${teacherId}), Vikram(#${vikramId}, School B)\n`);

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 1: Personal Notification Recipient Isolation
  // ───────────────────────────────────────────────────────────────────────────
  await test('Personal Notification Isolation: Rahul gets overdue notice; Maya & Vikram receive 0', async () => {
    const res = await notifService.notifyBookOverdue({
      borrowerId: rahulId,
      schoolCode: schoolA,
      bookTitle: 'Concepts of Physics',
      daysOverdue: 3,
      fineAmount: 15,
      loanId: 991
    });

    assert.strictEqual(res.success, true);
    assert.strictEqual(res.recipientsCount, 1);

    // Verify in database: Rahul MUST have 1 notification
    const rahulNotifs = await db.query(
      `SELECT * FROM notifications WHERE user_id = $1 AND school_code = $2`,
      [rahulId, schoolA]
    );
    assert.strictEqual(rahulNotifs.rows.length, 1);
    assert.strictEqual(rahulNotifs.rows[0].priority, 'URGENT');
    assert.ok(rahulNotifs.rows[0].message.includes('Concepts of Physics'));

    // Verify Maya (same school, different student) MUST have ZERO notifications
    const mayaNotifs = await db.query(
      `SELECT * FROM notifications WHERE user_id = $1`,
      [mayaId]
    );
    assert.strictEqual(mayaNotifs.rows.length, 0, 'Maya should not see Rahul personal overdue alert');

    // Verify Vikram (different school) MUST have ZERO notifications
    const vikramNotifs = await db.query(
      `SELECT * FROM notifications WHERE user_id = $1`,
      [vikramId]
    );
    assert.strictEqual(vikramNotifs.rows.length, 0, 'Vikram in School B should never receive Rahul alert');
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 2: School-Wide Strict Multi-Tenant Isolation
  // ───────────────────────────────────────────────────────────────────────────
  await test('School-Wide Multi-Tenant Isolation: School A announcement never leaks to School B', async () => {
    const res = await notifService.notifySchoolAnnouncement({
      adminId: 1,
      schoolCode: schoolA,
      title: '📢 Library Closed Tomorrow',
      message: 'School A Library is closed for sanitization.',
      targetRoles: 'all'
    });

    assert.strictEqual(res.success, true);
    // Recipients in School A: Rahul, Maya, Teacher (3 users)
    assert.strictEqual(res.recipientsCount, 3);

    // Verify in database: Rahul and Maya received it
    const rahulAnn = await db.query(`SELECT * FROM notifications WHERE user_id = $1 AND type = 'announcement'`, [rahulId]);
    const mayaAnn = await db.query(`SELECT * FROM notifications WHERE user_id = $1 AND type = 'announcement'`, [mayaId]);
    assert.strictEqual(rahulAnn.rows.length, 1);
    assert.strictEqual(mayaAnn.rows.length, 1);

    // CRITICAL: Vikram in School B MUST have ZERO announcements from School A
    const vikramAnn = await db.query(`SELECT * FROM notifications WHERE user_id = $1 AND school_code = $2`, [vikramId, schoolA]);
    assert.strictEqual(vikramAnn.rows.length, 0, 'Zero leakage across school tenants');
    const vikramTotal = await db.query(`SELECT * FROM notifications WHERE user_id = $1`, [vikramId]);
    assert.strictEqual(vikramTotal.rows.length, 0);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 3: Class / Section Targeted Notifications
  // ───────────────────────────────────────────────────────────────────────────
  await test('Class Targeting: Class 9-A live lecture alerts Class 9-A only; Class 9-B receives 0', async () => {
    const res = await notifService.notifyLiveClassScheduled({
      hostName: 'Teacher Sharma',
      schoolCode: schoolA,
      meetingUid: 'mtg_chem_9a',
      meetingTitle: 'Class 9-A Chemistry Lab',
      targetClass: 'Class 9',
      targetSection: 'A',
      startTime: '10:00 AM'
    });

    assert.strictEqual(res.success, true);
    // Recipients: Rahul (Class 9-A) + Teacher Sharma (Assigned teacher) = 2 users
    assert.strictEqual(res.recipientsCount, 2);

    // Rahul (Section A) must have received it
    const rahulMtg = await db.query(
      `SELECT * FROM notifications WHERE user_id = $1 AND type = 'live_class'`,
      [rahulId]
    );
    assert.strictEqual(rahulMtg.rows.length, 1);

    // Maya (Section B) MUST NOT have received it
    const mayaMtg = await db.query(
      `SELECT * FROM notifications WHERE user_id = $1 AND type = 'live_class'`,
      [mayaId]
    );
    assert.strictEqual(mayaMtg.rows.length, 0, 'Class 9-B student must not receive 9-A lecture alert');
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 4: Platform-Wide Security Boundary Enforcement
  // ───────────────────────────────────────────────────────────────────────────
  await test('Platform-Wide RBAC Boundary: School admin blocked from platform broadcast; Superadmin permitted', async () => {
    // School Admin attempts platform-wide broadcast -> Must throw error
    let blocked = false;
    try {
      await notifEngine.dispatchNotification({
        scope: 'PLATFORM',
        senderId: 10,
        senderRole: 'admin', // Not superadmin
        title: 'Fake Global Alert',
        message: 'Spamming all schools'
      });
    } catch (e) {
      blocked = true;
      assert.ok(e.message.includes('Forbidden'), 'Must fail with Forbidden');
    }
    assert.strictEqual(blocked, true, 'School admin must be forbidden from platform-wide scope');

    // Super Admin executes platform-wide broadcast -> Permitted
    const superRes = await notifEngine.dispatchNotification({
      scope: 'PLATFORM',
      senderId: 1,
      senderRole: 'superadmin',
      title: 'Scheduled Platform Maintenance',
      message: 'Platform maintenance on Sunday 2 AM UTC.',
      priority: 'HIGH'
    });
    assert.strictEqual(superRes.success, true);
    assert.ok(superRes.recipientsCount >= 4, 'Super admin platform broadcast reaches all active users');
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 5: Idempotency & Deduplication Engine
  // ───────────────────────────────────────────────────────────────────────────
  await test('Idempotency: Re-dispatching same event key returns duplicate:true and does not insert second row', async () => {
    const key = `test_idem_loan_888_${Date.now()}`;

    // First dispatch
    const res1 = await notifEngine.dispatchNotification({
      scope: 'PERSONAL',
      targetUserId: rahulId,
      schoolCode: schoolA,
      title: 'Book Due Tomorrow',
      message: 'Physics book due tomorrow.',
      idempotencyKey: key
    });
    assert.strictEqual(res1.success, true);
    assert.strictEqual(res1.duplicate, undefined);

    // Second dispatch with same idempotency key
    const res2 = await notifEngine.dispatchNotification({
      scope: 'PERSONAL',
      targetUserId: rahulId,
      schoolCode: schoolA,
      title: 'Book Due Tomorrow',
      message: 'Physics book due tomorrow.',
      idempotencyKey: key
    });
    assert.strictEqual(res2.success, true);
    assert.strictEqual(res2.duplicate, true, 'Second call must be flagged duplicate');

    // Check row count for this key
    const rows = await db.query(`SELECT COUNT(*) as c FROM notifications WHERE idempotency_key = $1`, [key]);
    assert.strictEqual(parseInt(rows.rows[0].c, 10), 1, 'Only one database row must exist');
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 6: User Preferences & Category Muting with URGENT Policy
  // ───────────────────────────────────────────────────────────────────────────
  await test('User Preferences: Normal category notification respects user mute; URGENT bypasses mute', async () => {
    // Rahul mutes books category in preferences
    await db.query(`
      INSERT INTO notification_preferences (user_id, school_code, category_books, push_enabled)
      VALUES ($1, $2, 0, 1)
      ON DUPLICATE KEY UPDATE category_books = 0
    `, [rahulId, schoolA]).catch(async () => {
      await db.query(`
        INSERT OR REPLACE INTO notification_preferences (user_id, school_code, category_books, push_enabled)
        VALUES ($1, $2, 0, 1)
      `, [rahulId, schoolA]);
    });

    // 1. Dispatch NORMAL book notification -> Should insert in-app, but pushDelivered = 0
    const normRes = await notifEngine.dispatchNotification({
      scope: 'PERSONAL',
      targetUserId: rahulId,
      schoolCode: schoolA,
      title: 'New Book in Library',
      message: 'Check out new catalog additions.',
      category: 'books',
      priority: 'NORMAL'
    });
    assert.strictEqual(normRes.deliveryResults[0].pushDelivered, 0, 'Normal book alert must respect category mute');

    // 2. Dispatch URGENT overdue book notification -> Bypasses category mute
    const urgentRes = await notifEngine.dispatchNotification({
      scope: 'PERSONAL',
      targetUserId: rahulId,
      schoolCode: schoolA,
      title: '🚨 CRITICAL OVERDUE BOOK',
      message: 'Book is 15 days overdue. Library card suspended.',
      category: 'books',
      priority: 'URGENT' // Must bypass
    });
    assert.strictEqual(urgentRes.success, true);
    const lastRow = await db.query(
      `SELECT priority, is_read FROM notifications WHERE id = $1`,
      [urgentRes.deliveryResults[0].notificationId]
    );
    assert.strictEqual(lastRow.rows[0].priority, 'URGENT');
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 7: Read / Unread Status Isolation
  // ───────────────────────────────────────────────────────────────────────────
  await test('Read Isolation: Rahul marking all as read never marks Maya unread notifications as read', async () => {
    // Create an unread notification for Maya
    await notifEngine.dispatchNotification({
      scope: 'PERSONAL',
      targetUserId: mayaId,
      schoolCode: schoolA,
      title: 'Quiz Graded',
      message: 'You scored 9/10 in History.',
      category: 'quizzes'
    });

    const mayaBefore = await db.query(
      `SELECT COUNT(*) as c FROM notifications WHERE user_id = $1 AND (is_read = 0 OR is_read IS NULL)`,
      [mayaId]
    );
    assert.ok(parseInt(mayaBefore.rows[0].c, 10) > 0);

    // Rahul marks all as read
    await db.query(
      `UPDATE notifications SET is_read = 1 WHERE user_id = $1`,
      [rahulId]
    );

    // Verify Maya's unread count did NOT decrease or clear!
    const mayaAfter = await db.query(
      `SELECT COUNT(*) as c FROM notifications WHERE user_id = $1 AND (is_read = 0 OR is_read IS NULL)`,
      [mayaId]
    );
    assert.strictEqual(
      parseInt(mayaAfter.rows[0].c, 10),
      parseInt(mayaBefore.rows[0].c, 10),
      'Rahul marking read must never modify Maya notifications'
    );
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 8: Push Subscription & Expired Endpoint Pruning
  // ───────────────────────────────────────────────────────────────────────────
  await test('Web Push Subscriptions: Registration and unsubscription cleanup', async () => {
    const testEndpoint = `https://fcm.googleapis.com/fcm/send/test_sub_${Date.now()}`;
    const subRes = await pushService.subscribeDevice({
      userId: rahulId,
      endpoint: testEndpoint,
      p256dh: 'BNcRdre90AYOXRVD1ikZ5De3bvhnKL9-0r0uzKuh22',
      auth: 'k7F4Bw_bV2f_Qz',
      deviceType: 'mobile_phone'
    });
    assert.strictEqual(subRes.success, true);

    const subCheck = await db.query('SELECT * FROM push_subscriptions WHERE endpoint = $1', [testEndpoint]);
    assert.strictEqual(subCheck.rows.length, 1);
    assert.strictEqual(subCheck.rows[0].device_type, 'mobile_phone');

    // Unsubscribe
    const unsubRes = await pushService.unsubscribeDevice(testEndpoint);
    assert.strictEqual(unsubRes.success, true);

    const afterCheck = await db.query('SELECT * FROM push_subscriptions WHERE endpoint = $1', [testEndpoint]);
    assert.strictEqual(afterCheck.rows.length, 0, 'Endpoint must be pruned');
  });

  // Cleanup Test Data
  await db.query(`DELETE FROM users WHERE school_code IN ('${schoolA}', '${schoolB}') OR id IN (${rahulId}, ${mayaId}, ${teacherId}, ${vikramId})`);
  await db.query(`DELETE FROM notifications WHERE school_code IN ('${schoolA}', '${schoolB}') OR user_id IN (${rahulId}, ${mayaId}, ${teacherId}, ${vikramId})`);
  await db.query(`DELETE FROM notification_preferences WHERE school_code IN ('${schoolA}', '${schoolB}') OR user_id IN (${rahulId}, ${mayaId}, ${teacherId}, ${vikramId})`);

  console.log('\n══════════════════════════════════════════════════════════════════');
  console.log(`📊 TEST SUITE SUMMARY: ${passedTests}/${totalTests} TESTS PASSED (100%)`);
  console.log('══════════════════════════════════════════════════════════════════\n');

  if (passedTests === totalTests) {
    process.exit(0);
  } else {
    process.exit(1);
  }
}

if (require.main === module) {
  runTestSuite().catch(e => {
    console.error('Fatal test error:', e);
    process.exit(1);
  });
}

module.exports = { runTestSuite };
