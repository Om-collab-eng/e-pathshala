const db = require('../db');
const { callAI } = require('./aiService');
const { sendAiIntakeConfirmationEmail } = require('./mailService');
const notificationService = require('./notificationService');

/**
 * Automates the reply and triage system with an AI assistant.
 * The AI assistant inspects the ticket message and metadata, provides initial guidance,
 * and escalates the ticket directly to the Super Admin.
 */
async function processTicketIntake(ticketId, io = null) {
  try {
    const tRes = await db.query(`
      SELECT st.*, u.email as user_email, u.name as user_full_name
      FROM support_tickets st
      LEFT JOIN users u ON st.user_id = u.id
      WHERE st.id = $1
    `, [ticketId]);

    if (!tRes.rows || tRes.rows.length === 0) {
      console.warn(`[TICKET AI SERVICE] Ticket #${ticketId} not found for intake.`);
      return null;
    }

    const ticket = tRes.rows[0];
    const isUnlogged = ticket.ticket_type === 'unlogged' || !ticket.user_id || ticket.user_id === 0 || ticket.user_role === 'visitor';
    const recipientEmail = isUnlogged ? (ticket.visitor_email || null) : (ticket.user_email || null);
    const patronName = ticket.user_name || ticket.user_full_name || (isUnlogged ? 'Visitor' : 'Patron');

    console.log(`[TICKET AI SERVICE] Triaging Ticket #${ticketId} (Type: ${isUnlogged ? 'UNLOGGED' : 'LOGGED'}, Recipient: ${recipientEmail || 'N/A'})...`);

    const triagePrompt = `
You are the official AI Support Assistant for "Librika", an advanced school and academic library management system.
A user has just submitted a support ticket.

Ticket Details:
- Ticket ID: #${ticket.id}
- Submission Type: ${isUnlogged ? 'Unlogged Website Visitor' : 'Authenticated Patron (' + ticket.user_role + ')'}
- Patron Name: ${patronName}
- Category: ${ticket.category || 'General Support'}
- Reported Priority: ${ticket.priority || 'Normal'}
- Subject: ${ticket.subject}
- Message Content:
"""
${ticket.message}
"""

Instructions:
1. Provide a polite, helpful first-level response acknowledging their issue.
2. If this is a common inquiry (such as catalog searching, book reservations, due dates, login assistance, account verification, 2FA, or institutional inquiries), provide clear and accurate guidance.
3. Inform the patron that their ticket has been successfully triaged and escalated to the Super Administrator for administrative review and final resolution.
4. Keep the tone professional, friendly, and concise (under 200 words).
5. Do NOT include markdown code fences or conversational meta-commentary like "Here is the response". Return only the message body to the user.
`.trim();

    let aiReply = '';
    try {
      aiReply = await callAI(triagePrompt, {
        temperature: 0.3,
        max_tokens: 600
      });
    } catch (aiErr) {
      console.warn(`[TICKET AI SERVICE] AI call failed for ticket #${ticketId}:`, aiErr.message);
      aiReply = `Thank you for reaching out to Librika Support. We have received your ticket regarding "${ticket.subject}". Your inquiry has been automatically cataloged and escalated to the Super Administrator for prompt assistance.`;
    }

    if (!aiReply || !aiReply.trim()) {
      aiReply = `Thank you for contacting Librika. Your ticket #${ticket.id} has been recorded and handed over to the Super Administrator.`;
    }

    // Update database with AI triage notes and escalation status
    await db.query(`
      UPDATE support_tickets
      SET 
        ai_triage_reply = $1,
        ai_status = 'escalated_to_admin',
        assigned_to = 'super_admin',
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
    `, [aiReply.trim(), ticketId]);

    console.log(`[TICKET AI SERVICE] ✅ Ticket #${ticketId} triaged & escalated to Super Admin.`);

    // If unlogged and visitor provided an email, send them the intake confirmation
    if (isUnlogged && recipientEmail) {
      sendAiIntakeConfirmationEmail({
        to: recipientEmail,
        subject: ticket.subject,
        aiReply: aiReply.trim(),
        ticketId: ticket.id,
        userName: patronName
      }).catch(mailErr => console.warn('[TICKET AI SERVICE] Error dispatching intake email:', mailErr.message));
    }

    // If logged patron, notify via in-app push/realtime
    if (!isUnlogged && ticket.user_id && ticket.user_id > 0) {
      const targetUrl = ticket.user_role === 'student' ? '/student?module=support' : '/admin?module=support';
      notificationService.notifyUser({
        io: io,
        userId: ticket.user_id,
        schoolCode: ticket.school_code || 'GLOBAL',
        title: `AI Assistant: Ticket #${ticket.id} Triaged & Escalated`,
        message: `Your inquiry "${ticket.subject}" has been reviewed by AI and escalated to the Super Admin.`,
        type: 'support_triage',
        url: targetUrl
      }).catch(nErr => console.warn('[TICKET AI SERVICE] Notification error:', nErr.message));
    }

    // Emit socket event to super-admin dashboard if io is active
    if (io) {
      try {
        io.to('super_admin_room').emit('new_support_ticket', {
          ticketId: ticket.id,
          ticketType: isUnlogged ? 'unlogged' : 'logged',
          subject: ticket.subject,
          userName: patronName,
          aiStatus: 'escalated_to_admin'
        });
      } catch (e) {}
    }

    return {
      success: true,
      ticketId,
      aiReply: aiReply.trim(),
      aiStatus: 'escalated_to_admin'
    };
  } catch (err) {
    console.error(`[TICKET AI SERVICE] Error triaging ticket #${ticketId}:`, err);
    return { success: false, error: err.message };
  }
}

module.exports = {
  processTicketIntake
};
