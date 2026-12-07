/**
 * routes/moderatorRoutes.js
 * 
 * Dedicated Moderator Management Workspace:
 *  - Community Posts & Flagged Queue Moderation
 *  - Banned Slang Dictionary Management (add, delete, test)
 *  - Two-Tier Support Tickets Desk (logged vs unlogged)
 *  - Books & Reader Reviews Hub
 *  - E-Library Digital Vault Curation
 */

const express = require('express');
const router = express.Router();
const db = require('../db');
const { moderateCommunityContent, invalidateSlangCache } = require('../services/communityModerationEngine');
const { sendTicketReplyEmail } = require('../services/mailService');
const { getUserEffectivePermissions } = require('../services/rbacService');
const liveSocket = require('../services/liveSocket');

// ── Role Authorization Gate for Moderator Workspace ─────────────────────────
async function requireModerator(req, res, next) {
  const session = req.session || {};
  const role = String(session.role || '').toLowerCase();
  const userId = session.user_id || session.id;

  if (!userId) {
    if (req.path.startsWith('/api/')) return res.status(401).json({ success: false, error: 'Authentication required' });
    return res.redirect('/login?redirect=/moderator');
  }

  // Permitted standard roles: moderator, super_admin, superadmin, admin
  if (['moderator', 'super_admin', 'superadmin', 'admin'].includes(role)) {
    return next();
  }

  // Check session cached permissions for custom roles
  const userPerms = Array.isArray(session.permissions) ? session.permissions : [];
  const allowedPerms = ['community.moderate', 'community.reports', 'community.view', 'tickets.view', 'slangs.view'];
  if (userPerms.some(p => allowedPerms.includes(p))) {
    return next();
  }

  // Check database for assigned custom role permissions
  try {
    const permCheck = await db.query(`
      SELECT p.code
      FROM user_roles ur
      JOIN role_permissions rp ON ur.role_id = rp.role_id
      JOIN permissions p ON rp.permission_id = p.id
      WHERE ur.user_id = $1 AND p.code IN ('community.moderate', 'community.reports', 'community.view', 'tickets.view', 'slangs.view')
    `, [userId]);
    if (permCheck.rows && permCheck.rows.length > 0) {
      return next();
    }
  } catch (err) {
    console.warn('[MODERATOR RBAC] Custom perm check note:', err.message);
  }

  if (req.path.startsWith('/api/')) {
    return res.status(403).json({ success: false, error: 'Access denied: Moderator or Community Report permission required.' });
  }
  return res.status(403).render('404', {
    title: 'Access Denied - Librika',
    message: 'Access Denied: You do not have moderator or safety review authorization.',
    path: req.originalUrl || req.path
  });
}

router.use(requireModerator);

// ─────────────────────────────────────────────────────────────────────────────
// 1. Render Moderator Dashboard
// ─────────────────────────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const user = {
      id: req.session.user_id,
      name: req.session.name || req.session.username || 'Moderator',
      role: req.session.role,
      schoolCode: req.session.school_code || 'GLOBAL'
    };

    res.render('moderator_dashboard', {
      title: 'Librika Moderator Workspace',
      user,
      activeTab: 'community'
    });
  } catch (err) {
    console.error('[MODERATOR] Render error:', err);
    res.status(500).send('Error rendering moderator dashboard: ' + err.message);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Moderator Dashboard KPI Summary
// ─────────────────────────────────────────────────────────────────────────────
router.get('/api/stats', async (req, res) => {
  try {
    const [postsR, flaggedR, slangsR, ticketsR, reportsR, digitalR] = await Promise.all([
      db.query("SELECT COUNT(*) as c FROM community_posts").catch(() => ({ rows: [{ c: 0 }] })),
      db.query("SELECT COUNT(*) as c FROM community_posts WHERE moderation_status != 'approved'").catch(() => ({ rows: [{ c: 0 }] })),
      db.query("SELECT COUNT(*) as c FROM slang_dictionary").catch(() => ({ rows: [{ c: 0 }] })),
      db.query("SELECT COUNT(*) as c FROM support_tickets WHERE status != 'closed'").catch(() => ({ rows: [{ c: 0 }] })),
      db.query("SELECT COUNT(*) as c FROM community_reports WHERE status = 'pending'").catch(() => ({ rows: [{ c: 0 }] })),
      db.query("SELECT COUNT(*) as c FROM digital_content").catch(() => ({ rows: [{ c: 0 }] }))
    ]);

    res.json({
      success: true,
      stats: {
        totalPosts: parseInt(postsR.rows[0]?.c || 0, 10),
        flaggedPosts: parseInt(flaggedR.rows[0]?.c || 0, 10),
        slangWords: parseInt(slangsR.rows[0]?.c || 0, 10),
        openTickets: parseInt(ticketsR.rows[0]?.c || 0, 10),
        pendingReports: parseInt(reportsR.rows[0]?.c || 0, 10),
        digitalItems: parseInt(digitalR.rows[0]?.c || 0, 10)
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Community Posts Queue (All, Flagged, Pending, Approved)
// ─────────────────────────────────────────────────────────────────────────────
router.get('/api/community/posts', async (req, res) => {
  try {
    const status = (req.query.status || 'all').trim().toLowerCase();
    const search = (req.query.search || '').trim();
    const page = Math.max(1, parseInt(req.query.page || '1', 10));
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit || '20', 10)));
    const offset = (page - 1) * limit;

    let whereClause = 'WHERE 1=1';
    const params = [];

    if (status === 'flagged') {
      whereClause += " AND moderation_status = 'flagged_rejected'";
    } else if (status === 'approved') {
      whereClause += " AND moderation_status = 'approved'";
    } else if (status === 'pending') {
      whereClause += " AND (moderation_status = 'pending_mod' OR moderation_status = 'flagged_rejected')";
    }

    if (search) {
      params.push(`%${search}%`);
      const pIdx = params.length;
      whereClause += ` AND (title LIKE $${pIdx} OR content LIKE $${pIdx} OR author_name LIKE $${pIdx})`;
    }

    const countRes = await db.query(`SELECT COUNT(*) as total FROM community_posts ${whereClause}`, params);
    const total = parseInt(countRes.rows[0]?.total || 0, 10);

    const postsRes = await db.query(`
      SELECT * FROM community_posts
      ${whereClause}
      ORDER BY created_at DESC
      LIMIT ${limit} OFFSET ${offset}
    `, params);

    res.json({
      success: true,
      total,
      page,
      posts: postsRes.rows || []
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Moderate Post Action (Approve, Reject, Delete, Pin)
// ─────────────────────────────────────────────────────────────────────────────
router.post('/api/community/posts/:id/action', async (req, res) => {
  try {
    const postId = parseInt(req.params.id, 10);
    const action = String(req.body.action || '').trim().toLowerCase();
    const reason = (req.body.reason || 'Reviewed by moderator').trim();
    const modName = req.session.name || req.session.username || 'Moderator';

    if (action === 'approve') {
      await db.query(`
        UPDATE community_posts
        SET moderation_status = 'approved',
            moderated_by = $1,
            moderated_at = CURRENT_TIMESTAMP,
            moderation_reason = $2
        WHERE id = $3
      `, [modName, reason, postId]);
      return res.json({ success: true, message: `Post #${postId} approved and published to community.` });
    }

    if (action === 'reject') {
      await db.query(`
        UPDATE community_posts
        SET moderation_status = 'rejected_by_mod',
            moderated_by = $1,
            moderated_at = CURRENT_TIMESTAMP,
            moderation_reason = $2
        WHERE id = $3
      `, [modName, reason, postId]);
      return res.json({ success: true, message: `Post #${postId} rejected.` });
    }

    if (action === 'delete') {
      await db.query('DELETE FROM community_comments WHERE post_id = $1', [postId]).catch(() => {});
      await db.query('DELETE FROM community_likes WHERE post_id = $1', [postId]).catch(() => {});
      await db.query('DELETE FROM community_posts WHERE id = $1', [postId]);
      return res.json({ success: true, message: `Post #${postId} and its comments permanently deleted.` });
    }

    if (action === 'pin') {
      await db.query('UPDATE community_posts SET is_pinned = 1 WHERE id = $1', [postId]);
      return res.json({ success: true, message: `Post #${postId} pinned to top of community feed.` });
    }

    if (action === 'unpin') {
      await db.query('UPDATE community_posts SET is_pinned = 0 WHERE id = $1', [postId]);
      return res.json({ success: true, message: `Post #${postId} unpinned.` });
    }

    res.status(400).json({ success: false, error: 'Invalid moderation action.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Slang & Banned Words Dictionary Management
// ─────────────────────────────────────────────────────────────────────────────
router.get('/api/slangs', async (req, res) => {
  try {
    const search = (req.query.search || '').trim();
    let where = '';
    const params = [];
    if (search) {
      params.push(`%${search}%`);
      where = `WHERE word LIKE $1 OR category LIKE $1`;
    }

    const slangsRes = await db.query(`SELECT * FROM slang_dictionary ${where} ORDER BY word ASC LIMIT 200`, params);
    res.json({
      success: true,
      slangs: slangsRes.rows || []
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/api/slangs', async (req, res) => {
  try {
    const rawWord = String(req.body.word || '').trim().toLowerCase();
    const category = (req.body.category || 'abusive').trim().toLowerCase();
    const severity = (req.body.severity || 'high').trim().toLowerCase();
    const language = (req.body.language || 'universal').trim().toLowerCase();

    if (!rawWord || rawWord.length < 2) {
      return res.status(400).json({ success: false, error: 'Word must be at least 2 characters.' });
    }

    // Check if user requires approval to add slang
    const userRole = String(req.session.role || '').toLowerCase();
    const isSuperAdmin = userRole.includes('super');
    let requiresApproval = false;

    if (!isSuperAdmin) {
      const perms = await getUserEffectivePermissions(req.session.user_id, req.session.role).catch(() => []);
      const permCodes = perms.map(p => p.code || p);
      if (permCodes.includes('approvals.slang.add') || (!permCodes.includes('slangs.add') && !permCodes.includes('approvals.manage'))) {
        requiresApproval = true;
      }
    }

    if (requiresApproval) {
      const payloadStr = JSON.stringify({ word: rawWord, category, severity, language });
      await db.query(`
        INSERT INTO action_approvals (action_type, target_title, requester_id, requester_name, requester_role, payload, reason, status)
        VALUES ('add_slang', $1, $2, $3, $4, $5, 'User requested addition to slang dictionary', 'pending')
      `, [rawWord, String(req.session.user_id || 0), req.session.name || 'Moderator', req.session.role || 'moderator', payloadStr]);

      try {
        liveSocket.getIO()?.to('role_super_admin')?.emit('new-approval-request', {
          action: 'add_slang',
          word: rawWord,
          requester: req.session.name
        });
      } catch (e) {}

      return res.status(200).json({
        success: true,
        pending_approval: true,
        message: `Request to add word "${rawWord}" has been submitted to Super Admin for authorization.`
      });
    }

    const isMySQL = !!db.mysqlPool;
    if (isMySQL) {
      await db.query(`
        INSERT INTO slang_dictionary (word, category, severity, language)
        VALUES ($1, $2, $3, $4)
        ON DUPLICATE KEY UPDATE category = $2, severity = $3, language = $4
      `, [rawWord, category, severity, language]);
    } else {
      await db.query(`
        INSERT OR IGNORE INTO slang_dictionary (word, category, severity, language)
        VALUES ($1, $2, $3, $4)
      `, [rawWord, category, severity, language]);
    }

    invalidateSlangCache();
    res.status(201).json({ success: true, message: `Word "${rawWord}" added to banned slang dictionary.` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete('/api/slangs/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);

    // Check if user requires approval to delete slang
    const userRole = String(req.session.role || '').toLowerCase();
    const isSuperAdmin = userRole.includes('super');
    let requiresApproval = false;

    if (!isSuperAdmin) {
      const perms = await getUserEffectivePermissions(req.session.user_id, req.session.role).catch(() => []);
      const permCodes = perms.map(p => p.code || p);
      if (permCodes.includes('approvals.slang.delete') || (!permCodes.includes('slangs.delete') && !permCodes.includes('approvals.manage'))) {
        requiresApproval = true;
      }
    }

    if (requiresApproval) {
      const curWordRes = await db.query('SELECT word FROM slang_dictionary WHERE id = $1', [id]);
      const word = curWordRes.rows?.[0]?.word || `ID #${id}`;
      const payloadStr = JSON.stringify({ id, word });

      await db.query(`
        INSERT INTO action_approvals (action_type, target_id, target_title, requester_id, requester_name, requester_role, payload, reason, status)
        VALUES ('delete_slang', $1, $2, $3, $4, $5, $6, 'User requested removal from slang dictionary', 'pending')
      `, [String(id), word, String(req.session.user_id || 0), req.session.name || 'Moderator', req.session.role || 'moderator', payloadStr]);

      try {
        liveSocket.getIO()?.to('role_super_admin')?.emit('new-approval-request', {
          action: 'delete_slang',
          word,
          requester: req.session.name
        });
      } catch (e) {}

      return res.json({
        success: true,
        pending_approval: true,
        message: `Request to remove word "${word}" has been submitted to Super Admin for authorization.`
      });
    }

    await db.query('DELETE FROM slang_dictionary WHERE id = $1', [id]);
    invalidateSlangCache();
    res.json({ success: true, message: 'Word removed from banned dictionary.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Live Test Slang Simulator for Moderator Workspace
router.post('/api/slangs/test', async (req, res) => {
  try {
    const testPhrase = (req.body.phrase || '').trim();
    if (!testPhrase) return res.status(400).json({ success: false, error: 'Enter a test phrase.' });

    const report = await moderateCommunityContent({
      title: 'Moderator Simulator Test',
      content: testPhrase,
      category: 'general'
    });

    res.json({
      success: true,
      report
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Support Tickets Desk for Moderator
// ─────────────────────────────────────────────────────────────────────────────
router.get('/api/tickets', async (req, res) => {
  try {
    const ticketType = (req.query.ticket_type || 'all').trim().toLowerCase();
    const status = (req.query.status || 'all').trim().toLowerCase();
    const search = (req.query.search || '').trim();

    let whereClause = 'WHERE 1=1';
    const params = [];

    if (ticketType === 'logged') {
      whereClause += " AND (ticket_type = 'logged' OR (user_id > 0 AND LOWER(COALESCE(user_role, '')) != 'visitor'))";
    } else if (ticketType === 'unlogged') {
      whereClause += " AND (ticket_type = 'unlogged' OR user_id = 0 OR user_id IS NULL OR LOWER(COALESCE(user_role, '')) = 'visitor')";
    }

    if (status === 'open') {
      whereClause += " AND status != 'closed'";
    } else if (status === 'closed') {
      whereClause += " AND status = 'closed'";
    }

    if (search) {
      params.push(`%${search}%`);
      const pIdx = params.length;
      whereClause += ` AND (subject LIKE $${pIdx} OR message LIKE $${pIdx} OR user_name LIKE $${pIdx} OR visitor_email LIKE $${pIdx})`;
    }

    const ticketsRes = await db.query(`
      SELECT id, user_id, user_name, user_role, category, subject, message,
             priority, status, reply, school_code, created_at, ticket_type,
             visitor_email, visitor_phone, ai_triage_reply, ai_status
      FROM support_tickets
      ${whereClause}
      ORDER BY created_at DESC
      LIMIT 100
    `, params);

    res.json({
      success: true,
      tickets: ticketsRes.rows || []
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/api/tickets/:id/reply', async (req, res) => {
  try {
    const ticketId = parseInt(req.params.id, 10);
    const replyText = (req.body.reply || '').trim();
    const newStatus = (req.body.status || 'resolved').trim();
    const modName = req.session.name || req.session.username || 'Moderator';

    if (!replyText) {
      return res.status(400).json({ success: false, error: 'Reply text cannot be empty.' });
    }

    const tRes = await db.query('SELECT * FROM support_tickets WHERE id = $1 LIMIT 1', [ticketId]);
    if (!tRes.rows || tRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Ticket not found.' });
    }
    const ticket = tRes.rows[0];

    // Update ticket in database
    await db.query(`
      UPDATE support_tickets
      SET reply = $1,
          status = $2,
          assigned_to = $3,
          updated_at = CURRENT_TIMESTAMP
          ${newStatus === 'closed' ? ', closed_at = CURRENT_TIMESTAMP' : ''}
      WHERE id = $4
    `, [replyText, newStatus, modName, ticketId]);

    // Send email to recipient if email available
    const recipientEmail = ticket.visitor_email || null;
    let emailSent = false;
    if (recipientEmail) {
      try {
        await sendTicketReplyEmail({
          toEmail: recipientEmail,
          userName: ticket.user_name || 'Visitor',
          ticketId: ticket.id,
          subject: ticket.subject,
          replyText: replyText
        });
        emailSent = true;
      } catch (mailErr) {
        console.warn('[MODERATOR TICKETS] Email dispatch note:', mailErr.message);
      }
    }

    res.json({
      success: true,
      message: `Reply recorded successfully! ${emailSent ? '(Notification email dispatched)' : ''}`
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Books & Reader Reviews Hub
// ─────────────────────────────────────────────────────────────────────────────
router.get('/api/books', async (req, res) => {
  try {
    const search = (req.query.search || '').trim();
    let where = 'WHERE 1=1';
    const params = [];
    if (search) {
      params.push(`%${search}%`);
      where += ` AND (title LIKE $1 OR author LIKE $1 OR isbn LIKE $1)`;
    }

    const booksRes = await db.query(`
      SELECT id, title, author, isbn, category, total_copies, available_copies, school_code
      FROM books
      ${where}
      ORDER BY id DESC
      LIMIT 50
    `, params);

    // Also fetch recent reader reviews for moderation
    const reviewsRes = await db.query(`
      SELECT br.*, b.title as book_title
      FROM book_reviews br
      LEFT JOIN books b ON b.id = br.book_id
      ORDER BY br.created_at DESC
      LIMIT 30
    `).catch(() => ({ rows: [] }));

    res.json({
      success: true,
      books: booksRes.rows || [],
      reviews: reviewsRes.rows || []
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete('/api/reviews/:id', async (req, res) => {
  try {
    const reviewId = parseInt(req.params.id, 10);
    await db.query('DELETE FROM book_reviews WHERE id = $1', [reviewId]);
    res.json({ success: true, message: 'Inappropriate book review removed.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. E-Library Digital Vault Curation
// ─────────────────────────────────────────────────────────────────────────────
router.get('/api/elibrary', async (req, res) => {
  try {
    const search = (req.query.search || '').trim();
    let where = 'WHERE 1=1';
    const params = [];
    if (search) {
      params.push(`%${search}%`);
      where += ` AND (title LIKE $1 OR author LIKE $1 OR category LIKE $1)`;
    }

    const itemsRes = await db.query(`
      SELECT * FROM digital_content
      ${where}
      ORDER BY created_at DESC
      LIMIT 50
    `, params).catch(() => ({ rows: [] }));

    res.json({
      success: true,
      items: itemsRes.rows || []
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 9. Community Reports Queue & Moderation Actions
// ─────────────────────────────────────────────────────────────────────────────
router.get('/api/reports', async (req, res) => {
  try {
    const status = (req.query.status || 'all').trim().toLowerCase();
    const search = (req.query.search || '').trim();

    let whereClause = 'WHERE 1=1';
    const params = [];

    if (status === 'pending') {
      whereClause += " AND r.status = 'pending'";
    } else if (status === 'resolved') {
      whereClause += " AND r.status != 'pending'";
    }

    if (search) {
      params.push(`%${search}%`);
      const pIdx = params.length;
      whereClause += ` AND (r.reason LIKE $${pIdx} OR r.details LIKE $${pIdx} OR r.reporter_name LIKE $${pIdx} OR p.title LIKE $${pIdx} OR p.author_name LIKE $${pIdx})`;
    }

    const reportsRes = await db.query(`
      SELECT r.id, r.post_id, r.reporter_id, r.reporter_name, r.reason, r.details,
             r.status, r.created_at, r.resolved_by, r.resolved_at, r.resolution_action,
             p.title as post_title, p.content as post_content, p.author_name, p.author_role,
             p.author_id, p.category as post_category, p.attachment_url, p.attachment_name
      FROM community_reports r
      LEFT JOIN community_posts p ON r.post_id = p.id
      ${whereClause}
      ORDER BY (CASE WHEN r.status = 'pending' THEN 1 ELSE 2 END), r.created_at DESC
      LIMIT 100
    `, params);

    res.json({
      success: true,
      reports: reportsRes.rows || []
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/api/reports/:id/action', async (req, res) => {
  try {
    const reportId = parseInt(req.params.id, 10);
    const action = String(req.body.action || '').trim().toLowerCase();
    const notes = (req.body.notes || '').trim();
    const modName = req.session.name || req.session.username || 'Safety Moderator';

    const rRes = await db.query('SELECT * FROM community_reports WHERE id = $1', [reportId]);
    if (!rRes.rows || rRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Report not found.' });
    }
    const report = rRes.rows[0];
    const postId = report.post_id;

    if (action === 'delete_post') {
      if (postId > 0) {
        await db.query('DELETE FROM community_comments WHERE post_id = $1', [postId]).catch(() => {});
        await db.query('DELETE FROM community_likes WHERE post_id = $1', [postId]).catch(() => {});
        await db.query('DELETE FROM community_posts WHERE id = $1', [postId]).catch(() => {});
      }

      await db.query(`
        UPDATE community_reports
        SET status = 'resolved',
            resolution_action = 'deleted_post',
            resolved_by = $1,
            resolved_at = CURRENT_TIMESTAMP
        WHERE id = $2
      `, [modName, reportId]);

      return res.json({ success: true, message: `Offending post #${postId} deleted and report resolved.` });
    }

    if (action === 'ban_user') {
      let authorId = null;
      if (postId > 0) {
        const pCheck = await db.query('SELECT author_id FROM community_posts WHERE id = $1', [postId]);
        authorId = pCheck.rows?.[0]?.author_id;
        await db.query('DELETE FROM community_comments WHERE post_id = $1', [postId]).catch(() => {});
        await db.query('DELETE FROM community_likes WHERE post_id = $1', [postId]).catch(() => {});
        await db.query('DELETE FROM community_posts WHERE id = $1', [postId]).catch(() => {});
      }

      if (authorId) {
        await db.query("UPDATE users SET status = 'suspended' WHERE id = $1", [authorId]).catch(() => {});
      }

      await db.query(`
        UPDATE community_reports
        SET status = 'resolved',
            resolution_action = 'banned_user',
            resolved_by = $1,
            resolved_at = CURRENT_TIMESTAMP
        WHERE id = $2
      `, [modName, reportId]);

      return res.json({ success: true, message: `Author suspended, post #${postId} removed, and report resolved.` });
    }

    if (action === 'dismiss') {
      await db.query(`
        UPDATE community_reports
        SET status = 'dismissed',
            resolution_action = 'dismissed',
            resolved_by = $1,
            resolved_at = CURRENT_TIMESTAMP
        WHERE id = $2
      `, [modName, reportId]);

      return res.json({ success: true, message: `Report #${reportId} dismissed.` });
    }

    res.status(400).json({ success: false, error: 'Invalid action. Expected delete_post, ban_user, or dismiss.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
