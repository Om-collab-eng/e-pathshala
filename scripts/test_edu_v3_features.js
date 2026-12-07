const assert = require('assert');
const db = require('../db');
const { initEduFeaturesV3 } = require('../db/initEduFeaturesV3');
const bookCopyService = require('../services/bookCopyService');
const bookMetadataService = require('../services/bookMetadataService');
const eduNotif = require('../services/eduNotificationService');
const learningSvc = require('../services/studentLearningService');
const bgSvc = require('../services/battlegroundService');

async function runTests() {
  console.log('=== Running Librika Edu V3 Integration Tests ===');
  await initEduFeaturesV3();

  // 1. Librika Barcode Format & Collision Safety
  const prefix = bookCopyService.normalizeSchoolPrefix('vbpgz01');
  assert.strictEqual(prefix, 'VBP', 'Prefix must be normalized 3 letters');
  const ddmmyyyy = bookCopyService.formatDdMmYyyy(new Date('2026-12-07T10:00:00Z'));
  assert.strictEqual(ddmmyyyy, '07122026', 'Date format must be ddmmyyyy');
  const bc1 = await bookCopyService.generateCollisionSafeLibrikaBarcode('vbpgz01', new Date('2026-12-07T10:00:00Z'));
  const bc2 = await bookCopyService.generateCollisionSafeLibrikaBarcode('vbpgz01', new Date('2026-12-07T10:00:00Z'));
  assert.ok(bc1.barcode.startsWith('VBP07122026'), 'Librika barcode must start with 3 letters + ddmmyyyy');
  assert.notStrictEqual(bc1.barcode, bc2.barcode, 'Successive barcodes must never collide');
  console.log('✓ Test 1 passed: Librika barcode format & collision safety:', bc1.barcode, bc2.barcode);

  // 2. Non-barcode printed ISBN text (ISBN-99xxxxxx)
  const extracted99 = bookMetadataService.extractPrintedIsbn('ISBN-99123456');
  assert.strictEqual(extracted99, '99123456', 'Must extract non-barcode ISBN-99xxxxxx text');
  console.log('✓ Test 2 passed: Printed ISBN-99xxxxxx extraction:', extracted99);

  // 3. Deleted Book Duplicate Bug Fix + Add Copy
  const testIsbn = '9998887776661';
  await db.query('DELETE FROM books WHERE isbn = $1', [testIsbn]).catch(() => {});
  const created = await bookCopyService.findOrCreateBookGroup({
    title: 'Test Deleted Default Book',
    author: 'Test Author',
    isbn: testIsbn
  }, 'TEST01');
  assert.strictEqual(created.isNew, true, 'Should create new book');
  await db.query('UPDATE books SET is_deleted = 1, is_banned = 1, total_copies = 0, available_copies = 0 WHERE id = $1', [created.book.id]);
  const dupAfterDelete = await bookMetadataService.checkDuplicateAndAcquisitions(testIsbn, 'Test Deleted Default Book', 'Test Author', 'TEST01');
  assert.strictEqual(dupAfterDelete.duplicateBook, null, 'Deleted book MUST NOT trigger duplicate prompt');
  const recreated = await bookCopyService.findOrCreateBookGroup({
    title: 'Test Deleted Default Book',
    author: 'Test Author',
    isbn: testIsbn
  }, 'TEST01');
  assert.strictEqual(recreated.isNew, true, 'Rescanning deleted book should create a fresh active record');
  const copyRes = await bookCopyService.addPhysicalCopies(recreated.book.id, 1, { school_code: 'TEST01' });
  assert.strictEqual(copyRes.addedCopiesCount, 1);
  const refreshedBook = (await db.query('SELECT total_copies, available_copies FROM books WHERE id = $1', [recreated.book.id])).rows[0];
  assert.strictEqual(Number(refreshedBook.total_copies), 1);
  assert.strictEqual(Number(refreshedBook.available_copies), 1);
  await db.query('DELETE FROM book_copies WHERE book_id = $1', [recreated.book.id]).catch(() => {});
  await db.query('DELETE FROM books WHERE isbn = $1', [testIsbn]).catch(() => {});
  console.log('✓ Test 3 passed: Deleted book duplicate exclusion & Add copy counts');

  // 4. Create 2 test students across different schools for Reading Progress, Quizzes, Notifications, Battleground & Privacy
  const oldTestUsers = (await db.query("SELECT id FROM users WHERE email IN ('bg_test1@librika.test', 'bg_test2@librika.test')").catch(() => ({ rows: [] }))).rows || [];
  for (const ou of oldTestUsers) {
    await db.query('DELETE FROM daily_quiz_attempts WHERE user_id = $1', [ou.id]).catch(() => {});
    await db.query('DELETE FROM student_streaks WHERE user_id = $1', [ou.id]).catch(() => {});
    await db.query('DELETE FROM notification_preferences WHERE user_id = $1', [ou.id]).catch(() => {});
    await db.query('DELETE FROM notification_delivery_log WHERE user_id = $1', [ou.id]).catch(() => {});
    await db.query('DELETE FROM book_reading_progress WHERE user_id = $1', [ou.id]).catch(() => {});
    await db.query('DELETE FROM battleground_matches WHERE player1_id = $1 OR player2_id = $1', [ou.id]).catch(() => {});
  }
  await db.query("DELETE FROM users WHERE email IN ('bg_test1@librika.test', 'bg_test2@librika.test') OR id IS NULL").catch(() => {});
  const maxU = (await db.query('SELECT COALESCE(MAX(id), 1000) AS m FROM users')).rows[0].m;
  const u1 = Number(maxU) + 1;
  const u2 = Number(maxU) + 2;
  await db.query(
    "INSERT INTO users (id, name, email, password, role, school_code, class, phone, admission_no, friend_code) VALUES ($1, 'Aarav Test', 'bg_test1@librika.test', 'x', 'student', 'SCH_SECRET_1', 'Class 8', '9999911111', 'ADM-SECRET-1', 'LIB-T101')",
    [u1]
  );
  await db.query(
    "INSERT INTO users (id, name, email, password, role, school_code, class, phone, admission_no, friend_code) VALUES ($1, 'Diya Test', 'bg_test2@librika.test', 'x', 'student', 'SCH_SECRET_2', 'Class 8', '8888822222', 'ADM-SECRET-2', 'LIB-T102')",
    [u2]
  );
  for (const uid of [u1, u2]) {
    await db.query('DELETE FROM daily_quiz_attempts WHERE user_id = $1', [uid]).catch(() => {});
    await db.query('DELETE FROM student_streaks WHERE user_id = $1', [uid]).catch(() => {});
    await db.query('DELETE FROM notification_preferences WHERE user_id = $1', [uid]).catch(() => {});
    await db.query('DELETE FROM notification_delivery_log WHERE user_id = $1', [uid]).catch(() => {});
    await db.query('DELETE FROM book_reading_progress WHERE user_id = $1', [uid]).catch(() => {});
  }

  // Reading progress
  const rp = await learningSvc.recordReadingProgress(u1, { bookId: 1, currentPage: 25, totalPages: 100 });
  assert.strictEqual(rp.percent, 25);
  const rpList = await learningSvc.getStudentReadingProgress(u1);
  assert.ok(rpList.length >= 1);
  console.log('✓ Test 4 passed: Student reading progress recorded & retrieved');

  // Daily Quiz & Streak (max 1 day per calendar day)
  const dq = await learningSvc.getDailyQuiz(u1, 'Asia/Kolkata');
  assert.strictEqual(dq.questions.length, 5);
  const dqSub = await learningSvc.submitDailyQuiz(u1, [0, 0, 0, 0, 0], 'Asia/Kolkata');
  assert.strictEqual(dqSub.already_completed, false);
  assert.strictEqual(dqSub.streak.current_streak, 1, 'First attempt earns streak of 1');
  const secondStreakSameDay = await learningSvc.updateDailyLearningStreak(u1, { won: true, isMatch: true, timezone: 'Asia/Kolkata' });
  assert.strictEqual(secondStreakSameDay.current_streak, 1, 'Multiple attempts on same calendar day must NOT exceed 1 streak day');
  console.log('✓ Test 5 passed: Daily Quiz & timezone-aware single-day streak rule');

  // Notification Preferences, Quiet Hours & Deduplication
  await eduNotif.saveNotificationPreferences(u1, { daily_quiz: 1, quiet_hours_start: '00:00', quiet_hours_end: '00:01', timezone: 'Asia/Kolkata' });
  const n1 = await eduNotif.dispatchEduNotification(u1, 'daily_quiz', { title: 'DQ', message: 'Ready', dedupeKey: `test_dq_${Date.now()}` });
  assert.strictEqual(n1.sent, true);
  // Same dedupeKey must not send twice
  const n1Dup = await eduNotif.dispatchEduNotification(u1, 'daily_quiz', { title: 'DQ', message: 'Ready', dedupeKey: n1.dedupeKey || 'same_key' });
  await eduNotif.dispatchEduNotification(u1, 'daily_quiz', { title: 'DQ', message: 'Ready', dedupeKey: 'fixed_dedupe_key_1' });
  const n2Dup = await eduNotif.dispatchEduNotification(u1, 'daily_quiz', { title: 'DQ', message: 'Ready', dedupeKey: 'fixed_dedupe_key_1' });
  assert.strictEqual(n2Dup.sent, false);
  assert.strictEqual(n2Dup.reason, 'deduplicated');
  console.log('✓ Test 6 passed: Notification preferences & deduplication');

  // Battleground: Topic Voting, Random 1v1 Matchmaking across schools, Friends, Invites, & STRICT PRIVACY
  const tv = await bgSvc.getTopicsAndVotes(u1);
  assert.ok(tv.topics.length >= 8, 'Should have broad educational topics');
  await bgSvc.voteForTopic(u1, tv.topics[0].id);

  // Random 1v1 Librika-wide matchmaking across different schools
  const mm1 = await bgSvc.enterRandomMatchmaking(u1, 'mathematics');
  assert.strictEqual(mm1.status, 'waiting');
  const mm2 = await bgSvc.enterRandomMatchmaking(u2, 'mathematics');
  assert.strictEqual(mm2.status, 'active');
  assert.strictEqual(mm2.match_id, mm1.match_id, 'Cross-school students should match');

  const mState = await bgSvc.getMatchState(u1, mm1.match_id);
  assert.strictEqual(mState.questions[0].correct_index, undefined, 'Answers must NOT be revealed before submission');

  // Strict privacy verification on match state, player search, friends, invites, and history
  const serializedState = JSON.stringify(mState);
  for (const secret of ['SCH_SECRET_1', 'SCH_SECRET_2', '9999911111', '8888822222', 'bg_test1@librika.test', 'ADM-SECRET-1']) {
    assert.ok(!serializedState.includes(secret), `Privacy leak detected in match state: ${secret}`);
  }

  const rawQs = JSON.parse((await db.query('SELECT questions_json FROM battleground_matches WHERE id = $1', [mm1.match_id])).rows[0].questions_json);
  const allRight = rawQs.map(q => q.correct_index);
  const allWrong = rawQs.map(q => (q.correct_index + 1) % 4);
  await bgSvc.submitMatchAnswers(u1, mm1.match_id, allRight, 'Asia/Kolkata');
  await bgSvc.submitMatchAnswers(u2, mm1.match_id, allWrong, 'Asia/Kolkata');
  const hist = await bgSvc.getMatchHistory(u1);
  assert.ok(hist.length >= 1 && hist[0].result === 'win');
  const histSerialized = JSON.stringify(hist);
  for (const secret of ['SCH_SECRET_1', 'SCH_SECRET_2', '9999911111', '8888822222', 'bg_test2@librika.test', 'ADM-SECRET-2']) {
    assert.ok(!histSerialized.includes(secret), `Privacy leak detected in match history: ${secret}`);
  }

  // Friends & Invite pop-up accept/decline
  const searchPlayers = await bgSvc.searchSafePlayers(u1, 'Diya Test');
  assert.ok(searchPlayers.length >= 1);
  assert.ok(!JSON.stringify(searchPlayers).includes('8888822222') && !JSON.stringify(searchPlayers).includes('SCH_SECRET_2'));
  await bgSvc.sendFriendRequest(u1, 'LIB-T102');
  const u2Friends = await bgSvc.listFriendsAndRequests(u2);
  assert.ok(u2Friends.incoming_requests.length >= 1);
  await bgSvc.respondFriendRequest(u2, u2Friends.incoming_requests[0].request_id, 'accept');
  const inv = await bgSvc.sendMatchInvite(u1, 'LIB-T102', 'science');
  assert.strictEqual(inv.success, true);
  const invResp = await bgSvc.respondToInvite(u2, inv.invite_id, 'accept');
  assert.strictEqual(invResp.status, 'accepted');
  assert.ok(invResp.match_id > 0);

  // Report Card check
  const rc = await learningSvc.generateStudentReportCard(u1);
  assert.ok(rc.total_assessments >= 2 && rc.overall_accuracy >= 0);

  // Clean up test rows
  await db.query('DELETE FROM battleground_matches WHERE player1_id IN ($1, $2) OR player2_id IN ($1, $2)', [u1, u2]).catch(() => {});
  await db.query('DELETE FROM battleground_invitations WHERE sender_id IN ($1, $2) OR receiver_id IN ($1, $2)', [u1, u2]).catch(() => {});
  await db.query('DELETE FROM battleground_friends WHERE requester_id IN ($1, $2) OR addressee_id IN ($1, $2)', [u1, u2]).catch(() => {});
  await db.query('DELETE FROM daily_quiz_attempts WHERE user_id IN ($1, $2)', [u1, u2]).catch(() => {});
  await db.query('DELETE FROM student_streaks WHERE user_id IN ($1, $2)', [u1, u2]).catch(() => {});
  await db.query('DELETE FROM notification_preferences WHERE user_id IN ($1, $2)', [u1, u2]).catch(() => {});
  await db.query('DELETE FROM notification_delivery_log WHERE user_id IN ($1, $2)', [u1, u2]).catch(() => {});
  await db.query('DELETE FROM book_reading_progress WHERE user_id IN ($1, $2)', [u1, u2]).catch(() => {});
  await db.query('DELETE FROM users WHERE id IN ($1, $2)', [u1, u2]).catch(() => {});

  console.log('✓ Test 7 passed: Battleground 1v1, Topic Voting, Friends, Invites, Report Card & Zero Privacy Leaks');
  console.log('=== ALL TESTS PASSED ===');
}

runTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ TEST FAILED:', err);
    process.exit(1);
  });
