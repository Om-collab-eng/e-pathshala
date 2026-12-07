const nodemailer = require('nodemailer');
const db = require('../db');

let transporter = null;

async function getTransporter() {
  if (transporter) return transporter;

  // Check system_settings or process.env
  let smtpUser = process.env.SMTP_USER || 'librika.in@gmail.com';
  let smtpPass = process.env.SMTP_PASS || 'wysihchdfhtxjsrk';

  try {
    const r = await db.query(`SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN ('smtp_user', 'smtp_pass', 'smtp_password')`);
    if (r.rows && r.rows.length > 0) {
      for (const row of r.rows) {
        if (row.setting_key === 'smtp_user' && row.setting_value) smtpUser = row.setting_value;
        if ((row.setting_key === 'smtp_pass' || row.setting_key === 'smtp_password') && row.setting_value) smtpPass = row.setting_value;
      }
    }
  } catch (e) {}

  transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: smtpUser,
      pass: smtpPass
    }
  });

  return transporter;
}

/**
 * Send Gmail reply to a support ticket
 */
async function sendTicketReplyEmail({ to, subject, replyText, ticketId, userName, isUnlogged = false, senderName = 'Super Administrator' }) {
  if (!to || !to.includes('@')) {
    console.warn(`[MAIL SERVICE] Cannot send email - invalid recipient: "${to}"`);
    return { success: false, error: 'Invalid recipient email' };
  }

  try {
    const client = await getTransporter();
    const cleanSubject = subject.startsWith('Re:') ? subject : `Re: [Ticket #${ticketId}] ${subject}`;

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b; line-height: 1.6; margin: 0; padding: 0; background-color: #f8fafc; }
          .container { max-width: 600px; margin: 20px auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); }
          .header { background: linear-gradient(135deg, #2563eb, #1d4ed8); padding: 24px 32px; color: #ffffff; }
          .header h1 { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.02em; }
          .header p { margin: 4px 0 0; font-size: 13px; opacity: 0.9; }
          .content { padding: 32px; }
          .greeting { font-size: 15px; font-weight: 600; margin-bottom: 16px; color: #0f172a; }
          .reply-box { background: #f1f5f9; border-left: 4px solid #2563eb; padding: 18px 20px; border-radius: 0 8px 8px 0; font-size: 14.5px; color: #1e293b; margin: 20px 0; white-space: pre-wrap; line-height: 1.7; }
          .ticket-info { background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 14px 18px; margin-top: 24px; font-size: 12.5px; color: #64748b; }
          .ticket-info strong { color: #334155; }
          .footer { background: #f1f5f9; padding: 20px 32px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #e2e8f0; }
          .badge { display: inline-block; padding: 3px 8px; border-radius: 6px; font-size: 11px; font-weight: 600; text-transform: uppercase; background: #dbeafe; color: #1e40af; margin-top: 4px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>Librika Official Support Desk</h1>
            <p>Direct Response regarding Ticket #${ticketId}</p>
          </div>
          <div class="content">
            <div class="greeting">Dear ${userName || 'Valued User'},</div>
            <p>Our administrative team has reviewed your support inquiry. Here is the official response:</p>
            
            <div class="reply-box">${replyText.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>
            
            <p style="font-size: 13.5px; color: #475569; margin-top: 20px;">
              ${isUnlogged ? 'Since you raised this ticket via our public website, you can reply directly to this email or submit a new inquiry if you need further assistance.' : 'You can view this ticket, track its progress, and review responses anytime from your Librika dashboard.'}
            </p>

            <div class="ticket-info">
              <div><strong>Ticket Reference:</strong> #${ticketId}</div>
              <div><strong>Subject:</strong> ${subject}</div>
              <div><strong>Responded By:</strong> ${senderName} (Librika Super Admin Team)</div>
              <div><strong>Status:</strong> <span class="badge">Updated</span></div>
            </div>
          </div>
          <div class="footer">
            <p style="margin: 0 0 6px 0;">&copy; ${new Date().getFullYear()} Librika Smart Library Management Platform. All rights reserved.</p>
            <p style="margin: 0;">This email was sent from an authorized administrative portal to ${to}.</p>
          </div>
        </div>
      </body>
      </html>
    `;

    const mailOptions = {
      from: `"Librika Support" <${process.env.SMTP_USER || 'librika.in@gmail.com'}>`,
      to: to.trim(),
      subject: cleanSubject,
      text: `Hello ${userName || 'User'},\n\nOur administrative team has responded to your ticket #${ticketId} ("${subject}"):\n\n${replyText}\n\nBest regards,\nLibrika Super Admin Team\nhttps://librika.in`,
      html: htmlContent
    };

    const info = await client.sendMail(mailOptions);
    console.log(`[MAIL SERVICE] ✅ Ticket #${ticketId} reply email sent successfully to ${to}. MsgId: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (err) {
    console.error(`[MAIL SERVICE] ❌ Failed to send ticket reply email to ${to}:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Send Automated AI Intake Confirmation Email to Unlogged Visitors
 */
async function sendAiIntakeConfirmationEmail({ to, subject, aiReply, ticketId, userName }) {
  if (!to || !to.includes('@')) return { success: false, error: 'Invalid email' };

  try {
    const client = await getTransporter();
    const cleanSubject = `[Ticket #${ticketId} Received & Escalated] ${subject}`;

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1e293b; line-height: 1.6; margin: 0; padding: 0; background-color: #f8fafc; }
          .container { max-width: 600px; margin: 20px auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; }
          .header { background: linear-gradient(135deg, #4f46e5, #3b82f6); padding: 24px 32px; color: #ffffff; }
          .header h1 { margin: 0; font-size: 20px; font-weight: 700; }
          .header p { margin: 4px 0 0; font-size: 13px; opacity: 0.9; }
          .content { padding: 32px; }
          .greeting { font-size: 15px; font-weight: 600; margin-bottom: 12px; color: #0f172a; }
          .ai-box { background: #f5f3ff; border: 1px solid #ddd6fe; border-left: 4px solid #7c3aed; padding: 16px 20px; border-radius: 6px; font-size: 14px; color: #3730a3; margin: 18px 0; white-space: pre-wrap; }
          .escalation-pill { display: inline-flex; align-items: center; gap: 6px; background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; padding: 6px 12px; border-radius: 9999px; font-size: 12px; font-weight: 600; margin-bottom: 16px; }
          .footer { background: #f8fafc; padding: 20px 32px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #e2e8f0; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>Librika Smart Helpdesk</h1>
            <p>Ticket Intake & Triage Confirmation</p>
          </div>
          <div class="content">
            <div class="escalation-pill">✓ Handed Over to Super Admin</div>
            <div class="greeting">Hello ${userName || 'Visitor'},</div>
            <p>Thank you for reaching out to Librika! We have successfully received your inquiry and created support ticket <strong>#${ticketId}</strong>.</p>
            
            <p>Our <strong>AI Support Assistant</strong> has analyzed your inquiry and generated initial guidance below:</p>
            
            <div class="ai-box">${aiReply.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>
            
            <p style="font-size: 13.5px; color: #475569;">
              Your ticket has been prioritized and escalated to the <strong>Super Administrator</strong>. Our human team will review your case and send a detailed response directly to this email address.
            </p>
          </div>
          <div class="footer">
            <p>&copy; ${new Date().getFullYear()} Librika Smart Library Management Platform. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `;

    const info = await client.sendMail({
      from: `"Librika AI Support Assistant" <${process.env.SMTP_USER || 'librika.in@gmail.com'}>`,
      to: to.trim(),
      subject: cleanSubject,
      text: `Hello ${userName || 'Visitor'},\n\nWe have received your ticket #${ticketId} ("${subject}").\n\nInitial AI Guidance:\n${aiReply}\n\nYour inquiry has been escalated to the Super Administrator, who will respond shortly.\n\nBest regards,\nLibrika Support Team`,
      html: htmlContent
    });

    console.log(`[MAIL SERVICE] ✅ AI Intake confirmation sent to ${to}. MsgId: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (err) {
    console.error(`[MAIL SERVICE] ❌ Failed to send AI intake email:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Send branded Welcome Email upon account activation / registration.
 * Never includes plaintext passwords (OWASP compliant).
 */
async function sendWelcomeEmail({ to, userName, loginId, schoolName, schoolCode, admissionNo, role = 'student', planName = 'FREE' }) {
  if (!to || !String(to).includes('@')) {
    return { success: false, error: 'No valid email address provided' };
  }

  try {
    const client = await getTransporter();
    const cleanRole = String(role || 'student').toLowerCase() === 'personal' ? 'Personal Library Owner' : 'School Member';
    const portalUrl = process.env.APP_URL || 'https://librika.in/login';

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b; line-height: 1.6; margin: 0; padding: 0; background-color: #f8fafc; }
          .container { max-width: 600px; margin: 20px auto; background: #ffffff; border-radius: 14px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 10px rgba(15, 23, 42, 0.06); }
          .header { background: linear-gradient(135deg, #0056D2, #4361EE); padding: 28px 32px; color: #ffffff; }
          .header h1 { margin: 0; font-size: 22px; font-weight: 700; }
          .header p { margin: 6px 0 0; font-size: 13.5px; opacity: 0.92; }
          .content { padding: 30px 32px; }
          .info-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px 20px; margin: 18px 0; }
          .info-row { display: flex; justify-content: space-between; padding: 6px 0; font-size: 13.5px; border-bottom: 1px dashed #e2e8f0; }
          .info-row:last-child { border-bottom: none; }
          .cta-btn { display: inline-block; background: #0056D2; color: #ffffff !important; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; font-size: 14px; margin-top: 12px; }
          .footer { background: #f1f5f9; padding: 18px 32px; text-align: center; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>Welcome to Librika!</h1>
            <p>Your ${cleanRole} account is now active</p>
          </div>
          <div class="content">
            <p>Hello <strong>${userName || 'Reader'}</strong>,</p>
            <p>Your Librika account has been successfully activated. Keep these account reference details handy for future sign-ins:</p>
            <div class="info-card">
              <div class="info-row"><span><strong>Login ID (Mobile / Username):</strong></span><span>${loginId || '-'}</span></div>
              <div class="info-row"><span><strong>Registered Email:</strong></span><span>${to.trim()}</span></div>
              ${schoolName ? `<div class="info-row"><span><strong>Institution:</strong></span><span>${schoolName} (${schoolCode || ''})</span></div>` : ''}
              ${admissionNo ? `<div class="info-row"><span><strong>Admission / Member ID:</strong></span><span>${admissionNo}</span></div>` : ''}
              <div class="info-row"><span><strong>Active Plan:</strong></span><span>${planName || 'FREE'}</span></div>
            </div>
            <p style="font-size: 13px; color: #475569;">For your security, we never send passwords by email. If you ever forget your password, you can reset it anytime from the sign-in screen.</p>
            <a href="${portalUrl}" class="cta-btn">Open Librika Portal →</a>
          </div>
          <div class="footer">
            <p>&copy; ${new Date().getFullYear()} Librika Digital Library &amp; EdTech Platform</p>
          </div>
        </div>
      </body>
      </html>
    `;

    const info = await client.sendMail({
      from: `"Librika Platform" <${process.env.SMTP_USER || 'librika.in@gmail.com'}>`,
      to: to.trim(),
      subject: `Welcome to Librika, ${userName || 'Reader'}! Your account is ready`,
      text: `Welcome to Librika, ${userName || 'Reader'}!\n\nLogin ID: ${loginId}\nEmail: ${to.trim()}\n${schoolName ? `School: ${schoolName} (${schoolCode})\n` : ''}${admissionNo ? `Admission No: ${admissionNo}\n` : ''}Plan: ${planName}\n\nSign in at: ${portalUrl}`,
      html: htmlContent
    });

    console.log(`[MAIL SERVICE] ✅ Welcome email sent to ${to}. MsgId: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (err) {
    console.warn(`[MAIL SERVICE] Welcome email skipped/failed for ${to}:`, err.message);
    return { success: false, error: err.message };
  }
}

module.exports = {
  sendTicketReplyEmail,
  sendAiIntakeConfirmationEmail,
  sendWelcomeEmail
};
