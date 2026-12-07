/**
 * routes/communityRoutes.js
 * 
 * Community Sharing & Discussion Hub with 5-Tick Multi-Layer AI Moderation.
 * Patrons can share past exam papers, question banks, study notes, and doubts.
 * Every post, image, PDF, and comment is strictly verified by the 5-Tick AI engine.
 */

const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const db = require('../db');
const { moderateCommunityContent } = require('../services/communityModerationEngine');
const { getIO } = require('../services/liveSocket');
const { isDemoSchool, isDemoUser } = require('../services/demoProtectionService');

function isDemoSession(req) {
  const s = req.session || {};
  return Boolean(s.demo_mode || isDemoSchool(s.school_code) || isDemoUser(s));
}

// Ensure upload directory exists
const UPLOAD_DIR = path.join(__dirname, '..', 'static', 'uploads', 'community');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// Configure Multer Storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const cleanBase = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_\-]/g, '_').substring(0, 40);
    const uniqueSuffix = Date.now() + '_' + Math.round(Math.random() * 1e6);
    cb(null, `${cleanBase}_${uniqueSuffix}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 }, // 25 MB
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowedExts = ['.pdf', '.png', '.jpg', '.jpeg', '.webp'];
    const isMimeAllowed = file.mimetype.includes('pdf') || file.mimetype.startsWith('image/');

    if (allowedExts.includes(ext) && isMimeAllowed) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF documents (.pdf) and standard images (.png, .jpg, .jpeg, .webp) are permitted.'));
    }
  }
});

const uploadAttachmentMiddleware = (req, res, next) => {
  upload.single('attachment')(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ success: false, error: 'File size exceeds 25MB limit.' });
      }
      return res.status(400).json({ success: false, error: err.message || 'File upload rejected: Only PDF and standard images allowed.' });
    }
    next();
  });
};

// Helper to escape HTML characters for XSS defense
function sanitizeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Helper to extract session patron
function getSessionPatron(req) {
  const session = req.session || {};
  const userId = session.user_id || session.id || null;
  const name = session.name || session.user_name || 'Anonymous Student';
  const role = session.role || 'student';
  const schoolCode = session.school_code || 'GLOBAL';
  return { userId, name, role, schoolCode, isLoggedIn: !!userId };
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Render Community Web Hub View
// ─────────────────────────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const user = getSessionPatron(req);
    user.demo_mode = isDemoSession(req);
    res.render('community', {
      title: 'Librika Community — Academic Papers & Discussion',
      user,
      session: req.session || {},
      active: 'community'
    });
  } catch (err) {
    console.error('[COMMUNITY] View render error:', err);
    res.status(500).send('Error loading community hub: ' + err.message);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Fetch Community Posts (API) with Filters & Pagination
// ─────────────────────────────────────────────────────────────────────────────
router.get('/api/posts', async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page || '1', 10));
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit || '15', 10)));
    const offset = (page - 1) * limit;
    const category = (req.query.category || 'all').trim().toLowerCase();
    const search = (req.query.search || '').trim();
    const currentUserId = req.session?.user_id || 0;

    let whereClause = "WHERE cp.moderation_status = 'approved'";
    const params = [];

    if (category && category !== 'all') {
      params.push(category);
      whereClause += ` AND cp.category = $${params.length}`;
    }

    if (search) {
      params.push(`%${search}%`);
      const pIdx = params.length;
      whereClause += ` AND (cp.title LIKE $${pIdx} OR cp.content LIKE $${pIdx} OR cp.target_subject LIKE $${pIdx})`;
    }

    const countRes = await db.query(
      `SELECT COUNT(*) as total FROM community_posts cp ${whereClause}`,
      params
    );
    const totalPosts = parseInt(countRes.rows[0]?.total || 0, 10);

    const postsRes = await db.query(
      `SELECT cp.*,
              (SELECT COUNT(*) FROM community_likes cl WHERE cl.post_id = cp.id AND cl.user_id = $${params.length + 1}) as has_liked
       FROM community_posts cp
       ${whereClause}
       ORDER BY cp.is_pinned DESC, cp.created_at DESC
       LIMIT ${limit} OFFSET ${offset}`,
      [...params, currentUserId]
    );

    const basePosts = postsRes.rows || [];
    const demoPosts = isDemoSession(req) && Array.isArray(req.session.demoCommunityPosts)
      ? req.session.demoCommunityPosts.filter(dp => category === 'all' || dp.category === category)
      : [];
    const mergedPosts = page === 1 ? [...demoPosts, ...basePosts] : basePosts;

    res.json({
      success: true,
      page,
      limit,
      total: totalPosts + demoPosts.length,
      totalPages: Math.ceil((totalPosts + demoPosts.length) / limit),
      posts: mergedPosts,
      demoMode: isDemoSession(req)
    });
  } catch (err) {
    console.error('[COMMUNITY] Error fetching posts:', err);
    res.status(500).json({ success: false, error: 'Failed to fetch community posts.' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Live 5-Tick Moderation Dry-Run Preview
// ─────────────────────────────────────────────────────────────────────────────
router.post('/api/moderate-preview', uploadAttachmentMiddleware, async (req, res) => {
  let fileCleanupPath = null;
  try {
    const title = (req.body.title || '').trim();
    const content = (req.body.content || '').trim();
    const category = (req.body.category || 'exam_papers').trim();
    const attachment = req.file || null;
    if (attachment) fileCleanupPath = attachment.path;

    const report = await moderateCommunityContent({
      title,
      content,
      category,
      attachment
    });

    res.json({
      success: true,
      report
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  } finally {
    if (fileCleanupPath && fs.existsSync(fileCleanupPath)) {
      try { fs.unlinkSync(fileCleanupPath); } catch (e) {}
    }
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Create New Community Post (Enforcing 5-Tick AI Inspection)
// ─────────────────────────────────────────────────────────────────────────────
router.post('/api/posts', uploadAttachmentMiddleware, async (req, res) => {
  const patron = getSessionPatron(req);
  if (!patron.isLoggedIn) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    return res.status(401).json({ success: false, error: 'Please log in to share or ask questions in the community.' });
  }

  const title = (req.body.title || '').trim();
  const content = (req.body.content || '').trim();
  const category = (req.body.category || 'exam_papers').trim().toLowerCase();
  const targetClass = (req.body.target_class || '').trim() || null;
  const targetSubject = (req.body.target_subject || '').trim() || null;
  const attachment = req.file || null;

  try {
    // Basic validation & strict character limits
    if (!title || title.length < 5 || title.length > 100) {
      if (attachment && fs.existsSync(attachment.path)) fs.unlinkSync(attachment.path);
      return res.status(400).json({ success: false, error: 'Post title must be between 5 and 100 characters.' });
    }
    if (!content || content.length < 15 || content.length > 2000) {
      if (attachment && fs.existsSync(attachment.path)) fs.unlinkSync(attachment.path);
      return res.status(400).json({ success: false, error: 'Post description must be between 15 and 2000 characters.' });
    }

    // ── Execute Real 5-Tick AI Moderation Pipeline ───────────────────────────
    const report = await moderateCommunityContent({
      title,
      content,
      category,
      mode: 'post',
      attachment
    });

    // If ANY of the 5 ticks fail, reject immediately and delete attachment!
    if (!report.isApproved) {
      if (attachment && fs.existsSync(attachment.path)) {
        try { fs.unlinkSync(attachment.path); } catch (e) {}
      }

      if (!isDemoSession(req)) {
        // Log security violation to moderation_reports/logs (only for real users)
        await db.query(`
          INSERT INTO community_reports (post_id, reporter_id, reporter_name, reason, details)
          VALUES (0, $1, $2, 'AI Auto-Block', $3)
        `, [patron.userId, patron.name, `${report.primaryViolationReason} | Content: ${title.slice(0, 60)}`]).catch(() => {});
      }

      return res.status(422).json({
        success: false,
        blocked: true,
        error: report.primaryViolationReason,
        report
      });
    }

    // Demo Mode Sandbox: Do NOT write anything to the real database!
    if (isDemoSession(req)) {
      if (attachment && fs.existsSync(attachment.path)) {
        try { fs.unlinkSync(attachment.path); } catch (e) {}
      }
      if (!Array.isArray(req.session.demoCommunityPosts)) req.session.demoCommunityPosts = [];
      const demoPostId = Date.now();
      req.session.demoCommunityPosts.unshift({
        id: demoPostId,
        author_id: patron.userId,
        author_name: sanitizeHtml(patron.name) + ' (Demo)',
        author_role: patron.role,
        school_code: 'DEMO',
        title: sanitizeHtml(title),
        content: sanitizeHtml(content),
        category,
        target_class: targetClass ? sanitizeHtml(targetClass) : null,
        target_subject: targetSubject ? sanitizeHtml(targetSubject) : null,
        attachment_url: null,
        attachment_type: null,
        attachment_name: attachment ? attachment.originalname : null,
        moderation_status: 'approved',
        ai_ticks: JSON.stringify(report.ticks),
        likes_count: 0,
        comments_count: 0,
        has_liked: 0,
        created_at: new Date().toISOString(),
        is_demo_sandbox: true
      });
      return res.status(201).json({
        success: true,
        demoSandbox: true,
        message: 'Demo Sandbox: Post verified by 5-Tick AI and shown in your demo session only (no real database changes).',
        postId: demoPostId,
        report
      });
    }

    // Prepare attachment metadata if verified
    let attachmentUrl = null;
    let attachmentType = null;
    let attachmentName = null;
    let attachmentSize = null;

    if (attachment) {
      attachmentUrl = `/static/uploads/community/${path.basename(attachment.path)}`;
      attachmentType = attachment.mimetype.includes('pdf') ? 'pdf' : 'image';
      attachmentName = attachment.originalname;
      attachmentSize = attachment.size;
    }

    // Insert approved post into database
    const insertRes = await db.query(`
      INSERT INTO community_posts (
        author_id, author_name, author_role, school_code,
        title, content, category, target_class, target_subject,
        attachment_url, attachment_type, attachment_name, attachment_size,
        moderation_status, ai_ticks, likes_count, comments_count
      ) VALUES (
        $1, $2, $3, $4,
        $5, $6, $7, $8, $9,
        $10, $11, $12, $13,
        'approved', $14, 0, 0
      )
    `, [
      patron.userId,
      sanitizeHtml(patron.name),
      patron.role,
      patron.schoolCode,
      sanitizeHtml(title),
      sanitizeHtml(content),
      category,
      targetClass ? sanitizeHtml(targetClass) : null,
      targetSubject ? sanitizeHtml(targetSubject) : null,
      attachmentUrl,
      attachmentType,
      attachmentName,
      attachmentSize,
      JSON.stringify(report.ticks)
    ]);

    res.status(201).json({
      success: true,
      message: 'Post verified by AI and published successfully!',
      postId: insertRes.lastId || null,
      report
    });
  } catch (err) {
    if (attachment && fs.existsSync(attachment.path)) {
      try { fs.unlinkSync(attachment.path); } catch (e) {}
    }
    console.error('[COMMUNITY] Post creation error:', err);
    res.status(500).json({ success: false, error: 'Internal server error while publishing post.' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Get Single Post Details & Discussion Comments
// ─────────────────────────────────────────────────────────────────────────────
router.get('/api/posts/:id', async (req, res) => {
  try {
    const postId = parseInt(req.params.id, 10);
    const currentUserId = req.session?.user_id || 0;

    const postRes = await db.query(
      `SELECT cp.*,
              (SELECT COUNT(*) FROM community_likes cl WHERE cl.post_id = cp.id AND cl.user_id = $2) as has_liked
       FROM community_posts cp
       WHERE cp.id = $1`,
      [postId, currentUserId]
    );

    if (!postRes.rows || postRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Post not found.' });
    }

    const commentsRes = await db.query(
      `SELECT * FROM community_comments
       WHERE post_id = $1 AND moderation_status = 'approved'
       ORDER BY created_at ASC`,
      [postId]
    );

    res.json({
      success: true,
      post: postRes.rows[0],
      comments: commentsRes.rows || []
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Add Comment to Post (Also Moderated with 5 Ticks)
// ─────────────────────────────────────────────────────────────────────────────
router.post('/api/posts/:id/comments', async (req, res) => {
  const patron = getSessionPatron(req);
  if (!patron.isLoggedIn) {
    return res.status(401).json({ success: false, error: 'Authentication required to post comments.' });
  }

  const postId = parseInt(req.params.id, 10);
  const commentText = (req.body.comment_text || '').trim();

  if (!commentText || commentText.length < 3 || commentText.length > 1000) {
    return res.status(400).json({ success: false, error: 'Comment must be between 3 and 1000 characters.' });
  }

  try {
    // Run 5-Tick Moderation on comment text
    const report = await moderateCommunityContent({
      title: 'Comment',
      content: commentText,
      category: 'general',
      mode: 'comment'
    });

    if (!report.isApproved) {
      return res.status(422).json({
        success: false,
        blocked: true,
        error: report.primaryViolationReason,
        report
      });
    }

    // Demo Mode Sandbox: Do NOT write comments to real DB
    if (isDemoSession(req)) {
      return res.status(201).json({
        success: true,
        demoSandbox: true,
        message: 'Demo Sandbox: Comment verified by 5-Tick AI (demo mode only, no real data modified).',
        comment: {
          post_id: postId,
          user_name: patron.name + ' (Demo)',
          user_role: patron.role,
          comment_text: sanitizeHtml(commentText),
          created_at: new Date()
        }
      });
    }

    await db.query(`
      INSERT INTO community_comments (post_id, user_id, user_name, user_role, school_code, comment_text, moderation_status, ai_ticks)
      VALUES ($1, $2, $3, $4, $5, $6, 'approved', $7)
    `, [
      postId,
      patron.userId,
      sanitizeHtml(patron.name),
      patron.role,
      patron.schoolCode,
      sanitizeHtml(commentText),
      JSON.stringify(report.ticks)
    ]);

    // Increment comments count
    await db.query('UPDATE community_posts SET comments_count = comments_count + 1 WHERE id = $1', [postId]);

    res.status(201).json({
      success: true,
      message: 'Comment published!',
      comment: {
        post_id: postId,
        user_name: patron.name,
        user_role: patron.role,
        comment_text: sanitizeHtml(commentText),
        created_at: new Date()
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Toggle Like on Community Post
// ─────────────────────────────────────────────────────────────────────────────
router.post('/api/posts/:id/like', async (req, res) => {
  const patron = getSessionPatron(req);
  if (!patron.isLoggedIn) {
    return res.status(401).json({ success: false, error: 'Authentication required to like posts.' });
  }

  const postId = parseInt(req.params.id, 10);
  if (isDemoSession(req)) {
    return res.json({ success: true, liked: true, demoSandbox: true });
  }
  try {
    const existingLike = await db.query(
      'SELECT id FROM community_likes WHERE post_id = $1 AND user_id = $2',
      [postId, patron.userId]
    );

    if (existingLike.rows && existingLike.rows.length > 0) {
      // Unlike
      await db.query('DELETE FROM community_likes WHERE post_id = $1 AND user_id = $2', [postId, patron.userId]);
      await db.query('UPDATE community_posts SET likes_count = GREATEST(0, likes_count - 1) WHERE id = $1', [postId]);
      return res.json({ success: true, liked: false });
    } else {
      // Like
      await db.query('INSERT INTO community_likes (post_id, user_id) VALUES ($1, $2)', [postId, patron.userId]);
      await db.query('UPDATE community_posts SET likes_count = likes_count + 1 WHERE id = $1', [postId]);
      return res.json({ success: true, liked: true });
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. Report a Post for Moderator & Super Admin Review
// ─────────────────────────────────────────────────────────────────────────────
router.post('/api/posts/:id/report', async (req, res) => {
  const patron = getSessionPatron(req);
  if (!patron.isLoggedIn) {
    return res.status(401).json({ success: false, error: 'Please log in to report content.' });
  }

  const postId = parseInt(req.params.id, 10);
  const reason = (req.body.reason || 'Inappropriate Content').trim();
  const details = (req.body.details || '').trim();

  if (isDemoSession(req)) {
    return res.json({
      success: true,
      demoSandbox: true,
      message: 'Demo Sandbox: Report simulated in demo mode (no real notifications or database records created).'
    });
  }

  try {
    // 1. Fetch reported post details
    const postRes = await db.query(
      'SELECT id, title, content, author_name, author_id, author_role, attachment_url FROM community_posts WHERE id = $1',
      [postId]
    );
    if (!postRes.rows || postRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Reported post no longer exists.' });
    }
    const post = postRes.rows[0];

    // 2. Insert into community_reports
    let reportId = null;
    const isMySQL = !!db.mysqlPool;
    if (isMySQL) {
      const ins = await db.query(`
        INSERT INTO community_reports (post_id, reporter_id, reporter_name, reason, details, status)
        VALUES ($1, $2, $3, $4, $5, 'pending')
      `, [postId, patron.userId, patron.name, sanitizeHtml(reason), sanitizeHtml(details)]);
      reportId = ins.insertId;
    } else {
      await db.query(`
        INSERT INTO community_reports (post_id, reporter_id, reporter_name, reason, details, status)
        VALUES ($1, $2, $3, $4, $5, 'pending')
      `, [postId, patron.userId, patron.name, sanitizeHtml(reason), sanitizeHtml(details)]);
      const idRes = await db.query('SELECT last_insert_rowid() as id');
      reportId = idRes.rows?.[0]?.id;
    }

    // 3. Find Super Admin and any custom role users with community.moderate or community.reports
    const recipientsRes = await db.query(`
      SELECT DISTINCT u.id, u.username, u.name, u.role
      FROM users u
      LEFT JOIN user_roles ur ON u.id = ur.user_id
      LEFT JOIN role_permissions rp ON ur.role_id = rp.role_id
      LEFT JOIN permissions p ON rp.permission_id = p.id
      WHERE LOWER(COALESCE(u.role, '')) IN ('super_admin', 'superadmin', 'moderator')
         OR LOWER(COALESCE(u.username, '')) = 'superadmin'
         OR p.code IN ('community.moderate', 'community.reports')
    `).catch(() => ({ rows: [] }));

    const recipients = recipientsRes.rows || [];
    const notifTitle = '🚨 Community Report Alert';
    const notifMsg = `Student ${patron.name} reported post #${postId} ("${(post.title || '').slice(0, 35)}") for "${reason}". Please review.`;

    // 4. Create in-app notifications for Super Admin and designated moderation roles
    for (const rec of recipients) {
      if (rec.id) {
        await db.query(`
          INSERT INTO notifications (user_id, title, message, type, is_read, created_at)
          VALUES ($1, $2, $3, 'warning', 0, CURRENT_TIMESTAMP)
        `, [rec.id, notifTitle, notifMsg]).catch(() => {});
      }
    }

    // 5. Broadcast real-time Socket.IO alert
    try {
      const io = getIO();
      if (io) {
        const payload = {
          reportId,
          postId,
          postTitle: post.title,
          authorName: post.author_name,
          reporterName: patron.name,
          reason,
          details,
          timestamp: new Date().toISOString()
        };

        // Broadcast to role rooms
        io.to('role_super_admin').emit('community-report-alert', payload);
        io.to('role_moderator').emit('community-report-alert', payload);

        // Also notify user-specific channels
        for (const rec of recipients) {
          if (rec.id) {
            io.to(`user_${rec.id}`).emit('new-notification', {
              title: notifTitle,
              message: notifMsg,
              type: 'warning',
              url: '/super-admin#community-reports',
              timestamp: Date.now()
            });
          }
        }
      }
    } catch (sockErr) {
      console.warn('[COMMUNITY REPORT] Socket broadcast note:', sockErr.message);
    }

    res.json({
      success: true,
      message: 'Report submitted. Super Admin and community safety moderators have been notified.'
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
