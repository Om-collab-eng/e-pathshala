const express = require('express');
const router = express.Router();
const path = require('path');
const db = require('../db');
const { processTicketIntake } = require('../services/ticketAiService');

// Ensure contact_inquiries table exists
(async function initContactTable() {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS contact_inquiries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL,
        institution VARCHAR(255),
        phone VARCHAR(50),
        role VARCHAR(50),
        topic VARCHAR(100),
        message TEXT NOT NULL,
        status VARCHAR(50) DEFAULT 'new',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
  } catch (e) {
    // Fail-safe if already exists
  }
})();

// Technical Hygiene & Security Headers (Phase 4 Standards)
router.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Terms of Service
router.get('/terms', (req, res) => {
  res.render('public_terms', {
    layout: false,
    title: 'Terms of Service & Institutional SLA — Librika',
    activeNav: 'terms'
  });
});

// Privacy Policy
router.get('/privacy', (req, res) => {
  res.render('public_privacy', {
    layout: false,
    title: 'Privacy Policy & Student Data Pledge — Librika',
    activeNav: 'privacy'
  });
});

// Security Architecture
router.get('/security', (req, res) => {
  res.render('public_security', {
    layout: false,
    title: 'Security Architecture & Compliance — Librika',
    activeNav: 'security'
  });
});

// About Us
router.get('/about', (req, res) => {
  res.render('public_about', {
    layout: false,
    title: 'About Librika — The Modern Education & Library Cloud',
    activeNav: 'about'
  });
});

const { contactRateLimiter } = require('../middleware/securityRateLimiter');

// Contact & Institutional Inquiries
router.get('/contact', (req, res) => {
  res.render('public_contact', {
    layout: false,
    title: 'Contact & Institutional Inquiries — Librika',
    activeNav: 'contact',
    inquirySuccess: req.query.submitted === '1',
    inquiryError: req.query.error || null
  });
});

// Post Contact Inquiry
router.post('/contact', contactRateLimiter, async (req, res) => {
  try {
    const { name, email, institution, phone, role, topic, message } = req.body;
    if (!name || !email || !message) {
      return res.redirect('/contact?error=missing_fields');
    }

    await db.query(
      `INSERT INTO contact_inquiries (name, email, institution, phone, role, topic, message)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [name, email, institution || null, phone || null, role || 'Other', topic || 'General', message]
    );

    // Always create a central support ticket so inquiry appears immediately in Super Admin Support Helpdesk
    try {
      const isAuth = !!(req.session && req.session.user_id);
      const ticketType = isAuth ? 'logged' : 'unlogged';
      const ticketSubject = `Contact Inquiry: [${topic || 'General'}] from ${name}`;
      const ticketMessage = `Public Contact Form Submission:\n\n${message}\n\nSender Details:\n- Name: ${name}\n- Email: ${email}\n- Phone: ${phone || 'Not provided'}\n- Institution: ${institution || 'Not provided'}\n- Role: ${role || 'Visitor'}`;
      
      const stRes = await db.query(
        `INSERT INTO support_tickets (user_id, user_role, user_name, ticket_type, visitor_email, visitor_phone, category, subject, message, priority, status, school_code)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'normal', 'open', $10)`,
        [
          isAuth ? req.session.user_id : 0,
          (isAuth && req.session.role) || (role ? String(role).toLowerCase() : 'visitor'),
          name || 'Visitor',
          ticketType,
          isAuth ? null : email,
          isAuth ? null : (phone || null),
          topic ? String(topic).toLowerCase().replace(/\s+/g, '_') : 'contact',
          ticketSubject,
          ticketMessage,
          (isAuth && req.session.school_code) || 'GLOBAL'
        ]
      );

      const newTicketId = stRes.lastId || stRes.lastID || stRes.insertId || (stRes.rows && stRes.rows[0] && stRes.rows[0].id);
      if (newTicketId) {
        processTicketIntake(newTicketId, req.app.get('io')).catch(e => console.warn('[Public Contact Intake Error]:', e.message));
      }
    } catch (stErr) {
      console.error('[Public Contact to Support Ticket Error]:', stErr.message);
    }

    res.redirect('/contact?submitted=1');
  } catch (err) {
    console.error('Contact submission error:', err);
    res.redirect('/contact?error=server_error');
  }
});

// Pricing
router.get('/pricing', (req, res) => {
  res.render('public_pricing', {
    layout: false,
    title: 'Pricing & Institutional Plans — Librika',
    activeNav: 'pricing'
  });
});

// System Status
router.get('/status', (req, res) => {
  res.render('public_status', {
    layout: false,
    title: 'System Status & SLA Metrics — Librika',
    activeNav: 'status'
  });
});

// Accessibility
router.get('/accessibility', (req, res) => {
  res.render('public_accessibility', {
    layout: false,
    title: 'Accessibility Statement (WCAG 2.1 AA) — Librika',
    activeNav: 'accessibility'
  });
});

// Help Center & Support Smart Routing
router.get(['/support', '/help', '/faq'], (req, res) => {
  if (req.session && req.session.user_id) {
    if (req.session.role === 'student' || req.session.role === 'teacher') {
      return res.redirect('/student?module=support');
    }
    if (req.session.role === 'admin' || req.session.role === 'librarian' || req.session.role === 'school_admin') {
      return res.redirect('/admin?module=support');
    }
    if (req.session.role === 'parent') {
      return res.redirect('/parent?module=help');
    }
    if (req.session.role === 'super_admin' || req.session.role === 'superadmin') {
      return res.redirect('/super-admin#support');
    }
    if (req.session.role === 'personal') {
      return res.redirect('/personal_dashboard');
    }
  }
  res.render('public_contact', {
    layout: false,
    title: 'Customer Support & Helpdesk — Librika',
    activeNav: 'contact',
    defaultTopic: 'Support'
  });
});

// Universal Support Ticket Submission (Student, Teacher, Parent, Librarian, Admin & Public Visitors)
router.post('/support/ticket', async (req, res) => {
  const isAuth = !!(req.session && req.session.user_id);
  const userId = isAuth ? req.session.user_id : null;
  const userRole = isAuth ? String(req.session.role || 'student').toLowerCase() : 'visitor';
  const userName = isAuth ? (req.session.name || req.session.user_name || 'User') : (req.body.name || req.body.email || 'Visitor');
  const sCode = isAuth ? (req.session.school_code || 'GLOBAL') : (req.body.school_code || 'GLOBAL');
  const { category, subject, message, priority, child_id, email, phone } = req.body || {};

  function redirectTarget() {
    if (userRole === 'parent') return '/parent?module=help';
    if (userRole === 'admin' || userRole === 'librarian' || userRole === 'school_admin') return '/admin?module=support';
    if (userRole === 'student' || userRole === 'teacher') return '/student?module=support';
    return '/contact?submitted=1';
  }

  if (!subject || !message) {
    if (req.flash) req.flash('error', 'Subject and message are required.');
    return res.redirect(redirectTarget());
  }

  try {
    const ticketType = isAuth ? 'logged' : 'unlogged';
    const visitorEmail = !isAuth ? (email || null) : null;
    const visitorPhone = !isAuth ? (phone || null) : null;
    const finalSubject = child_id ? `[Child #${child_id}] ${subject.trim()}` : subject.trim();
    const finalMessage = (!isAuth && (email || phone))
      ? `${message.trim()}\n\nContact Details:\n- Email: ${email || 'N/A'}\n- Phone: ${phone || 'N/A'}`
      : message.trim();

    const stRes = await db.query(
      `INSERT INTO support_tickets (user_id, user_role, user_name, ticket_type, visitor_email, visitor_phone, category, subject, message, priority, status, school_code)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'open', $11)`,
      [userId || 0, userRole, userName, ticketType, visitorEmail, visitorPhone, category || 'general', finalSubject, finalMessage, priority || 'normal', sCode]
    );

    const newTicketId = stRes.lastId || stRes.lastID || stRes.insertId || (stRes.rows && stRes.rows[0] && stRes.rows[0].id);
    if (newTicketId) {
      processTicketIntake(newTicketId, req.app.get('io')).catch(e => console.warn('[Universal Ticket Intake Error]:', e.message));
    }

    if (req.flash) req.flash('success', 'Your support ticket has been submitted. Our team will review and respond promptly.');
  } catch (err) {
    console.error('Failed to insert support ticket:', err.message);
    if (req.flash) req.flash('error', 'Failed to submit ticket. Please try again.');
  }

  res.redirect(redirectTarget());
});

// Robots.txt
router.get('/robots.txt', (req, res) => {
  res.type('text/plain');
  res.sendFile(path.join(__dirname, '../static/robots.txt'));
});

// Sitemap.xml
router.get('/sitemap.xml', (req, res) => {
  res.type('application/xml');
  res.sendFile(path.join(__dirname, '../static/sitemap.xml'));
});

module.exports = router;
