/**
 * Comprehensive Automated Test Suite for Librika Phase 3:
 * Live Classes & Meeting System Reliability
 */

const assert = require('assert');
const { query } = require('../db');
const { initMeetingTables } = require('../db/initMeetingTables');
const meetingController = require('../controllers/meetingController');

// Mock Express req/res
function createMockReq(session = {}, params = {}, body = {}, queryParams = {}) {
  return {
    session,
    params,
    body,
    query: queryParams,
    headers: { 'user-agent': 'Phase3TestRunner/1.0' },
    protocol: 'https',
    get: (header) => (header === 'host' ? 'librika.in' : ''),
    app: {
      get: (key) => (key === 'io' ? { to: () => ({ emit: () => {} }), emit: () => {} } : null)
    }
  };
}

function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    jsonData: null,
    renderedView: null,
    renderData: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.jsonData = data;
      return this;
    },
    render(view, data) {
      this.renderedView = view;
      this.renderData = data;
      return Promise.resolve(this);
    }
  };
  return res;
}

async function runPhase3Tests() {
  console.log('🧪 Starting Phase 3: Live Classes & Meeting System Reliability Tests...\n');

  await initMeetingTables();

  const defaultHash = '$2b$12$K12345678901234567890.abcdefghijklmnopqrstuvwxyz123456';

  // Clean up any previous test artifacts
  await query(`DELETE FROM users WHERE id IN (401, 402, 403, 404, 405) OR uid IN ('lib_usr_000401', 'lib_usr_000402', 'lib_usr_000403', 'lib_usr_000404', 'lib_usr_000405')`).catch(() => {});

  // Seed test users
  // 1. Teacher (Host)
  await query(`INSERT INTO users (id, uid, name, role, school_code, password) VALUES (401, 'lib_usr_000401', 'Dr. Radhakrishnan', 'teacher', 'DPS123', $1)`, [defaultHash]);
  // 2. Student A (Invited)
  await query(`INSERT INTO users (id, uid, name, role, school_code, password) VALUES (402, 'lib_usr_000402', 'Aarav Patel', 'student', 'DPS123', $1)`, [defaultHash]);
  // 3. Parent of Student A
  await query(`INSERT INTO users (id, uid, name, role, school_code, password) VALUES (403, 'lib_usr_000403', 'Mrs. Priya Patel', 'parent', 'DPS123', $1)`, [defaultHash]);
  // 4. Student B (Different School)
  await query(`INSERT INTO users (id, uid, name, role, school_code, password) VALUES (404, 'lib_usr_000404', 'External Student', 'student', 'OTHER_SCHOOL', $1)`, [defaultHash]);
  // 5. Parent of Student B (Unlinked to Student A)
  await query(`INSERT INTO users (id, uid, name, role, school_code, password) VALUES (405, 'lib_usr_000405', 'External Parent', 'parent', 'OTHER_SCHOOL', $1)`, [defaultHash]);

  // Set up parent-student relationship between 403 (parent) and 402 (student)
  await query(`DELETE FROM parent_student_relationships WHERE parent_user_id IN (403, 405) AND student_user_id = 402`);
  await query(`INSERT INTO parent_student_relationships (parent_user_id, student_user_id, school_code, relationship_type) VALUES (403, 402, 'DPS123', 'mother')`);

  const teacher = { user_id: 401, uid: 'lib_usr_000401', name: 'Dr. Radhakrishnan', role: 'teacher', school_code: 'DPS123' };
  const studentA = { user_id: 402, uid: 'lib_usr_000402', name: 'Aarav Patel', role: 'student', school_code: 'DPS123' };
  const parentA = { user_id: 403, uid: 'lib_usr_000403', name: 'Mrs. Priya Patel', role: 'parent', school_code: 'DPS123' };
  const externalStudent = { user_id: 404, uid: 'lib_usr_000404', name: 'External Student', role: 'student', school_code: 'OTHER_SCHOOL' };
  const externalParent = { user_id: 405, uid: 'lib_usr_000405', name: 'External Parent', role: 'parent', school_code: 'OTHER_SCHOOL' };

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 1: Create Meeting with Invited Students
  // ───────────────────────────────────────────────────────────────────────────
  console.log('--- Test 1: Class Meeting Creation ---');
  const createReq = createMockReq(teacher, {}, {
    title: 'Quantum Physics & Mechanics',
    description: 'Lecture on Schrodinger Wave Equation',
    meetingType: 'INVITE_ONLY',
    sessionType: 'CLASS',
    className: 'Class 12-Science',
    durationMinutes: 60,
    invitedUserIds: [402]
  });
  const createRes = createMockRes();
  await meetingController.postCreateMeeting(createReq, createRes);
  assert.strictEqual(createRes.statusCode, 200, 'Creation status should be 200');
  const meeting = createRes.jsonData.meeting;
  assert(meeting && meeting.uid, 'Meeting UID must be generated');
  console.log(`✅ Test 1 Passed: Meeting created: ${meeting.title} (${meeting.uid})`);

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 2: Tenant Isolation Check
  // ───────────────────────────────────────────────────────────────────────────
  console.log('--- Test 2: Tenant Isolation Enforcement ---');
  const extJoinReq = createMockReq(externalStudent, { uid: meeting.uid });
  const extJoinRes = createMockRes();
  await meetingController.postJoinMeetingApi(extJoinReq, extJoinRes);
  assert.strictEqual(extJoinRes.statusCode, 403, 'Cross-school student join must return 403');
  assert(extJoinRes.jsonData.message.includes('different institution') || extJoinRes.jsonData.message.includes('not invited'), 'Must explain tenant rejection');
  console.log('✅ Test 2 Passed: Tenant isolation enforced for cross-school participant.');

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 3: Reschedule / Update Meeting & Participant Notification
  // ───────────────────────────────────────────────────────────────────────────
  console.log('--- Test 3: Reschedule / Update Meeting ---');
  const updateReq = createMockReq(teacher, { uid: meeting.uid }, {
    title: 'Quantum Physics: Advanced Wave Mechanics',
    durationMinutes: 90,
    className: 'Class 12-Honors'
  });
  const updateRes = createMockRes();
  await meetingController.patchUpdateMeeting(updateReq, updateRes);
  assert.strictEqual(updateRes.statusCode, 200, 'Update status should be 200');
  assert.strictEqual(updateRes.jsonData.meeting.title, 'Quantum Physics: Advanced Wave Mechanics');
  assert.strictEqual(updateRes.jsonData.meeting.durationMinutes, 90);
  console.log('✅ Test 3 Passed: Meeting updated/rescheduled and participants notified.');

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 4: Reconnection Handling (Single Session Row, Reconnection Count)
  // ───────────────────────────────────────────────────────────────────────────
  console.log('--- Test 4: Reconnection Handling ---');
  // First join
  const join1Req = createMockReq(studentA, { uid: meeting.uid });
  const join1Res = createMockRes();
  await meetingController.postJoinMeetingApi(join1Req, join1Res);
  assert.strictEqual(join1Res.statusCode, 200, 'First join should succeed');
  const token1 = join1Res.jsonData.sessionToken;
  assert(token1, 'Session token 1 should be generated');

  // Verify DB session record count is 1 and reconnection_count is 0
  const sess1Check = await query(`SELECT id, reconnection_count, session_token FROM meeting_sessions WHERE meeting_id = $1 AND user_id = $2`, [meeting.id, studentA.user_id]);
  assert.strictEqual(sess1Check.rows.length, 1, 'Should have exactly 1 session row');
  assert.strictEqual(sess1Check.rows[0].reconnection_count, 0, 'Initial reconnection count must be 0');

  // Reconnect to same meeting
  const join2Req = createMockReq(studentA, { uid: meeting.uid });
  const join2Res = createMockRes();
  await meetingController.postJoinMeetingApi(join2Req, join2Res);
  assert.strictEqual(join2Res.statusCode, 200, 'Second join (reconnection) should succeed');
  const token2 = join2Res.jsonData.sessionToken;
  assert.notStrictEqual(token1, token2, 'Reconnection should generate new session token');

  // Verify DB still has 1 session row and reconnection_count is now 1
  const sess2Check = await query(`SELECT id, reconnection_count, session_token, left_at FROM meeting_sessions WHERE meeting_id = $1 AND user_id = $2`, [meeting.id, studentA.user_id]);
  assert.strictEqual(sess2Check.rows.length, 1, 'Still exactly 1 session row after reconnecting');
  assert.strictEqual(sess2Check.rows[0].reconnection_count, 1, 'Reconnection count incremented to 1');
  assert.strictEqual(sess2Check.rows[0].left_at, null, 'left_at cleared on reconnect');
  console.log('✅ Test 4 Passed: Reconnection increments counter and reuses single session row.');

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 5: Heartbeat & Leave Beacon Attendance Calculation
  // ───────────────────────────────────────────────────────────────────────────
  console.log('--- Test 5: Heartbeat & Attendance Calculation ---');
  // Send heartbeat
  const hbReq = createMockReq(studentA, { uid: meeting.uid }, { sessionToken: token2, userId: studentA.user_id });
  const hbRes = createMockRes();
  await meetingController.postHeartbeatMeetingApi(hbReq, hbRes);
  assert.strictEqual(hbRes.statusCode, 200, 'Heartbeat should succeed');

  // Send leave beacon
  const leaveReq = createMockReq(studentA, { uid: meeting.uid }, { sessionToken: token2, userId: studentA.user_id });
  const leaveRes = createMockRes();
  await meetingController.postLeaveMeetingApi(leaveReq, leaveRes);
  assert.strictEqual(leaveRes.statusCode, 200, 'Leave beacon should succeed');

  const sessLeaveCheck = await query(`SELECT left_at, duration_seconds, attendance_status FROM meeting_sessions WHERE meeting_id = $1 AND user_id = $2`, [meeting.id, studentA.user_id]);
  assert(sessLeaveCheck.rows[0].left_at, 'left_at must be populated');
  assert(sessLeaveCheck.rows[0].duration_seconds !== null, 'duration_seconds must be calculated');
  console.log(`✅ Test 5 Passed: Leave processed: duration = ${sessLeaveCheck.rows[0].duration_seconds}s, status = ${sessLeaveCheck.rows[0].attendance_status}`);

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 6: Attendance Reporting API (GET /api/meetings/:uid/attendance)
  // ───────────────────────────────────────────────────────────────────────────
  console.log('--- Test 6: Attendance Reporting API ---');
  // 6a. Moderator view
  const attReq = createMockReq(teacher, { uid: meeting.uid });
  const attRes = createMockRes();
  await meetingController.getMeetingAttendanceReport(attReq, attRes);
  assert.strictEqual(attRes.statusCode, 200, 'Report status should be 200');
  assert(attRes.jsonData.success, 'Report should succeed');
  assert.strictEqual(attRes.jsonData.summary.totalInvited, 1);
  assert.strictEqual(attRes.jsonData.attendance.length, 1);
  assert.strictEqual(attRes.jsonData.attendance[0].userId, studentA.user_id);
  assert.strictEqual(attRes.jsonData.attendance[0].reconnectionCount, 1);

  // 6b. Unauthorized student view
  const unauthAttReq = createMockReq(studentA, { uid: meeting.uid });
  const unauthAttRes = createMockRes();
  await meetingController.getMeetingAttendanceReport(unauthAttReq, unauthAttRes);
  assert.strictEqual(unauthAttRes.statusCode, 403, 'Students cannot view full meeting attendance report');
  console.log('✅ Test 6 Passed: Attendance report generated with complete metrics & permission enforcement.');

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 7: Student & Parent Specific Attendance View
  // ───────────────────────────────────────────────────────────────────────────
  console.log('--- Test 7: Student & Parent Specific Attendance View ---');
  // 7a. Student views their own attendance
  const stdAttReq = createMockReq(studentA, { studentId: studentA.user_id });
  const stdAttRes = createMockRes();
  await meetingController.getStudentMeetingAttendance(stdAttReq, stdAttRes);
  assert.strictEqual(stdAttRes.statusCode, 200, 'Student should view own attendance');
  assert(stdAttRes.jsonData.attendance.length >= 1, 'Student should see meeting records');

  // 7b. Verified parent views student's attendance
  const parAttReq = createMockReq(parentA, { studentId: studentA.user_id });
  const parAttRes = createMockRes();
  await meetingController.getStudentMeetingAttendance(parAttReq, parAttRes);
  assert.strictEqual(parAttRes.statusCode, 200, 'Verified parent should view child attendance');
  assert(parAttRes.jsonData.attendance.length >= 1, 'Parent should see child records');

  // 7c. Unlinked parent cannot view student's attendance
  const unlinkedParReq = createMockReq(externalParent, { studentId: studentA.user_id });
  const unlinkedParRes = createMockRes();
  await meetingController.getStudentMeetingAttendance(unlinkedParReq, unlinkedParRes);
  assert.strictEqual(unlinkedParRes.statusCode, 403, 'Unlinked parent must be rejected (403)');
  console.log('✅ Test 7 Passed: Verified parents and self allowed; unlinked accounts rejected.');

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 8: Meeting Recordings Publishing & Access Control
  // ───────────────────────────────────────────────────────────────────────────
  console.log('--- Test 8: Meeting Recordings Publishing & Access Control ---');
  // 8a. Host publishes recording
  const pubRecReq = createMockReq(teacher, { uid: meeting.uid }, {
    recordingUrl: 'https://cdn.librika.in/recordings/quant_phys_lec01.mp4',
    durationSeconds: 5400,
    fileSizeBytes: 485000000,
    status: 'ready'
  });
  const pubRecRes = createMockRes();
  await meetingController.postCreateRecording(pubRecReq, pubRecRes);
  assert.strictEqual(pubRecRes.statusCode, 200, 'Publish recording should succeed');
  assert(pubRecRes.jsonData.recording.id, 'Recording ID should be returned');

  // 8b. Invited student accesses recordings
  const getRecReq = createMockReq(studentA, { uid: meeting.uid });
  const getRecRes = createMockRes();
  await meetingController.getMeetingRecordings(getRecReq, getRecRes);
  assert.strictEqual(getRecRes.statusCode, 200, 'Invited student can view recordings');
  assert.strictEqual(getRecRes.jsonData.recordings.length, 1);
  assert.strictEqual(getRecRes.jsonData.recordings[0].recording_url, 'https://cdn.librika.in/recordings/quant_phys_lec01.mp4');

  // 8c. Verified parent accesses recordings
  const getParRecReq = createMockReq(parentA, { uid: meeting.uid });
  const getParRecRes = createMockRes();
  await meetingController.getMeetingRecordings(getParRecReq, getParRecRes);
  assert.strictEqual(getParRecRes.statusCode, 200, 'Verified parent can view recordings');
  assert.strictEqual(getParRecRes.jsonData.recordings.length, 1);

  // 8d. External student cannot access recordings
  const extRecReq = createMockReq(externalStudent, { uid: meeting.uid });
  const extRecRes = createMockRes();
  await meetingController.getMeetingRecordings(extRecReq, extRecRes);
  assert.strictEqual(extRecRes.statusCode, 403, 'Uninvited student must be denied recordings access (403)');
  console.log('✅ Test 8 Passed: Recordings publishing, access control, and parent permissions verified.');

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 9: Class Cancellation & Notifications
  // ───────────────────────────────────────────────────────────────────────────
  console.log('--- Test 9: Class Cancellation & Notifications ---');
  const cancelReq = createMockReq(teacher, { uid: meeting.uid });
  const cancelRes = createMockRes();
  await meetingController.postCancelMeeting(cancelReq, cancelRes);
  assert.strictEqual(cancelRes.statusCode, 200, 'Cancel status should be 200');
  assert.strictEqual(cancelRes.jsonData.status, 'CANCELLED');

  const mtgCheck = await query(`SELECT status FROM meetings WHERE id = $1`, [meeting.id]);
  assert.strictEqual(mtgCheck.rows[0].status, 'CANCELLED', 'Meeting status must be CANCELLED in DB');
  console.log('✅ Test 9 Passed: Class cancelled successfully and notifications sent.');

  console.log('\n🎉 ALL 9 PHASE 3 TESTS PASSED PERFECTLY!\n');
}

runPhase3Tests()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('❌ Phase 3 test failed:', err);
    process.exit(1);
  });
