const db = require('../db');
const { processTicketIntake } = require('../services/ticketAiService');
const { sendTicketReplyEmail } = require('../services/mailService');

async function runTests() {
  console.log('══════════════════════════════════════════════════════════════════');
  console.log('🧪 RUNNING TWO-TIER SUPPORT TICKETS & AI ASSISTANT INTAKE TEST');
  console.log('══════════════════════════════════════════════════════════════════\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`✅ [PASS] ${message}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${message}`);
      failed++;
    }
  }

  try {
    // ── Test 1: Insert Unlogged Ticket (Website Visitor) ──────────
    console.log('\n--- 1. Testing Unlogged Website Ticket Creation & AI Triage ---');
    const visitorSubject = `Book catalog question from visitor ${Date.now()}`;
    const visitorMsg = 'Hello, can a non-enrolled guest visitor access research journals in the physical library? Please advise on guest membership fees.';
    const visitorEmail = 'omgupta.visitor.test@librika.in';
    const visitorPhone = '+91 98765 43210';

    const insUnlogged = await db.query(`
      INSERT INTO support_tickets 
      (user_id, user_role, user_name, ticket_type, visitor_email, visitor_phone, category, subject, message, priority, status, school_code)
      VALUES (0, 'visitor', 'Mr. Visitor Om', 'unlogged', $1, $2, 'general', $3, $4, 'normal', 'open', 'GLOBAL')
    `, [visitorEmail, visitorPhone, visitorSubject, visitorMsg]);

    const unloggedId = insUnlogged.lastId || insUnlogged.lastID || insUnlogged.insertId || (insUnlogged.rows && insUnlogged.rows[0]?.id);
    assert(!!unloggedId, `Created unlogged visitor ticket #${unloggedId}`);

    // Run AI Intake & Triage
    const aiResult = await processTicketIntake(unloggedId);
    assert(aiResult && aiResult.success, `AI intake completed for ticket #${unloggedId}`);
    assert(!!aiResult.aiReply, `AI generated intelligent guidance response (Length: ${aiResult.aiReply.length} chars)`);

    const checkUnlogged = (await db.query('SELECT * FROM support_tickets WHERE id = $1', [unloggedId])).rows[0];
    assert(checkUnlogged.ticket_type === 'unlogged', `Ticket type is strictly 'unlogged'`);
    assert(checkUnlogged.visitor_email === visitorEmail, `Visitor email preserved: ${checkUnlogged.visitor_email}`);
    assert(checkUnlogged.ai_status === 'escalated_to_admin', `AI Status is 'escalated_to_admin'`);
    assert(checkUnlogged.assigned_to === 'super_admin', `Assigned to 'super_admin'`);


    // ── Test 2: Insert Logged Ticket (Authenticated Patron) ───────
    console.log('\n--- 2. Testing Logged User Ticket Creation & AI Triage ---');
    const studentSubject = `Renew CS Textbook ${Date.now()}`;
    const studentMsg = 'I need an extension on my Data Structures & Algorithms book because midterms were delayed by one week.';

    const insLogged = await db.query(`
      INSERT INTO support_tickets 
      (user_id, user_role, user_name, ticket_type, category, subject, message, priority, status, school_code)
      VALUES (66, 'student', 'Ananya Gupta', 'logged', 'book_loan', $1, $2, 'high', 'open', 'VBPGZ')
    `, [studentSubject, studentMsg]);

    const loggedId = insLogged.lastId || insLogged.lastID || insLogged.insertId || (insLogged.rows && insLogged.rows[0]?.id);
    assert(!!loggedId, `Created logged student ticket #${loggedId}`);

    const loggedAiResult = await processTicketIntake(loggedId);
    assert(loggedAiResult && loggedAiResult.success, `AI intake completed for student ticket #${loggedId}`);

    const checkLogged = (await db.query('SELECT * FROM support_tickets WHERE id = $1', [loggedId])).rows[0];
    assert(checkLogged.ticket_type === 'logged', `Ticket type is strictly 'logged'`);
    assert(checkLogged.user_id === 66, `Patron user ID is 66`);
    assert(checkLogged.ai_status === 'escalated_to_admin', `Logged ticket escalated to 'super_admin'`);


    // ── Test 3: Verify Super Admin Filtering ──────────────────────
    console.log('\n--- 3. Testing Super Admin Two-Tier Filtering ---');
    
    // Unlogged filter
    const unloggedRows = (await db.query(`
      SELECT st.*, COALESCE(st.visitor_email, u.email) as contact_email
      FROM support_tickets st
      LEFT JOIN users u ON st.user_id = u.id
      WHERE (st.ticket_type = 'unlogged' OR st.user_id = 0 OR LOWER(st.user_role) = 'visitor')
    `)).rows;
    assert(unloggedRows.length > 0, `Unlogged filter returns ${unloggedRows.length} tickets`);
    assert(unloggedRows.some(t => t.id === unloggedId), `Created visitor ticket #${unloggedId} found in unlogged filter`);

    // Logged filter
    const loggedRows = (await db.query(`
      SELECT st.*
      FROM support_tickets st
      LEFT JOIN users u ON st.user_id = u.id
      WHERE (st.ticket_type = 'logged' OR (st.user_id > 0 AND LOWER(st.user_role) != 'visitor'))
    `)).rows;
    assert(loggedRows.length > 0, `Logged filter returns ${loggedRows.length} tickets`);
    assert(loggedRows.some(t => t.id === loggedId), `Created student ticket #${loggedId} found in logged filter`);


    // ── Test 4: Testing Closing Tickets & Closed Filter ───────────
    console.log('\n--- 4. Testing Status Update to Closed & Closed Filter ---');
    await db.query(`
      UPDATE support_tickets 
      SET status = 'closed', closed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP 
      WHERE id = $1
    `, [loggedId]);

    const closedCheck = (await db.query(`
      SELECT * FROM support_tickets WHERE LOWER(status) = 'closed'
    `)).rows;
    assert(closedCheck.some(t => t.id === loggedId), `Ticket #${loggedId} successfully filtered under 'closed' tickets`);
    assert(!!closedCheck.find(t => t.id === loggedId)?.closed_at, `Closed ticket has valid closed_at timestamp`);


    // ── Test 5: Testing Super Admin Gmail Dispatch ────────────────
    console.log('\n--- 5. Testing Super Admin Gmail Reply Dispatch to Visitor ---');
    const mailRes = await sendTicketReplyEmail({
      to: 'librika.in@gmail.com', // sending test email to self
      subject: visitorSubject,
      replyText: 'Hello Mr. Visitor, guest visitors are welcome! Day passes are available at the front circulation desk for INR 50/day. Best regards, Librika Administration.',
      ticketId: unloggedId,
      userName: 'Mr. Visitor Om',
      isUnlogged: true,
      senderName: 'Super Admin Test Runner'
    });

    assert(mailRes && mailRes.success, `Gmail sent successfully via Google SMTP! MsgId: ${mailRes.messageId}`);


    // Clean up test tickets
    await db.query('DELETE FROM support_tickets WHERE id IN ($1, $2)', [unloggedId, loggedId]);
    console.log('\nCleaned up test tickets.');

  } catch (err) {
    console.error('Test execution error:', err);
    failed++;
  }

  console.log('\n══════════════════════════════════════════════════════════════════');
  console.log(`TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('══════════════════════════════════════════════════════════════════');

  process.exit(failed > 0 ? 1 : 0);
}

runTests();
